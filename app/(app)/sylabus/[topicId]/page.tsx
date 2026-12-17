import { and, asc, desc, eq, sql } from "drizzle-orm";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import BackLink from "@/components/BackLink";
import { getDb, schema } from "@/db";
import { fmtRelative } from "@/lib/dates";
import { searchLibrary } from "@/lib/search";
import TopicClient from "./TopicClient";

export async function generateMetadata({ params }: { params: Promise<{ topicId: string }> }) {
  const db = await getDb();
  const [t] = await db.select({ title: schema.topics.title }).from(schema.topics).where(eq(schema.topics.id, Number((await params).topicId)));
  return { title: t?.title ?? "Téma" };
}

export default async function TopicPage({ params }: { params: Promise<{ topicId: string }> }) {
  const id = Number((await params).topicId);
  if (!Number.isInteger(id)) notFound();
  const db = await getDb();
  const [topic] = await db.select().from(schema.topics).where(eq(schema.topics.id, id));
  if (!topic) notFound();

  const [[section], sections, allTopics, refs, cards, qStats, chats, books] = await Promise.all([
    db.select().from(schema.sections).where(eq(schema.sections.id, topic.sectionId)),
    db.select().from(schema.sections).where(eq(schema.sections.subjectId, topic.subjectId)).orderBy(asc(schema.sections.sortOrder)),
    db
      .select({ id: schema.topics.id, title: schema.topics.title, sectionId: schema.topics.sectionId, sortOrder: schema.topics.sortOrder })
      .from(schema.topics)
      .where(eq(schema.topics.subjectId, topic.subjectId))
      .orderBy(asc(schema.topics.sortOrder), asc(schema.topics.id)),
    db
      .select({
        id: schema.topicRefs.id,
        bookId: schema.topicRefs.bookId,
        pageFrom: schema.topicRefs.pageFrom,
        pageTo: schema.topicRefs.pageTo,
        note: schema.topicRefs.note,
        bookTitle: schema.books.title,
      })
      .from(schema.topicRefs)
      .innerJoin(schema.books, eq(schema.books.id, schema.topicRefs.bookId))
      .where(eq(schema.topicRefs.topicId, id))
      .orderBy(asc(schema.topicRefs.id)),
    db
      .select({
        id: schema.flashcards.id,
        front: schema.flashcards.front,
        back: schema.flashcards.back,
        source: schema.flashcards.source,
        reps: schema.flashcards.reps,
        intervalDays: schema.flashcards.intervalDays,
        suspended: schema.flashcards.suspended,
        citation: schema.flashcards.citation,
      })
      .from(schema.flashcards)
      .where(eq(schema.flashcards.topicId, id))
      .orderBy(asc(schema.flashcards.id)),
    db.execute<{ questions: number; answered: number; correct: number }>(sql`
      select count(distinct q.id)::int as questions, count(a.id)::int as answered,
             coalesce(sum(case when a.is_correct then 1 else 0 end),0)::int as correct
      from questions q left join quiz_answers a on a.question_id = q.id where q.topic_id = ${id}`),
    db
      .select({ id: schema.chats.id, title: schema.chats.title, updatedAt: schema.chats.updatedAt })
      .from(schema.chats)
      .where(eq(schema.chats.topicId, id))
      .orderBy(desc(schema.chats.updatedAt))
      .limit(5),
    db
      .select({ id: schema.books.id, title: schema.books.title, pageCount: schema.books.pageCount })
      .from(schema.books)
      .where(and(eq(schema.books.status, "ready")))
      .orderBy(asc(schema.books.title)),
  ]);

  const passages = books.length
    ? await searchLibrary(`${topic.title} ${topic.description}`, { subjectId: topic.subjectId, limit: 6, windowSize: 520 })
    : [];

  const secOrder = new Map(sections.map((s, i) => [s.id, i]));
  const ordered = [...allTopics].sort((a, b) => secOrder.get(a.sectionId)! - secOrder.get(b.sectionId)! || a.sortOrder - b.sortOrder);
  const idx = ordered.findIndex((t) => t.id === id);
  const prev = ordered[idx - 1];
  const next = ordered[idx + 1];
  const q = qStats.rows[0];

  return (
    <div>
      <nav className="flex items-center gap-2 text-[13px] text-ink-3 mb-3">
        <BackLink href={`/sylabus#okruh-${section?.id}`} label="Sylabus" />
        <span>/</span>
        <Link href={`/sylabus#okruh-${section?.id}`} className="hover:text-brand-600 truncate">
          {section ? `${section.number}. ${section.title}` : ""}
        </Link>
        <span className="ml-auto flex items-center gap-1 shrink-0">
          {prev && (
            <Link href={`/sylabus/${prev.id}`} className="w-8 h-8 grid place-items-center rounded-lg hover:bg-surface-2" title={`Předchozí: ${prev.title}`}>
              <ChevronLeft className="w-4 h-4" />
            </Link>
          )}
          <span className="tabular-nums">
            {idx + 1}/{ordered.length}
          </span>
          {next && (
            <Link href={`/sylabus/${next.id}`} className="w-8 h-8 grid place-items-center rounded-lg hover:bg-surface-2" title={`Další: ${next.title}`}>
              <ChevronRight className="w-4 h-4" />
            </Link>
          )}
        </span>
      </nav>

      <TopicClient
        key={topic.id}
        topic={{
          id: topic.id,
          subjectId: topic.subjectId,
          title: topic.title,
          description: topic.description,
          status: topic.status,
          confidence: topic.confidence,
          starred: topic.starred,
          notes: topic.notes,
          notesUpdatedAt: topic.notesUpdatedAt?.toISOString() ?? null,
          reviewDue: topic.reviewDue?.toISOString() ?? null,
          lastStudied: topic.lastStudiedAt ? fmtRelative(topic.lastStudiedAt) : null,
        }}
        refs={refs}
        cards={cards}
        quiz={{ questions: Number(q?.questions ?? 0), answered: Number(q?.answered ?? 0), correct: Number(q?.correct ?? 0) }}
        passages={passages}
        chats={chats.map((c) => ({ id: c.id, title: c.title, when: fmtRelative(c.updatedAt) }))}
        books={books}
        next={next ? { id: next.id, title: next.title } : null}
      />
    </div>
  );
}
