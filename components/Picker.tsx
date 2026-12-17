"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useAnchoredPopover } from "./useAnchoredPopover";

/** Malá písmena bez diakritiky – „žluť“ najde i „zlut“. */
const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

export type PickerTag = { key: string; label: string; emoji?: string };

export type PickerOption<V extends string | number> = {
  value: V;
  label: string;
  emoji?: string;
  /** Druhý riadok (suma, kód, „← iná úloha"…). */
  hint?: string;
  /** Nadpis skupiny v zozname (poradie podľa prvého výskytu). */
  group?: string;
  /** Filtrovací štítok — napr. kategória; zobrazí sa ako čip nad zoznamom. */
  tag?: PickerTag;
  /** Ďalšie slová pre hľadanie. */
  keywords?: string;
  muted?: boolean;
  /** Štýl textu (napr. náhľad písma). */
  style?: CSSProperties;
};

/**
 * Vlastný rozbaľovací zoznam namiesto natívneho `<select>` — s hľadaním,
 * skupinami a filtrom podľa štítkov (kategórií). Zoznam je v portáli
 * (`position: fixed`), takže ho neoreže modal ani tabuľka. Šípky, Enter,
 * Esc a Tab fungujú ako pri natívnom selecte.
 *
 * `value = null` a bez `emptyLabel` → „akčný" výber: tlačidlo ukazuje
 * `placeholder` a výber len zavolá `onChange` (napr. „Prepojiť položku…").
 */
