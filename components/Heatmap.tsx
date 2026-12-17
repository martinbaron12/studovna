import { addDays, dayKey, fmtDate, fmtMinutes } from "@/lib/dates";

type Day = { minutes: number; reviews: number; answers: number };

const LEVELS = ["var(--surface-2)", "var(--brand-200)", "var(--brand-300)", "var(--brand-500)", "var(--brand-700)"];

/** Kalendář aktivity (posledních N týdnů), sloupec = týden, řádek = den v týdnu. */
export default function Heatmap({ activity, weeks = 20, goal = 90 }: { activity: Map<string, Day>; weeks?: number; goal?: number }) {
  const today = dayKey();
  const dow = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7; // po = 0
  const start = addDays(today, -(weeks - 1) * 7 - dow);
  const cols: { day: string; v: Day | undefined; future: boolean }[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const day = addDays(start, w * 7 + d);
      col.push({ day, v: activity.get(day), future: day > today });
    }
    cols.push(col);
  }
  const score = (v?: Day) => (v ? v.minutes + v.reviews * 0.4 + v.answers * 0.8 : 0);
  const level = (v?: Day) => {
    const s = score(v);
    if (s <= 0) return 0;
    if (s < goal * 0.25) return 1;
    if (s < goal * 0.6) return 2;
    if (s < goal) return 3;
    return 4;
  };
  const months: { col: number; label: string }[] = [];
  cols.forEach((col, i) => {
    const first = col.find((c) => c.day.endsWith("-01") || (i === 0 && c === col[0]));
    if (first) {
      const label = new Date(first.day + "T12:00:00Z").toLocaleDateString("cs-CZ", { month: "short" });
      if (!months.length || months.at(-1)!.label !== label) months.push({ col: i, label });
    }
  });

  return (
    <div className="overflow-x-auto">
      <div className="inline-block">
        <div className="relative h-4 ml-6 text-[10px] text-ink-3">
          {months.map((m) => (
            <span key={m.col} className="absolute" style={{ left: m.col * 15 }}>
              {m.label}
            </span>
          ))}
        </div>
        <div className="flex gap-[3px]">
          <div className="flex flex-col gap-[3px] w-5 text-[9px] text-ink-3 leading-[12px]">
            {["po", "", "st", "", "pá", "", "ne"].map((l, i) => (
              <span key={i}>{l}</span>
            ))}
          </div>
          {cols.map((col, i) => (
            <div key={i} className="flex flex-col gap-[3px]">
              {col.map((c) => (
                <div
                  key={c.day}
                  className={`w-3 h-3 rounded-[3px] ${c.day === today ? "ring-1 ring-brand-500 ring-offset-1 ring-offset-surface" : ""}`}
                  style={{ background: c.future ? "transparent" : LEVELS[level(c.v)] }}
                  title={
                    c.future
                      ? undefined
                      : `${fmtDate(c.day)}: ${c.v ? [c.v.minutes >= 1 && fmtMinutes(c.v.minutes), c.v.reviews && `${c.v.reviews} kartiček`, c.v.answers && `${c.v.answers} otázek`].filter(Boolean).join(", ") || "—" : "bez aktivity"}`
                  }
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-ink-3">
          méně
          {LEVELS.map((c) => (
            <span key={c} className="w-3 h-3 rounded-[3px]" style={{ background: c }} />
          ))}
          více
        </div>
      </div>
    </div>
  );
}
