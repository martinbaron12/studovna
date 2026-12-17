export const TZ = "Europe/Prague";

/** YYYY-MM-DD v pražském čase. */
export function dayKey(d: Date | string | number = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(d),
  );
}

export function daysUntil(dateStr: string | null | undefined, from = new Date()): number | null {
  if (!dateStr) return null;
  const today = new Date(dayKey(from) + "T00:00:00Z").getTime();
  const target = new Date(dateStr + "T00:00:00Z").getTime();
  return Math.round((target - today) / 86400_000);
}

export function addDays(key: string, n: number): string {
  const d = new Date(key + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const dateFmt = new Intl.DateTimeFormat("cs-CZ", { timeZone: TZ, day: "numeric", month: "numeric", year: "numeric" });
const dateLongFmt = new Intl.DateTimeFormat("cs-CZ", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const timeFmt = new Intl.DateTimeFormat("cs-CZ", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

export const fmtDate = (d: Date | string) => dateFmt.format(typeof d === "string" && d.length === 10 ? new Date(d + "T12:00:00Z") : new Date(d));
export const fmtDateLong = (d: Date | string) => dateLongFmt.format(typeof d === "string" && d.length === 10 ? new Date(d + "T12:00:00Z") : new Date(d));
export const fmtTime = (d: Date | string) => timeFmt.format(new Date(d));

export function fmtRelative(d: Date | string | null | undefined): string {
  if (!d) return "nikdy";
  const diff = Date.now() - new Date(d).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "právě teď";
  if (min < 60) return `před ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `před ${h} h`;
  const days = Math.round(h / 24);
  if (days === 1) return "včera";
  if (days < 7) return `před ${days} dny`;
  return fmtDate(d);
}

export function fmtMinutes(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Aktuální čas (ms) – pro serverové komponenty, které se renderují jednou za požadavek. */
export function nowMs() {
  return Date.now();
}
