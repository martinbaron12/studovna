import { and, asc, eq, isNotNull, lte, or, isNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";

import { getDb, schema } from "@/db";
import AppShell from "@/components/AppShell";
import { authEnabled } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { getCurrentSubject, getSubjects } from "@/lib/subject";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [subjects, subject, settings] = await Promise.all([getSubjects(), getCurrentSubject(), getSettings()]);
  if (!subject) redirect("/vitejte");
  const db = await getDb();

  const [topics, sections, [{ due }]] = await Promise.all([
    db
      .select({ id: schema.topics.id, title: schema.topics.title, sectionId: schema.topics.sectionId })
      .from(schema.topics)
      .where(eq(schema.topics.subjectId, subject.id))
      .orderBy(asc(schema.topics.sortOrder)),
    db
      .select({ id: schema.sections.id, number: schema.sections.number, title: schema.sections.title })
      .from(schema.sections)
      .where(eq(schema.sections.subjectId, subject.id))
      .orderBy(asc(schema.sections.sortOrder)),
    db
      .select({ due: sql<number>`count(*)`.mapWith(Number) })
      .from(schema.flashcards)
      .where(
        and(
          eq(schema.flashcards.subjectId, subject.id),
          eq(schema.flashcards.suspended, false),
          or(and(isNotNull(schema.flashcards.lastReviewedAt), lte(schema.flashcards.due, new Date())), isNull(schema.flashcards.lastReviewedAt)),
        ),
      ),
  ]);

  const secMap = new Map(sections.map((s) => [s.id, s]));
  const topicOptions = topics.map((t) => {
    const s = secMap.get(t.sectionId);
    return { id: t.id, title: t.title, section: s ? `${s.number}. ${s.title}` : "" };
  });
  // seřadit podle pořadí okruhů
  const order = new Map(sections.map((s, i) => [s.id, i]));
  topicOptions.sort((a, b) => {
    const ta = topics.find((t) => t.id === a.id)!;
    const tb = topics.find((t) => t.id === b.id)!;
    return (order.get(ta.sectionId) ?? 0) - (order.get(tb.sectionId) ?? 0);
  });

  return (
    <AppShell
      subjects={subjects.filter((s) => !s.archived).map((s) => ({ id: s.id, name: s.name, emoji: s.emoji, examDate: s.examDate }))}
      subject={{ id: subject.id, name: subject.name, emoji: subject.emoji, examDate: subject.examDate }}
      topics={topicOptions}
      dueCards={due}
      focusMin={settings.focusMin}
      breakMin={settings.breakMin}
      showLogout={authEnabled()}
    >
      {children}
    </AppShell>
  );
}
