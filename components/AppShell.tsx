"use client";

import {
  BookOpen,
  ChartColumn,
  Layers,
  LayoutDashboard,
  Library,
  ListChecks,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Settings,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";

import { logout } from "@/app/actions/auth";
import { recordNav } from "./nav-history";
import { selectSubject } from "@/app/actions/subjects";
import { daysUntil } from "@/lib/dates";
import CommandPalette from "./CommandPalette";
import FocusTimer, { useTimerDisplay, useTimerEngine, type TopicOption } from "./FocusTimer";
import Picker from "./Picker";
import { TopicsProvider } from "./TopicsContext";
import { Modal } from "./ui";
import { fmtClock } from "./timer-store";

type SubjectLite = { id: number; name: string; emoji: string; examDate: string | null };

const NAV = [
  { href: "/", label: "Přehled", icon: LayoutDashboard },
  { href: "/sylabus", label: "Sylabus", icon: BookOpen },
  { href: "/karticky", label: "Kartičky", icon: Layers },
  { href: "/testy", label: "Testy", icon: ListChecks },
  { href: "/zeptej-se", label: "Zeptej se", icon: MessageCircle },
  { href: "/knihovna", label: "Knihovna", icon: Library },
  { href: "/statistiky", label: "Plán a statistiky", icon: ChartColumn },
  { href: "/nastaveni", label: "Nastavení", icon: Settings },
];

const MOBILE_MAIN = ["/", "/sylabus", "/karticky", "/testy"];

export default function AppShell({
  subjects,
  subject,
  topics,
  dueCards,
  focusMin,
  breakMin,
  showLogout,
  children,
}: {
  subjects: SubjectLite[];
  subject: SubjectLite;
  topics: TopicOption[];
  dueCards: number;
  focusMin: number;
  breakMin: number;
  showLogout: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    recordNav(window.location.pathname + window.location.search);
  }, [pathname]);
  const [pending, startTransition] = useTransition();
  const [moreOpen, setMoreOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  useTimerEngine(focusMin, breakMin, subject.id);
  const { t, ms } = useTimerDisplay();

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
  const days = daysUntil(subject.examDate);

  const switchSubject = (id: number | null) => {
    if (id === null) return;
    if (id === -1) return router.push("/nastaveni#predmety");
    startTransition(async () => {
      await selectSubject(id);
      router.refresh();
    });
  };

  const subjectPicker = (
    <Picker
      value={subject.id}
      onChange={switchSubject}
      options={[
        ...subjects.map((s) => ({ value: s.id, label: s.name, emoji: s.emoji, hint: s.examDate ? `zkouška ${s.examDate.split("-").reverse().join(". ")}` : undefined })),
        { value: -1, label: "Přidat předmět…", emoji: "➕", muted: true },
      ]}
      searchable={false}
      ariaLabel="Předmět"
      className={`w-full h-11 px-3 rounded-xl border border-line bg-surface hover:border-brand-300 text-sm font-medium ${pending ? "opacity-60" : ""}`}
      minWidth={260}
    />
  );

  return (
    <TopicsProvider topics={topics}>
    <div className="min-h-dvh lg:pl-[264px]">
      {/* --- Postranní panel (desktop) --- */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-[264px] flex-col border-r border-line bg-surface/70 backdrop-blur px-4 py-5 gap-4">
        <Link href="/" className="flex items-center gap-2.5 px-1">
          <span className="w-8 h-8 rounded-xl bg-primary text-on-primary grid place-items-center text-base shadow-sm" aria-hidden="true">
            §
          </span>
          <span className="font-serif text-xl font-semibold tracking-tight">Studovna</span>
        </Link>

        <div>
          {subjectPicker}
          {days !== null && days >= 0 && (
            <p className="mt-1.5 px-1 text-[12px] text-ink-3">
              Do zkoušky <strong className="text-ink-2">{days === 0 ? "dnes!" : `${days} ${days === 1 ? "den" : days < 5 ? "dny" : "dní"}`}</strong>
            </p>
          )}
        </div>

        <nav className="flex flex-col gap-0.5 -mx-1" aria-label="Hlavní navigace">
          {NAV.map((item) => {
            const active = isActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 h-10 px-3 rounded-xl text-[14px] transition-colors ${
                  active ? "bg-brand-50 text-brand-700 font-semibold" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
                }`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.3 : 1.9} />
                <span className="flex-1">{item.label}</span>
                {item.href === "/karticky" && dueCards > 0 && (
                  <span className="min-w-6 h-5 px-1.5 rounded-full bg-primary text-on-primary text-[11px] font-semibold grid place-items-center">
                    {dueCards > 999 ? "999+" : dueCards}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3">
          <CommandPalette subjectId={subject.id} variant="sidebar" />
          <FocusTimer topics={topics} focusMin={focusMin} subjectId={subject.id} />
          {showLogout && (
            <form action={logout}>
              <button className="w-full flex items-center gap-2 px-3 h-8 rounded-lg text-[12px] text-ink-3 hover:text-ink hover:bg-surface-2">
                <LogOut className="w-3.5 h-3.5" /> Odhlásit
              </button>
            </form>
          )}
        </div>
      </aside>

      {/* --- Horní lišta (mobil) --- */}
      <header className="lg:hidden sticky top-0 z-40 flex items-center gap-2 px-3 h-14 border-b border-line bg-bg/85 backdrop-blur">
        <Link href="/" className="w-8 h-8 rounded-xl bg-primary text-on-primary grid place-items-center shrink-0" aria-label="Přehled">
          §
        </Link>
        <div className="flex-1 min-w-0">{subjectPicker}</div>
        <CommandPalette subjectId={subject.id} variant="icon" />
      </header>

      <main className="px-4 sm:px-6 lg:px-10 py-6 lg:py-9 pb-28 lg:pb-12 max-w-[1200px] mx-auto">{children}</main>

      {/* --- Plovoucí časovač (mobil) --- */}
      <button
        onClick={() => setTimerOpen(true)}
        className={`lg:hidden fixed right-3 bottom-[76px] z-40 h-11 rounded-full shadow-lg border border-line flex items-center gap-2 px-3.5 text-sm font-semibold tabular-nums ${
          t.phase === "idle" ? "bg-surface text-ink-2" : t.phase === "break" ? "bg-ok-bg text-ok" : "bg-primary text-on-primary"
        }`}
        aria-label="Časovač"
      >
        <Timer className="w-4 h-4" />
        {t.phase !== "idle" && fmtClock(ms)}
      </button>
      <Modal open={timerOpen} onClose={() => setTimerOpen(false)} title="Časovač" size="sm">
        <FocusTimer topics={topics} focusMin={focusMin} subjectId={subject.id} compact />
      </Modal>

      {/* --- Spodní navigace (mobil) --- */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 border-t border-line bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
        aria-label="Navigace"
      >
        {NAV.filter((n) => MOBILE_MAIN.includes(n.href)).map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex flex-col items-center justify-center gap-0.5 h-16 text-[11px] ${active ? "text-brand-700 font-semibold" : "text-ink-3"}`}
            >
              <Icon className="w-5 h-5" strokeWidth={active ? 2.3 : 1.8} />
              {item.label}
              {item.href === "/karticky" && dueCards > 0 && (
                <span className="absolute top-2 left-1/2 ml-2 min-w-4 h-4 px-1 rounded-full bg-primary text-on-primary text-[10px] grid place-items-center">
                  {dueCards > 99 ? "99+" : dueCards}
                </span>
              )}
            </Link>
          );
        })}
        <button
          onClick={() => setMoreOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 h-16 text-[11px] ${
            NAV.some((n) => !MOBILE_MAIN.includes(n.href) && isActive(n.href)) ? "text-brand-700 font-semibold" : "text-ink-3"
          }`}
        >
          <MoreHorizontal className="w-5 h-5" />
          Více
        </button>
      </nav>
      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="Menu" size="sm">
        <div className="grid gap-1">
          {NAV.filter((n) => !MOBILE_MAIN.includes(n.href)).map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className={`flex items-center gap-3 h-12 px-3 rounded-xl ${isActive(item.href) ? "bg-brand-50 text-brand-700 font-semibold" : "hover:bg-surface-2"}`}
              >
                <Icon className="w-5 h-5" /> {item.label}
              </Link>
            );
          })}
          {showLogout && (
            <form action={logout}>
              <button className="w-full flex items-center gap-3 h-12 px-3 rounded-xl text-ink-3 hover:bg-surface-2">
                <LogOut className="w-5 h-5" /> Odhlásit
              </button>
            </form>
          )}
        </div>
      </Modal>
    </div>
    </TopicsProvider>
  );
}
