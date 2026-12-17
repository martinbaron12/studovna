"use client";

import { Coffee, Pause, Play, Square, Timer, Watch } from "lucide-react";
import { useEffect, useMemo } from "react";

import { logStudy } from "@/app/actions/sessions";
import { dayKey } from "@/lib/dates";
import Picker, { type PickerOption } from "./Picker";
import { useToast } from "./Toast";
import { beep, fmtClock, getTimer, setTimer, useNow, useTimer } from "./timer-store";

export type TopicOption = { id: number; title: string; section: string };

function notify(title: string, body: string) {
  try {
    if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body, icon: "/icon.svg" });
  } catch {}
}

/** Hlídá konec fáze – musí být připojený pořád (v AppShell). */
export function useTimerEngine(focusMin: number, breakMin: number, subjectId: number) {
  const t = useTimer();
  const running = (t.phase === "focus" || t.phase === "break") && t.pausedMs === null;
  const now = useNow(running);
  const toast = useToast();

  useEffect(() => {
    if (!running || !t.endsAt || !now || now < t.endsAt) return;
    const fresh = getTimer();
    if (fresh.endsAt !== t.endsAt || fresh.phase !== t.phase) return; // jiná záložka už to vyřídila
    beep();
    if (t.phase === "focus") {
      const today = dayKey();
      setTimer((s) => ({
        phase: "break",
        startedAt: Date.now(),
        endsAt: Date.now() + breakMin * 60_000,
        pausedMs: null,
        lengthMin: breakMin,
        doneToday: s.doneDay === today ? s.doneToday + 1 : 1,
        doneDay: today,
      }));
      logStudy({ kind: "focus", minutes: t.lengthMin, topicId: t.topicId, subjectId }).catch(() => {});
      toast(`Hotovo! ${t.lengthMin} min zapsáno. Dej si ${breakMin} min pauzu ☕`, "ok");
      notify("Pomodoro hotovo 🍅", `Zapsáno ${t.lengthMin} min. Pauza ${breakMin} min.`);
    } else {
      setTimer({ phase: "idle", startedAt: null, endsAt: null, pausedMs: null, lengthMin: focusMin });
      toast("Pauza skončila – jdeme na to 💪");
      notify("Pauza skončila", "Můžeš pokračovat dalším blokem.");
    }
  }, [now, running, t.endsAt, t.phase, t.lengthMin, t.topicId, breakMin, focusMin, subjectId, toast]);
}

export function useTimerDisplay() {
  const t = useTimer();
  const running = t.phase !== "idle" && t.pausedMs === null;
  const now = useNow(running);
  let ms = 0;
  if (t.phase === "stopwatch") ms = t.pausedMs ?? (now && t.startedAt ? now - t.startedAt : 0);
  else if (t.phase !== "idle") ms = t.pausedMs ?? (now && t.endsAt ? t.endsAt - now : t.lengthMin * 60_000);
  const progress =
    t.phase === "focus" || t.phase === "break" ? 1 - ms / (t.lengthMin * 60_000) : t.phase === "stopwatch" ? (ms % 3_600_000) / 3_600_000 : 0;
  return { t, ms, running, progress: Math.max(0, Math.min(1, progress)) };
}

