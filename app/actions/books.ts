"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getDb, schema } from "@/db";
import { BOOK_KINDS, type BookKind } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { FILE_CHUNK } from "@/lib/file-chunks";
import { NO_TEXT_PATTERN } from "@/lib/ocr-empty";
import { searchLibrary, searchNotes } from "@/lib/search";
import { normalizeForSearch } from "@/lib/text";

const BookMeta = z.object({
  title: z.string().trim().min(1).max(300),
  author: z.string().trim().max(300).default(""),
  kind: z.enum(BOOK_KINDS),
  subjectId: z.number().int().positive().nullable(),
  fileName: z.string().max(300).default(""),
  syllabusItem: z.string().max(500).nullable().default(null),
  pageCount: z.number().int().min(0).max(20000),
});

export async function createBook(meta: z.input<typeof BookMeta>) {
  await requireAuth();
  const m = BookMeta.parse(meta);
  const db = await getDb();
  const [b] = await db.insert(schema.books).values({ ...m, status: "uploading" }).returning({ id: schema.books.id });
  return b.id;
}

const Pages = z
  .array(
    z.object({
      pageNo: z.number().int().positive(),
      label: z.string().max(40).default(""),
      text: z.string().max(60_000),
    }),
  )
  .max(200);

/** Dávka stran (texty se z PDF tahají v prohlížeči). */
export async function addBookPages(bookId: number, pages: z.input<typeof Pages>) {
  await requireAuth();
  const list = Pages.parse(pages);
  if (!list.length) return;
  const db = await getDb();
  await db
    .insert(schema.bookPages)
    .values(
      list.map((p) => ({
        bookId,
        pageNo: p.pageNo,
        label: p.label,
        text: p.text,
        searchText: normalizeForSearch(p.text),
      })),
    )
    .onConflictDoUpdate({
      target: [schema.bookPages.bookId, schema.bookPages.pageNo],
      set: { text: sql`excluded.text`, searchText: sql`excluded.search_text`, label: sql`excluded.label` },
    });
  const empty = list.filter((p) => p.text.trim().length < 20).length;
  const chars = list.reduce((a, p) => a + p.text.length, 0);
  await db
    .update(schema.books)
    .set({
      pagesIndexed: sql`${schema.books.pagesIndexed} + ${list.length}`,
      emptyPages: sql`${schema.books.emptyPages} + ${empty}`,
      charCount: sql`${schema.books.charCount} + ${chars}`,
    })
    .where(eq(schema.books.id, bookId));
}

export async function finishBook(bookId: number) {
  await requireAuth();
  const db = await getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.bookPages)
    .where(eq(schema.bookPages.bookId, bookId));
  // počty přepočítat z uložených stran (po opakovaném OCR by přičítání nesedělo)
  const [stats] = await db
    .select({
      empty: sql<number>`count(*) filter (where ${noText()})`.mapWith(Number),
      chars: sql<number>`coalesce(sum(length(${schema.bookPages.text})), 0)`.mapWith(Number),
    })
    .from(schema.bookPages)
    .where(eq(schema.bookPages.bookId, bookId));
  await db
    .update(schema.books)
    .set({ status: "ready", pagesIndexed: n, emptyPages: stats.empty, charCount: stats.chars })
    .where(eq(schema.books.id, bookId));
  revalidatePath("/", "layout");
}

/** Strana bez použitelného textu: (skoro) prázdná, nebo jen hláška OCR „žádný text“. */
const noText = () =>
  sql`(length(regexp_replace(${schema.bookPages.text}, '\\s', '', 'g')) < 30 or (length(${schema.bookPages.text}) < 200 and ${schema.bookPages.text} ~* ${NO_TEXT_PATTERN}))`;

