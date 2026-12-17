import "server-only";

import { asc, desc, eq } from "drizzle-orm";

import { getDb, schema } from "@/db";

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
