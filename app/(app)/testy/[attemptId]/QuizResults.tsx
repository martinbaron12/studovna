"use client";

import { ArrowLeft, BookOpen, Check, Flag, Layers, MessageCircle, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { createCard } from "@/app/actions/cards";
import { setQuestionFlag, startQuiz } from "@/app/actions/quiz";
import { useToast } from "@/components/Toast";
import { Button, Card, ProgressBar, Ring, Segmented } from "@/components/ui";
import type { Citation } from "@/db/schema";
import { fmtDate } from "@/lib/dates";

type Q = {
  id: number;
  stem: string;
  options: string[];
  correct: number;
  explanation: string;
  lawRef: string;
  citation: Citation | null;
  flagged: boolean;
  topicId: number | null;
  topicTitle: string;
  section: string;
  chosen: number | null;
};

const LETTERS = "abcdefgh";

export default function QuizResults({
  attempt,
  pass,
  questions,
}: {
  attempt: { id: number; mode: string; title: string; score: number; total: number; startedAt: string; finishedAt: string; subjectId: number };
  pass: number;
  questions: Q[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [filter, setFilter] = useState<"wrong" | "all">("wrong");
  const [busy, setBusy] = useState(false);
  const pct = attempt.total ? attempt.score / attempt.total : 0;
  const passed = pct * 100 >= pass;
  const minutes = Math.round((new Date(attempt.finishedAt).getTime() - new Date(attempt.startedAt).getTime()) / 60000);
  const wrong = questions.filter((q) => q.chosen !== q.correct);

  const bySection = useMemo(() => {
    const m = new Map<string, { total: number; ok: number }>();
    for (const q of questions) {
      const v = m.get(q.section) ?? { total: 0, ok: 0 };
      v.total++;
      if (q.chosen === q.correct) v.ok++;
      m.set(q.section, v);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "cs", { numeric: true }));
  }, [questions]);

  async function retryWrong() {
    setBusy(true);
    const res = await startQuiz({ subjectId: attempt.subjectId, mode: "mistakes", count: 50 });
    if (res.ok) router.push(`/testy/${res.attemptId}`);
    else {
      toast(res.error, "bad");
      setBusy(false);
    }
  }

  const shown = filter === "wrong" ? wrong : questions;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/testy" className="w-9 h-9 grid place-items-center rounded-xl hover:bg-surface-2" aria-label="Zpět">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <h1 className="font-semibold flex-1">
          {attempt.title} · {fmtDate(attempt.finishedAt)}
        </h1>
      </div>

      <Card className="p-6 flex flex-col sm:flex-row items-center gap-6">
        <Ring value={pct} size={130} stroke={12} tone={passed ? "ok" : "brand"}>
          <div>
            <div className="text-3xl font-bold tabular-nums">{Math.round(pct * 100)} %</div>
            <div className="text-[12px] text-ink-3">
              {attempt.score}/{attempt.total}
            </div>
          </div>
        </Ring>
        <div className="flex-1 text-center sm:text-left">
          {attempt.mode === "exam" ? (
            <p className={`text-2xl font-serif font-semibold ${passed ? "text-ok" : "text-bad"}`}>{passed ? "Prošla bys! 🎉" : "Tentokrát by to nestačilo"}</p>
          ) : (
            <p className="text-2xl font-serif font-semibold">{pct >= 0.9 ? "Výborně! 🌟" : pct >= pass / 100 ? "Dobrá práce 👍" : "Tohle chce ještě zopakovat 💪"}</p>
          )}
          <p className="mt-1 text-sm text-ink-2">
            Hranice úspěchu {pass} % · čas {minutes} min
          </p>
          <div className="mt-4 flex flex-wrap justify-center sm:justify-start gap-2">
            {wrong.length > 0 && (
              <Button variant="primary" loading={busy} onClick={retryWrong}>
                <RotateCcw className="w-4 h-4" /> Procvičit chyby
              </Button>
            )}
            <Link href="/testy" className="h-10 px-4 inline-flex items-center rounded-xl border border-line text-sm hover:bg-surface-2">
              Nový test
            </Link>
          </div>
        </div>
      </Card>

      {bySection.length > 1 && (
        <Card className="p-5">
          <h2 className="font-semibold mb-3">Podle okruhů</h2>
          <ul className="space-y-2.5">
            {bySection.map(([s, v]) => (
              <li key={s}>
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="flex-1 truncate">{s}</span>
                  <span className="text-[12px] text-ink-3 tabular-nums">
                    {v.ok}/{v.total}
                  </span>
                </div>
                <ProgressBar value={(v.ok / v.total) * 100} tone={v.ok / v.total >= pass / 100 ? "ok" : "bad"} className="mt-1 h-1.5" />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="flex items-center gap-3">
        <h2 className="font-semibold flex-1">Rozbor odpovědí</h2>
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "wrong", label: `Chyby (${wrong.length})` },
            { value: "all", label: `Vše (${questions.length})` },
          ]}
        />
      </div>

      {shown.length === 0 && <p className="text-center text-sm text-ink-3 py-6">Žádné chyby 🎉</p>}
      {shown.map((q) => (
        <ReviewItem key={q.id} q={q} n={questions.indexOf(q) + 1} subjectId={attempt.subjectId} />
      ))}
    </div>
  );
}

function ReviewItem({ q, n, subjectId }: { q: Q; n: number; subjectId: number }) {
  const router = useRouter();
  const toast = useToast();
  const [flagged, setFlagged] = useState(q.flagged);
  const [carded, setCarded] = useState(false);
  const ok = q.chosen === q.correct;

  const explainPrompt = `V testu jsem dostala tuto otázku:\n\n${q.stem}\n${q.options.map((o, i) => `${LETTERS[i]}) ${o}`).join("\n")}\n\nOdpověděla jsem ${
    q.chosen === null ? "nic" : `${LETTERS[q.chosen]})`
  }, správně je ${LETTERS[q.correct]}). Vysvětli mi to podrobněji a ověř v materiálech, jestli je správná odpověď opravdu správně.`;

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <span className={`w-7 h-7 shrink-0 rounded-full grid place-items-center ${ok ? "bg-ok-bg text-ok" : "bg-bad-bg text-bad"}`}>
          {ok ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[12px] text-ink-3">
            {n}. · {q.topicTitle}
          </p>
          <p className="mt-0.5 font-medium whitespace-pre-line">{q.stem}</p>
          <ul className="mt-3 space-y-1.5">
            {q.options.map((o, i) => (
              <li
                key={i}
                className={`flex gap-2 rounded-lg px-3 py-1.5 text-[14px] ${
                  i === q.correct ? "bg-ok-bg text-ink" : i === q.chosen ? "bg-bad-bg text-ink line-through decoration-bad/50" : "text-ink-2"
                }`}
              >
                <span className="font-semibold">{LETTERS[i]})</span> {o}
              </li>
            ))}
          </ul>
          {q.chosen === null && <p className="mt-2 text-[13px] text-warn">Bez odpovědi</p>}
          {q.explanation && <p className="mt-3 text-[14px] text-ink-2 leading-relaxed">{q.explanation}</p>}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-3">
            {q.lawRef && <span className="font-medium text-ink-2">⚖️ {q.lawRef}</span>}
            {q.citation && (
              <Link href={`/knihovna/${q.citation.bookId}?strana=${q.citation.page}`} className="inline-flex items-center gap-1 hover:text-brand-600">
                <BookOpen className="w-3.5 h-3.5" /> {q.citation.title}, s. {q.citation.label}
              </Link>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => router.push(`/zeptej-se?${q.topicId ? `tema=${q.topicId}&` : ""}q=${encodeURIComponent(explainPrompt)}`)}
            >
              <MessageCircle className="w-3.5 h-3.5" /> Vysvětlit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={carded}
              onClick={async () => {
                await createCard({
                  subjectId,
                  topicId: q.topicId,
                  front: q.stem,
                  back: `**${q.options[q.correct]}**${q.explanation ? `\n\n${q.explanation}` : ""}${q.lawRef ? `\n\n_${q.lawRef}_` : ""}`,
                });
                setCarded(true);
                toast("Přidáno do kartiček", "ok");
              }}
            >
              <Layers className="w-3.5 h-3.5" /> {carded ? "V kartičkách" : "Do kartiček"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              title="Otázka je chybná nebo nejasná – vyřadí se z testů"
              onClick={async () => {
                await setQuestionFlag(q.id, !flagged);
                setFlagged(!flagged);
                toast(flagged ? "Otázka vrácena do testů" : "Otázka vyřazena z testů", "ok");
              }}
            >
              <Flag className="w-3.5 h-3.5" fill={flagged ? "currentColor" : "none"} /> {flagged ? "Vyřazena" : "Chybná otázka"}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
