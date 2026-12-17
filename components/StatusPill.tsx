"use client";

import type { TopicStatus } from "@/db/schema";
import Picker from "./Picker";

export const STATUS_META: Record<TopicStatus, { label: string; emoji: string; cls: string; dot: string }> = {
  new: { label: "Nezačato", emoji: "○", cls: "bg-surface-2 text-ink-2", dot: "bg-ink-3/40" },
  reading: { label: "Rozpracováno", emoji: "◐", cls: "bg-warn-bg text-warn", dot: "bg-warn" },
  learned: { label: "Naučeno", emoji: "●", cls: "bg-brand-50 text-brand-700", dot: "bg-brand-500" },
  mastered: { label: "Zvládnuto", emoji: "★", cls: "bg-ok-bg text-ok", dot: "bg-ok" },
};

export default function StatusPill({
  value,
  onChange,
  size = "sm",
}: {
  value: TopicStatus;
  onChange: (s: TopicStatus) => void;
  size?: "sm" | "md";
}) {
  const m = STATUS_META[value];
  return (
    <Picker
      value={value}
      onChange={(v) => v && onChange(v)}
      searchable={false}
      ariaLabel="Stav tématu"
      minWidth={190}
      options={(Object.keys(STATUS_META) as TopicStatus[]).map((k) => ({
        value: k,
        label: STATUS_META[k].label,
        emoji: STATUS_META[k].emoji,
        hint:
          k === "new" ? "ještě jsem nezačala" : k === "reading" ? "čtu / dělám si poznámky" : k === "learned" ? "prošla jsem, budu opakovat" : "umím na jedničku",
      }))}
      renderValue={() => (
        <span className="inline-flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${m.dot}`} />
          {m.label}
        </span>
      )}
      className={`${size === "sm" ? "h-7 px-2.5 text-[12px]" : "h-9 px-3 text-[13px]"} rounded-full font-medium ${m.cls} hover:brightness-95`}
    />
  );
}
