"use client";

import { useSyncExternalStore } from "react";

/**
 * Stav časovače (Pomodoro / stopky) – v localStorage, takže přežije reload
 * i přechod mezi stránkami. Synchronizuje se i mezi záložkami.
 */
export type TimerState = {
  phase: "idle" | "focus" | "break" | "stopwatch";
  /** Kdy fáze začala (ms). */
  startedAt: number | null;
  /** Konec odpočtu (focus/break). */
  endsAt: number | null;
  /** Při pauze: zbývající ms (odpočet) nebo uplynulé ms (stopky). */
  pausedMs: number | null;
  topicId: number | null;
  /** Délka aktuální fáze v minutách. */
  lengthMin: number;
  /** Kolik pomodor dnes (pro „🍅 × 3“). */
  doneToday: number;
  doneDay: string;
};

const KEY = "studovna-timer-v1";
const IDLE: TimerState = { phase: "idle", startedAt: null, endsAt: null, pausedMs: null, topicId: null, lengthMin: 25, doneToday: 0, doneDay: "" };

let state: TimerState = IDLE;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = { ...IDLE, ...JSON.parse(raw) };
  } catch {}
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && e.newValue) {
      state = { ...IDLE, ...JSON.parse(e.newValue) };
      listeners.forEach((l) => l());
    }
  });
}

export function setTimer(patch: Partial<TimerState> | ((s: TimerState) => Partial<TimerState>)) {
  load();
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  listeners.forEach((l) => l());
}

export function getTimer() {
  load();
  return state;
}

function subscribe(l: () => void) {
  load();
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useTimer() {
  return useSyncExternalStore(subscribe, getTimer, () => IDLE);
}

/** Tikání každou sekundu jen když běží. */
let now = Date.now();
const tickListeners = new Set<() => void>();
let interval: ReturnType<typeof setInterval> | null = null;
function subscribeTick(l: () => void) {
  tickListeners.add(l);
  if (!interval) {
    interval = setInterval(() => {
      now = Date.now();
      tickListeners.forEach((x) => x());
    }, 1000);
  }
  return () => {
    tickListeners.delete(l);
    if (!tickListeners.size && interval) {
      clearInterval(interval);
      interval = null;
    }
  };
}
export function useNow(active: boolean) {
  return useSyncExternalStore(
    active ? subscribeTick : () => () => {},
    () => (active ? now : 0),
    () => 0,
  );
}

export function fmtClock(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i === 2 ? 880 : 660;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.25);
    });
  } catch {}
}
