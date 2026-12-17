import { getChatList, getTopicLite } from "@/lib/chat-data";
import { getCurrentSubject } from "@/lib/subject";
import ChatClient from "./ChatClient";

export const metadata = { title: "Zeptej se" };

export default async function AskPage({ searchParams }: { searchParams: Promise<{ q?: string; tema?: string }> }) {
  const sp = await searchParams;
  const subject = (await getCurrentSubject())!;
  const [chats, topic] = await Promise.all([getChatList(subject.id), sp.tema ? getTopicLite(Number(sp.tema)) : null]);
  return (
    <ChatClient
      key={`new-${sp.q ?? ""}-${sp.tema ?? ""}`}
      subjectId={subject.id}
      chats={chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt.toISOString() }))}
      chatId={null}
      initialMessages={[]}
      topic={topic}
      autoSend={sp.q ?? null}
    />
  );
}
