import type { BookKind, LiteratureItem } from "@/db/schema";
import { normalizeForSearch } from "./text";

const words = (s: string) =>
  normalizeForSearch(s)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3);

/**
 * Odhad, ke které položce literatury ze sylabu soubor patří – podle čísla
 * zákona („90/2012“, „90_2012“, „90-2012“) nebo shody slov v názvu.
 * Jen návrh: uživatelka ho při nahrávání potvrdí nebo změní.
 */
export function suggestSyllabusItem(name: string, literature: LiteratureItem[]): string | null {
  const n = normalizeForSearch(name);
  for (const l of literature) {
    const m = l.title.match(/^(\d+)\/(\d{4})/);
    if (m && new RegExp(`(^|[^0-9])${m[1]}[/_\\- .]+(sb[ .]*)?${m[2]}([^0-9]|$)`).test(n)) return l.title;
  }
  const have = new Set(words(name));
  let best: { title: string; score: number } | null = null;
  for (const l of literature) {
    const w = words(l.title.replace(/^\d+\/\d{4}\s*Sb\.,?\s*/, ""));
    if (!w.length) continue;
    const score = w.filter((x) => have.has(x)).length / w.length;
    if (score >= 0.5 && (!best || score > best.score)) best = { title: l.title, score };
  }
  return best?.title ?? null;
}

/** Typ materiálu odpovídající položce sylabu. */
export function kindForItem(item: LiteratureItem | undefined): BookKind | null {
  if (!item) return null;
  return item.kind === "zákon" ? "law" : item.kind === "jiná" ? null : "book";
}

/** Krátký popisek položky pro AI a UI, např. „zákon – podrobná znalost“. */
export function itemLabel(item: LiteratureItem) {
  const kind = item.kind === "zákon" ? "zákon" : `${item.kind} literatura`;
  return item.note ? `${kind} – ${item.note}` : kind;
}
