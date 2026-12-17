"use server";

import { and, desc, eq, gte, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { getDb, schema } from "@/db";
import { SESSION_KINDS, type SessionKind } from "@/db/schema";
import { requireAuth } from "@/lib/auth";

export async function logStudy(data: { kind: SessionKind; minutes: number; subjectId?: number | null; topicId?: number | null; note?: string }) {
  await requireAuth();
  if (!SESSION_KINDS.includes(data.kind)) throw new Error("Neplatný typ");
  const minutes = Math.max(0, Math.min(600, data.minutes));
  if (minutes < 0.5) return;
  const db = await getDb();
  let subjectId = data.subjectId ?? null;
  if (data.topicId) {
    const [t] = await db.select({ subjectId: schema.topics.subjectId }).from(schema.topics).where(eq(schema.topics.id, data.topicId));
    subjectId = t?.subjectId ?? subjectId;
    await db.update(schema.topics).set({ lastStudiedAt: new Date() }).where(eq(schema.topics.id, data.topicId));
  }
  await db.insert(schema.studySessions).values({
    kind: data.kind,
    minutes,
    subjectId,
    topicId: data.topicId ?? null,
    note: data.note?.trim() ?? "",
    startedAt: new Date(Date.now() - minutes * 60_000),
  });
  revalidatePath("/", "layout");
}

/**
 * Čas strávený u kartiček / testů přičítáme do jedné „běžící“ session
 * (posledních 30 min), ať nevzniká řádek za každou odpověď.
 */
export async function trackActivity(kind: "cards" | "quiz", seconds: number, subjectId: number | null) {
  const minutes = Math.max(0, Math.min(seconds, 180)) / 60;
  if (minutes <= 0) return;
  const db = await getDb();
  const since = new Date(Date.now() - 30 * 60_000);
  const [last] = await db
    .select()
    .from(schema.studySessions)
    .where(
      and(
        eq(schema.studySessions.kind, kind),
        subjectId ? eq(schema.studySessions.subjectId, subjectId) : isNull(schema.studySessions.subjectId),
        gte(schema.studySessions.startedAt, new Date(Date.now() - 6 * 3600_000)),
      ),
    )
    .orderBy(desc(schema.studySessions.startedAt))
    .limit(1);
  const lastEnd = last ? last.startedAt.getTime() + last.minutes * 60_000 : 0;
  if (last && lastEnd >= since.getTime()) {
    await db
      .update(schema.studySessions)
      .set({ minutes: last.minutes + minutes })
      .where(eq(schema.studySessions.id, last.id));
  } else {
    await db.insert(schema.studySessions).values({ kind, minutes, subjectId, startedAt: new Date(Date.now() - minutes * 60_000) });
  }
}

export async function deleteSession(id: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.studySessions).where(eq(schema.studySessions.id, id));
  revalidatePath("/", "layout");
}
