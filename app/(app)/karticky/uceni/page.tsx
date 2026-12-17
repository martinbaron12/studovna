import { getStudyQueue } from "@/app/actions/cards";
import { getTopicLite } from "@/lib/chat-data";
import { getCurrentSubject } from "@/lib/subject";
import StudyClient from "./StudyClient";

export const metadata = { title: "Učení kartiček" };

export default async function StudyPage({ searchParams }: { searchParams: Promise<{ tema?: string; vse?: string }> }) {
  const sp = await searchParams;
  const subject = (await getCurrentSubject())!;
  const topicId = sp.tema ? Number(sp.tema) : null;
  const [queue, topic] = await Promise.all([
    getStudyQueue(subject.id, { topicIds: topicId ? [topicId] : undefined, cram: sp.vse === "1" }),
    topicId ? getTopicLite(topicId) : null,
  ]);
  return <StudyClient key={`${topicId}-${sp.vse}`} initialQueue={queue} subjectId={subject.id} topic={topic} cram={sp.vse === "1"} />;
}
