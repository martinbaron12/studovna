"use client";

import { ArrowLeft, ArrowRight, BookOpen, Check, Clock, Flag, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { answerQuestion, finishQuiz } from "@/app/actions/quiz";
import { fmtClock, useNow } from "@/components/timer-store";
import { useToast } from "@/components/Toast";
import { Button, Card, ProgressBar } from "@/components/ui";
import type { Citation } from "@/db/schema";

type Q = { id: number; stem: string; options: string[]; topicTitle: string };
type Reveal = { isCorrect: boolean; correct: number; explanation: string; lawRef: string; citation: Citation | null };

const LETTERS = "abcdefgh";

export default function QuizRunner({
  attempt,
  questions,
  initialAnswers,
}: {
  attempt: { id: number; mode: "practice" | "exam" | "mistakes"; title: string; startedAt: string; timeLimitSec: number | null };
  questions: Q[];
  initialAnswers: Record<number, number | null>;
}) {
  const router = useRouter();
  const toast = useToast();
  const exam = attempt.mode === "exam";
  const [answers, setAnswers] = useState<Record<number, number | null>>(initialAnswers);
  const [reveals, setReveals] = useState<Record<number, Reveal>>({});
  const [idx, setIdx] = useState(() => {
    const first = questions.findIndex((q) => initialAnswers[q.id] === undefined);
    return first < 0 ? 0 : first;
  });
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const [finishing, setFinishing] = useState(false);
  const shownAt = useRef(0);
  const now = useNow(exam && !!attempt.timeLimitSec);
  const q = questions[idx];

  useEffect(() => {
    shownAt.current = Date.now();
  }, [idx]);

  const deadline = attempt.timeLimitSec ? new Date(attempt.startedAt).getTime() + attempt.timeLimitSec * 1000 : null;
  const remaining = deadline && now ? deadline - now : null;

  async function finish(auto = false) {
    if (finishing) return;
    if (!auto && exam) {
      const missing = questions.filter((x) => answers[x.id] === undefined || answers[x.id] === null).length;
      if (missing && !confirm(`Nezodpovězeno ${missing} otázek. Opravdu odevzdat?`)) return;
    }
    setFinishing(true);
    await finishQuiz(attempt.id);
    router.refresh();
  }

  useEffect(() => {
    if (remaining === null || remaining > 0 || finishing) return;
    const t = setTimeout(() => {
      toast("Čas vypršel – test se odevzdal.", "info");
      void finish(true);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  async function choose(i: number) {
    if (!q) return;
    if (!exam && reveals[q.id]) return;
    setAnswers((a) => ({ ...a, [q.id]: i }));
    const seconds = (Date.now() - shownAt.current) / 1000;
    try {
      const res = await answerQuestion(attempt.id, q.id, i, seconds);
      if (res.reveal) setReveals((r) => ({ ...r, [q.id]: { isCorrect: res.isCorrect, correct: res.correct, explanation: res.explanation, lawRef: res.lawRef, citation: res.citation } }));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Odpověď se neuložila", "bad");
    }
  }

  // klávesy a–e / 1–5, šipky
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      const li = LETTERS.indexOf(k);
      const ni = Number(k) - 1;
      if (q && li >= 0 && li < q.options.length) choose(li);
      else if (q && ni >= 0 && ni < q.options.length) choose(ni);
      else if (e.key === "ArrowRight" || (e.key === "Enter" && !exam && reveals[q?.id])) next();
      else if (e.key === "ArrowLeft" && exam) setIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function next() {
    if (idx < questions.length - 1) setIdx(idx + 1);
    else if (!exam) void finish();
  }

  if (!q) return <p>Test neobsahuje otázky.</p>;
  const answeredCount = questions.filter((x) => answers[x.id] !== undefined && answers[x.id] !== null).length;
  const rev = reveals[q.id];
  const chosen = answers[q.id];

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <Link href="/testy" className="w-9 h-9 grid place-items-center rounded-xl hover:bg-surface-2" aria-label="Zpět na testy">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="font-semibold truncate">{attempt.title}</h1>
          <ProgressBar value={exam ? answeredCount : idx + (rev ? 1 : 0)} max={questions.length} className="mt-1.5" />
        </div>
        {remaining !== null && (
          <span
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-sm font-semibold tabular-nums ${
              remaining < 5 * 60_000 ? "bg-bad-bg text-bad" : "bg-surface-2 text-ink"
            }`}
          >
            <Clock className="w-4 h-4" /> {fmtClock(Math.max(0, remaining))}
          </span>
        )}
      </div>

      <Card className="p-5 sm:p-7 animate-pop" key={q.id}>
        <div className="flex items-center gap-2 text-[12px] text-ink-3 mb-3">
          <span className="font-semibold text-ink-2">
            Otázka {idx + 1} z {questions.length}
          </span>
          {!exam && q.topicTitle && <span className="truncate">· {q.topicTitle}</span>}
          {exam && (
            <button
              onClick={() =>
                setMarked((m) => {
                  const n = new Set(m);
                  if (n.has(q.id)) n.delete(q.id);
                  else n.add(q.id);
                  return n;
                })
              }
              className={`ml-auto inline-flex items-center gap-1 ${marked.has(q.id) ? "text-warn font-medium" : "hover:text-ink"}`}
            >
              <Flag className="w-3.5 h-3.5" fill={marked.has(q.id) ? "currentColor" : "none"} /> {marked.has(q.id) ? "Označeno" : "Vrátit se později"}
            </button>
          )}
        </div>
        <p className="font-serif text-[19px] leading-relaxed whitespace-pre-line">{q.stem}</p>

        <div className="mt-5 space-y-2">
          {q.options.map((opt, i) => {
            const isChosen = chosen === i;
            let cls = "border-line hover:border-brand-300 hover:bg-brand-50/40";
            let icon: React.ReactNode = null;
            if (rev) {
              if (i === rev.correct) {
                cls = "border-ok bg-ok-bg";
                icon = <Check className="w-4 h-4 text-ok" />;
              } else if (isChosen) {
                cls = "border-bad bg-bad-bg";
                icon = <X className="w-4 h-4 text-bad" />;
              } else cls = "border-line opacity-60";
            } else if (isChosen) cls = "border-brand-500 bg-brand-50 ring-1 ring-brand-500";
            return (
              <button
                key={i}
                onClick={() => choose(i)}
                disabled={!!rev}
                className={`w-full flex items-start gap-3 rounded-xl border px-4 py-3 text-left text-[15px] transition-colors ${cls}`}
              >
                <span
                  className={`w-6 h-6 shrink-0 rounded-full grid place-items-center text-[12px] font-semibold ${
                    isChosen && !rev ? "bg-primary text-on-primary" : "bg-surface-2 text-ink-2"
                  }`}
                >
                  {LETTERS[i]}
                </span>
                <span className="flex-1 pt-0.5">{opt}</span>
                {icon}
              </button>
            );
          })}
        </div>

        {rev && (
          <div className={`mt-5 rounded-xl p-4 animate-pop ${rev.isCorrect ? "bg-ok-bg" : "bg-bad-bg"}`}>
            <p className={`font-semibold ${rev.isCorrect ? "text-ok" : "text-bad"}`}>{rev.isCorrect ? "Správně! 🎉" : `Špatně – správně je ${LETTERS[rev.correct]})`}</p>
            {rev.explanation && <p className="mt-1.5 text-[14px] text-ink leading-relaxed">{rev.explanation}</p>}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
              {rev.lawRef && <span className="font-medium">⚖️ {rev.lawRef}</span>}
              {rev.citation && (
                <Link href={`/knihovna/${rev.citation.bookId}?strana=${rev.citation.page}`} target="_blank" className="inline-flex items-center gap-1 hover:text-brand-600">
                  <BookOpen className="w-3.5 h-3.5" /> {rev.citation.title}, s. {rev.citation.label}
                </Link>
              )}
            </div>
          </div>
        )}
      </Card>

      <div className="mt-4 flex items-center gap-2">
        {exam && (
          <Button variant="ghost" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0}>
            <ArrowLeft className="w-4 h-4" /> Předchozí
          </Button>
        )}
        <div className="flex-1" />
        {exam ? (
          <>
            {idx < questions.length - 1 && (
              <Button variant="secondary" onClick={() => setIdx(idx + 1)}>
                Další <ArrowRight className="w-4 h-4" />
              </Button>
            )}
            <Button variant="primary" loading={finishing} onClick={() => finish()}>
              Odevzdat test
            </Button>
          </>
        ) : (
          <Button variant="primary" disabled={!rev} loading={finishing} onClick={next}>
            {idx < questions.length - 1 ? (
              <>
                Další otázka <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              "Zobrazit výsledek"
            )}
          </Button>
        )}
      </div>

      {exam && (
        <Card className="mt-5 p-4">
          <p className="text-[12px] text-ink-3 mb-2">
            Zodpovězeno {answeredCount} z {questions.length}
            {marked.size > 0 && ` · označeno ${marked.size}`}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {questions.map((x, i) => {
              const a = answers[x.id] !== undefined && answers[x.id] !== null;
              return (
                <button
                  key={x.id}
                  onClick={() => setIdx(i)}
                  className={`w-8 h-8 rounded-lg text-[12px] font-medium tabular-nums relative ${
                    i === idx ? "ring-2 ring-brand-500" : ""
                  } ${a ? "bg-brand-500 text-white" : "bg-surface-2 text-ink-2 hover:bg-line"}`}
                >
                  {i + 1}
                  {marked.has(x.id) && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-warn" />}
                </button>
              );
            })}
          </div>
        </Card>
      )}
      <p className="mt-3 text-center text-[11px] text-ink-3 hidden sm:block">Klávesy: a–e nebo 1–5 = odpověď · → další</p>
    </div>
  );
}
