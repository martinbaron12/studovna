import { eq, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";

import { getDb, schema } from "@/db";
import { getCurrentSubject } from "@/lib/subject";
import QuizResults from "./QuizResults";
import QuizRunner from "./QuizRunner";

export const metadata = { title: "Test" };

export default async function AttemptPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const id = Number((await params).attemptId);
  const db = await getDb();
  const [attempt] = await db.select().from(schema.quizAttempts).where(eq(schema.quizAttempts.id, id));
  if (!attempt) notFound();
  const subject = (await getCurrentSubject())!;

  const ids = attempt.questionIds;
  const [qs, answers, topics, sections] = await Promise.all([
    ids.length ? db.select().from(schema.questions).where(inArray(schema.questions.id, ids)) : [],
    db.select().from(schema.quizAnswers).where(eq(schema.quizAnswers.attemptId, id)),
    db.select({ id: schema.topics.id, title: schema.topics.title, sectionId: schema.topics.sectionId }).from(schema.topics).where(eq(schema.topics.subjectId, attempt.subjectId)),
    db.select().from(schema.sections).where(eq(schema.sections.subjectId, attempt.subjectId)),
  ]);
  const byId = new Map(qs.map((q) => [q.id, q]));
  const ordered = ids.map((i) => byId.get(i)).filter((q): q is NonNullable<typeof q> => !!q);
  const answerMap = Object.fromEntries(answers.map((a) => [a.questionId, a.chosen]));
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const secMap = new Map(sections.map((s) => [s.id, s]));
  const pass = subject.examInfo.passPercent ?? 60;

  if (!attempt.finishedAt) {
    return (
      <QuizRunner
        attempt={{
          id: attempt.id,
          mode: attempt.mode,
          title: attempt.title,
          startedAt: attempt.startedAt.toISOString(),
          timeLimitSec: attempt.timeLimitSec,
        }}
        // u simulace se správné odpovědi do prohlížeče neposílají
        questions={ordered.map((q) => ({
          id: q.id,
          stem: q.stem,
          options: q.options,
          topicTitle: q.topicId ? (topicMap.get(q.topicId)?.title ?? "") : "",
        }))}
        initialAnswers={answerMap}
      />
    );
  }

  return (
    <QuizResults
      attempt={{
        id: attempt.id,
        mode: attempt.mode,
        title: attempt.title,
        score: attempt.score ?? 0,
        total: attempt.total,
        startedAt: attempt.startedAt.toISOString(),
        finishedAt: attempt.finishedAt.toISOString(),
        subjectId: attempt.subjectId,
      }}
      pass={pass}
      questions={ordered.map((q) => {
        const t = q.topicId ? topicMap.get(q.topicId) : undefined;
        const s = t ? secMap.get(t.sectionId) : undefined;
        return {
          id: q.id,
          stem: q.stem,
          options: q.options,
          correct: q.correct,
          explanation: q.explanation,
          lawRef: q.lawRef,
          citation: q.citation,
          flagged: q.flagged,
          topicId: q.topicId,
          topicTitle: t?.title ?? "",
          section: s ? `${s.number}. ${s.title}` : "Bez okruhu",
          chosen: answerMap[q.id] ?? null,
        };
      })}
    />
  );
}
