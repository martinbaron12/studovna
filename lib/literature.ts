import type { BookKind, LiteratureItem } from "@/db/schema";
import { normalizeForSearch } from "./text";

/** Obecná slova, která o konkrétním titulu nic neříkají. */
const GENERIC = new Set(["zakon", "zakona", "zakonik", "zakoniku", "zakonnik", "pravo", "prava", "pravni", "kniha", "skripta", "verze", "zneni", "uplne", "aktualni", "final"]);

/** Běžné zkratky předpisů → číslo zákona. */
const ABBR: Record<string, string> = {
  zok: "90/2012",
  oz: "89/2012",
  noz: "89/2012",
  iz: "182/2006",
  insz: "182/2006",
  zp: "262/2006",
  zpkt: "256/2004",
  az: "121/2000",
  autz: "121/2000",
  zoz: "441/2003",
  zvr: "304/2013",
  zki: "189/2004",
  zdluh: "190/2004",
  zsas: "191/1950",
  zss: "191/1950",
};

const words = (s: string) =>
  normalizeForSearch(s)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !GENERIC.has(w) && !/^\d+$/.test(w));

/** Shoda slov podle začátku (5 znaků) – pokryje skloňování i češtinu × slovenštinu. */
const same = (a: string, b: string) => a.slice(0, 5) === b.slice(0, 5);

/**
 * Odhad, ke které položce literatury ze sylabu soubor patří – podle čísla
 * zákona („90/2012“, „90_2012“), zkratky („ZOK“, „OZ“) nebo shody slov v názvu.
 * Jen návrh: uživatelka ho při nahrávání potvrdí nebo změní.
 */
export function suggestSyllabusItem(name: string, literature: LiteratureItem[]): string | null {
  const n = normalizeForSearch(name);
  for (const l of literature) {
    const m = l.title.match(/^(\d+)\/(\d{4})/);
    if (m && new RegExp(`(^|[^0-9])${m[1]}[/_\\- .]+(sb[ .]*)?${m[2]}([^0-9]|$)`).test(n)) return l.title;
  }
  for (const tok of n.split(/[^a-z0-9]+/)) {
    const no = ABBR[tok];
    const hit = no && literature.find((l) => l.title.startsWith(no + " "));
    if (hit) return hit.title;
  }
  const fw = words(name);
  if (!fw.length) return null;
  let best: { title: string; score: number; cover: number } | null = null;
  for (const l of literature) {
    const iw = words(l.title.replace(/^\d+\/\d{4}\s*Sb\.,?\s*/, ""));
    if (!iw.length) continue;
    const matched = fw.filter((w) => iw.some((x) => same(w, x))).length;
    const score = matched / fw.length;
    const cover = iw.filter((x) => fw.some((w) => same(w, x))).length / iw.length;
    if (matched && score >= 0.5 && (!best || score > best.score || (score === best.score && cover > best.cover))) best = { title: l.title, score, cover };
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
