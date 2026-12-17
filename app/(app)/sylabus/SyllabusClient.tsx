"use client";

import { ChevronDown, Layers, ListChecks, NotebookPen, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";

import { addSection, addTopic, deleteSection, deleteTopic, setTopicStatus, toggleTopicStar, updateSection, updateTopic } from "@/app/actions/topics";
import ConfidenceDots from "@/components/ConfidenceDots";
import StatusPill, { STATUS_META } from "@/components/StatusPill";
import { useToast } from "@/components/Toast";
import { Button, Card, Segmented, StatusBar, inputClass } from "@/components/ui";
import type { TopicStatus } from "@/db/schema";
import { normalizeForSearch } from "@/lib/text";

type Topic = {
  id: number;
  title: string;
  description: string;
  sectionId: number;
  status: TopicStatus;
  confidence: number;
  starred: boolean;
  notesLength: number;
  reviewDue: string | null;
  lastStudiedAt: string | null;
  cards: number;
  dueCards: number;
  questions: number;
  answered: number;
  correct: number;
};
type Section = { id: number; number: string; title: string };

type Filter = "all" | TopicStatus | "starred" | "review";

export default function SyllabusClient({ subjectId, sections, topics }: { subjectId: number; sections: Section[]; topics: Topic[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [, start] = useTransition();
  const toast = useToast();
  const [now] = useState(() => Date.now());

  const visible = useMemo(() => {
    const q = normalizeForSearch(query.trim());
    return topics.filter((t) => {
      if (q && !normalizeForSearch(`${t.title} ${t.description}`).includes(q)) return false;
      if (filter === "all") return true;
      if (filter === "starred") return t.starred;
      if (filter === "review") return t.reviewDue !== null && new Date(t.reviewDue).getTime() <= now;
      return t.status === filter;
    });
  }, [topics, filter, query, now]);

  const reviewCount = topics.filter((t) => t.reviewDue && new Date(t.reviewDue).getTime() <= now).length;
  const run = (fn: () => Promise<unknown>, msg?: string) =>
    start(async () => {
      try {
        await fn();
        if (msg) toast(msg, "ok");
      } catch (e) {
        toast(e instanceof Error ? e.message : "Chyba", "bad");
      }
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Hledat téma…" className={inputClass + " pl-9 h-9"} />
        </div>
        <div className="overflow-x-auto max-w-full">
          <Segmented<Filter>
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "Vše" },
              { value: "new", label: "Nezačato" },
              { value: "reading", label: "Rozpracováno" },
              { value: "learned", label: "Naučeno" },
              { value: "mastered", label: "Zvládnuto" },
              { value: "review", label: `K opakování${reviewCount ? ` (${reviewCount})` : ""}` },
              { value: "starred", label: "⭐" },
            ]}
          />
        </div>
        <Button size="sm" variant={editing ? "primary" : "ghost"} onClick={() => setEditing((e) => !e)}>
          <Pencil className="w-3.5 h-3.5" /> {editing ? "Hotovo" : "Upravit"}
        </Button>
      </div>

      {sections.map((s) => {
        const all = topics.filter((t) => t.sectionId === s.id);
        const list = visible.filter((t) => t.sectionId === s.id);
        if (!list.length && !editing && (query || filter !== "all")) return null;
        const counts = { new: 0, reading: 0, learned: 0, mastered: 0 };
        for (const t of all) counts[t.status]++;
        const isCollapsed = collapsed.has(s.id);
        return (
          <Card key={s.id} id={`okruh-${s.id}`} className="overflow-hidden scroll-mt-20">
            <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
              <button
                onClick={() =>
                  setCollapsed((c) => {
                    const n = new Set(c);
                    if (n.has(s.id)) n.delete(s.id);
                    else n.add(s.id);
                    return n;
                  })
                }
                className="flex-1 min-w-0 flex items-center gap-3 text-left"
                aria-expanded={!isCollapsed}
              >
                <span className="w-8 h-8 shrink-0 rounded-xl bg-brand-50 text-brand-700 grid place-items-center font-semibold text-sm">{s.number || "•"}</span>
                <span className="flex-1 min-w-0">
                  {editing ? null : <span className="block font-semibold truncate">{s.title}</span>}
                  <span className="flex items-center gap-2 mt-1">
                    <StatusBar counts={counts} className="w-32 sm:w-48" />
                    <span className="text-[12px] text-ink-3 tabular-nums">
                      {counts.learned + counts.mastered}/{all.length}
                    </span>
                  </span>
                </span>
                <ChevronDown className={`w-4 h-4 text-ink-3 transition-transform ${isCollapsed ? "-rotate-90" : ""}`} />
              </button>
            </div>
            {editing && (
              <div className="flex gap-2 px-4 sm:px-5 pb-3 -mt-1">
                <input
                  defaultValue={s.number}
                  className={inputClass + " w-16 h-9"}
                  aria-label="Číslo okruhu"
                  onBlur={(e) => e.target.value !== s.number && run(() => updateSection(s.id, { number: e.target.value }))}
                />
                <input
                  defaultValue={s.title}
                  className={inputClass + " h-9"}
                  aria-label="Název okruhu"
                  onBlur={(e) => e.target.value.trim() && e.target.value !== s.title && run(() => updateSection(s.id, { title: e.target.value }), "Uloženo")}
                />
                <Button
                  size="sm"
                  variant="danger"
                  className="h-9"
                  aria-label="Smazat okruh"
                  onClick={() => confirm(`Smazat okruh „${s.title}“ včetně ${all.length} témat a poznámek?`) && run(() => deleteSection(s.id), "Okruh smazán")}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            )}

            {!isCollapsed && (
              <ul className="border-t border-line divide-y divide-line">
                {list.map((t) => (
                  <TopicRow key={t.id} t={t} editing={editing} run={run} now={now} />
                ))}
                {editing && <AddTopicRow sectionId={s.id} run={run} />}
              </ul>
            )}
          </Card>
        );
      })}

      {editing && (
        <Button
          variant="secondary"
          onClick={() => {
            const title = prompt("Název nového okruhu");
            if (title?.trim()) run(() => addSection(subjectId, title, String(sections.length + 1)), "Okruh přidán");
          }}
        >
          <Plus className="w-4 h-4" /> Přidat okruh
        </Button>
      )}

      {!visible.length && <p className="text-center text-sm text-ink-3 py-10">Žádné téma neodpovídá filtru.</p>}
    </div>
  );
}

function TopicRow({ t, editing, run, now }: { t: Topic; editing: boolean; run: (fn: () => Promise<unknown>, msg?: string) => void; now: number }) {
  const accuracy = t.answered ? t.correct / t.answered : null;
  const reviewDue = t.reviewDue && new Date(t.reviewDue).getTime() <= now;
  if (editing) {
    return (
      <li className="flex items-center gap-2 px-4 sm:px-5 py-2">
        <input
          defaultValue={t.title}
          className={inputClass + " h-9"}
          aria-label="Název tématu"
          onBlur={(e) => e.target.value.trim() && e.target.value !== t.title && run(() => updateTopic(t.id, { title: e.target.value }), "Uloženo")}
        />
        <Button
          size="sm"
          variant="danger"
          className="h-9"
          aria-label="Smazat téma"
          onClick={() => confirm(`Smazat téma „${t.title}“ i s poznámkami?`) && run(() => deleteTopic(t.id), "Téma smazáno")}
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      </li>
    );
  }
  return (
    <li className="group flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5 px-4 sm:px-5 py-2.5 hover:bg-surface-2/50">
      <button
        onClick={() => run(() => toggleTopicStar(t.id))}
        className={`shrink-0 ${t.starred ? "text-amber-500" : "text-ink-3/40 hover:text-amber-500"}`}
        aria-label={t.starred ? "Odebrat hvězdičku" : "Označit hvězdičkou"}
        title="Důležité / chci se k tomu vrátit"
      >
        <Star className="w-4 h-4" fill={t.starred ? "currentColor" : "none"} />
      </button>
      <Link href={`/sylabus/${t.id}`} className="flex-1 min-w-[60%] sm:min-w-0">
        <span className="block text-[15px] leading-snug group-hover:text-brand-700">{t.title}</span>
        {t.description && <span className="block text-[12px] text-ink-3 truncate">{t.description}</span>}
      </Link>
      <div className="flex items-center gap-3 shrink-0 ml-7 sm:ml-0">
        <span className="hidden md:flex items-center gap-2.5 text-[12px] text-ink-3">
          {t.notesLength > 0 && (
            <span className="inline-flex items-center gap-1" title="Poznámky">
              <NotebookPen className="w-3.5 h-3.5" />
            </span>
          )}
          {t.cards > 0 && (
            <span className="inline-flex items-center gap-1" title={`${t.cards} kartiček, ${t.dueCards} k opakování`}>
              <Layers className="w-3.5 h-3.5" /> {t.cards}
            </span>
          )}
          {t.questions > 0 && (
            <span
              className={`inline-flex items-center gap-1 ${accuracy !== null ? (accuracy >= 0.7 ? "text-ok" : accuracy >= 0.5 ? "text-warn" : "text-bad") : ""}`}
              title={`${t.questions} otázek${accuracy !== null ? `, úspěšnost ${Math.round(accuracy * 100)} %` : ""}`}
            >
              <ListChecks className="w-3.5 h-3.5" /> {accuracy !== null ? `${Math.round(accuracy * 100)} %` : t.questions}
            </span>
          )}
          {reviewDue && <span className="text-warn font-medium">🔁</span>}
        </span>
        <ConfidenceDots value={t.confidence} size="sm" />
        <StatusPill value={t.status} onChange={(s) => run(() => setTopicStatus(t.id, s), `${STATUS_META[s].label}`)} />
      </div>
    </li>
  );
}

function AddTopicRow({ sectionId, run }: { sectionId: number; run: (fn: () => Promise<unknown>, msg?: string) => void }) {
  const [title, setTitle] = useState("");
  return (
    <li className="flex items-center gap-2 px-4 sm:px-5 py-2 bg-surface-2/40">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && title.trim()) {
            run(() => addTopic(sectionId, title), "Téma přidáno");
            setTitle("");
          }
        }}
        placeholder="Nové téma…"
        className={inputClass + " h-9"}
      />
      <Button
        size="sm"
        variant="soft"
        className="h-9"
        disabled={!title.trim()}
        onClick={() => {
          run(() => addTopic(sectionId, title), "Téma přidáno");
          setTitle("");
        }}
      >
        <Plus className="w-4 h-4" /> Přidat
      </Button>
    </li>
  );
}
