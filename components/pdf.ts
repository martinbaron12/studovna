"use client";

import { cleanPdfText } from "@/lib/text";

export type ExtractedPage = { pageNo: number; label: string; text: string };

/**
 * Vytáhne text z PDF přímo v prohlížeči (na server jde jen text –
 * obejde to limit velikosti požadavku a ušetří server).
 */
export async function extractPdf(
  file: File,
  onProgress?: (done: number, total: number) => void,
): Promise<{ pages: ExtractedPage[]; title: string | null }> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  let labels: string[] | null = null;
  try {
    labels = await pdf.getPageLabels();
  } catch {}
  let title: string | null = null;
  try {
    const meta = await pdf.getMetadata();
    const t = (meta.info as { Title?: string } | undefined)?.Title;
    if (t && t.trim().length > 3) title = t.trim();
  } catch {}

  const pages: ExtractedPage[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let text = "";
    for (const item of content.items as { str?: string; hasEOL?: boolean }[]) {
      if (typeof item.str !== "string") continue;
      text += item.str;
      if (item.hasEOL) text += "\n";
    }
    pages.push({ pageNo: i, label: labels?.[i - 1] ?? String(i), text: cleanPdfText(text) });
    page.cleanup();
    if (i % 5 === 0 || i === pdf.numPages) onProgress?.(i, pdf.numPages);
  }
  await pdf.cleanup();
  return { pages, title };
}

/** Text celého PDF (např. sylabus). */
export async function pdfToText(file: File) {
  const { pages } = await extractPdf(file);
  return pages.map((p) => p.text).join("\n\n");
}
