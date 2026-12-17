import { ArrowRight, CalendarClock, Flame, Layers, ListChecks, MessageCircle, Sparkles, Target } from "lucide-react";
import Link from "next/link";

import Heatmap from "@/components/Heatmap";
import { Badge, Card, ProgressBar, Ring, StatusBar } from "@/components/ui";
import WeekBars from "@/components/WeekBars";
import { TZ, fmtDate, fmtDateLong, fmtMinutes, fmtRelative } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import { getDashboard, getWeakTopics } from "@/lib/stats";
import { getCurrentSubject } from "@/lib/subject";
import { plural } from "@/lib/text";
import { greeting, tipOfDay } from "@/lib/tips";
import ReviewTopicButton from "./ReviewTopicButton";

export const metadata = { title: "Přehled" };

export default async function Dashboard() {
  const subject = (await getCurrentSubject())!;
  const [d, settings, weak] = await Promise.all([getDashboard(subject.id, subject.examDate), getSettings(), getWeakTopics(subject.id)]);

  const hour = Number(new Intl.DateTimeFormat("cs-CZ", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(new Date());
  const tip = tipOfDay(today);
  const goal = settings.dailyGoalMin;
  const todayMin = Math.round(d.todayAct.minutes);
  const pass = subject.examInfo.passPercent ?? 60;

  const newPerDay = d.perDay !== null ? Math.max(1, Math.ceil(d.perDay)) : 2;
  const suggestNew = d.nextNew.slice(0, Math.max(0, newPerDay - d.inProgress.length));
  const planItems = d.cards.due + d.cards.fresh + d.reviewTopics.length + d.inProgress.length + suggestNew.length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm text-ink-3 first-letter:uppercase">{fmtDateLong(new Date())}</p>
          <h1 className="mt-0.5 font-serif text-3xl sm:text-4xl font-semibold tracking-tight">
            {greeting(hour)}
            {settings.name ? `, ${settings.name}` : ""} 👋
          </h1>
        </div>
        <Link
          href="/zeptej-se"
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-primary text-on-primary text-sm font-medium shadow-sm hover:bg-primary-hover"
        >
          <Sparkles className="w-4 h-4" /> Zeptat se AI
        </Link>
      </header>

      {/* --- Horní karty --- */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card className="p-5 flex items-center gap-5">
          <div className="w-[88px] h-[88px] shrink-0 rounded-2xl bg-brand-50 text-brand-700 grid place-items-center text-center">
            {d.daysLeft === null ? (
              <CalendarClock className="w-8 h-8" />
            ) : (
              <div>
                <div className="text-[34px] leading-none font-bold tabular-nums">{Math.max(0, d.daysLeft)}</div>
                <div className="text-[11px] mt-1 font-medium">{plural(Math.max(0, d.daysLeft), "den", "dny", "dní")}</div>
              </div>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Zkouška</p>
            {subject.examDate ? (
              <>
                <p className="mt-0.5 font-semibold text-lg">{fmtDate(subject.examDate)}</p>
                <p className="text-sm text-ink-2">
                  {d.daysLeft! < 0
                    ? "Zkouška už proběhla – nastav nový termín."
                    : d.perDay !== null && d.covered < d.total
                      ? `Tempo: ~${d.perDay < 1 ? (d.perDay * 7).toFixed(1).replace(".", ",") + " tématu týdně" : Math.ceil(d.perDay) + " " + plural(Math.ceil(d.perDay), "téma", "témata", "témat") + " denně"}`
                      : "Látka probraná – teď opakovat a testovat."}
                </p>
              </>
            ) : (
              <>
                <p className="mt-0.5 text-sm text-ink-2">Termín zatím nemáš nastavený.</p>
                <Link href="/nastaveni" className="mt-1 inline-flex text-sm font-medium text-brand-600 hover:underline">
                  Nastavit datum →
                </Link>
              </>
            )}
          </div>
        </Card>

        <Card className="p-5 flex items-center gap-5">
          <Ring value={d.readiness} size={88} stroke={9} tone={d.readiness >= pass / 100 ? "ok" : "brand"}>
            <span className="text-xl font-bold tabular-nums">{Math.round(d.readiness * 100)}%</span>
          </Ring>
          <div className="min-w-0">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Připravenost</p>
            <p className="mt-0.5 text-sm text-ink-2">
              Probráno <strong className="text-ink">{d.covered}</strong> z {d.total} témat
              {d.accuracy !== null && (
                <>
                  {" "}
                  · testy <strong className={d.accuracy >= pass / 100 ? "text-ok" : "text-warn"}>{Math.round(d.accuracy * 100)} %</strong>
                </>
              )}
            </p>
            <StatusBar counts={d.counts} className="mt-2 w-44 max-w-full" />
          </div>
        </Card>

        <Card className="p-5 flex items-center gap-5 sm:col-span-2 xl:col-span-1">
          <Ring value={todayMin / goal} size={88} stroke={9} tone={todayMin >= goal ? "ok" : "brand"}>
            <div>
              <div className="text-xl font-bold tabular-nums leading-none">{todayMin}</div>
              <div className="text-[10px] text-ink-3 mt-0.5">z {goal} min</div>
            </div>
          </Ring>
          <div className="min-w-0">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Dnes</p>
            <p className="mt-0.5 text-sm text-ink-2">
              {d.todayAct.reviews > 0 && `${d.todayAct.reviews} kartiček · `}
              {d.todayAct.answers > 0 && `${d.todayAct.answers} otázek · `}
              {todayMin >= goal ? "cíl splněn 🎉" : `zbývá ${fmtMinutes(goal - todayMin)}`}
            </p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm">
              <Flame className={`w-4 h-4 ${d.streak.streak > 0 ? "text-orange-500" : "text-ink-3"}`} />
              <strong>{d.streak.streak}</strong> <span className="text-ink-2">{plural(d.streak.streak, "den", "dny", "dní")} v řadě</span>
              {d.streak.best > d.streak.streak && <span className="text-ink-3 text-[12px]">(rekord {d.streak.best})</span>}
            </p>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        {/* --- Dnešní plán --- */}
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Target className="w-5 h-5 text-brand-600" />
            <h2 className="font-semibold text-lg flex-1">Plán na dnes</h2>
            {planItems === 0 && <Badge tone="ok">vše hotovo</Badge>}
          </div>

          <div className="space-y-2.5">
            {(d.cards.due > 0 || d.cards.fresh > 0) && (
              <Link href="/karticky/uceni" className="flex items-center gap-3 p-3 rounded-xl bg-brand-50/60 hover:bg-brand-50 group">
                <span className="w-10 h-10 rounded-xl bg-primary text-on-primary grid place-items-center">
                  <Layers className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-medium">Zopakovat kartičky</span>
                  <span className="block text-[13px] text-ink-2">
                    {d.cards.due > 0 && `${d.cards.due} k opakování`}
                    {d.cards.due > 0 && d.cards.fresh > 0 && " · "}
                    {d.cards.fresh > 0 && `${Math.min(d.cards.fresh, settings.newCardsPerDay)} nových`}
                  </span>
                </span>
                <ArrowRight className="w-4 h-4 text-ink-3 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            )}

            {d.reviewTopics.length > 0 && (
              <div className="p-3 rounded-xl border border-line">
                <p className="text-[13px] font-medium mb-2">🔁 Témata k zopakování</p>
                <ul className="space-y-1.5">
                  {d.reviewTopics.slice(0, 5).map((t) => (
                    <li key={t.id} className="flex items-center gap-2 text-sm">
                      <Link href={`/sylabus/${t.id}`} className="flex-1 min-w-0 truncate hover:text-brand-600">
                        {t.title}
                      </Link>
                      <ReviewTopicButton topicId={t.id} confidence={t.confidence} />
                    </li>
                  ))}
                </ul>
                {d.reviewTopics.length > 5 && <p className="mt-1.5 text-[12px] text-ink-3">a dalších {d.reviewTopics.length - 5}…</p>}
              </div>
            )}

            {(d.inProgress.length > 0 || suggestNew.length > 0) && (
              <div className="p-3 rounded-xl border border-line">
                <p className="text-[13px] font-medium mb-2">📖 Učit se</p>
                <ul className="space-y-1">
                  {[...d.inProgress.slice(0, 3), ...suggestNew].map((t) => (
                    <li key={t.id}>
                      <Link href={`/sylabus/${t.id}`} className="flex items-center gap-2 text-sm py-1 hover:text-brand-600">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${t.status === "reading" ? "bg-warn" : "bg-ink-3/40"}`} />
                        <span className="flex-1 min-w-0 truncate">{t.title}</span>
                        <span className="text-[11px] text-ink-3 shrink-0">{t.status === "reading" ? "rozpracované" : "nové"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {weak.length > 0 && (
              <div className="p-3 rounded-xl border border-line">
                <p className="text-[13px] font-medium mb-2">🎯 Slabší místa</p>
                <ul className="space-y-1.5">
                  {weak.map((w) => (
                    <li key={w.id} className="flex items-center gap-2 text-sm">
                      <Link href={`/sylabus/${w.id}`} className="flex-1 min-w-0 truncate hover:text-brand-600">
                        {w.title}
                      </Link>
                      {w.accuracy !== null ? (
                        <Badge tone="bad">{Math.round(w.accuracy * 100)} %</Badge>
                      ) : (
                        <Badge tone="warn">jistota {w.confidence}/5</Badge>
                      )}
                      <Link href={`/testy?tema=${w.id}`} className="text-[12px] font-medium text-brand-600 hover:underline">
                        Procvičit
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {planItems === 0 && weak.length === 0 && (
              <div className="text-center py-6 text-sm text-ink-2">
                Na dnešek nic nečeká. Zkus{" "}
                <Link href="/testy" className="text-brand-600 font-medium hover:underline">
                  procvičovací test
                </Link>{" "}
                nebo si přidej kartičky.
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="font-semibold mb-3">Posledních 7 dní</h2>
            <WeekBars week={d.week} goal={goal} />
          </Card>

          <Card className="p-5 bg-gradient-to-br from-brand-50 to-surface">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-brand-700">💡 Tip dne · {tip.title}</p>
            <p className="mt-1.5 text-sm text-ink-2 leading-relaxed">{tip.text}</p>
          </Card>
        </div>
      </div>

      {/* --- Postup po okruzích --- */}
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-4">
          <h2 className="font-semibold text-lg flex-1">Postup po okruzích</h2>
          <div className="hidden sm:flex items-center gap-3 text-[11px] text-ink-3">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-ok" /> zvládnuto</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-brand-500" /> naučeno</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-warn" /> rozpracováno</span>
          </div>
        </div>
        <div className="grid gap-x-8 gap-y-3.5 md:grid-cols-2">
          {d.sectionProgress.map((s) => {
            const done = s.counts.learned + s.counts.mastered;
            return (
              <Link key={s.id} href={`/sylabus#okruh-${s.id}`} className="block group">
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="text-ink-3 tabular-nums w-5 shrink-0">{s.number}</span>
                  <span className="flex-1 min-w-0 truncate group-hover:text-brand-600">{s.title}</span>
                  <span className="text-[12px] text-ink-3 tabular-nums">
                    {done}/{s.total}
                  </span>
                </div>
                <StatusBar counts={s.counts} className="mt-1.5 ml-7" />
              </Link>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <h2 className="font-semibold flex-1">Aktivita</h2>
            <Link href="/statistiky" className="text-[13px] text-brand-600 hover:underline">
              Statistiky →
            </Link>
          </div>
          <Heatmap activity={d.activity} goal={goal} weeks={20} />
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <ListChecks className="w-5 h-5 text-brand-600" />
            <h2 className="font-semibold flex-1">Simulace zkoušky</h2>
            <Link href="/testy" className="text-[13px] text-brand-600 hover:underline">
              Testy →
            </Link>
          </div>
          {d.exams.length ? (
            <ul className="space-y-2">
              {d.exams.map((e) => {
                const pct = e.total ? (e.score ?? 0) / e.total : 0;
                return (
                  <li key={e.id}>
                    <Link href={`/testy/${e.id}`} className="flex items-center gap-3 text-sm hover:text-brand-600">
                      <span className="text-ink-3 w-20 shrink-0">{fmtDate(e.finishedAt!)}</span>
                      <ProgressBar value={pct * 100} tone={pct >= pass / 100 ? "ok" : "bad"} className="flex-1" />
                      <span className={`w-12 text-right font-semibold tabular-nums ${pct >= pass / 100 ? "text-ok" : "text-bad"}`}>{Math.round(pct * 100)} %</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">
              Zatím žádná. Až budeš mít otázky ke všem okruhům, zkus si{" "}
              <Link href="/testy" className="text-brand-600 font-medium hover:underline">
                zkoušku nanečisto
              </Link>{" "}
              na čas.
            </p>
          )}

          {d.chats.length > 0 && (
            <div className="mt-5 pt-4 border-t border-line">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3 mb-2">Poslední dotazy</p>
              <ul className="space-y-1">
                {d.chats.map((c) => (
                  <li key={c.id}>
                    <Link href={`/zeptej-se/${c.id}`} className="flex items-center gap-2 text-sm py-0.5 hover:text-brand-600">
                      <MessageCircle className="w-3.5 h-3.5 text-ink-3 shrink-0" />
                      <span className="flex-1 truncate">{c.title}</span>
                      <span className="text-[11px] text-ink-3">{fmtRelative(c.updatedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
