import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";

import { getEmptyPages } from "@/app/actions/books";
import { getDb, schema } from "@/db";
import { allMarks } from "@/lib/text";
import ReaderClient from "./ReaderClient";

export async function generateMetadata({ params }: { params: Promise<{ bookId: string }> }) {
  const db = await getDb();
  const [b] = await db.select({ title: schema.books.title }).from(schema.books).where(eq(schema.books.id, Number((await params).bookId)));
  return { title: b?.title ?? "Kniha" };
}

export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ strana?: string; q?: string }>;
}) {
  const bookId = Number((await params).bookId);
  const sp = await searchParams;
  const db = await getDb();
  const [book] = await db.select().from(schema.books).where(eq(schema.books.id, bookId));
  if (!book) notFound();
  const pageNo = Math.max(1, Math.min(book.pageCount || 1, Number(sp.strana) || 1));
  const [page] = await db
    .select({ pageNo: schema.bookPages.pageNo, label: schema.bookPages.label, text: schema.bookPages.text })
    .from(schema.bookPages)
    .where(and(eq(schema.bookPages.bookId, bookId), eq(schema.bookPages.pageNo, pageNo)));
  const [file] = await db
    .select({ id: schema.bookFiles.id, name: schema.bookFiles.name, mime: schema.bookFiles.mime, size: schema.bookFiles.size, chunkCount: schema.bookFiles.chunkCount })
    .from(schema.bookFiles)
    .where(and(eq(schema.bookFiles.bookId, bookId), eq(schema.bookFiles.complete, true)));
  // strany bez textu počítat živě (i hlášky OCR „žádný text“ ze starších nahrání)
  const emptyPages = file?.mime === "application/pdf" ? (await getEmptyPages(bookId)).length : 0;
  const q = sp.q ?? "";
  return (
    <ReaderClient
      key={`${bookId}-${pageNo}`}
      book={{ id: book.id, title: book.title, author: book.author, kind: book.kind, pageCount: book.pageCount, emptyPages }}
      page={page ? { ...page, marks: q ? allMarks(page.text, q) : [] } : { pageNo, label: String(pageNo), text: "", marks: [] }}
      query={q}
      file={file ?? null}
    />
  );
}