export default function Picker<V extends string | number>({
  value,
  onChange,
  options,
  placeholder = "Vyber…",
  emptyLabel,
  className = "",
  ariaLabel,
  searchPlaceholder = "Hledat…",
  searchable,
  disabled = false,
  minWidth,
  renderValue,
}: {
  value: V | null;
  onChange: (value: V | null) => void;
  options: PickerOption<V>[];
  placeholder?: string;
  /** Ak je zadané, prvá možnosť je „nič" (`null`), napr. „— neprepojené —". */
  emptyLabel?: string;
  /** Triedy tlačidla — vzhľad ako input na danom mieste. */
  className?: string;
  ariaLabel?: string;
  searchPlaceholder?: string;
  /** Predvolene sa hľadanie ukáže pri viac ako 7 možnostiach. */
  searchable?: boolean;
  disabled?: boolean;
  minWidth?: number;
  /** Vlastné zobrazenie vybranej hodnoty v tlačidle. */
  renderValue?: (option: PickerOption<V>) => ReactNode;
}) {
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const showSearch = searchable ?? options.length > 7;
  const tags = useMemo(() => {
    const m = new Map<string, PickerTag & { count: number }>();
    for (const o of options) {
      if (!o.tag) continue;
      const t = m.get(o.tag.key);
      if (t) t.count++;
      else m.set(o.tag.key, { ...o.tag, count: 1 });
    }
    return [...m.values()];
  }, [options]);
  const showTags = showSearch && tags.length > 1;

  type Row = { kind: "empty" } | { kind: "option"; option: PickerOption<V> };
  const rows = useMemo<Row[]>(() => {
    const q = normalize(query.trim());
    const list = options.filter(
      (o) =>
        (!tag || o.tag?.key === tag) &&
        (!q || normalize(`${o.label} ${o.hint ?? ""} ${o.keywords ?? ""} ${o.tag?.label ?? ""}`).includes(q)),
    );
    // Zoskupiť podľa `group` (poradie prvého výskytu), bez zmeny poradia v skupine.
    const order: string[] = [];
    const byGroup = new Map<string, PickerOption<V>[]>();
    for (const o of list) {
      const g = o.group ?? "";
      if (!byGroup.has(g)) {
        byGroup.set(g, []);
        order.push(g);
      }
      byGroup.get(g)!.push(o);
    }
    const out: Row[] = emptyLabel !== undefined && !q && !tag ? [{ kind: "empty" }] : [];
    for (const g of order) for (const o of byGroup.get(g)!) out.push({ kind: "option", option: o });
    return out;
  }, [options, query, tag, emptyLabel]);

  const selected = value === null ? undefined : options.find((o) => o.value === value);

  function openList() {
    if (disabled) return;
    setQuery("");
    setTag(null);
    const idx = value === null ? 0 : options.findIndex((o) => o.value === value) + (emptyLabel !== undefined ? 1 : 0);
    setActive(Math.max(0, idx));
    setOpen(true);
  }

  function close(focusTrigger = true) {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }
  const closeSilently = useCallback(() => setOpen(false), []);

  function choose(row: Row | undefined) {
    if (!row) return;
    const next = row.kind === "empty" ? null : row.option.value;
    if (next !== value || emptyLabel === undefined) onChange(next);
    close();
  }

  const pos = useAnchoredPopover(open, triggerRef, popRef, closeSilently, minWidth ?? (showSearch ? 300 : 200));

  // Bez hľadania nech klávesnica ovláda zoznam (fokus na popover).
  const placed = pos !== null;
  useEffect(() => {
    if (open && placed && !showSearch) popRef.current?.focus();
  }, [open, placed, showSearch]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(rows.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(rows[active]);
    } else if (e.key === "Escape") {
      // Nech Esc nezavrie aj modal, v ktorom výber je.
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      close(false);
    }
  }

  let lastGroup: string | undefined;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            openList();
          }
        }}
        className={`${className} inline-flex items-center gap-2 text-left disabled:opacity-60`}
      >
        <span className={`flex-1 min-w-0 truncate ${selected ? "" : "text-ink-3"}`}>
          {selected ? (
            renderValue ? (
              renderValue(selected)
            ) : (
              <>
                {selected.emoji && <span aria-hidden="true">{selected.emoji} </span>}
                <span style={selected.style}>{selected.label}</span>
              </>
            )
          ) : value === null && emptyLabel !== undefined ? (
            emptyLabel
          ) : (
            placeholder
          )}
        </span>
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`w-4 h-4 shrink-0 text-ink-3 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
            className="fixed z-[90] flex flex-col rounded-2xl outline-none border border-line bg-surface shadow-xl shadow-black/15 overflow-hidden text-sm"
            onKeyDown={onKeyDown}
            tabIndex={-1}
          >
            {showSearch && (
              <div className="p-2 border-b border-line space-y-1.5">
                <div className="relative">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3 text-xs" aria-hidden="true">
                    🔍
                  </span>
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActive(0);
                    }}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    aria-controls={listId}
                    aria-activedescendant={rows[active] ? `${listId}-${active}` : undefined}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-surface-2 text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-brand-300"
                  />
                </div>
                {showTags && (
                  <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] -mx-0.5 px-0.5" role="group" aria-label="Filtrovat podle kategorie">
                    <TagChip active={tag === null} onClick={() => (setTag(null), setActive(0))}>
                      Vše
                    </TagChip>
                    {tags.map((t) => (
                      <TagChip key={t.key} active={tag === t.key} onClick={() => (setTag(tag === t.key ? null : t.key), setActive(0))}>
                        {t.emoji && <span aria-hidden="true">{t.emoji}</span>} {t.label} <span className="opacity-60">{t.count}</span>
                      </TagChip>
                    ))}
                  </div>
                )}
              </div>
            )}

            <ul ref={listRef} id={listId} role="listbox" className="flex-1 overflow-y-auto p-1.5">
              {rows.length === 0 && <li className="px-3 py-6 text-center text-ink-3">Nic nenalezeno</li>}
              {rows.map((row, i) => {
                const o = row.kind === "option" ? row.option : null;
                const group = o?.group;
                const header = o && group && group !== lastGroup ? group : null;
                if (o) lastGroup = group;
                const isSelected = o ? o.value === value : value === null && emptyLabel !== undefined;
                return (
                  <li key={o ? `o:${String(o.value)}` : "empty"} role="presentation">
                    {header && (
                      <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-3" role="presentation">
                        {header}
                      </p>
                    )}
                    <div
                      id={`${listId}-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActive(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(row)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-xl cursor-pointer ${i === active ? "bg-brand-50" : ""} ${
                        !o || o.muted ? "text-ink-3" : "text-ink"
                      }`}
                    >
                      <span className="w-4 shrink-0 text-brand-600" aria-hidden="true">
                        {isSelected ? "✓" : ""}
                      </span>
                      {o?.emoji && (
                        <span className="shrink-0" aria-hidden="true">
                          {o.emoji}
                        </span>
                      )}
                      <span className="flex-1 min-w-0">
                        <span className={`block truncate ${isSelected ? "font-medium text-brand-900" : ""}`} style={o?.style}>
                          {o ? o.label : emptyLabel}
                        </span>
                        {o?.hint && <span className="block truncate text-[11px] text-ink-3">{o.hint}</span>}
                      </span>
                      {o?.tag && showTags && tag === null && (
                        <span className="shrink-0 max-w-[40%] truncate text-[11px] text-ink-3" title={o.tag.label}>
                          {o.tag.emoji ?? o.tag.label}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
}

function TagChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] whitespace-nowrap transition-colors ${
        active ? "bg-primary border-primary text-on-primary" : "border-line bg-surface text-ink-2 hover:border-brand-300"
      }`}
    >
      {children}
    </button>
  );
}
