import { asc, eq } from "drizzle-orm";

import { getDb, schema } from "@/db";
import BackLink from "@/components/BackLink";
import { PageHeader } from "@/components/ui";
import { getCurrentSubject } from "@/lib/subject";
import QuestionBank from "./QuestionBank";

export const metadata = { title: "Banka otázek" };

export default async function OtazkyPage() {
  const subject = (await getCurrentSubject())!;
  const db = await getDb();
  const qs = await db.select().from(schema.questions).where(eq(schema.questions.subjectId, subject.id)).orderBy(asc(schema.questions.id));
  return (
    <>
      <BackLink href="/testy" label="Testy" className="mb-2" />
      <PageHeader title="Banka otázek" subtitle={`${qs.length} otázek · ${subject.name}`} />
      <QuestionBank
        subjectId={subject.id}
        questions={qs.map((q) => ({
          id: q.id,
          topicId: q.topicId,
          stem: q.stem,
          options: q.options,
          correct: q.correct,
          explanation: q.explanation,
          lawRef: q.lawRef,
          flagged: q.flagged,
          source: q.source,
        }))}
      />
    </>
  );
}
