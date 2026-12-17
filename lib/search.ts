import "server-only";

import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";

import { getDb, schema } from "@/db";
import { bestWindow, normalizeForSearch, queryTerms, toTsQuery } from "./text";

export type LibraryHit = {
  pageId: number;
  bookId: number;
  bookTitle: string;
  bookKind: string;
  pageNo: number;
  label: string;
  excerpt: string;
  /** Pozice zvýraznění v `excerpt`. */
  marks: [number, number][];
  coverage: number;
  rank: number;
};

export async function searchLibrary(
  query: string,
  opts: { subjectId?: number | null; bookId?: number | null; bookIds?: number[] | null; limit?: number; windowSize?: number } = {},
): Promise<LibraryHit[]> {
  const terms = queryTerms(query);
  const tsq = toTsQuery(terms);
  if (!tsq) return [];
  const db = await getDb();
  const limit = opts.limit ?? 8;

  const conditions = [sql`${schema.bookPages.tsv} @@ to_tsquery('simple', ${tsq})`];
  if (opts.bookId) conditions.push(eq(schema.bookPages.bookId, opts.bookId));
  else if (opts.bookIds?.length) conditions.push(inArray(schema.bookPages.bookId, opts.bookIds));
  else if (opts.subjectId)
    conditions.push(sql`(${schema.books.subjectId} = ${opts.subjectId} OR ${schema.books.subjectId} IS NULL)`);

  const rows = await db
    .select({
      pageId: schema.bookPages.id,
      bookId: schema.bookPages.bookId,
      bookTitle: schema.books.title,
      bookKind: schema.books.kind,
      pageNo: schema.bookPages.pageNo,
      label: schema.bookPages.label,
      text: schema.bookPages.text,
      searchText: schema.bookPages.searchText,
      rank: sql<number>`ts_rank_cd(${schema.bookPages.tsv}, to_tsquery('simple', ${tsq}))`.mapWith(Number),
    })
    .from(schema.bookPages)
    .innerJoin(schema.books, eq(schema.books.id, schema.bookPages.bookId))
    .where(and(...conditions))
    .orderBy(sql`ts_rank_cd(${schema.bookPages.tsv}, to_tsquery('simple', ${tsq})) desc`)
    .limit(Math.max(limit * 4, 24));

  const hits = rows.map((r) => {
    const w = bestWindow(r.text, r.searchText, terms, opts.windowSize ?? 1400);
    return {
      pageId: r.pageId,
      bookId: r.bookId,
      bookTitle: r.bookTitle,
      bookKind: r.bookKind,
      pageNo: r.pageNo,
      label: r.label || String(r.pageNo),
      excerpt: r.text.slice(w.start, w.end),
      marks: w.hits.map((h) => [h.start - w.start, h.end - w.start] as [number, number]),
      coverage: w.score,
      rank: r.rank,
    };
  });

  hits.sort((a, b) => b.coverage - a.coverage || b.rank - a.rank);
  return dedupeAdjacent(hits).slice(0, limit);
}

/** Ze sousedních stran téže knihy necháme jen tu lepší, ať výsledky nejsou jednotvárné. */
function dedupeAdjacent(hits: LibraryHit[]) {
  const kept: LibraryHit[] = [];
  for (const h of hits) {
    const near = kept.filter((k) => k.bookId === h.bookId && Math.abs(k.pageNo - h.pageNo) <= 1).length;
    if (near < 2) kept.push(h);
  }
  return kept;
}

export type NotesHit = { topicId: number; topicTitle: string; excerpt: string; marks: [number, number][]; coverage: number };

export async function searchNotes(query: string, subjectId?: number | null, limit = 4): Promise<NotesHit[]> {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const db = await getDb();
  const rows = await db
    .select({ id: schema.topics.id, title: schema.topics.title, notes: schema.topics.notes })
    .from(schema.topics)
    .where(and(ne(schema.topics.notes, ""), subjectId ? eq(schema.topics.subjectId, subjectId) : isNotNull(schema.topics.id)));

  return rows
    .map((r) => {
      const full = `${r.title}\n${r.notes}`;
      const w = bestWindow(full, normalizeForSearch(full), terms, 1000);
      return {
        topicId: r.id,
        topicTitle: r.title,
        excerpt: full.slice(w.start, w.end),
        marks: w.hits.map((h) => [h.start - w.start, h.end - w.start] as [number, number]),
        coverage: w.score,
      };
    })
    .filter((h) => h.coverage > 0)
    .sort((a, b) => b.coverage - a.coverage)
    .slice(0, limit);
}

export async function readPages(bookId: number, from: number, to: number) {
  const db = await getDb();
  const lo = Math.min(from, to);
  const hi = Math.min(Math.max(from, to), lo + 4);
  const [book] = await db.select().from(schema.books).where(eq(schema.books.id, bookId));
  if (!book) return null;
  const pages = await db
    .select({ pageNo: schema.bookPages.pageNo, label: schema.bookPages.label, text: schema.bookPages.text })
    .from(schema.bookPages)
    .where(and(eq(schema.bookPages.bookId, bookId), sql`${schema.bookPages.pageNo} between ${lo} and ${hi}`))
    .orderBy(schema.bookPages.pageNo);
  return { book, pages };
}
