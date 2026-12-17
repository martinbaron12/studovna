import "server-only";

import { eq } from "drizzle-orm";

import { getDb, schema } from "@/db";
import type { Citation } from "@/db/schema";
import { searchLibrary, type LibraryHit } from "./search";
import { truncate } from "./text";

/** Podklady k tématu pro AI: popis, poznámky a nejrelevantnější úryvky z knihovny. */
export async function gatherTopicContext(topicId: number, passages = 6) {
  const db = await getDb();
  const [topic] = await db.select().from(schema.topics).where(eq(schema.topics.id, topicId));
  if (!topic) throw new Error("Téma neexistuje.");
  const [section] = await db.select().from(schema.sections).where(eq(schema.sections.id, topic.sectionId));
  const [subject] = await db.select().from(schema.subjects).where(eq(schema.subjects.id, topic.subjectId));

  // Hledáme podle názvu tématu + popisu; připnuté strany (topic_refs) mají přednost.
  const query = `${topic.title} ${topic.description}`.slice(0, 300);
  let hits: LibraryHit[] = await searchLibrary(query, { subjectId: topic.subjectId, limit: passages, windowSize: 1800 });
  const refs = await db.select().from(schema.topicRefs).where(eq(schema.topicRefs.topicId, topicId));
  if (refs.length) {
    const { readPages } = await import("./search");
    const pinned: LibraryHit[] = [];
    for (const r of refs.slice(0, 3)) {
      const res = await readPages(r.bookId, r.pageFrom, Math.min(r.pageTo, r.pageFrom + 2));
      for (const p of res?.pages ?? []) {
        pinned.push({
          pageId: 0,
          bookId: r.bookId,
          bookTitle: res!.book.title,
          bookKind: res!.book.kind,
          pageNo: p.pageNo,
          label: p.label || String(p.pageNo),
          excerpt: truncate(p.text, 3000),
          marks: [],
          coverage: 99,
          rank: 99,
        });
      }
    }
    hits = [...pinned, ...hits.filter((h) => !pinned.some((p) => p.bookId === h.bookId && p.pageNo === h.pageNo))].slice(
      0,
      passages + pinned.length,
    );
  }

  const sourcesText = hits.length
    ? hits.map((h, i) => `<zdroj cislo="${i + 1}" kniha="${h.bookTitle}" strana="${h.label}">\n${h.excerpt}\n</zdroj>`).join("\n\n")
    : "(V knihovně k tomuto tématu nic není.)";

  const header = `Předmět: ${subject?.name ?? ""}
Okruh: ${section ? `${section.number}. ${section.title}` : ""}
Téma: ${topic.title}${topic.description ? `\nPopis ze sylabu: ${topic.description}` : ""}${
    topic.notes.trim() ? `\n\nPoznámky studentky:\n${truncate(topic.notes, 5000)}` : ""
  }`;

  const citationFor = (sourceIndex: number | null | undefined): Citation | null => {
    if (!sourceIndex || sourceIndex < 1 || sourceIndex > hits.length) return null;
    const h = hits[sourceIndex - 1];
    return { bookId: h.bookId, page: h.pageNo, label: h.label, title: h.bookTitle };
  };

  /** Jsou k tématu vůbec nějaké podklady (úryvky z knihovny nebo vlastní poznámky)? */
  const hasMaterial = hits.length > 0 || topic.notes.trim().length > 40;

  return { topic, section, subject, hits, header, sourcesText, citationFor, hasMaterial };
}
