"use server";

import { and, asc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getDb, schema } from "@/db";
import { tutorPersona, aiErrorMessage, generateStructured } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { gatherTopicContext } from "@/lib/context";
import { getSettings } from "@/lib/settings";
import { schedule, type Grade } from "@/lib/srs";
import { TODAY_START } from "@/lib/sql";
import { trackActivity } from "./sessions";

export async function createCard(data: { subjectId: number; topicId: number | null; front: string; back: string }) {
  await requireAuth();
  if (!data.front.trim() || !data.back.trim()) throw new Error("Vyplň obě strany");
  const db = await getDb();
  const [c] = await db
    .insert(schema.flashcards)
    .values({ subjectId: data.subjectId, topicId: data.topicId, front: data.front.trim(), back: data.back.trim(), source: "manual" })
    .returning({ id: schema.flashcards.id });
  revalidatePath("/", "layout");
  return c.id;
}

export async function updateCard(id: number, data: { front?: string; back?: string; topicId?: number | null }) {
  await requireAuth();
  const db = await getDb();
  await db
    .update(schema.flashcards)
    .set({
      ...(data.front?.trim() ? { front: data.front.trim() } : {}),
      ...(data.back?.trim() ? { back: data.back.trim() } : {}),
      ...(data.topicId !== undefined ? { topicId: data.topicId } : {}),
    })
    .where(eq(schema.flashcards.id, id));
  revalidatePath("/", "layout");
}

export async function deleteCard(id: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.flashcards).where(eq(schema.flashcards.id, id));
  revalidatePath("/", "layout");
}

export async function setCardSuspended(id: number, suspended: boolean) {
  await requireAuth();
  const db = await getDb();
  await db.update(schema.flashcards).set({ suspended }).where(eq(schema.flashcards.id, id));
  revalidatePath("/", "layout");
}

export async function resetCard(id: number) {
  await requireAuth();
  const db = await getDb();
  await db
    .update(schema.flashcards)
    .set({ reps: 0, intervalDays: 0, ease: 2.5, due: new Date(), lapses: 0 })
    .where(eq(schema.flashcards.id, id));
  revalidatePath("/", "layout");
}

export type StudyCard = {
  id: number;
  front: string;
  back: string;
  topicId: number | null;
  topicTitle: string | null;
  citation: { bookId: number; page: number; label: string; title: string } | null;
  intervalDays: number;
  ease: number;
  reps: number;
  lapses: number;
  isNew: boolean;
};

