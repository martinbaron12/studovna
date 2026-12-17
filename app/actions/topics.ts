"use server";

import { and, eq, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { getDb, schema } from "@/db";
import { TOPIC_STATUSES, type TopicStatus } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { nextTopicReview } from "@/lib/srs";

function refresh() {
  revalidatePath("/", "layout");
}

export async function setTopicStatus(topicId: number, status: TopicStatus) {
  await requireAuth();
  if (!TOPIC_STATUSES.includes(status)) throw new Error("Neplatný stav");
  const db = await getDb();
  const [t] = await db.select().from(schema.topics).where(eq(schema.topics.id, topicId));
  if (!t) throw new Error("Téma neexistuje");
  const now = new Date();
  await db
    .update(schema.topics)
    .set({
      status,
      updatedAt: now,
      lastStudiedAt: status === "new" ? t.lastStudiedAt : now,
      reviewDue: status === "learned" || status === "mastered" ? nextTopicReview(Math.max(t.confidence, status === "mastered" ? 4 : 2)) : null,
      confidence: status === "mastered" ? Math.max(t.confidence, 4) : status === "learned" ? Math.max(t.confidence, 2) : t.confidence,
    })
    .where(eq(schema.topics.id, topicId));
  refresh();
}

export async function setTopicConfidence(topicId: number, confidence: number) {
  await requireAuth();
  const c = Math.max(0, Math.min(5, Math.round(confidence)));
  const db = await getDb();
  await db.update(schema.topics).set({ confidence: c, updatedAt: new Date() }).where(eq(schema.topics.id, topicId));
  refresh();
}

/** „Zopakováno“ – z dashboardu / detailu tématu. Posune další opakování. */
export async function markTopicReviewed(topicId: number, confidence: number) {
  await requireAuth();
  const c = Math.max(0, Math.min(5, Math.round(confidence)));
  const db = await getDb();
  const [t] = await db.select().from(schema.topics).where(eq(schema.topics.id, topicId));
  if (!t) return;
  const now = new Date();
  await db
    .update(schema.topics)
    .set({
      confidence: c,
      lastStudiedAt: now,
      reviewDue: nextTopicReview(c, now),
      status: c >= 4 ? "mastered" : t.status === "new" || t.status === "reading" ? "learned" : t.status,
      updatedAt: now,
    })
    .where(eq(schema.topics.id, topicId));
  refresh();
}

export async function saveTopicNotes(topicId: number, notes: string) {
  await requireAuth();
  const db = await getDb();
  const now = new Date();
  const [t] = await db.select({ status: schema.topics.status }).from(schema.topics).where(eq(schema.topics.id, topicId));
  await db
    .update(schema.topics)
    .set({
      notes: notes.slice(0, 200_000),
      notesUpdatedAt: now,
      updatedAt: now,
      lastStudiedAt: now,
      // kdo si dělá poznámky, ten už čte
      ...(t?.status === "new" && notes.trim() ? { status: "reading" as const } : {}),
    })
    .where(eq(schema.topics.id, topicId));
  return now.toISOString();
}

export async function toggleTopicStar(topicId: number) {
  await requireAuth();
  const db = await getDb();
  const [t] = await db.select({ starred: schema.topics.starred }).from(schema.topics).where(eq(schema.topics.id, topicId));
  await db.update(schema.topics).set({ starred: !t?.starred }).where(eq(schema.topics.id, topicId));
  refresh();
}

export async function addTopic(sectionId: number, title: string, description = "") {
  await requireAuth();
  const db = await getDb();
  const [sec] = await db.select().from(schema.sections).where(eq(schema.sections.id, sectionId));
  if (!sec || !title.trim()) throw new Error("Chybí název");
  const [{ m }] = await db.select({ m: max(schema.topics.sortOrder) }).from(schema.topics).where(eq(schema.topics.sectionId, sectionId));
  const [t] = await db
    .insert(schema.topics)
    .values({ subjectId: sec.subjectId, sectionId, title: title.trim(), description: description.trim(), sortOrder: (m ?? -1) + 1 })
    .returning({ id: schema.topics.id });
  refresh();
  return t.id;
}

export async function updateTopic(topicId: number, data: { title?: string; description?: string; sectionId?: number }) {
  await requireAuth();
  const db = await getDb();
  await db
    .update(schema.topics)
    .set({
      ...(data.title?.trim() ? { title: data.title.trim() } : {}),
      ...(data.description !== undefined ? { description: data.description.trim() } : {}),
      ...(data.sectionId ? { sectionId: data.sectionId } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.topics.id, topicId));
  refresh();
}

export async function deleteTopic(topicId: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.topics).where(eq(schema.topics.id, topicId));
  refresh();
}

export async function addSection(subjectId: number, title: string, number = "") {
  await requireAuth();
  const db = await getDb();
  const [{ m }] = await db.select({ m: max(schema.sections.sortOrder) }).from(schema.sections).where(eq(schema.sections.subjectId, subjectId));
  const [s] = await db
    .insert(schema.sections)
    .values({ subjectId, title: title.trim() || "Nový okruh", number, sortOrder: (m ?? -1) + 1 })
    .returning({ id: schema.sections.id });
  refresh();
  return s.id;
}

export async function updateSection(sectionId: number, data: { title?: string; number?: string }) {
  await requireAuth();
  const db = await getDb();
  await db
    .update(schema.sections)
    .set({ ...(data.title?.trim() ? { title: data.title.trim() } : {}), ...(data.number !== undefined ? { number: data.number } : {}) })
    .where(eq(schema.sections.id, sectionId));
  refresh();
}

export async function deleteSection(sectionId: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.sections).where(eq(schema.sections.id, sectionId));
  refresh();
}

export async function addTopicRef(topicId: number, bookId: number, pageFrom: number, pageTo: number, note = "") {
  await requireAuth();
  const db = await getDb();
  const exists = await db
    .select({ id: schema.topicRefs.id })
    .from(schema.topicRefs)
    .where(and(eq(schema.topicRefs.topicId, topicId), eq(schema.topicRefs.bookId, bookId), eq(schema.topicRefs.pageFrom, pageFrom)));
  if (exists.length) return;
  await db.insert(schema.topicRefs).values({ topicId, bookId, pageFrom, pageTo: Math.max(pageFrom, pageTo), note: note.trim() });
  refresh();
}

export async function deleteTopicRef(id: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.topicRefs).where(eq(schema.topicRefs.id, id));
  refresh();
}
