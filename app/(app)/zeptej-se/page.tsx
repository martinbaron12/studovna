import { getChatList, getScopeBooks, getTopicLite } from "@/lib/chat-data";
import { getCurrentSubject } from "@/lib/subject";
import ChatClient from "./ChatClient";

export const metadata = { title: "Zeptej se" };

export default async function AskPage({ searchParams }: { searchParams: Promise<{ q?: string; tema?: string; kniha?: string }> }) {
  const sp = await searchParams;
  const subject = (await getCurrentSubject())!;
  const [chats, topic, books] = await Promise.all([
    getChatList(subject.id),
    sp.tema ? getTopicLite(Number(sp.tema)) : null,
    getScopeBooks(subject.id, subject.literature),
  ]);
  const kniha = Number(sp.kniha);
  const initialScope = books.some((b) => b.id === kniha) ? [kniha] : [];
  return (
    <ChatClient
      key={`new-${sp.q ?? ""}-${sp.tema ?? ""}-${sp.kniha ?? ""}`}
      subjectId={subject.id}
      chats={chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt.toISOString() }))}
      chatId={null}
      initialMessages={[]}
      topic={topic}
      autoSend={sp.q ?? null}
      books={books}
      initialScope={initialScope}
    />
  );
}
