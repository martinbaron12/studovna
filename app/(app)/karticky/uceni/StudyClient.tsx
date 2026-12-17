"use client";

import { ArrowLeft, MessageCircle, Pencil, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { reviewCard, updateCard, type StudyCard } from "@/app/actions/cards";
import Markdown from "@/components/Markdown";
import { useToast } from "@/components/Toast";
import { Button, Card, Modal, ProgressBar, inputClass } from "@/components/ui";
import { previewInterval, type Grade } from "@/lib/srs";

const GRADES: { grade: Grade; label: string; key: string; cls: string }[] = [
  { grade: 1, label: "Znovu", key: "1", cls: "bg-bad-bg text-bad hover:brightness-95" },
  { grade: 2, label: "Těžké", key: "2", cls: "bg-warn-bg text-warn hover:brightness-95" },
  { grade: 3, label: "Dobře", key: "3", cls: "bg-ok-bg text-ok hover:brightness-95" },
  { grade: 4, label: "Snadné", key: "4", cls: "bg-brand-50 text-brand-700 hover:bg-brand-100" },
];

export default function StudyClient({
  initialQueue,
  topic,
  cram,
}: {
  initialQueue: StudyCard[];
  subjectId?: number;
  topic: { id: number; title: string } | null;
  cram: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [queue, setQueue] = useState(initialQueue);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const [stats, setStats] = useState({ 1: 0, 2: 0, 3: 0, 4: 0 } as Record<Grade, number>);
  const [editing, setEditing] = useState(false);
  const shownAt = useRef(0);
  const startedAt = useRef(0);
  const [sessionMin, setSessionMin] = useState(0);
  const total = initialQueue.length;
  const card = queue[0];

  useEffect(() => {
    const now = Date.now();
    shownAt.current = now;
    if (!startedAt.current) startedAt.current = now;
  }, [card?.id]);

  const grade = useCallback(
    async (g: Grade) => {
      if (!card || !flipped) return;
      const seconds = Math.min(120, (Date.now() - shownAt.current) / 1000);
      setFlipped(false);
      setStats((s) => ({ ...s, [g]: s[g] + 1 }));
      setQueue((q) => {
        const [first, ...rest] = q;
        if (g === 1) {
          // zapomenutou kartu vrátíme do fronty o pár míst dál
          const pos = Math.min(rest.length, 4);
          return [...rest.slice(0, pos), { ...first, reps: 0, isNew: false }, ...rest.slice(pos)];
        }
        return rest;
      });
      if (g !== 1) setDone((d) => d + 1);
      setSessionMin(Math.round((Date.now() - startedAt.current) / 60000));
      try {
        await reviewCard(card.id, g, seconds);
      } catch {
        toast("Hodnocení se nepodařilo uložit", "bad");
      }
    },
    [card, flipped, toast],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing) return;
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (!flipped) setFlipped(true);
        else grade(3);
      } else if (flipped && ["1", "2", "3", "4"].includes(e.key)) {
        grade(Number(e.key) as Grade);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flipped, grade, editing]);

  const header = (
    <div className="flex items-center gap-3 mb-5">
      <Link href="/karticky" className="w-9 h-9 grid place-items-center rounded-xl hover:bg-surface-2" aria-label="Zpět">
        <ArrowLeft className="w-4 h-4" />
      </Link>
      <div className="flex-1 min-w-0">
        <h1 className="font-semibold truncate">{topic ? topic.title : cram ? "Všechny kartičky (náhodně)" : "Opakování kartiček"}</h1>
        <ProgressBar value={done} max={Math.max(1, total)} className="mt-1.5" />
      </div>
      <span className="text-sm text-ink-3 tabular-nums">
        {done}/{total}
      </span>
    </div>
  );

  if (!card) {
    const reviewed = stats[1] + stats[2] + stats[3] + stats[4];
    const minutes = sessionMin;
    return (
      <div className="max-w-xl mx-auto">
        {header}
        <Card className="p-8 text-center">
          <div className="text-5xl">{total ? "🎉" : "✨"}</div>
          <h2 className="mt-3 font-serif text-2xl font-semibold">{total ? "Hotovo, skvělá práce!" : "Nic k opakování"}</h2>
          {total > 0 ? (
            <>
              <p className="mt-2 text-sm text-ink-2">
                {reviewed} hodnocení{minutes > 0 && ` za ${minutes} min`}. Další dávka přijde podle plánu.
              </p>
              <div className="mt-5 grid grid-cols-4 gap-2 text-center">
                {GRADES.map((g) => (
                  <div key={g.grade} className={`rounded-xl py-2 ${g.cls}`}>
                    <p className="text-xl font-bold tabular-nums">{stats[g.grade]}</p>
                    <p className="text-[11px]">{g.label}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-ink-2">Všechny kartičky jsou zopakované. Můžeš si projet všechny náhodně nebo si vytvořit nové.</p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link href="/karticky" className="h-10 px-4 inline-flex items-center rounded-xl border border-line text-sm hover:bg-surface-2">
              Zpět na kartičky
            </Link>
            <Link href="/" className="h-10 px-4 inline-flex items-center rounded-xl bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover">
              Na přehled
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      {header}

      <div className="flip select-none" onClick={() => !flipped && setFlipped(true)}>
        <div className={`flip-inner relative ${flipped ? "flipped" : ""}`} style={{ minHeight: 340 }}>
          {/* přední strana */}
          <Card className="flip-face absolute inset-0 p-6 sm:p-10 flex flex-col cursor-pointer shadow-sm">
            <CardMeta card={card} />
            <div className="flex-1 grid place-items-center text-center">
              <p className="font-serif text-xl sm:text-2xl leading-snug">{card.front}</p>
            </div>
            <p className="text-center text-[12px] text-ink-3">Klikni nebo zmáčkni mezerník pro otočení</p>
          </Card>
          {/* zadní strana */}
          <Card className="flip-face flip-back absolute inset-0 p-6 sm:p-8 flex flex-col overflow-y-auto shadow-sm">
            <CardMeta card={card} />
            <p className="text-[14px] text-ink-3 text-center mb-3">{card.front}</p>
            <div className="border-t border-line pt-4 flex-1 text-[16px] font-serif">
              <Markdown>{card.back}</Markdown>
            </div>
            {card.citation && (
              <Link
                href={`/knihovna/${card.citation.bookId}?strana=${card.citation.page}`}
                onClick={(e) => e.stopPropagation()}
                className="mt-3 text-[12px] text-ink-3 hover:text-brand-600"
              >
                📖 {card.citation.title}, s. {card.citation.label}
              </Link>
            )}
          </Card>
        </div>
      </div>

      <div className="mt-5 min-h-[76px]">
        {flipped ? (
          <div className="grid grid-cols-4 gap-2 animate-pop">
            {GRADES.map((g) => (
              <button key={g.grade} onClick={() => grade(g.grade)} className={`rounded-2xl py-2.5 font-medium transition ${g.cls}`}>
                <span className="block text-[15px]">{g.label}</span>
                <span className="block text-[11px] opacity-75">
                  {previewInterval(card, g.grade)} · <kbd className="font-sans">{g.key}</kbd>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <Button variant="primary" size="lg" className="w-full" onClick={() => setFlipped(true)}>
            Ukázat odpověď
          </Button>
        )}
      </div>

      <div className="mt-4 flex justify-center gap-1">
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
          <Pencil className="w-3.5 h-3.5" /> Upravit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            router.push(
              `/zeptej-se?${card.topicId ? `tema=${card.topicId}&` : ""}q=${encodeURIComponent(`Vysvětli mi podrobněji tuto kartičku:\n\nOtázka: ${card.front}\nOdpověď: ${card.back}`)}`,
            )
          }
        >
          <MessageCircle className="w-3.5 h-3.5" /> Vysvětlit
        </Button>
        {flipped && (
          <Button size="sm" variant="ghost" onClick={() => setFlipped(false)}>
            <RotateCcw className="w-3.5 h-3.5" /> Otočit zpět
          </Button>
        )}
      </div>
      <p className="mt-3 text-center text-[11px] text-ink-3 hidden sm:block">Klávesy: mezerník = otočit · 1–4 = hodnocení</p>

      {editing && (
        <EditModal
          card={card}
          onClose={() => setEditing(false)}
          onSaved={(front, back) => setQueue((q) => q.map((c) => (c.id === card.id ? { ...c, front, back } : c)))}
        />
      )}
    </div>
  );
}

function CardMeta({ card }: { card: StudyCard }) {
  return (
    <div className="flex items-center gap-2 text-[11px] text-ink-3 mb-2">
      {card.isNew ? <span className="px-1.5 rounded bg-ok-bg text-ok font-semibold">NOVÁ</span> : card.lapses > 1 && <span className="text-warn">zapomenuto {card.lapses}×</span>}
      <span className="truncate">{card.topicTitle}</span>
    </div>
  );
}

function EditModal({ card, onClose, onSaved }: { card: StudyCard; onClose: () => void; onSaved: (f: string, b: string) => void }) {
  const [front, setFront] = useState(card.front);
  const [back, setBack] = useState(card.back);
  return (
    <Modal
      open
      onClose={onClose}
      title="Upravit kartičku"
      footer={
        <Button
          variant="primary"
          onClick={async () => {
            await updateCard(card.id, { front, back });
            onSaved(front, back);
            onClose();
          }}
        >
          Uložit
        </Button>
      }
    >
      <div className="space-y-3">
        <textarea value={front} onChange={(e) => setFront(e.target.value)} rows={2} className={inputClass} />
        <textarea value={back} onChange={(e) => setBack(e.target.value)} rows={6} className={inputClass} />
      </div>
    </Modal>
  );
}