export default function FocusTimer({
  topics,
  focusMin,
  subjectId,
  compact = false,
}: {
  topics: TopicOption[];
  focusMin: number;
  subjectId: number;
  compact?: boolean;
}) {
  const { t, ms, progress } = useTimerDisplay();
  const toast = useToast();
  const today = dayKey();
  const done = t.doneDay === today ? t.doneToday : 0;

  const options = useMemo<PickerOption<number>[]>(
    () => topics.map((x) => ({ value: x.id, label: x.title, group: x.section })),
    [topics],
  );
  const topic = topics.find((x) => x.id === t.topicId);

  function askNotify() {
    try {
      if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
    } catch {}
  }

  function startFocus() {
    askNotify();
    setTimer({ phase: "focus", startedAt: Date.now(), endsAt: Date.now() + focusMin * 60_000, pausedMs: null, lengthMin: focusMin });
  }
  function startStopwatch() {
    setTimer({ phase: "stopwatch", startedAt: Date.now(), endsAt: null, pausedMs: null });
  }
  function pause() {
    setTimer((s) => ({
      pausedMs: s.phase === "stopwatch" ? Date.now() - (s.startedAt ?? Date.now()) : (s.endsAt ?? Date.now()) - Date.now(),
    }));
  }
  function resume() {
    setTimer((s) =>
      s.phase === "stopwatch"
        ? { startedAt: Date.now() - (s.pausedMs ?? 0), pausedMs: null }
        : { endsAt: Date.now() + (s.pausedMs ?? 0), pausedMs: null },
    );
  }
  async function stop() {
    const s = getTimer();
    let minutes = 0;
    if (s.phase === "stopwatch") minutes = (s.pausedMs ?? Date.now() - (s.startedAt ?? Date.now())) / 60000;
    if (s.phase === "focus") minutes = s.lengthMin - (s.pausedMs ?? (s.endsAt ?? Date.now()) - Date.now()) / 60000;
    setTimer({ phase: "idle", startedAt: null, endsAt: null, pausedMs: null, lengthMin: focusMin });
    if (minutes >= 1 && s.phase !== "break") {
      await logStudy({ kind: s.phase === "stopwatch" ? "reading" : "focus", minutes, topicId: s.topicId, subjectId });
      toast(`Zapsáno ${Math.round(minutes)} min studia`, "ok");
    }
  }

  const phaseLabel = { idle: "Připraveno", focus: "Soustředění", break: "Pauza", stopwatch: "Stopky" }[t.phase];
  const paused = t.pausedMs !== null;

  return (
    <div className={compact ? "" : "rounded-2xl border border-line bg-surface p-3"}>
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
        {t.phase === "break" ? <Coffee className="w-3.5 h-3.5" /> : <Timer className="w-3.5 h-3.5" />}
        <span className="flex-1">{paused ? "Pozastaveno" : phaseLabel}</span>
        {done > 0 && <span title="Dokončená pomodora dnes">🍅×{done}</span>}
      </div>

      <div className="mt-1.5 flex items-baseline gap-2">
        <span className={`font-semibold tabular-nums tracking-tight ${compact ? "text-4xl" : "text-[28px]"} ${t.phase === "break" ? "text-ok" : "text-ink"}`}>
          {t.phase === "idle" ? fmtClock(focusMin * 60_000) : fmtClock(ms)}
        </span>
      </div>
      <div className="mt-2 h-1 rounded-full bg-surface-2 overflow-hidden">
        <div
          className={`h-full rounded-full ${t.phase === "break" ? "bg-ok" : "bg-brand-500"} transition-[width] duration-1000 ease-linear`}
          style={{ width: `${progress * 100}%` }}
        />
      </div>

      <div className="mt-2.5">
        <Picker
          value={t.topicId}
          onChange={(v) => setTimer({ topicId: v })}
          options={options}
          emptyLabel="Bez konkrétního tématu"
          placeholder="Na čem pracuješ?"
          searchPlaceholder="Hledat téma…"
          className="w-full h-8 px-2.5 rounded-lg border border-line bg-surface-2/60 text-[12px] text-ink-2 hover:border-brand-300"
          ariaLabel="Téma, na kterém pracuješ"
          minWidth={320}
        />
        {topic && t.phase !== "idle" && compact && <p className="mt-1 text-[12px] text-ink-3 truncate">{topic.section}</p>}
      </div>

      <div className="mt-2.5 flex gap-1.5">
        {t.phase === "idle" ? (
          <>
            <button
              onClick={startFocus}
              className="flex-1 h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary text-on-primary text-[13px] font-medium hover:bg-primary-hover"
            >
              <Play className="w-3.5 h-3.5" /> {focusMin} min
            </button>
            <button
              onClick={startStopwatch}
              title="Stopky – měří, dokud nezastavíš"
              className="h-8 px-2.5 inline-flex items-center justify-center gap-1 rounded-lg border border-line text-[13px] text-ink-2 hover:bg-surface-2"
            >
              <Watch className="w-3.5 h-3.5" /> Stopky
            </button>
          </>
        ) : (
          <>
            <button
              onClick={paused ? resume : pause}
              className="flex-1 h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-50 text-brand-700 text-[13px] font-medium hover:bg-brand-100"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />} {paused ? "Pokračovat" : "Pauza"}
            </button>
            <button
              onClick={stop}
              title={t.phase === "break" ? "Ukončit pauzu" : "Ukončit a zapsat čas"}
              className="h-8 px-2.5 inline-flex items-center justify-center gap-1 rounded-lg border border-line text-[13px] text-ink-2 hover:bg-surface-2"
            >
              <Square className="w-3.5 h-3.5" /> {t.phase === "break" ? "Konec" : "Zapsat"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
