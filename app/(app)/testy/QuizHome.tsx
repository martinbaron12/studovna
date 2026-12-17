"use client";

import { Clock, Dumbbell, GraduationCap, ListChecks, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { generateQuestions, startQuiz } from "@/app/actions/quiz";
import Picker from "@/components/Picker";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, Field, ProgressBar, Segmented, inputClass } from "@/components/ui";
import type { ExamInfo } from "@/db/schema";
import { fmtDate } from "@/lib/dates";

type TopicQ = { id: number; title: string; n: number; answered: number; correct: number };
type SectionQ = { id: number; number: string; title: string; questions: number; answered: number; correct: number; topics: TopicQ[] };
type Attempt = { id: number; mode: "practice" | "exam" | "mistakes"; title: string; total: number; score: number | null; startedAt: string; finishedAt: string | null };

type Scope = "all" | "section" | "topic";

export default function QuizHome({
  subjectId,
  initialTopic,
  examInfo,
  totalQuestions,
  wrongCount,
  sections,
  attempts,
}: {
  subjectId: number;
  initialTopic: number | null;
  examInfo: ExamInfo;
  totalQuestions: number;
  wrongCount: number;
  sections: SectionQ[];
  attempts: Attempt[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [scope, setScope] = useState<Scope>(initialTopic ? "topic" : "all");
  const [sectionId, setSectionId] = useState<number | null>(sections[0]?.id ?? null);
  const [topicId, setTopicId] = useState<number | null>(initialTopic);
  const [count, setCount] = useState(10);
  const [examCount, setExamCount] = useState(Math.min(40, Math.max(10, totalQuestions)));
  const [examMin, setExamMin] = useState(examInfo.durationMin ?? 120);
  const [busy, setBusy] = useState<string | null>(null);
  const [genBusy, setGenBusy] = useState(false);
  const pass = examInfo.passPercent ?? 60;

  const allTopics = sections.flatMap((s) => s.topics.map((t) => ({ ...t, section: `${s.number}. ${s.title}` })));
  const scopeTopicIds = scope === "all" ? undefined : scope === "section" ? sections.find((s) => s.id === sectionId)?.topics.map((t) => t.id) : topicId ? [topicId] : [];
  const scopeCount =
    scope === "all" ? totalQuestions : scope === "section" ? (sections.find((s) => s.id === sectionId)?.questions ?? 0) : (allTopics.find((t) => t.id === topicId)?.n ?? 0);

  async function begin(mode: "practice" | "exam" | "mistakes") {
    setBusy(mode);
    const res = await startQuiz({
      subjectId,
      mode,
      topicIds: mode === "practice" ? scopeTopicIds : undefined,
      count: mode === "exam" ? examCount : mode === "mistakes" ? 30 : count,
      timeLimitMin: mode === "exam" ? examMin : null,
    });
    if (res.ok) router.push(`/testy/${res.attemptId}`);
    else {
      toast(res.error, "bad");
      setBusy(null);
    }
  }

  async function generateForTopic() {
    if (!topicId) return;
    setGenBusy(true);
    const res = await generateQuestions(topicId, 8, "stredni");
    setGenBusy(false);
    if (res.ok) {
      toast(`Přidáno ${res.count} otázek ✨`, "ok");
      router.refresh();
    } else toast(res.error, "bad");
  }

  const [now] = useState(() => Date.now());
  const unfinished = attempts.find((a) => !a.finishedAt && now - new Date(a.startedAt).getTime() < 6 * 3600_000);

  return (
    <div className="space-y-6">
      {unfinished && (
        <Link href={`/testy/${unfinished.id}`} className="flex items-center gap-3 rounded-2xl bg-warn-bg text-warn px-4 py-3 text-sm font-medium">
          <Clock className="w-4 h-4" /> Máš rozpracovaný test „{unfinished.title}“ – pokračovat →
        </Link>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Procvičování */}
        <Card className="p-5 flex flex-col lg:col-span-2">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 grid place-items-center">
              <Dumbbell className="w-5 h-5" />
            </span>
            <div>
              <h2 className="font-semibold">Procvičování</h2>
              <p className="text-[12px] text-ink-3">Po každé odpovědi hned vidíš vysvětlení. Přednost mají chyby a nevyzkoušené otázky.</p>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            <Segmented<Scope>
              value={scope}
              onChange={setScope}
              options={[
                { value: "all", label: "Celý předmět" },
                { value: "section", label: "Okruh" },
                { value: "topic", label: "Téma" },
              ]}
            />
            {scope === "section" && (
              <Picker
                value={sectionId}
                onChange={setSectionId}
                options={sections.map((s) => ({ value: s.id, label: `${s.number}. ${s.title}`, hint: `${s.questions} otázek` }))}
                className={inputClass + " h-10"}
              />
            )}
            {scope === "topic" && (
              <Picker
                value={topicId}
                onChange={setTopicId}
                placeholder="Vyber téma…"
                options={allTopics.map((t) => ({ value: t.id, label: t.title, group: t.section, hint: t.n ? `${t.n} otázek` : "zatím bez otázek", muted: !t.n }))}
                className={inputClass + " h-10"}
              />
            )}
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-ink-2">Počet otázek:</span>
              <Segmented<string> size="sm" value={String(count)} onChange={(v) => setCount(Number(v))} options={[5, 10, 20, 30].map((n) => ({ value: String(n), label: String(n) }))} />
              <span className="text-[12px] text-ink-3">k dispozici {scopeCount}</span>
            </div>
          </div>
          <div className="mt-auto pt-5 flex flex-wrap gap-2">
            <Button variant="primary" loading={busy === "practice"} disabled={!scopeCount} onClick={() => begin("practice")}>
              Začít procvičovat
            </Button>
            {scope === "topic" && topicId && (
              <Button variant="soft" loading={genBusy} onClick={generateForTopic}>
                <Sparkles className="w-4 h-4" /> {genBusy ? "Generuji…" : "Vygenerovat 8 nových otázek"}
              </Button>
            )}
          </div>
        </Card>

        <div className="space-y-4">
          {/* Simulace */}
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-primary text-on-primary grid place-items-center">
                <GraduationCap className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-semibold">Zkouška nanečisto</h2>
                <p className="text-[12px] text-ink-3">Na čas, výsledky až na konci. Hranice {pass} %.</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Field label="Otázek">
                <input type="number" min={5} max={200} value={examCount} onChange={(e) => setExamCount(Number(e.target.value))} className={inputClass + " h-9"} />
              </Field>
              <Field label="Minut">
                <input type="number" min={5} max={240} value={examMin} onChange={(e) => setExamMin(Number(e.target.value))} className={inputClass + " h-9"} />
              </Field>
            </div>
            <Button variant="primary" className="mt-4 w-full" loading={busy === "exam"} disabled={totalQuestions < 5} onClick={() => begin("exam")}>
              Spustit simulaci
            </Button>
            {totalQuestions < 5 && <p className="mt-2 text-[12px] text-ink-3">Nejdřív si vygeneruj aspoň pár otázek u témat.</p>}
          </Card>

          {/* Chyby */}
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-bad-bg text-bad grid place-items-center">
                <RotateCcw className="w-5 h-5" />
              </span>
              <div className="flex-1">
                <h2 className="font-semibold">Oprava chyb</h2>
                <p className="text-[12px] text-ink-3">Otázky, které jsi naposledy zodpověděla špatně.</p>
              </div>
              <Badge tone={wrongCount ? "bad" : "ok"}>{wrongCount}</Badge>
            </div>
            <Button className="mt-4 w-full" loading={busy === "mistakes"} disabled={!wrongCount} onClick={() => begin("mistakes")}>
              Opravit chyby
            </Button>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <ListChecks className="w-5 h-5 text-brand-600" />
            <h2 className="font-semibold flex-1">Banka otázek</h2>
            <Link href="/testy/otazky" className="text-[13px] text-brand-600 hover:underline">
              Procházet všechny →
            </Link>
          </div>
          <ul className="space-y-3">
            {sections.map((s) => {
              const acc = s.answered ? s.correct / s.answered : null;
              return (
                <li key={s.id}>
                  <div className="flex items-baseline gap-2 text-sm">
                    <span className="w-5 text-ink-3">{s.number}</span>
                    <span className="flex-1 min-w-0 truncate">{s.title}</span>
                    <span className="text-[12px] text-ink-3 tabular-nums">{s.questions} ot.</span>
                    <span className={`w-12 text-right text-[12px] font-semibold tabular-nums ${acc === null ? "text-ink-3" : acc >= pass / 100 ? "text-ok" : "text-bad"}`}>
                      {acc === null ? "–" : `${Math.round(acc * 100)} %`}
                    </span>
                  </div>
                  <ProgressBar value={acc === null ? 0 : acc * 100} tone={acc !== null && acc >= pass / 100 ? "ok" : "warn"} className="mt-1 ml-7 h-1.5" />
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold mb-3">Historie</h2>
          {attempts.filter((a) => a.finishedAt).length === 0 ? (
            <p className="text-sm text-ink-3">Zatím žádný dokončený test.</p>
          ) : (
            <ul className="divide-y divide-line">
              {attempts
                .filter((a) => a.finishedAt)
                .map((a) => {
                  const pct = a.total ? (a.score ?? 0) / a.total : 0;
                  return (
                    <li key={a.id}>
                      <Link href={`/testy/${a.id}`} className="flex items-center gap-3 py-2 text-sm hover:text-brand-600">
                        <span className="w-6 text-center">{a.mode === "exam" ? "🎓" : a.mode === "mistakes" ? "🔁" : "💪"}</span>
                        <span className="flex-1 min-w-0">
                          <span className="block truncate">{a.title}</span>
                          <span className="block text-[11px] text-ink-3">
                            {fmtDate(a.finishedAt!)} · {a.score}/{a.total}
                          </span>
                        </span>
                        <span className={`font-semibold tabular-nums ${pct >= pass / 100 ? "text-ok" : "text-bad"}`}>{Math.round(pct * 100)} %</span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
