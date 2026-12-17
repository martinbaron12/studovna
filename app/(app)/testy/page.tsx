import { desc, eq, sql } from "drizzle-orm";

import { getDb, schema } from "@/db";
import { PageHeader } from "@/components/ui";
import { getSyllabus } from "@/lib/stats";
import { getCurrentSubject } from "@/lib/subject";
import QuizHome from "./QuizHome";

export const metadata = { title: "Testy" };

export default async function TestyPage({ searchParams }: { searchParams: Promise<{ tema?: string }> }) {
  const sp = await searchParams;
  const subject = (await getCurrentSubject())!;
  const db = await getDb();
  const [{ sections, topics }, attempts, qCounts, wrongRes] = await Promise.all([
    getSyllabus(subject.id),
    db.select().from(schema.quizAttempts).where(eq(schema.quizAttempts.subjectId, subject.id)).orderBy(desc(schema.quizAttempts.startedAt)).limit(30),
    db.execute<{ topic_id: number | null; n: number; answered: number; correct: number }>(sql`
      select q.topic_id, count(distinct q.id)::int as n, count(a.id)::int as answered,
             coalesce(sum(case when a.is_correct then 1 else 0 end),0)::int as correct
      from questions q left join quiz_answers a on a.question_id = q.id
      where q.subject_id = ${subject.id} and not q.flagged group by q.topic_id`),
    db.execute<{ n: number }>(sql`
      select count(*)::int as n from (
        select distinct on (a.question_id) a.is_correct from quiz_answers a
        join questions q on q.id = a.question_id
        where q.subject_id = ${subject.id} and not q.flagged
        order by a.question_id, a.answered_at desc) x where not is_correct`),
  ]);

  const byTopic = new Map(qCounts.rows.map((r) => [r.topic_id === null ? 0 : Number(r.topic_id), { n: Number(r.n), answered: Number(r.answered), correct: Number(r.correct) }]));
  const total = [...byTopic.values()].reduce((a, b) => a + b.n, 0);

  return (
    <>
      <PageHeader title="Testy" subtitle="Otázky a–e s jednou správnou odpovědí – přesně jako u zkoušky." />
      <QuizHome
        subjectId={subject.id}
        initialTopic={sp.tema ? Number(sp.tema) : null}
        examInfo={subject.examInfo}
        totalQuestions={total}
        wrongCount={Number(wrongRes.rows[0]?.n ?? 0)}
        sections={sections.map((s) => {
          const ts = topics.filter((t) => t.sectionId === s.id);
          const st = ts.map((t) => byTopic.get(t.id) ?? { n: 0, answered: 0, correct: 0 });
          return {
            id: s.id,
            number: s.number,
            title: s.title,
            questions: st.reduce((a, b) => a + b.n, 0),
            answered: st.reduce((a, b) => a + b.answered, 0),
            correct: st.reduce((a, b) => a + b.correct, 0),
            topics: ts.map((t) => ({ id: t.id, title: t.title, ...(byTopic.get(t.id) ?? { n: 0, answered: 0, correct: 0 }) })),
          };
        })}
        attempts={attempts.map((a) => ({
          id: a.id,
          mode: a.mode,
          title: a.title,
          total: a.total,
          score: a.score,
          startedAt: a.startedAt.toISOString(),
          finishedAt: a.finishedAt?.toISOString() ?? null,
        }))}
      />
    </>
  );
}
