"use client";

import { finishBookFile, startBookFile } from "@/app/actions/books";
import { FILE_CHUNK } from "@/lib/file-chunks";

/**
 * Originální soubory (sken, PDF, fotky) a OCR – vše, co jde udělat
 * v prohlížeči, se dělá tady; na server jdou jen malé části.
 */

/** Delší strana obrázku pro OCR – víc Claude stejně nepoužije. */
const OCR_EDGE = 1568;
/** Delší strana fotek ukládaných jako originál (čitelné i při přiblížení). */
const VIEW_EDGE = 2400;

/** Strana s méně znaky se považuje za sken bez textové vrstvy. */
export const needsOcr = (text: string) => text.replace(/\s/g, "").length < 30;

function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Obrázek se nepodařilo vytvořit."))), "image/jpeg", quality),
  );
}

async function decodeImage(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(
      /\.hei[cf]$/i.test(file.name)
        ? `„${file.name}“ je ve formátu HEIC, který tento prohlížeč neumí. V iPhonu zvol Nastavení → Fotoaparát → Formáty → Nejkompatibilnější, nebo fotku pošli jako JPG.`
        : `Obrázek „${file.name}“ se nepodařilo otevřít.`,
    );
  }
}

function drawScaled(src: CanvasImageSource, w: number, h: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Fotka → JPEG pro originál + menší JPEG pro OCR. */
export async function prepareImage(file: File) {
  const bmp = await decodeImage(file);
  const view = drawScaled(bmp, bmp.width, bmp.height, VIEW_EDGE);
  const ocr = drawScaled(bmp, bmp.width, bmp.height, OCR_EDGE);
  bmp.close();
  return {
    view: await canvasToJpeg(view, 0.82),
    width: view.width,
    height: view.height,
    ocr: await canvasToJpeg(ocr, 0.85),
  };
}

/** Víc fotek → jedno PDF (každá fotka = jedna strana). */
export async function imagesToPdf(images: { view: Blob; width: number; height: number }[]): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (const img of images) {
    const jpg = await doc.embedJpg(new Uint8Array(await img.view.arrayBuffer()));
    // ~200 dpi: rozměr strany v bodech
    const w = (img.width * 72) / 200;
    const h = (img.height * 72) / 200;
    doc.addPage([w, h]).drawImage(jpg, { x: 0, y: 0, width: w, height: h });
  }
  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

type PdfDoc = Awaited<ReturnType<typeof import("unpdf").getDocumentProxy>>;

export async function openPdf(data: Uint8Array): Promise<PdfDoc> {
  const { getDocumentProxy, registerImageDecoders } = await import("unpdf");
  // Skeny bývají černobílé obrázky ve formátu CCITT / JBIG2 (nebo JPEG 2000) –
  // bez těchto dekodérů se strana vykreslí prázdná.
  registerImageDecoders();
  // kopie – PDF.js si buffer může „odnést“ (detach) a cache by pak byla prázdná
  return getDocumentProxy(data.slice());
}

/** Vykreslí stranu PDF do canvasu v dané šířce (CSS px). */
export async function renderPdfPage(pdf: PdfDoc, pageNo: number, canvas: HTMLCanvasElement, cssWidth: number) {
  const page = await pdf.getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  // aspoň 2× hustota – text skenu je pak ostrý i na běžném monitoru
  const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
  const viewport = page.getViewport({ scale: (cssWidth / base.width) * dpr });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas } as Parameters<typeof page.render>[0]).promise;
  page.cleanup();
}

/** Strana PDF → JPEG pro OCR. */
export async function pdfPageToJpeg(pdf: PdfDoc, pageNo: number): Promise<Blob> {
  const page = await pdf.getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(4, OCR_EDGE / Math.max(base.width, base.height)) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas } as Parameters<typeof page.render>[0]).promise;
  page.cleanup();
  return canvasToJpeg(canvas);
}

