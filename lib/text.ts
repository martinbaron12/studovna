/**
 * Normalizace pro vyhledávání: malá písmena a bez diakritiky, ZNAK PO ZNAKU –
 * výsledek má vždy stejnou délku jako vstup, takže pozice nálezu
 * v normalizovaném textu sedí i na původní text (zvýraznění, úryvky).
 */
export function normalizeForSearch(input: string): string {
  let out = "";
  for (const ch of input) {
    const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    // Pro znaky mimo BMP (emoji) je ch.length 2 – zachováme délku v UTF-16.
    if (base.length === ch.length) out += base;
    else out += ch.length === 2 ? "  " : base.length ? base[0] : " ";
  }
  return out;
}

/** Úklid textu vytaženého z PDF: rozdělená slova na konci řádku, mezery, prázdné řádky. */
export function cleanPdfText(raw: string): string {
  return raw
    .replace(/\u00ad/g, "") // měkké rozdělovníky
    .replace(/([a-zá-žA-ZÁ-Ž])-\n([a-zá-ž])/g, "$1$2") // slo-\nvo → slovo
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const STOPWORDS = new Set(
  (
    "a i k o s u v z ve ze na se si je jsou byl byla bylo by to ten ta tu ty ti tak jak co kdo kde kdy ktery ktera ktere " +
    "pro pri po pod nad od do za ze ale nebo ani jen take tez jiz uz jeho jeji jejich mu mi me nas vas jako aby protoze " +
    "jestli zda podle mezi bez pred skrz pres timto tento tato toto tyto vsak muze musi lze neni nema ma mam mit " +
    "the of and or in to"
  ).split(" "),
);

/**
 * Hrubý „stemming“ pro češtinu: slova zkrátíme na kmen a hledáme prefixem
 * (smlouva/smlouvy/smlouvou → smlou:*).
 */
export function stemPrefix(word: string): string {
  if (/^\d+$/.test(word)) return word;
  const n = word.length;
  if (n <= 4) return word;
  if (n <= 6) return word.slice(0, n - 1);
  return word.slice(0, Math.max(5, n - 2));
}

export function queryTerms(query: string): string[] {
  const words = normalizeForSearch(query)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && (w.length > 1 || /\d/.test(w)) && !STOPWORDS.has(w));
  return [...new Set(words.map(stemPrefix))].slice(0, 12);
}

/** tsquery: OR mezi termy (ranking pak upřednostní strany, kde je jich víc). */
export function toTsQuery(terms: string[], mode: "or" | "and" = "or"): string | null {
  if (!terms.length) return null;
  return terms.map((t) => `${t}:*`).join(mode === "or" ? " | " : " & ");
}

/**
 * Najde nejlepší okno textu (podle počtu různých zasažených termů) a vrátí úryvek
 * z původního textu i pozice zvýraznění.
 */
export function bestWindow(
  text: string,
  searchText: string,
  terms: string[],
  windowSize = 1400,
): { start: number; end: number; hits: { start: number; end: number }[]; score: number } {
  const hits: { start: number; end: number; term: number }[] = [];
  terms.forEach((term, ti) => {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(term)}[a-z0-9]*`, "g");
    for (const m of searchText.matchAll(re)) {
      hits.push({ start: m.index, end: m.index + m[0].length, term: ti });
      if (hits.length > 400) break;
    }
  });
  hits.sort((a, b) => a.start - b.start);

  if (!hits.length || text.length <= windowSize) {
    const end = Math.min(text.length, windowSize);
    return {
      start: 0,
      end,
      hits: hits.filter((h) => h.end <= end),
      score: new Set(hits.map((h) => h.term)).size,
    };
  }

  let best = { start: 0, score: -1, count: 0 };
  for (let i = 0; i < hits.length; i++) {
    const from = hits[i].start;
    const termsIn = new Set<number>();
    let count = 0;
    for (let j = i; j < hits.length && hits[j].end <= from + windowSize; j++) {
      termsIn.add(hits[j].term);
      count++;
    }
    const score = termsIn.size * 100 + count;
    if (score > best.score) best = { start: from, score, count };
  }

  // Okno vycentrujeme kolem nálezů a zarovnáme na hranice slov/vět.
  let start = Math.max(0, best.start - Math.floor(windowSize / 4));
  let end = Math.min(text.length, start + windowSize);
  start = Math.max(0, end - windowSize);
  start = snapBack(text, start);
  end = snapForward(text, end);
  return {
    start,
    end,
    hits: hits.filter((h) => h.start >= start && h.end <= end),
    score: Math.floor(best.score / 100),
  };
}

function snapBack(text: string, i: number) {
  if (i === 0) return 0;
  const slice = text.slice(Math.max(0, i - 160), i);
  const m = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(". "));
  return m >= 0 ? i - slice.length + m + 1 : i;
}

function snapForward(text: string, i: number) {
  if (i >= text.length) return text.length;
  const slice = text.slice(i, i + 160);
  const m = slice.search(/[.\n]/);
  return m >= 0 ? i + m + 1 : i;
}

export function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
}

export function plural(n: number, one: string, few: string, many: string) {
  const abs = Math.abs(n);
  if (abs === 1) return one;
  if (abs >= 2 && abs <= 4) return few;
  return many;
}

/** Všechny výskyty termů v textu (pro zvýraznění celé strany). */
export function allMarks(text: string, query: string): [number, number][] {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const st = normalizeForSearch(text);
  const marks: [number, number][] = [];
  for (const term of terms) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(term)}[a-z0-9]*`, "g");
    for (const m of st.matchAll(re)) marks.push([m.index, m.index + m[0].length]);
  }
  return marks.sort((a, b) => a[0] - b[0]);
}
