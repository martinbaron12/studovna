"use client";

import { Pause, Pencil, Play, Plus, RotateCcw, Search, Shuffle, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { createCard, deleteCard, resetCard, setCardSuspended, updateCard } from "@/app/actions/cards";
import Markdown from "@/components/Markdown";
import Picker from "@/components/Picker";
import { useToast } from "@/components/Toast";
import { useTopicsList } from "@/components/TopicsContext";
import { Badge, Button, Card, EmptyState, Field, Modal, Segmented, inputClass } from "@/components/ui";
import { normalizeForSearch } from "@/lib/text";

type CardRow = {
  id: number;
  front: string;
  back: string;
  topicId: number | null;
  source: "manual" | "ai";
  due: string;
  reps: number;
  lapses: number;
  intervalDays: number;
  lastReviewedAt: string | null;
  suspended: boolean;
};

type Filter = "all" | "due" | "new" | "hard" | "suspended";

export default function CardsClient({
  subjectId,
  cards,
  newPerDay,
  retention,
  forecast,
}: {
  subjectId: number;
  cards: CardRow[];
  newPerDay: number;
  retention: number | null;
  forecast: number[];
}) {
  const topics = useTopicsList();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [topicFilter, setTopicFilter] = useState<number | null>(null);
  const [editing, setEditing] = useState<CardRow | "new" | null>(null);
  const [limit, setLimit] = useState(50);
  const [now] = useState(() => Date.now());

  const isDue = (c: CardRow) => !c.suspended && c.lastReviewedAt !== null && new Date(c.due).getTime() <= now;
  const due = cards.filter(isDue).length;
  const fresh = cards.filter((c) => !c.suspended && !c.lastReviewedAt).length;
  const mature = cards.filter((c) => c.intervalDays >= 21).length;

  const decks = useMemo(() => {
    const bySection = new Map<string, { topicId: number; title: string; total: number; due: number; fresh: number }[]>();
    for (const t of topics) {
      const cs = cards.filter((c) => c.topicId === t.id);
      if (!cs.length) continue;
      const arr = bySection.get(t.section) ?? [];
      arr.push({ topicId: t.id, title: t.title, total: cs.length, due: cs.filter(isDue).length, fresh: cs.filter((c) => !c.suspended && !c.lastReviewedAt).length });
      bySection.set(t.section, arr);
    }
    return [...bySection.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topics, cards]);

  const list = useMemo(() => {
    const q = normalizeForSearch(query.trim());
    return cards.filter((c) => {
      if (topicFilter && c.topicId !== topicFilter) return false;
      if (q && !normalizeForSearch(`${c.front} ${c.back}`).includes(q)) return false;
      if (filter === "due") return isDue(c);
      if (filter === "new") return !c.lastReviewedAt;
      if (filter === "hard") return c.lapses >= 2;
      if (filter === "suspended") return c.suspended;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, query, filter, topicFilter]);

  const topicTitle = new Map(topics.map((t) => [t.id, t.title]));
  const maxF = Math.max(1, ...forecast);

  if (!cards.length) {
    return (
      <Card>
        <EmptyState
          icon="🃏"
          title="Zatím žádné kartičky"
          action={
            <>
              <Link href="/sylabus" className="h-10 px-4 inline-flex items-center rounded-xl bg-primary text-on-primary text-sm font-medium">
                Vybrat téma v sylabu
              </Link>
              <Button onClick={() => setEditing("new")}>
                <Plus className="w-4 h-4" /> Přidat ručně
              </Button>
            </>
          }
        >
          Otevři téma v Sylabu a klikni na „Vytvořit pomocí AI“ – kartičky se vytvoří z tvých poznámek a knih. Nebo si je napiš sama.
        </EmptyState>
        {editing && <CardEditor card={editing} subjectId={subjectId} onClose={() => setEditing(null)} />}
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card className="p-5 flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="flex-1">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Dnes</p>
            <p className="mt-1 text-3xl font-bold tabular-nums">
              {due} <span className="text-base font-medium text-ink-2">k opakování</span>
            </p>
            <p className="text-sm text-ink-2">
              + {Math.min(fresh, newPerDay)} nových{fresh > newPerDay && ` (z ${fresh}, limit ${newPerDay}/den)`}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Link
              href="/karticky/uceni"
              className={`h-11 px-5 inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold ${
                due + fresh > 0 ? "bg-primary text-on-primary hover:bg-primary-hover shadow-sm" : "bg-surface-2 text-ink-3 pointer-events-none"
              }`}
            >
              <Play className="w-4 h-4" /> Začít opakování
            </Link>
            <Link href="/karticky/uceni?vse=1" className="h-9 px-4 inline-flex items-center justify-center gap-2 rounded-xl text-[13px] text-ink-2 hover:bg-surface-2">
              <Shuffle className="w-3.5 h-3.5" /> Projet vše náhodně
            </Link>
          </div>
        </Card>
        <Card className="p-5">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div>
              <p className="text-2xl font-bold tabular-nums">{cards.length}</p>
              <p className="text-[12px] text-ink-3">celkem</p>
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{mature}</p>
              <p className="text-[12px] text-ink-3">zažitých (21+ dní)</p>
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{retention === null ? "–" : `${Math.round(retention * 100)} %`}</p>
              <p className="text-[12px] text-ink-3">vybavení (30 dní)</p>
            </div>
          </div>
          <div className="mt-4">
            <p className="text-[11px] text-ink-3 mb-1">Předpověď opakování na 7 dní</p>
            <div className="flex items-end gap-1.5 h-12">
              {forecast.map((f, i) => (
                <div key={i} className="flex-1 flex flex-col items-center justify-end h-full" title={`${i === 0 ? "Zítra" : `Za ${i + 1} dny`}: ${f}`}>
                  <div className="w-full rounded-t-[3px] bg-brand-300" style={{ height: `${(f / maxF) * 100}%`, minHeight: f ? 3 : 0 }} />
                </div>
              ))}
            </div>
            <div className="flex gap-1.5 mt-1">
              {forecast.map((f, i) => (
                <span key={i} className="flex-1 text-center text-[10px] text-ink-3 tabular-nums">
                  {f}
                </span>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {decks.length > 0 && (
        <Card className="p-5">
          <h2 className="font-semibold mb-3">Balíčky podle témat</h2>
          <div className="space-y-4">
            {decks.map(([section, items]) => (
              <div key={section}>
                <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3 mb-1.5">{section}</p>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {items.map((d) => (
                    <Link key={d.topicId} href={`/karticky/uceni?tema=${d.topicId}`} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 hover:border-brand-300 group">
                      <span className="flex-1 min-w-0 text-sm truncate group-hover:text-brand-700">{d.title}</span>
                      {d.due > 0 && <Badge tone="brand">{d.due}</Badge>}
                      {d.fresh > 0 && <Badge tone="ok">{d.fresh} nových</Badge>}
                      <span className="text-[12px] text-ink-3 tabular-nums">{d.total}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h2 className="font-semibold flex-1">Všechny kartičky</h2>
          <Button size="sm" variant="soft" onClick={() => setEditing("new")}>
            <Plus className="w-3.5 h-3.5" /> Nová kartička
          </Button>
        </div>
        <div className="flex flex-wrap gap-2 mb-3">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Hledat v kartičkách…" className={inputClass + " pl-9 h-9"} />
          </div>
          <Picker
            value={topicFilter}
            onChange={setTopicFilter}
            emptyLabel="Všechna témata"
            options={topics.map((t) => ({ value: t.id, label: t.title, group: t.section }))}
            className="h-9 px-3 rounded-xl border border-line bg-surface text-[13px] min-w-[180px] max-w-[260px]"
          />
          <Segmented<Filter>
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "Vše" },
              { value: "due", label: "K opakování" },
              { value: "new", label: "Nové" },
              { value: "hard", label: "Problémové", title: "Zapomenuté 2× a víc" },
              { value: "suspended", label: "Pozastavené" },
            ]}
          />
        </div>
        <ul className="divide-y divide-line">
          {list.slice(0, limit).map((c) => (
            <li key={c.id} className={`group py-2.5 flex gap-3 ${c.suspended ? "opacity-50" : ""}`}>
              <div className="flex-1 min-w-0 grid sm:grid-cols-2 gap-x-4 gap-y-0.5 text-[13.5px]">
                <p className="font-medium">{c.front}</p>
                <p className="text-ink-2 line-clamp-3 whitespace-pre-line">{c.back}</p>
                <p className="sm:col-span-2 text-[11px] text-ink-3 flex flex-wrap gap-x-2">
                  {c.topicId && <span>{topicTitle.get(c.topicId)}</span>}
                  <span>{!c.lastReviewedAt ? "nová" : `interval ${c.intervalDays < 1 ? "<1 d" : `${Math.round(c.intervalDays)} d`}`}</span>
                  {c.lapses > 0 && <span className="text-warn">zapomenuto {c.lapses}×</span>}
                  {c.source === "ai" && <span>AI</span>}
                </p>
              </div>
              <div className="flex items-start gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                <IconBtn label="Upravit" onClick={() => setEditing(c)}>
                  <Pencil className="w-3.5 h-3.5" />
                </IconBtn>
                <SuspendBtn c={c} />
              </div>
            </li>
          ))}
        </ul>
        {list.length > limit && (
          <div className="mt-3 text-center">
            <Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + 100)}>
              Zobrazit další ({list.length - limit})
            </Button>
          </div>
        )}
        {!list.length && <p className="text-sm text-ink-3 text-center py-6">Nic neodpovídá filtru.</p>}
      </Card>

      {editing && <CardEditor card={editing} subjectId={subjectId} onClose={() => setEditing(null)} />}
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} className="w-7 h-7 grid place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink">
      {children}
    </button>
  );
}

function SuspendBtn({ c }: { c: CardRow }) {
  const router = useRouter();
  return (
    <IconBtn
      label={c.suspended ? "Obnovit" : "Pozastavit (nezobrazovat)"}
      onClick={async () => {
        await setCardSuspended(c.id, !c.suspended);
        router.refresh();
      }}
    >
      {c.suspended ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
    </IconBtn>
  );
}

export function CardEditor({ card, subjectId, onClose }: { card: CardRow | "new"; subjectId: number; onClose: () => void }) {
  const topics = useTopicsList();
  const isNew = card === "new";
  const [front, setFront] = useState(isNew ? "" : card.front);
  const [back, setBack] = useState(isNew ? "" : card.back);
  const [topicId, setTopicId] = useState<number | null>(isNew ? null : card.topicId);
  const [preview, setPreview] = useState(false);
  const router = useRouter();
  const toast = useToast();
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? "Nová kartička" : "Upravit kartičku"}
      footer={
        <>
          {!isNew && (
            <>
              <Button
                variant="danger"
                className="mr-auto"
                onClick={async () => {
                  if (!confirm("Smazat kartičku?")) return;
                  await deleteCard(card.id);
                  toast("Smazáno", "ok");
                  onClose();
                  router.refresh();
                }}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost"
                title="Začít znovu jako novou"
                onClick={async () => {
                  await resetCard(card.id);
                  toast("Kartička resetována", "ok");
                  onClose();
                  router.refresh();
                }}
              >
                <RotateCcw className="w-4 h-4" /> Reset
              </Button>
            </>
          )}
          <Button
            variant="primary"
            disabled={!front.trim() || !back.trim()}
            onClick={async () => {
              if (isNew) await createCard({ subjectId, topicId, front, back });
              else await updateCard(card.id, { front, back, topicId });
              toast("Uloženo", "ok");
              onClose();
              router.refresh();
            }}
          >
            Uložit
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Téma">
          <Picker
            value={topicId}
            onChange={setTopicId}
            emptyLabel="Bez tématu"
            options={topics.map((t) => ({ value: t.id, label: t.title, group: t.section }))}
            className={inputClass + " h-10"}
          />
        </Field>
        <Field label="Přední strana">
          <textarea value={front} onChange={(e) => setFront(e.target.value)} rows={2} className={inputClass} autoFocus />
        </Field>
        <Field label="Zadní strana">
          {preview ? (
            <div className="rounded-xl border border-line p-3 text-sm min-h-[100px]">
              <Markdown>{back}</Markdown>
            </div>
          ) : (
            <textarea value={back} onChange={(e) => setBack(e.target.value)} rows={5} className={inputClass} />
          )}
        </Field>
        <button onClick={() => setPreview((p) => !p)} className="text-[12px] text-brand-600 hover:underline">
          {preview ? "Upravit" : "Náhled"}
        </button>
      </div>
    </Modal>
  );
}
