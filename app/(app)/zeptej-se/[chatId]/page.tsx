import { notFound } from "next/navigation";

import { getChat, getChatList, getScopeBooks } from "@/lib/chat-data";
import { getCurrentSubject } from "@/lib/subject";
import ChatClient from "../ChatClient";

export default async function ChatPage({ params }: { params: Promise<{ chatId: string }> }) {
  const id = Number((await params).chatId);
  const subject = (await getCurrentSubject())!;
  const [data, chats, books] = await Promise.all([getChat(id), getChatList(subject.id), getScopeBooks(subject.id, subject.literature)]);
  if (!data) notFound();
  return (
    <ChatClient
      key={id}
      subjectId={subject.id}
      chats={chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt.toISOString() }))}
      chatId={id}
      initialMessages={data.messages.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        segments: m.segments,
        sources: m.sources,
        searches: m.searches,
      }))}
      topic={data.topic}
      autoSend={null}
      books={books}
      initialScope={(data.chat.bookIds ?? []).filter((id) => books.some((b) => b.id === id))}
    />
  );
}
