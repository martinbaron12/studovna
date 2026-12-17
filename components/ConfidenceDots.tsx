"use client";

const LABELS = ["Vůbec", "Slabě", "Trochu", "Docela", "Dobře", "Výborně"];

/** Sebehodnocení 1–5 (0 = nehodnoceno). */
export default function ConfidenceDots({
  value,
  onChange,
  size = "md",
  disabled,
}: {
  value: number;
  onChange?: (v: number) => void;
  size?: "sm" | "md";
  disabled?: boolean;
}) {
  const dot = size === "sm" ? "w-2.5 h-2.5" : "w-4 h-4";
  return (
    <div className="inline-flex items-center gap-1" role={onChange ? "radiogroup" : undefined} aria-label="Jak to umím">
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n <= value;
        const color = value <= 2 ? "bg-bad" : value === 3 ? "bg-warn" : "bg-ok";
        const el = <span className={`block rounded-full ${dot} ${on ? color : "bg-surface-2 border border-line"}`} />;
        return onChange ? (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            disabled={disabled}
            title={`${n}/5 – ${LABELS[n]}`}
            onClick={() => onChange(n === value ? 0 : n)}
            className="p-0.5 rounded-full hover:scale-125 transition-transform disabled:opacity-50"
          >
            {el}
          </button>
        ) : (
          <span key={n} className="p-[1px]">
            {el}
          </span>
        );
      })}
    </div>
  );
}

export const confidenceLabel = (n: number) => LABELS[Math.max(0, Math.min(5, n))];
