import { desc, eq, sql } from "drizzle-orm";
import Link from "next/link";

import { getDb, schema } from "@/db";
import Heatmap from "@/components/Heatmap";
import { Card, PageHeader, ProgressBar } from "@/components/ui";
import { addDays, dayKey, daysUntil, fmtDate, fmtMinutes, nowMs } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import { computeStreak, getActivity, getSyllabus, getTopicMetrics } from "@/lib/stats";
import { getCurrentSubject } from "@/lib/subject";
import { plural } from "@/lib/text";
import SessionLog from "./SessionLog";

export const metadata = { title: "Plán a statistiky" };

const KIND_LABEL: Record<string, string> = { focus: "Pomodoro", reading: "Studium (stopky)", cards: "Kartičky", quiz: "Testy", manual: "Ručně zapsáno" };

export default async function StatsPage() {
  const subject = (await getCurrentSubject())!;
  const db = await getDb();
  const [activity, settings, { sections, topics }, metrics, sessions, byKind, byTopic, weeklyAcc] = await Promise.all([
    getActivity(371),
    getSettings(),
    getSyllabus(subject.id),
    getTopicMetrics(subject.id),
    db
      .select({
        id: schema.studySessions.id,
        kind: schema.studySessions.kind,
        minutes: schema.studySessions.minutes,
        startedAt: schema.studySessions.startedAt,
        note: schema.studySessions.note,
        topicTitle: schema.topics.title,
      })
      .from(schema.studySessions)
      .leftJoin(schema.topics, eq(schema.topics.id, schema.studySessions.topicId))
      .orderBy(desc(schema.studySessions.startedAt))
      .limit(40),
    db.execute<{ kind: string; minutes: number }>(sql`
      select kind, sum(minutes)::float as minutes from study_sessions
      where started_at > now() - interval '30 days' and (subject_id = ${subject.id} or subject_id is null) group by kind order by 2 desc`),
    db.execute<{ topic_id: number; minutes: number }>(sql`
      select topic_id, sum(minutes)::float as minutes from study_sessions where topic_id is not null group by topic_id`),
    db.execute<{ week: string; answered: number; correct: number }>(sql`
      select to_char(date_trunc('week', a.answered_at at time zone 'Europe/Prague'), 'YYYY-MM-DD') as week,
             count(*)::int as answered, sum(case when a.is_correct then 1 else 0 end)::int as correct
      from quiz_answers a join quiz_attempts t on t.id = a.attempt_id
      where t.subject_id = ${subject.id} and a.answered_at > now() - interval '12 weeks'
      group by 1 order by 1`),
  ]);

  const today = dayKey();
  let total30 = 0;
  let activeDays30 = 0;
  for (let i = 0; i < 30; i++) {
    const v = activity.get(addDays(today, -i));
    if (v) {
      total30 += v.minutes;
      if (v.minutes >= 10 || v.reviews >= 10 || v.answers >= 5) activeDays30++;
    }
  }
  const allMinutes = [...activity.values()].reduce((a, v) => a + v.minutes, 0);
  const streak = computeStreak(activity);

  // tempo: témata označená jako naučená za posledních 14 dní (podle lastStudiedAt u learned/mastered)
  const learned = topics.filter((t) => t.status === "learned" || t.status === "mastered");
  const recentLearned = learned.filter((t) => t.lastStudiedAt && t.lastStudiedAt.getTime() > nowMs() - 14 * 86400_000).length;
  const remaining = topics.length - learned.length;
  const pace = recentLearned / 14; // témat za den
  const daysLeft = daysUntil(subject.examDate);
  const finishIn = pace > 0 ? Math.ceil(remaining / pace) : null;
  const finishDate = finishIn !== null ? addDays(today, finishIn) : null;
  const target = daysLeft && daysLeft > 0 ? addDays(today, Math.floor(daysLeft * 0.8)) : null;

  const topicMinutes = new Map(byTopic.rows.map((r) => [Number(r.topic_id), Number(r.minutes)]));
  const sectionRows = sections.map((s) => {
    const ts = topics.filter((t) => t.sectionId === s.id);
    const ms = ts.map((t) => metrics.get(t.id));
    const answered = ms.reduce((a, m) => a + (m?.answered ?? 0), 0);
    const correct = ms.reduce((a, m) => a + (m?.correct ?? 0), 0);
    return {
      id: s.id,
      label: `${s.number}. ${s.title}`,
      coverage: ts.length ? ts.filter((t) => t.status === "learned" || t.status === "mastered").length / ts.length : 0,
      confidence: ts.length ? ts.reduce((a, t) => a + t.confidence, 0) / ts.length : 0,
      accuracy: answered ? correct / answered : null,
      minutes: ts.reduce((a, t) => a + (topicMinutes.get(t.id) ?? 0), 0),
      cards: ms.reduce((a, m) => a + (m?.cards ?? 0), 0),
    };
  });
  const kindMax = Math.max(1, ...byKind.rows.map((r) => Number(r.minutes)));
  const pass = subject.examInfo.passPercent ?? 60;

  return (
    <>
      <PageHeader title="Plán a statistiky" subtitle={`${subject.emoji} ${subject.name}`} />
      <div className="space-y-6">
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Za 30 dní", value: fmtMinutes(total30), sub: `${activeDays30} aktivních dní` },
            { label: "Průměr / den", value: fmtMinutes(total30 / 30), sub: `cíl ${fmtMinutes(settings.dailyGoalMin)}` },
            { label: "Série", value: `${streak.streak} 🔥`, sub: `rekord ${streak.best} ${plural(streak.best, "den", "dny", "dní")}` },
            { label: "Celkem", value: fmtMinutes(allMinutes), sub: "za poslední rok" },
          ].map((s) => (
            <Card key={s.label} className="p-4">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">{s.label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{s.value}</p>
              <p className="text-[12px] text-ink-3">{s.sub}</p>
            </Card>
          ))}
        </div>

        <Card className="p-5">
          <h2 className="font-semibold mb-1">Plán do zkoušky</h2>
          {!subject.examDate ? (
            <p className="text-sm text-ink-2">
              Nastav si datum zkoušky v{" "}
              <Link href="/nastaveni" className="text-brand-600 hover:underline">
                Nastavení
              </Link>{" "}
              a ukážu ti, jestli to stíháš.
            </p>
          ) : (
            <div className="grid gap-5 md:grid-cols-[1fr_1.2fr] items-center">
              <div className="space-y-1.5 text-sm text-ink-2">
                <p>
                  Zkouška <strong className="text-ink">{fmtDate(subject.examDate)}</strong> · zbývá <strong className="text-ink">{daysLeft}</strong>{" "}
                  {plural(daysLeft ?? 0, "den", "dny", "dní")}
                </p>
                <p>
                  Neprobráno <strong className="text-ink">{remaining}</strong> z {topics.length} témat
                </p>
                {target && (
                  <p>
                    Doporučení: probrat vše do <strong className="text-ink">{fmtDate(target)}</strong>, zbytek času opakovat a dělat simulace.
                  </p>
                )}
                <p>
                  Tvoje tempo (14 dní): <strong className="text-ink">{(pace * 7).toFixed(1).replace(".", ",")}</strong> témat týdně
                  {finishDate && remaining > 0 && (
                    <>
                      {" "}
                      → hotovo kolem <strong className={target && finishDate > target ? "text-bad" : "text-ok"}>{fmtDate(finishDate)}</strong>
                    </>
                  )}
                </p>
                {target && remaining > 0 && (
                  <p className={finishDate && finishDate <= target ? "text-ok font-medium" : "text-warn font-medium"}>
                    {finishDate && finishDate <= target
                      ? "Stíháš s rezervou 👍"
                      : `Potřebné tempo: ${Math.ceil((remaining / Math.max(1, daysUntil(target) ?? 1)) * 7)} témat týdně.`}
                  </p>
                )}
              </div>
              <Timeline today={today} target={target} exam={subject.examDate} finish={remaining > 0 ? finishDate : null} />
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold mb-3">Aktivita za rok</h2>
          <Heatmap activity={activity} weeks={53} goal={settings.dailyGoalMin} />
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="font-semibold mb-3">Jak trávíš čas (30 dní)</h2>
            {byKind.rows.length === 0 ? (
              <p className="text-sm text-ink-3">Zatím žádná data – spusť časovač vlevo dole.</p>
            ) : (
              <ul className="space-y-2.5">
                {byKind.rows.map((r) => (
                  <li key={r.kind}>
                    <div className="flex text-sm">
                      <span className="flex-1">{KIND_LABEL[r.kind] ?? r.kind}</span>
                      <span className="tabular-nums text-ink-2">{fmtMinutes(Number(r.minutes))}</span>
                    </div>
                    <ProgressBar value={Number(r.minutes)} max={kindMax} className="mt-1 h-1.5" />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="font-semibold mb-3">Úspěšnost v testech po týdnech</h2>
            {weeklyAcc.rows.length === 0 ? (
              <p className="text-sm text-ink-3">Zatím žádné testy.</p>
            ) : (
              <div className="relative">
                <div className="flex items-end gap-2 h-36">
                  {weeklyAcc.rows.map((w) => {
                    const acc = Number(w.correct) / Number(w.answered);
                    return (
                      <div key={w.week} className="flex-1 h-full flex flex-col justify-end items-center" title={`Týden od ${fmtDate(w.week)}: ${Math.round(acc * 100)} % z ${w.answered} odpovědí`}>
                        <span className="text-[10px] text-ink-3 tabular-nums mb-0.5">{Math.round(acc * 100)}</span>
                        <div className={`w-full max-w-8 rounded-t-[4px] ${acc >= pass / 100 ? "bg-ok" : "bg-warn"}`} style={{ height: `${acc * 100}%` }} />
                      </div>
                    );
                  })}
                </div>
                <div className="absolute inset-x-0 border-t border-dashed border-ink-3/60" style={{ bottom: `${pass}%` }}>
                  <span className="absolute right-0 -top-4 text-[10px] text-ink-3">hranice {pass} %</span>
                </div>
                <div className="flex gap-2 mt-1">
                  {weeklyAcc.rows.map((w) => (
                    <span key={w.week} className="flex-1 text-center text-[10px] text-ink-3">
                      {w.week.slice(8, 10)}.{w.week.slice(5, 7)}.
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>

        <Card className="p-5 overflow-x-auto">
          <h2 className="font-semibold mb-3">Okruhy</h2>
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-[12px] text-ink-3">
                <th className="font-medium pb-2">Okruh</th>
                <th className="font-medium pb-2 w-32">Probráno</th>
                <th className="font-medium pb-2 w-24 text-right">Jistota</th>
                <th className="font-medium pb-2 w-24 text-right">Testy</th>
                <th className="font-medium pb-2 w-24 text-right">Kartičky</th>
                <th className="font-medium pb-2 w-24 text-right">Čas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sectionRows.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3">
                    <Link href={`/sylabus#okruh-${r.id}`} className="hover:text-brand-600">
                      {r.label}
                    </Link>
                  </td>
                  <td className="py-2">
                    <div className="flex items-center gap-2">
                      <ProgressBar value={r.coverage * 100} className="flex-1 h-1.5" tone={r.coverage === 1 ? "ok" : "brand"} />
                      <span className="text-[12px] tabular-nums w-9 text-right">{Math.round(r.coverage * 100)} %</span>
                    </div>
                  </td>
                  <td className="py-2 text-right tabular-nums">{r.confidence ? r.confidence.toFixed(1).replace(".", ",") : "–"}</td>
                  <td className={`py-2 text-right tabular-nums ${r.accuracy === null ? "text-ink-3" : r.accuracy >= pass / 100 ? "text-ok" : "text-bad"}`}>
                    {r.accuracy === null ? "–" : `${Math.round(r.accuracy * 100)} %`}
                  </td>
                  <td className="py-2 text-right tabular-nums">{r.cards || "–"}</td>
                  <td className="py-2 text-right tabular-nums text-ink-2">{r.minutes ? fmtMinutes(r.minutes) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <SessionLog
          subjectId={subject.id}
          sessions={sessions.map((s) => ({
            id: s.id,
            kind: KIND_LABEL[s.kind] ?? s.kind,
            minutes: s.minutes,
            startedAt: s.startedAt.toISOString(),
            note: s.note,
            topicTitle: s.topicTitle,
          }))}
        />
      </div>
    </>
  );
}

function Timeline({ today, target, exam, finish }: { today: string; target: string | null; exam: string; finish: string | null }) {
  const start = today;
  const end = finish && finish > exam ? finish : exam;
  const span = Math.max(1, (new Date(end).getTime() - new Date(start).getTime()) / 86400_000);
  const pos = (d: string) => `${Math.max(0, Math.min(100, ((new Date(d).getTime() - new Date(start).getTime()) / 86400_000 / span) * 100))}%`;
  return (
    <div className="pt-8 pb-10 px-2">
      <div className="relative h-2 rounded-full bg-surface-2">
        {target && <div className="absolute inset-y-0 left-0 rounded-full bg-brand-200" style={{ width: pos(target) }} />}
        {target && <div className="absolute inset-y-0 rounded-r-full bg-ok-bg" style={{ left: pos(target), width: `calc(${pos(exam)} - ${pos(target)})` }} />}
        <Marker at="0%" label="dnes" tone="ink" />
        {target && <Marker at={pos(target)} label={`opakování od ${fmtDate(target)}`} tone="brand" below />}
        <Marker at={pos(exam)} label={`zkouška ${fmtDate(exam)}`} tone="ok" />
        {finish && <Marker at={pos(finish)} label={`tvé tempo: ${fmtDate(finish)}`} tone={finish > (target ?? exam) ? "bad" : "brand"} below />}
      </div>
    </div>
  );
}

function Marker({ at, label, tone, below }: { at: string; label: string; tone: "ink" | "brand" | "ok" | "bad"; below?: boolean }) {
  const colors = { ink: "bg-ink", brand: "bg-brand-500", ok: "bg-ok", bad: "bg-bad" };
  // u krajů osy zarovnat popisek dovnitř, ať nepřeteče mimo kartu
  const pct = parseFloat(at);
  const align = pct < 15 ? "-left-1.5" : pct > 85 ? "right-0 text-right" : "left-0 -translate-x-1/2";
  return (
    <div className="absolute top-1/2 -translate-y-1/2" style={{ left: at }}>
      <div className={`w-3 h-3 -ml-1.5 rounded-full ring-2 ring-surface ${colors[tone]}`} />
      <span className={`absolute ${below ? "top-4" : "bottom-4"} ${align} whitespace-nowrap text-[11px] text-ink-2`}>{label}</span>
    </div>
  );
}