/** Strany bez textu (sken) – pro dodatečné OCR. */
export async function getEmptyPages(bookId: number) {
  await requireAuth();
  const db = await getDb();
  const rows = await db
    .select({ pageNo: schema.bookPages.pageNo, label: schema.bookPages.label })
    .from(schema.bookPages)
    .where(and(eq(schema.bookPages.bookId, bookId), noText()))
    .orderBy(schema.bookPages.pageNo);
  return rows;
}

/** Největší originál, který uložíme (místo v databázi je omezené). */
const MAX_FILE = 80 * 1024 * 1024;

/** Založí záznam pro originální soubor; data se pak posílají po částech na /api/files/[id]/[idx]. */
export async function startBookFile(bookId: number, f: { name: string; mime: string; size: number }) {
  await requireAuth();
  if (!(f.size > 0) || f.size > MAX_FILE) throw new Error(`Originál je moc velký (max ${MAX_FILE / 1024 / 1024} MB).`);
  const db = await getDb();
  await db.delete(schema.bookFiles).where(eq(schema.bookFiles.bookId, bookId));
  const [row] = await db
    .insert(schema.bookFiles)
    .values({
      bookId,
      name: f.name.slice(0, 300),
      mime: f.mime.slice(0, 120) || "application/octet-stream",
      size: Math.round(f.size),
      chunkCount: Math.ceil(f.size / FILE_CHUNK),
    })
    .returning({ id: schema.bookFiles.id });
  return row.id;
}

export async function finishBookFile(fileId: number, ocrPages: number) {
  await requireAuth();
  const db = await getDb();
  const [file] = await db.select().from(schema.bookFiles).where(eq(schema.bookFiles.id, fileId));
  if (!file) throw new Error("Soubor nenalezen.");
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.bookFileChunks)
    .where(eq(schema.bookFileChunks.fileId, fileId));
  if (n !== file.chunkCount) throw new Error("Originál se nenahrál celý.");
  await db
    .update(schema.bookFiles)
    .set({ complete: true, ocrPages: Math.max(0, Math.round(ocrPages)) })
    .where(eq(schema.bookFiles.id, fileId));
}

export async function updateBook(
  bookId: number,
  data: { title?: string; author?: string; kind?: BookKind; subjectId?: number | null; syllabusItem?: string | null },
) {
  await requireAuth();
  const db = await getDb();
  await db
    .update(schema.books)
    .set({
      ...(data.title?.trim() ? { title: data.title.trim() } : {}),
      ...(data.author !== undefined ? { author: data.author.trim() } : {}),
      ...(data.kind && BOOK_KINDS.includes(data.kind) ? { kind: data.kind } : {}),
      ...(data.subjectId !== undefined ? { subjectId: data.subjectId } : {}),
      ...(data.syllabusItem !== undefined ? { syllabusItem: data.syllabusItem?.slice(0, 500) || null } : {}),
    })
    .where(eq(schema.books.id, bookId));
  revalidatePath("/", "layout");
}

export async function deleteBook(bookId: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.books).where(eq(schema.books.id, bookId));
  revalidatePath("/", "layout");
}

export async function searchEverything(query: string, opts: { subjectId?: number | null; bookId?: number | null } = {}) {
  await requireAuth();
  const q = query.trim();
  if (q.length < 2) return { hits: [], notes: [] };
  const [hits, notes] = await Promise.all([
    searchLibrary(q, { subjectId: opts.subjectId, bookId: opts.bookId, limit: 30, windowSize: 600 }),
    opts.bookId ? Promise.resolve([]) : searchNotes(q, opts.subjectId, 6),
  ]);
  return { hits, notes };
}

export async function getBookPage(bookId: number, pageNo: number) {
  await requireAuth();
  const db = await getDb();
  const [p] = await db
    .select({ pageNo: schema.bookPages.pageNo, label: schema.bookPages.label, text: schema.bookPages.text })
    .from(schema.bookPages)
    .where(and(eq(schema.bookPages.bookId, bookId), eq(schema.bookPages.pageNo, pageNo)));
  return p ?? null;
}
