"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { getDb, schema } from "@/db";
import { requireAuth } from "@/lib/auth";

export async function deleteChat(id: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.chats).where(eq(schema.chats.id, id));
  revalidatePath("/zeptej-se", "layout");
}

export async function renameChat(id: number, title: string) {
  await requireAuth();
  if (!title.trim()) return;
  const db = await getDb();
  await db.update(schema.chats).set({ title: title.trim().slice(0, 120) }).where(eq(schema.chats.id, id));
  revalidatePath("/zeptej-se", "layout");
}

/** Uloží odpověď AI jako poznámku k tématu (připojí na konec). */
export async function appendToNotes(topicId: number, markdown: string) {
  await requireAuth();
  const db = await getDb();
  const [t] = await db.select({ notes: schema.topics.notes }).from(schema.topics).where(eq(schema.topics.id, topicId));
  if (!t) throw new Error("Téma neexistuje");
  const notes = (t.notes.trim() ? t.notes.trimEnd() + "\n\n---\n\n" : "") + markdown.trim();
  await db.update(schema.topics).set({ notes, notesUpdatedAt: new Date(), updatedAt: new Date() }).where(eq(schema.topics.id, topicId));
  revalidatePath("/", "layout");
}
