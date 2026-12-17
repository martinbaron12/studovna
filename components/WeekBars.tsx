import { fmtMinutes } from "@/lib/dates";

/** Minuty za posledních 7 dní + čára denního cíle. */
export default function WeekBars({ week, goal }: { week: { day: string; minutes: number }[]; goal: number }) {
  const max = Math.max(goal * 1.15, ...week.map((w) => w.minutes), 1);
  return (
    <div>
      <div className="relative h-28 flex items-end gap-2">
        <div className="absolute inset-x-0 border-t border-dashed border-ink-3/50" style={{ bottom: `${(goal / max) * 100}%` }}>
          <span className="absolute right-0 -top-4 text-[10px] text-ink-3">cíl {fmtMinutes(goal)}</span>
        </div>
        {week.map((w, i) => {
          const h = (w.minutes / max) * 100;
          const isToday = i === week.length - 1;
          return (
            <div key={w.day} className="flex-1 h-full flex flex-col justify-end items-center group" title={`${w.day.split("-").reverse().join(". ")}: ${fmtMinutes(w.minutes)}`}>
              <span className="text-[10px] text-ink-3 mb-0.5 opacity-0 group-hover:opacity-100 tabular-nums">{w.minutes}</span>
              <div
                className={`w-full max-w-7 rounded-t-[4px] ${w.minutes >= goal ? "bg-ok" : isToday ? "bg-brand-500" : "bg-brand-300"}`}
                style={{ height: `${Math.max(h, w.minutes > 0 ? 3 : 0)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-2">
        {week.map((w, i) => (
          <span key={w.day} className={`flex-1 text-center text-[10px] ${i === week.length - 1 ? "text-ink font-semibold" : "text-ink-3"}`}>
            {new Date(w.day + "T12:00:00Z").toLocaleDateString("cs-CZ", { weekday: "short" })}
          </span>
        ))}
      </div>
    </div>
  );
}
