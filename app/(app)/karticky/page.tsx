import { asc, eq, sql } from "drizzle-orm";

import { getDb, schema } from "@/db";
import { PageHeader } from "@/components/ui";
import { nowMs } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import { getCurrentSubject } from "@/lib/subject";
import CardsClient from "./CardsClient";

export const metadata = { title: "Kartičky" };

export default async function CardsPage() {
  const subject = (await getCurrentSubject())!;
  const db = await getDb();
  const [cards, settings, reviews] = await Promise.all([
    db
      .select({
        id: schema.flashcards.id,
        front: schema.flashcards.front,
        back: schema.flashcards.back,
        topicId: schema.flashcards.topicId,
        source: schema.flashcards.source,
        due: schema.flashcards.due,
        reps: schema.flashcards.reps,
        lapses: schema.flashcards.lapses,
        intervalDays: schema.flashcards.intervalDays,
        lastReviewedAt: schema.flashcards.lastReviewedAt,
        suspended: schema.flashcards.suspended,
      })
      .from(schema.flashcards)
      .where(eq(schema.flashcards.subjectId, subject.id))
      .orderBy(asc(schema.flashcards.id)),
    getSettings(),
    db.execute<{ n: number; correct: number }>(
      // úspěšnost za 30 dní (Dobře/Snadné)
      sql`select count(*)::int as n, coalesce(sum(case when grade >= 3 then 1 else 0 end),0)::int as correct
        from card_reviews where subject_id = ${subject.id} and reviewed_at > now() - interval '30 days'`,
    ),
  ]);
  const now = nowMs();
  // předpověď na 7 dní
  const forecast = Array.from({ length: 7 }, (_, i) => {
    const end = now + (i + 1) * 86400_000;
    const start = i === 0 ? 0 : now + i * 86400_000;
    return cards.filter((c) => !c.suspended && c.lastReviewedAt && c.due.getTime() > start && c.due.getTime() <= end).length;
  });

  return (
    <>
      <PageHeader title="Kartičky" subtitle="Opakování s rozestupy: co umíš, uvidíš méně často; co nevíš, vrací se dřív." />
      <CardsClient
        subjectId={subject.id}
        newPerDay={settings.newCardsPerDay}
        retention={reviews.rows[0]?.n ? Number(reviews.rows[0].correct) / Number(reviews.rows[0].n) : null}
        forecast={forecast}
        cards={cards.map((c) => ({
          ...c,
          due: c.due.toISOString(),
          lastReviewedAt: c.lastReviewedAt?.toISOString() ?? null,
        }))}
      />
    </>
  );
}
