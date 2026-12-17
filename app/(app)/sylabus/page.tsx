import { PageHeader } from "@/components/ui";
import { getSyllabus, getTopicMetrics } from "@/lib/stats";
import { getCurrentSubject } from "@/lib/subject";
import SyllabusClient from "./SyllabusClient";

export const metadata = { title: "Sylabus" };

export default async function SylabusPage() {
  const subject = (await getCurrentSubject())!;
  const [{ sections, topics }, metrics] = await Promise.all([getSyllabus(subject.id), getTopicMetrics(subject.id)]);
  return (
    <>
      <PageHeader title="Sylabus" subtitle={`${subject.emoji} ${subject.name} · ${topics.length} témat v ${sections.length} okruzích`} />
      <SyllabusClient
        subjectId={subject.id}
        sections={sections.map((s) => ({ id: s.id, number: s.number, title: s.title }))}
        topics={topics.map((t) => ({
          id: t.id,
          title: t.title,
          description: t.description,
          sectionId: t.sectionId,
          status: t.status,
          confidence: t.confidence,
          starred: t.starred,
          notesLength: t.notesLength,
          reviewDue: t.reviewDue?.toISOString() ?? null,
          lastStudiedAt: t.lastStudiedAt?.toISOString() ?? null,
          ...(metrics.get(t.id) ?? { cards: 0, dueCards: 0, questions: 0, answered: 0, correct: 0 }),
        }))}
      />
    </>
  );
}
