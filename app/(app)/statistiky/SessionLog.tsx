"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { deleteSession, logStudy } from "@/app/actions/sessions";
import Picker from "@/components/Picker";
import { useToast } from "@/components/Toast";
import { useTopicsList } from "@/components/TopicsContext";
import { Button, Card, inputClass } from "@/components/ui";
import { fmtDate, fmtMinutes, fmtTime } from "@/lib/dates";

type S = { id: number; kind: string; minutes: number; startedAt: string; note: string; topicTitle: string | null };

export default function SessionLog({ subjectId, sessions }: { subjectId: number; sessions: S[] }) {
  const topics = useTopicsList();
  const [minutes, setMinutes] = useState("30");
  const [topicId, setTopicId] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const router = useRouter();
  const toast = useToast();

  return (
    <Card className="p-5">
      <h2 className="font-semibold mb-3">Záznamy studia</h2>
      <form
        className="flex flex-wrap gap-2 mb-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const m = Number(minutes);
          if (!m) return;
          await logStudy({ kind: "manual", minutes: m, topicId, subjectId, note });
          toast(`Zapsáno ${fmtMinutes(m)}`, "ok");
          setNote("");
          router.refresh();
        }}
      >
        <input value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))} className={inputClass + " w-20 h-9"} inputMode="numeric" aria-label="Minut" />
        <span className="self-center text-sm text-ink-3">min</span>
        <Picker
          value={topicId}
          onChange={setTopicId}
          emptyLabel="Bez tématu"
          options={topics.map((t) => ({ value: t.id, label: t.title, group: t.section }))}
          className="h-9 px-3 rounded-xl border border-line bg-surface text-[13px] w-56"
        />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Poznámka (např. přednáška)" className={inputClass + " h-9 flex-1 min-w-[160px]"} />
        <Button type="submit" size="sm" variant="soft" className="h-9">
          <Plus className="w-4 h-4" /> Zapsat čas
        </Button>
      </form>
      {sessions.length === 0 ? (
        <p className="text-sm text-ink-3">Zatím nic.</p>
      ) : (
        <ul className="divide-y divide-line">
          {sessions.map((s) => (
            <li key={s.id} className="group flex items-center gap-3 py-2 text-sm">
              <span className="w-28 shrink-0 text-ink-3 text-[12px]">
                {fmtDate(s.startedAt)} {fmtTime(s.startedAt)}
              </span>
              <span className="w-28 shrink-0 text-ink-2">{s.kind}</span>
              <span className="flex-1 min-w-0 truncate">{[s.topicTitle, s.note].filter(Boolean).join(" · ") || "—"}</span>
              <span className="tabular-nums font-medium">{fmtMinutes(s.minutes)}</span>
              <button
                onClick={async () => {
                  if (!confirm("Smazat záznam?")) return;
                  await deleteSession(s.id);
                  router.refresh();
                }}
                className="opacity-0 group-hover:opacity-100 text-ink-3 hover:text-bad"
                aria-label="Smazat"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