/** Fronta k opakování: splatné karty + omezený počet nových za den. */
export async function getStudyQueue(subjectId: number, opts: { topicIds?: number[]; cram?: boolean } = {}): Promise<StudyCard[]> {
  await requireAuth();
  const db = await getDb();
  const settings = await getSettings();
  const now = new Date();

  const base = [eq(schema.flashcards.subjectId, subjectId), eq(schema.flashcards.suspended, false)];
  if (opts.topicIds?.length) base.push(inArray(schema.flashcards.topicId, opts.topicIds));

  const select = {
    id: schema.flashcards.id,
    front: schema.flashcards.front,
    back: schema.flashcards.back,
    topicId: schema.flashcards.topicId,
    topicTitle: schema.topics.title,
    citation: schema.flashcards.citation,
    intervalDays: schema.flashcards.intervalDays,
    ease: schema.flashcards.ease,
    reps: schema.flashcards.reps,
    lapses: schema.flashcards.lapses,
    lastReviewedAt: schema.flashcards.lastReviewedAt,
  };

  const rows = await db
    .select(select)
    .from(schema.flashcards)
    .leftJoin(schema.topics, eq(schema.topics.id, schema.flashcards.topicId))
    .where(
      and(
        ...base,
        opts.cram ? undefined : or(and(lte(schema.flashcards.due, now), sql`${schema.flashcards.lastReviewedAt} is not null`), isNull(schema.flashcards.lastReviewedAt)),
      ),
    )
    .orderBy(asc(schema.flashcards.due))
    .limit(500);

  // Kolik nových už dnes padlo?
  const newTodayRes = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from (
      select card_id, min(reviewed_at) as first from card_reviews where subject_id = ${subjectId} group by card_id
    ) x where first >= ${TODAY_START}`);
  const newToday = Number(newTodayRes.rows[0]?.n ?? 0);

  const review = rows.filter((r) => r.lastReviewedAt !== null);
  const fresh = rows.filter((r) => r.lastReviewedAt === null);
  const newLimit = opts.cram || opts.topicIds?.length ? fresh.length : Math.max(0, settings.newCardsPerDay - newToday);
  const picked = [...review, ...fresh.slice(0, newLimit)];
  if (opts.cram) picked.sort(() => Math.random() - 0.5);

  return picked.map(({ lastReviewedAt, ...r }) => ({ ...r, isNew: lastReviewedAt === null }));
}

export async function reviewCard(cardId: number, grade: Grade, seconds: number) {
  await requireAuth();
  const db = await getDb();
  const [c] = await db.select().from(schema.flashcards).where(eq(schema.flashcards.id, cardId));
  if (!c) return null;
  const next = schedule(c, grade);
  const now = new Date();
  await db
    .update(schema.flashcards)
    .set({ ...next, lastReviewedAt: now })
    .where(eq(schema.flashcards.id, cardId));
  await db.insert(schema.cardReviews).values({ cardId, subjectId: c.subjectId, grade, reviewedAt: now });
  await trackActivity("cards", seconds, c.subjectId);
  if (c.topicId) await db.update(schema.topics).set({ lastStudiedAt: now }).where(eq(schema.topics.id, c.topicId));
  return { due: next.due.toISOString(), intervalDays: next.intervalDays };
}

const CardsOut = z.object({
  cards: z.array(
    z.object({
      front: z.string().describe("Otázka / pojem na přední straně – krátce a jednoznačně."),
      back: z.string().describe("Odpověď – stručně, klidně v odrážkách; uveď § pokud jde o zákonnou úpravu."),
      source: z.number().int().describe("Číslo zdroje (<zdroj cislo=…>), ze kterého karta vychází; 0 pokud žádný."),
    }),
  ),
});

export type CardStyle = "mix" | "pojmy" | "paragrafy" | "lhuty";

const STYLE_HINT: Record<CardStyle, string> = {
  mix: "Kombinuj definice pojmů, rozdíly mezi podobnými instituty, lhůty a čísla a odkazy na paragrafy.",
  pojmy: "Zaměř se na definice pojmů a rozdíly mezi podobnými instituty („Jaký je rozdíl mezi…“).",
  paragrafy: "Zaměř se na to, KDE je co upraveno: přední strana popisuje institut/pravidlo, zadní strana je přesné ustanovení (např. „§ 1724 OZ“) a jednou větou obsah. Pomáhá to rychle listovat v tištěném zákoně u zkoušky.",
  lhuty: "Zaměř se na lhůty, počty, částky, kvóra a jiné číselné údaje (typické chytáky v testu).",
};

export async function generateCards(topicId: number, count: number, style: CardStyle = "mix") {
  await requireAuth();
  try {
    const ctx = await gatherTopicContext(topicId);
    if (!ctx.hasMaterial)
      return { ok: false as const, error: "K tomuto tématu jsem v knihovně nic nenašel. Nahraj materiály do Knihovny (nebo připni strany k tématu) – generuju jen z jejích podkladů." };
    const db = await getDb();
    const existing = await db
      .select({ front: schema.flashcards.front })
      .from(schema.flashcards)
      .where(eq(schema.flashcards.topicId, topicId))
      .limit(200);

    const n = Math.max(3, Math.min(30, count));
    const out = await generateStructured({
      schema: CardsOut,
      effort: "medium",
      system: `${await tutorPersona()}\n\nTvým úkolem je vytvářet kvalitní kartičky pro opakování (spaced repetition). Pravidla: jedna kartička = jedna myšlenka; přední strana jako otázka; odpověď stručná a přesná; žádné triviality; česky.

ZÁSADNÍ PRAVIDLO: vycházej VÝHRADNĚ z dodaných podkladů (úryvky z knihovny a poznámky studentky). Nepoužívej vlastní znalosti práva – žádné lhůty, čísla, paragrafy ani pravidla, která v podkladech nejsou. Když podklady na požadovaný počet nestačí, vytvoř jich méně (klidně žádné).`,
      prompt: `${ctx.header}

Podklady z knihovny:
${ctx.sourcesText}
${existing.length ? `\nTyto kartičky už existují – neopakuj je:\n${existing.map((e) => `- ${e.front}`).join("\n")}\n` : ""}
Vytvoř ${n} kartiček k tomuto tématu. ${STYLE_HINT[style]} Vycházej jen z podkladů výše.`,
    });

    const cards = out.cards.filter((c) => c.front.trim() && c.back.trim()).slice(0, n);
    if (!cards.length) return { ok: false as const, error: "V podkladech k tématu jsem nenašel dost informací na kartičky. Zkus nahrát nebo připnout relevantní materiál." };
    await db.insert(schema.flashcards).values(
      cards.map((c) => ({
        subjectId: ctx.topic.subjectId,
        topicId,
        front: c.front.trim(),
        back: c.back.trim(),
        source: "ai" as const,
        citation: ctx.citationFor(c.source),
      })),
    );
    revalidatePath("/", "layout");
    return { ok: true as const, count: cards.length };
  } catch (err) {
    console.error(err);
    return { ok: false as const, error: aiErrorMessage(err) };
  }
}
