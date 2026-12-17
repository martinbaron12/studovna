"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "soft";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover shadow-sm",
  secondary: "bg-surface text-ink border border-line hover:border-brand-300 hover:bg-brand-50/40",
  soft: "bg-brand-50 text-brand-700 hover:bg-brand-100",
  ghost: "text-ink-2 hover:bg-surface-2 hover:text-ink",
  danger: "bg-bad-bg text-bad hover:brightness-95",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-5 text-[15px] gap-2 rounded-xl",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || loading}
      className={`inline-flex items-center justify-center font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Card({ className = "", children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={`rounded-2xl border border-line bg-surface ${className}`}>
      {children}
    </div>
  );
}

export function Badge({
  tone = "neutral",
  children,
  className = "",
  title,
}: {
  tone?: "neutral" | "brand" | "ok" | "warn" | "bad";
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  const tones = {
    neutral: "bg-surface-2 text-ink-2",
    brand: "bg-brand-50 text-brand-700",
    ok: "bg-ok-bg text-ok",
    warn: "bg-warn-bg text-warn",
    bad: "bg-bad-bg text-bad",
  };
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function ProgressBar({
  value,
  max = 100,
  className = "",
  tone = "brand",
  label,
}: {
  value: number;
  max?: number;
  className?: string;
  tone?: "brand" | "ok" | "warn" | "bad";
  label?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const tones = { brand: "bg-brand-500", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" };
  return (
    <div
      className={`h-2 rounded-full bg-surface-2 overflow-hidden ${className}`}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div className={`h-full rounded-full transition-[width] duration-500 ${tones[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Segmentovaný pruh stavů témat (nezačato / čtu / naučeno / zvládnuto). */
export function StatusBar({ counts, className = "" }: { counts: { new: number; reading: number; learned: number; mastered: number }; className?: string }) {
  const total = counts.new + counts.reading + counts.learned + counts.mastered;
  const seg = (n: number) => (total ? `${(n / total) * 100}%` : "0%");
  return (
    <div className={`flex h-2 rounded-full bg-surface-2 overflow-hidden gap-[2px] ${className}`} aria-hidden="true">
      {counts.mastered > 0 && <div className="bg-ok rounded-full" style={{ width: seg(counts.mastered) }} />}
      {counts.learned > 0 && <div className="bg-brand-500 rounded-full" style={{ width: seg(counts.learned) }} />}
      {counts.reading > 0 && <div className="bg-warn rounded-full opacity-80" style={{ width: seg(counts.reading) }} />}
    </div>
  );
}

export function Ring({
  value,
  size = 120,
  stroke = 10,
  children,
  tone = "brand",
}: {
  value: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
  tone?: "brand" | "ok";
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--surface-2)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={tone === "ok" ? "var(--ok)" : "var(--brand-500)"}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 0.6s ease" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className={`relative w-full ${widths[size]} max-h-[92dvh] flex flex-col bg-surface border border-line rounded-t-3xl sm:rounded-3xl shadow-2xl outline-none animate-pop`}
      >
        {title && (
          <div className="flex items-center gap-3 px-5 pt-5 pb-3">
            <h2 className="flex-1 text-lg font-semibold">{title}</h2>
            <button onClick={onClose} className="w-8 h-8 grid place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Zavřít">
              ✕
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-4 border-t border-line">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function EmptyState({ icon, title, children, action }: { icon: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="text-center py-12 px-6">
      <div className="text-4xl mb-3" aria-hidden="true">
        {icon}
      </div>
      <h3 className="font-semibold text-ink">{title}</h3>
      {children && <div className="mt-1.5 text-sm text-ink-2 max-w-md mx-auto">{children}</div>}
      {action && <div className="mt-5 flex justify-center gap-2">{action}</div>}
    </div>
  );
}

export const inputClass =
  "w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-brand-300 focus:border-brand-300";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-medium text-ink-2 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[12px] text-ink-3 mt-1">{hint}</span>}
    </label>
  );
}

export function Segmented<V extends string>({
  value,
  onChange,
  options,
  className = "",
  size = "md",
}: {
  value: V;
  onChange: (v: V) => void;
  options: { value: V; label: ReactNode; title?: string }[];
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div className={`inline-flex p-0.5 rounded-xl bg-surface-2 ${className}`} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`${size === "sm" ? "px-2.5 h-7 text-[12px]" : "px-3 h-8 text-[13px]"} rounded-[10px] font-medium transition-colors whitespace-nowrap ${
            value === o.value ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: string }) {
  return (
    <header className="flex flex-wrap items-end gap-3 mb-6">
      <div className="flex-1 min-w-0">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight flex items-center gap-2">
          {icon && <span aria-hidden="true">{icon}</span>}
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