/** Přepis jedné strany přes /api/ocr. */
export async function ocrImage(jpeg: Blob): Promise<string> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch("/api/ocr", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: jpeg });
    const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
    if (res.ok) return data.text ?? "";
    lastErr = new Error(data.error ?? `OCR selhalo (${res.status}).`);
    // chyby nastavení / kreditu nemá smysl opakovat
    if (res.status < 500 && res.status !== 429) break;
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  throw lastErr ?? new Error("OCR selhalo.");
}

/**
 * Přečte vybrané strany (OCR) s omezeným souběhem. Po 3 chybách za sebou
 * skončí (např. došel kredit) a vrátí, co stihl.
 */
export async function ocrPages(
  targets: number[],
  getJpeg: (i: number) => Promise<Blob>,
  onPage: (i: number, text: string) => void,
  onProgress: (done: number, total: number) => void,
): Promise<{ done: number; failed: number; error: string | null }> {
  let next = 0;
  let done = 0;
  let failed = 0;
  let streak = 0;
  let error: string | null = null;
  const worker = async () => {
    while (next < targets.length && streak < 3) {
      const i = targets[next++];
      try {
        onPage(i, await ocrImage(await getJpeg(i)));
        streak = 0;
      } catch (e) {
        failed++;
        streak++;
        error = e instanceof Error ? e.message : "OCR selhalo.";
      }
      done++;
      onProgress(done, targets.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { done: done - failed, failed: targets.length - (done - failed), error };
}

/** Uloží originál k materiálu (po částech). */
export async function uploadOriginal(
  bookId: number,
  blob: Blob,
  name: string,
  ocrCount: number,
  onProgress?: (done: number, total: number) => void,
) {
  const fileId = await startBookFile(bookId, { name, mime: blob.type || "application/octet-stream", size: blob.size });
  const total = Math.ceil(blob.size / FILE_CHUNK);
  for (let i = 0; i < total; i++) {
    const part = blob.slice(i * FILE_CHUNK, (i + 1) * FILE_CHUNK);
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      const res = await fetch(`/api/files/${fileId}/${i}`, { method: "PUT", body: part });
      ok = res.ok;
      if (!ok) await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
    if (!ok) throw new Error("Originál se nepodařilo uložit.");
    onProgress?.(i + 1, total);
  }
  await finishBookFile(fileId, ocrCount);
}

export type StoredFile = { id: number; name: string; mime: string; size: number; chunkCount: number };

const cache = new Map<number, Promise<Uint8Array>>();

/** Stáhne originál (z paměti, když už byl stažený). */
export function downloadOriginal(file: StoredFile, onProgress?: (done: number, total: number) => void): Promise<Uint8Array> {
  let p = cache.get(file.id);
  if (!p) {
    p = (async () => {
      const out = new Uint8Array(file.size);
      let offset = 0;
      for (let i = 0; i < file.chunkCount; i++) {
        const res = await fetch(`/api/files/${file.id}/${i}`);
        if (!res.ok) throw new Error("Originál se nepodařilo načíst.");
        const buf = new Uint8Array(await res.arrayBuffer());
        out.set(buf, offset);
        offset += buf.length;
        onProgress?.(i + 1, file.chunkCount);
      }
      return out;
    })();
    p.catch(() => cache.delete(file.id));
    cache.set(file.id, p);
  }
  return p;
}

/** Otevře originál v prohlížeči (nativní prohlížeč PDF – plná kvalita, zoom). */
export async function openOriginalInTab(file: StoredFile) {
  // okno otevřít hned (jinak ho prohlížeč po čekání zablokuje), adresu doplnit po stažení
  const win = window.open("", "_blank");
  const bytes = await downloadOriginal(file);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: file.mime }));
  if (win) win.location.href = url;
  else window.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
}

/** Uloží originál do počítače / telefonu. */
export async function saveOriginal(file: StoredFile) {
  const bytes = await downloadOriginal(file);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: file.mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
