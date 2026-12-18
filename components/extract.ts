"use client";

import { cleanPdfText } from "@/lib/text";
import { extractPdf, type ExtractedPage } from "./pdf";

/** Přípony, které umíme nahrát do knihovny. */
export const ACCEPT = ".jpg,.jpeg,.png,.webp,.heic,.heif,image/jpeg,image/png,image/webp,image/heic,.pdf,.docx,.pptx,.txt,.md,.markdown,application/pdf,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation";

export type FileKind = "pdf" | "docx" | "pptx" | "text" | "image";

export function fileKind(f: File): FileKind | null {
  const n = f.name.toLowerCase();
  if (n.endsWith(".pdf") || f.type === "application/pdf") return "pdf";
  if (/\.(jpe?g|png|webp|hei[cf])$/.test(n) || /^image\/(jpeg|png|webp|hei[cf])$/.test(f.type)) return "image";
  if (n.endsWith(".docx")) return "docx";
  if (n.endsWith(".pptx")) return "pptx";
  if (/\.(txt|md|markdown)$/.test(n) || f.type.startsWith("text/")) return "text";
  return null;
}

export function stripExt(name: string) {
  return name.replace(/\.(pdf|docx|pptx|txt|md|markdown|jpe?g|png|webp|hei[cf])$/i, "").replace(/[_]+/g, " ").trim();
}

/** Velikost jedné „strany“ u souborů, které stránky nemají (Word, text). */
const CHUNK = 3500;

/**
 * Rozdělí dlouhý text na „strany“ po ~3500 znacích – po odstavcích,
 * aby se citace dala dohledat a vyhledávání vracelo rozumně dlouhé úryvky.
 */
export function chunkText(raw: string): ExtractedPage[] {
  const paras = raw.replace(/\r\n?/g, "\n").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const pages: string[] = [];
  let cur = "";
  for (const p of paras) {
    if (cur && cur.length + p.length + 2 > CHUNK) {
      pages.push(cur);
      cur = "";
    }
    if (p.length > CHUNK) {
      // extrémně dlouhý odstavec – rozsekat po větách
      for (const piece of p.match(new RegExp(`[\\s\\S]{1,${CHUNK}}(?=\\s|$)`, "g")) ?? [p]) {
        if (cur) pages.push(cur);
        cur = piece.trim();
      }
      continue;
    }
    cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur) pages.push(cur);
  return pages.map((text, i) => ({ pageNo: i + 1, label: String(i + 1), text: cleanPdfText(text) }));
}

/** Vytáhne text z PDF, Wordu (.docx) nebo textového souboru – v prohlížeči. */
export async function extractFile(
  file: File,
  onProgress?: (done: number, total: number) => void,
): Promise<{ pages: ExtractedPage[]; title: string | null }> {
  const kind = fileKind(file);
  if (kind === "pdf") return extractPdf(file, onProgress);
  if (kind === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    const pages = chunkText(value);
    onProgress?.(pages.length, pages.length);
    return { pages, title: null };
  }
  if (kind === "pptx") return extractPptx(file, onProgress);
  if (kind === "text") {
    const pages = chunkText(await file.text());
    onProgress?.(pages.length, pages.length);
    return { pages, title: null };
  }
  if (kind === "image") throw new Error("Obrázky se čtou přes OCR.");
  throw new Error("Nepodporovaný typ souboru.");
}

const xmlText = (xml: string) =>
  [...xml.matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)]
    .map((p) => [...p[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(""))
    .map((line) =>
      line
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");

/** PowerPoint (.pptx): jeden slajd = jedna „strana“, včetně poznámek přednášejícího. */
async function extractPptx(file: File, onProgress?: (done: number, total: number) => void) {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slideNo = (name: string) => Number(name.match(/(\d+)\.xml$/)?.[1] ?? 0);
  let slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => slideNo(a) - slideNo(b));
  // skutečné pořadí slajdů je v presentation.xml (soubory můžou být očíslované jinak)
  try {
    const pres = await zip.file("ppt/presentation.xml")?.async("string");
    const presRels = await zip.file("ppt/_rels/presentation.xml.rels")?.async("string");
    if (pres && presRels) {
      const target = new Map([...presRels.matchAll(/<Relationship [^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g)].map((m) => [m[1], m[2]]));
      const ordered = [...pres.matchAll(/<p:sldId [^>]*?r:id="([^"]+)"/g)]
        .map((m) => target.get(m[1]))
        .filter((t): t is string => !!t)
        .map((t) => "ppt/" + t.replace(/^\/?ppt\//, ""));
      if (ordered.length && ordered.every((o) => slides.includes(o))) slides = ordered;
    }
  } catch {}
  const pages: ExtractedPage[] = [];
  for (const [i, name] of slides.entries()) {
    const n = slideNo(name);
    const body = xmlText(await zip.file(name)!.async("string"));
    // poznámky ke slajdu najdeme přes vazby slajdu
    let notes = "";
    const rels = await zip.file(`ppt/slides/_rels/slide${n}.xml.rels`)?.async("string");
    const notesTarget = rels?.match(/Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/)?.[1];
    if (notesTarget) {
      const raw = await zip.file(`ppt/notesSlides/${notesTarget}`)?.async("string");
      // vynechat číslo slajdu, které bývá v poznámkách jako samostatný odstavec
      if (raw) notes = xmlText(raw).split("\n").filter((l) => !/^\d+$/.test(l)).join("\n");
    }
    const text = [body, notes && `Poznámky:\n${notes}`].filter(Boolean).join("\n\n");
    pages.push({ pageNo: i + 1, label: String(i + 1), text: cleanPdfText(text) });
    onProgress?.(i + 1, slides.length);
  }
  let title: string | null = null;
  const core = await zip.file("docProps/core.xml")?.async("string");
  const t = core?.match(/<dc:title>([^<]+)<\/dc:title>/)?.[1]?.trim();
  if (t && t.length > 3) title = t;
  return { pages, title };
}
