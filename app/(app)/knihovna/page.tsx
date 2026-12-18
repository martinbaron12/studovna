import { desc, eq } from "drizzle-orm";

import { getDb, schema } from "@/db";
import { PageHeader } from "@/components/ui";
import { nowMs } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import { getCurrentSubject, getSubjects } from "@/lib/subject";
import LibraryClient from "./LibraryClient";

export const metadata = { title: "Knihovna" };

export default async function KnihovnaPage() {
  const subject = (await getCurrentSubject())!;
  const subjects = await getSubjects();
  const db = await getDb();
  const books = await db.select().from(schema.books).orderBy(desc(schema.books.createdAt));
  // nedokončená nahrávání starší než hodina jsou nejspíš přerušená
  const stale = books.filter((b) => b.status === "uploading" && nowMs() - b.createdAt.getTime() > 3600_000);
  for (const b of stale) await db.update(schema.books).set({ status: "ready" }).where(eq(schema.books.id, b.id));

  return (
    <>
      <PageHeader
        title="Knihovna"
        subtitle="Učebnice, zákony, skripta, prezentace a podpůrné materiály. Text se zaindexuje, takže v nich můžeš hledat – a AI lektor odpovídá výhradně z nich, s odkazem na stranu."
      />
      <LibraryClient
        subjectId={subject.id}
        subjects={subjects.map((s) => ({ id: s.id, name: s.name, emoji: s.emoji }))}
        literature={subject.literature}
        ocrModel={(await getSettings()).ocrModel}
        books={books.map((b) => ({
          id: b.id,
          title: b.title,
          author: b.author,
          kind: b.kind,
          subjectId: b.subjectId,
          syllabusItem: b.syllabusItem,
          pageCount: b.pageCount,
          pagesIndexed: b.pagesIndexed,
          emptyPages: b.emptyPages,
          charCount: b.charCount,
          status: stale.some((s) => s.id === b.id) ? "ready" : b.status,
          createdAt: b.createdAt.toISOString(),
        }))}
      />
    </>
  );
}
