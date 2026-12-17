import "server-only";

import { asc, desc, eq } from "drizzle-orm";

import { getDb, schema } from "@/db";
import type { BookKind, LiteratureItem } from "@/db/schema";

export async function getChatList(subjectId: number) {
  const db = await getDb();
  return db
    .select({ id: schema.chats.id, title: schema.chats.title, updatedAt: schema.chats.updatedAt, topicId: schema.chats.topicId, subjectId: schema.chats.subjectId })
    .from(schema.chats)
    .orderBy(desc(schema.chats.updatedAt))
    .limit(100)
    .then((rows) => rows.filter((r) => !r.subjectId || r.subjectId === subjectId));
}

export async function getChat(chatId: number) {
  const db = await getDb();
  const [chat] = await db.select().from(schema.chats).where(eq(schema.chats.id, chatId));
  if (!chat) return null;
  const messages = await db.select().from(schema.chatMessages).where(eq(schema.chatMessages.chatId, chatId)).orderBy(asc(schema.chatMessages.id));
  let topic: { id: number; title: string } | null = null;
  if (chat.topicId) {
    const [t] = await db.select({ id: schema.topics.id, title: schema.topics.title }).from(schema.topics).where(eq(schema.topics.id, chat.topicId));
    topic = t ?? null;
  }
  return { chat, messages, topic };
}

export async function getTopicLite(id: number) {
  const db = await getDb();
  const [t] = await db.select({ id: schema.topics.id, title: schema.topics.title }).from(schema.topics).where(eq(schema.topics.id, id));
  return t ?? null;
}

export type ScopeBook = { id: number; title: string; kind: BookKind; group: "sylabus" | "podpurny"; hint: string };

/** Dokumenty, na které lze rozhovor omezit (knihovna aktuálního předmětu). */
export async function getScopeBooks(subjectId: number, literature: LiteratureItem[]): Promise<ScopeBook[]> {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.books.id, title: schema.books.title, kind: schema.books.kind, subjectId: schema.books.subjectId, syllabusItem: schema.books.syllabusItem })
    .from(schema.books)
    .where(eq(schema.books.status, "ready"))
    .orderBy(asc(schema.books.title));
  return rows
    .filter((b) => !b.subjectId || b.subjectId === subjectId)
    .map((b) => {
      const item = literature.find((l) => l.title === b.syllabusItem);
      return { id: b.id, title: b.title, kind: b.kind, group: item ? ("sylabus" as const) : ("podpurny" as const), hint: item?.title ?? "" };
    });
}
