import "server-only";

import { and, asc, desc, eq, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import { getDb, schema } from "@/db";
import type { TopicStatus } from "@/db/schema";
import { addDays, dayKey, daysUntil } from "./dates";

export type TopicRow = {
  id: number;
  title: string;
  sectionId: number;
  status: TopicStatus;
  confidence: number;
  starred: boolean;
  reviewDue: Date | null;
  lastStudiedAt: Date | null;
  hasNotes: boolean;
  sortOrder: number;
};

export async function getSyllabus(subjectId: number) {
  const db = await getDb();
  const [sections, topics] = await Promise.all([
    db.select().from(schema.sections).where(eq(schema.sections.subjectId, subjectId)).orderBy(asc(schema.sections.sortOrder), asc(schema.sections.id)),
    db
      .select({
        id: schema.topics.id,
        title: schema.topics.title,
        description: schema.topics.description,
        sectionId: schema.topics.sectionId,
        status: schema.topics.status,
        confidence: schema.topics.confidence,
        starred: schema.topics.starred,
        reviewDue: schema.topics.reviewDue,
        lastStudiedAt: schema.topics.lastStudiedAt,
        hasNotes: sql<boolean>`length(${schema.topics.notes}) > 0`,
        notesLength: sql<number>`length(${schema.topics.notes})`.mapWith(Number),
        sortOrder: schema.topics.sortOrder,
      })
      .from(schema.topics)
      .where(eq(schema.topics.subjectId, subjectId))
      .orderBy(asc(schema.topics.sortOrder), asc(schema.topics.id)),
  ]);
  return { sections, topics };
}

/** Počty kartiček a úspěšnost v testech po tématech. */
export async function getTopicMetrics(subjectId: number) {
  const db = await getDb();
  const [cards, quiz] = await Promise.all([
    db.execute<{ topic_id: number; total: number; due: number }>(sql`
      select topic_id, count(*)::int as total,
             sum(case when not suspended and (last_reviewed_at is null or due <= now()) then 1 else 0 end)::int as due
      from flashcards where subject_id = ${subjectId} and topic_id is not null group by topic_id`),
    db.execute<{ topic_id: number; questions: number; answered: number; correct: number }>(sql`
      select q.topic_id, count(distinct q.id)::int as questions, count(a.id)::int as answered,
             coalesce(sum(case when a.is_correct then 1 else 0 end), 0)::int as correct
      from questions q left join quiz_answers a on a.question_id = q.id
      where q.subject_id = ${subjectId} and q.topic_id is not null group by q.topic_id`),
  ]);
  const map = new Map<number, { cards: number; dueCards: number; questions: number; answered: number; correct: number }>();
  const get = (id: number) => {
    let m = map.get(id);
    if (!m) map.set(id, (m = { cards: 0, dueCards: 0, questions: 0, answered: 0, correct: 0 }));
    return m;
  };
  for (const r of cards.rows) Object.assign(get(Number(r.topic_id)), { cards: Number(r.total), dueCards: Number(r.due) });
  for (const r of quiz.rows)
    Object.assign(get(Number(r.topic_id)), { questions: Number(r.questions), answered: Number(r.answered), correct: Number(r.correct) });
  return map;
}

/** Aktivita po dnech (minuty z časovače/kartiček/testů + počty). */
export async function getActivity(days = 140, subjectId?: number | null) {
  const db = await getDb();
  const from = new Date(Date.now() - days * 86400_000);
  const subj = subjectId ? sql`and subject_id = ${subjectId}` : sql``;
  const [mins, reviews, answers] = await Promise.all([
    db.execute<{ day: string; minutes: number }>(sql`
      select to_char(started_at at time zone 'Europe/Prague', 'YYYY-MM-DD') as day, sum(minutes)::float as minutes
      from study_sessions where started_at >= ${from} ${subj} group by 1`),
    db.execute<{ day: string; n: number }>(sql`
      select to_char(reviewed_at at time zone 'Europe/Prague', 'YYYY-MM-DD') as day, count(*)::int as n
      from card_reviews where reviewed_at >= ${from} ${subj} group by 1`),
    db.execute<{ day: string; n: number }>(sql`
      select to_char(a.answered_at at time zone 'Europe/Prague', 'YYYY-MM-DD') as day, count(*)::int as n
      from quiz_answers a join quiz_attempts t on t.id = a.attempt_id
      where a.answered_at >= ${from} ${subjectId ? sql`and t.subject_id = ${subjectId}` : sql``} group by 1`),
  ]);
  const map = new Map<string, { minutes: number; reviews: number; answers: number }>();
  const get = (d: string) => {
    let v = map.get(d);
    if (!v) map.set(d, (v = { minutes: 0, reviews: 0, answers: 0 }));
    return v;
  };
  for (const r of mins.rows) get(r.day).minutes += Number(r.minutes);
  for (const r of reviews.rows) get(r.day).reviews += Number(r.n);
  for (const r of answers.rows) get(r.day).answers += Number(r.n);
  return map;
}

export function computeStreak(activity: Map<string, { minutes: number; reviews: number; answers: number }>) {
  const active = (d: string) => {
    const v = activity.get(d);
    return !!v && (v.minutes >= 10 || v.reviews >= 10 || v.answers >= 5);
  };
  const today = dayKey();
  let streak = 0;
  // dnešek se počítá, pokud už je hotový; jinak série „čeká“ od včerejška
  let d = active(today) ? today : addDays(today, -1);
  while (active(d)) {
    streak++;
    d = addDays(d, -1);
  }
  let best = 0;
  let run = 0;
  const keys = [...activity.keys()].sort();
  if (keys.length) {
    for (let k = keys[0]; k <= today; k = addDays(k, 1)) {
      run = active(k) ? run + 1 : 0;
      best = Math.max(best, run);
    }
  }
  return { streak, best, doneToday: active(today) };
}

export async function getDashboard(subjectId: number, examDate: string | null) {
  const db = await getDb();
  const now = new Date();
  const { sections, topics } = await getSyllabus(subjectId);

  const [cardCounts, quizRecent, exams, activity, chats] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)`.mapWith(Number),
        due: sql<number>`sum(case when not ${schema.flashcards.suspended} and ${schema.flashcards.lastReviewedAt} is not null and ${schema.flashcards.due} <= now() then 1 else 0 end)`.mapWith(Number),
        fresh: sql<number>`sum(case when not ${schema.flashcards.suspended} and ${schema.flashcards.lastReviewedAt} is null then 1 else 0 end)`.mapWith(Number),
        mature: sql<number>`sum(case when ${schema.flashcards.intervalDays} >= 21 then 1 else 0 end)`.mapWith(Number),
      })
      .from(schema.flashcards)
      .where(eq(schema.flashcards.subjectId, subjectId)),
    db.execute<{ answered: number; correct: number }>(sql`
      select count(*)::int as answered, coalesce(sum(case when is_correct then 1 else 0 end),0)::int as correct from (
        select a.is_correct from quiz_answers a join quiz_attempts t on t.id = a.attempt_id
        where t.subject_id = ${subjectId} order by a.answered_at desc limit 100) x`),
    db
      .select()
      .from(schema.quizAttempts)
      .where(and(eq(schema.quizAttempts.subjectId, subjectId), eq(schema.quizAttempts.mode, "exam"), isNotNull(schema.quizAttempts.finishedAt)))
      .orderBy(desc(schema.quizAttempts.finishedAt))
      .limit(5),
    getActivity(140),
    db.select().from(schema.chats).where(eq(schema.chats.subjectId, subjectId)).orderBy(desc(schema.chats.updatedAt)).limit(3),
  ]);

  const counts = { new: 0, reading: 0, learned: 0, mastered: 0 };
  for (const t of topics) counts[t.status]++;
  const total = topics.length;
  const covered = counts.learned + counts.mastered;
  const avgConfidence = total ? topics.reduce((a, t) => a + t.confidence, 0) / total : 0;

  const answered = Number(quizRecent.rows[0]?.answered ?? 0);
  const correct = Number(quizRecent.rows[0]?.correct ?? 0);
  const accuracy = answered ? correct / answered : null;

  // Připravenost: pokrytí látky, sebehodnocení a úspěšnost v testech
  const coverage = total ? (counts.learned * 0.7 + counts.mastered + counts.reading * 0.25) / total : 0;
  const readiness =
    accuracy === null || answered < 20
      ? coverage * 0.65 + (avgConfidence / 5) * 0.35
      : coverage * 0.4 + (avgConfidence / 5) * 0.2 + accuracy * 0.4;

  const sectionProgress = sections.map((s) => {
    const ts = topics.filter((t) => t.sectionId === s.id);
    const c = { new: 0, reading: 0, learned: 0, mastered: 0 };
    for (const t of ts) c[t.status]++;
    return { id: s.id, number: s.number, title: s.title, total: ts.length, counts: c };
  });

  const reviewTopics = topics
    .filter((t) => t.reviewDue && t.reviewDue <= now)
    .sort((a, b) => a.reviewDue!.getTime() - b.reviewDue!.getTime());

  const secOrder = new Map(sections.map((s, i) => [s.id, i]));
  const ordered = [...topics].sort((a, b) => (secOrder.get(a.sectionId)! - secOrder.get(b.sectionId)!) || a.sortOrder - b.sortOrder);
  const inProgress = ordered.filter((t) => t.status === "reading");
  const nextNew = ordered.filter((t) => t.status === "new");

  // Plán: zbývající témata rozložit do dnů před zkouškou (poslední ~20 % dní na opakování)
  const daysLeft = daysUntil(examDate);
  const remaining = counts.new + counts.reading;
  let perDay: number | null = null;
  let revisionFrom: string | null = null;
  if (daysLeft !== null && daysLeft > 0) {
    const studyDays = Math.max(1, Math.floor(daysLeft * 0.8));
    perDay = remaining / studyDays;
    revisionFrom = addDays(dayKey(), studyDays);
  }

  const today = dayKey();
  const todayAct = activity.get(today) ?? { minutes: 0, reviews: 0, answers: 0 };
  const streak = computeStreak(activity);

  const week: { day: string; minutes: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    week.push({ day: d, minutes: Math.round(activity.get(d)?.minutes ?? 0) });
  }

  const sectionTitle = new Map(sections.map((s) => [s.id, `${s.number}. ${s.title}`]));

  return {
    topics,
    sections,
    sectionTitle,
    counts,
    total,
    covered,
    avgConfidence,
    accuracy,
    answered,
    readiness,
    sectionProgress,
    reviewTopics,
    inProgress,
    nextNew,
    perDay,
    revisionFrom,
    daysLeft,
    cards: cardCounts[0] ?? { total: 0, due: 0, fresh: 0, mature: 0 },
    exams,
    activity,
    todayAct,
    streak,
    week,
    chats,
  };
}

export async function getWeakTopics(subjectId: number, limit = 5) {
  const db = await getDb();
  const res = await db.execute<{ id: number; title: string; answered: number; correct: number; confidence: number }>(sql`
    select t.id, t.title, t.confidence, count(a.id)::int as answered,
           coalesce(sum(case when a.is_correct then 1 else 0 end),0)::int as correct
    from topics t
    left join questions q on q.topic_id = t.id
    left join quiz_answers a on a.question_id = q.id and a.answered_at > now() - interval '45 days'
    where t.subject_id = ${subjectId} and t.status <> 'new'
    group by t.id
    having count(a.id) >= 3 and coalesce(sum(case when a.is_correct then 1 else 0 end),0)::float / count(a.id) < 0.7
        or (count(a.id) = 0 and t.confidence between 1 and 2)
    order by (case when count(a.id) = 0 then 0.5 else coalesce(sum(case when a.is_correct then 1 else 0 end),0)::float / count(a.id) end) asc
    limit ${limit}`);
  return res.rows.map((r) => ({
    id: Number(r.id),
    title: r.title,
    answered: Number(r.answered),
    accuracy: Number(r.answered) ? Number(r.correct) / Number(r.answered) : null,
    confidence: Number(r.confidence),
  }));
}

export async function dueCardsCount(subjectId: number) {
  const db = await getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.flashcards)
    .where(
      and(
        eq(schema.flashcards.subjectId, subjectId),
        eq(schema.flashcards.suspended, false),
        or(and(isNotNull(schema.flashcards.lastReviewedAt), lte(schema.flashcards.due, new Date())), isNull(schema.flashcards.lastReviewedAt)),
      ),
    );
  return n;
}
