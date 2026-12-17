import { PageHeader } from "@/components/ui";
import { AI_MODEL } from "@/lib/ai";
import { getSettings } from "@/lib/settings";
import { getCurrentSubject, getSubjects } from "@/lib/subject";
import SettingsClient from "./SettingsClient";

export const metadata = { title: "Nastavení" };

export default async function NastaveniPage() {
  const [subject, subjects, settings] = await Promise.all([getCurrentSubject(), getSubjects(), getSettings()]);
  return (
    <>
      <PageHeader title="Nastavení" />
      <SettingsClient
        settings={settings}
        subject={{
          id: subject!.id,
          name: subject!.name,
          shortName: subject!.shortName,
          emoji: subject!.emoji,
          examDate: subject!.examDate,
          examInfo: subject!.examInfo,
          description: subject!.description,
          literature: subject!.literature,
        }}
        subjects={subjects.map((s) => ({ id: s.id, name: s.name, emoji: s.emoji, archived: s.archived, examDate: s.examDate }))}
        ai={{ model: AI_MODEL, hasKey: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) }}
      />
    </>
  );
}
