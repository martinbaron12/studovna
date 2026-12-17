"use client";

import { Check, Library, Search, X } from "lucide-react";
import { useMemo, useState } from "react";

import { KIND_META } from "@/components/bookKinds";
import { Button, Modal, inputClass } from "@/components/ui";
import type { BookKind } from "@/db/schema";
import { normalizeForSearch } from "@/lib/text";

export type ScopeBook = { id: number; title: string; kind: BookKind; group: "sylabus" | "podpurny"; hint: string };

/**
 * Výběr dokumentů, na které se ptá: žádný výběr = celá knihovna.
 * Zobrazuje se jako čipy nad polem pro otázku.
 */
export default function DocScope({ books, value, onChange }: { books: ScopeBook[]; value: number[]; onChange: (ids: number[]) => void }) {
  const [open, setOpen] = useState(false);
  const selected = value.map((id) => books.find((b) => b.id === id)).filter((b): b is ScopeBook => !!b);
  if (!books.length) return null;

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`inline-flex h-7 items-center gap-1.5 rounded-full border pl-2.5 pr-3 text-[12px] font-medium transition-colors lg:hidden ${
            selected.length ? "border-brand-300 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-2 hover:border-brand-300 hover:text-ink"
          }`}
        >
          <Library className="h-3.5 w-3.5" />
          {selected.length ? `Jen ve vybraných (${selected.length})` : "Hledat ve všech materiálech"}
        </button>
        <span
          className={`hidden h-7 items-center gap-1.5 rounded-full border pl-2.5 pr-3 text-[12px] font-medium lg:inline-flex ${
            selected.length ? "border-brand-300 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-2"
          }`}
          title="Dokumenty vybereš v panelu vlevo"
        >
          <Library className="h-3.5 w-3.5" />
          {selected.length ? `Jen ve vybraných (${selected.length})` : "Hledá ve všech materiálech – vyber dokumenty vlevo"}
        </span>
        {selected.slice(0, 4).map((b) => (
          <span key={b.id} className="inline-flex h-7 max-w-[220px] items-center gap-1 rounded-full bg-surface-2 pl-2.5 pr-1 text-[12px] text-ink-2">
            <span className="truncate">{b.title}</span>
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== b.id))}
              className="grid h-5 w-5 shrink-0 place-items-center rounded-full hover:bg-line"
              aria-label={`Odebrat ${b.title}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {selected.length > 4 && <span className="text-[12px] text-ink-3">+{selected.length - 4} další</span>}
        {selected.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="text-[12px] text-ink-3 hover:text-ink hover:underline">
            zrušit výběr
          </button>
        )}
      </div>
      {open && <ScopeModal books={books} value={value} onClose={() => setOpen(false)} onChange={onChange} />}
    </>
  );
}

function ScopeModal({ books, value, onChange, onClose }: { books: ScopeBook[]; value: number[]; onChange: (ids: number[]) => void; onClose: () => void }) {
  const [sel, setSel] = useState<number[]>(value);
  return (
    <Modal
      open
      onClose={onClose}
      title="Na které dokumenty se ptáš?"
      size="md"
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => setSel([])} disabled={!sel.length}>
            Zrušit výběr
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              onChange(sel);
              onClose();
            }}
          >
            {sel.length ? `Ptát se jen v ${sel.length} ${sel.length === 1 ? "dokumentu" : "dokumentech"}` : "Ptát se ve všech"}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-[13px] text-ink-2">Když nic nevybereš, AI hledá v celé knihovně a v tvých poznámkách. Výběr se pamatuje u rozhovoru.</p>
      <div className="max-h-[56vh] overflow-y-auto pr-1">
        <DocPicker books={books} value={sel} onChange={setSel} autoFocus />
      </div>
    </Modal>
  );
}

/** Panel s dokumenty vedle chatu (desktop) – výběr se projeví hned. */
export function DocPanel({ books, value, onChange }: { books: ScopeBook[]; value: number[]; onChange: (ids: number[]) => void }) {
  if (!books.length) return null;
  return (
    <div className="flex min-h-0 flex-col">
      <div className="mb-2 flex items-baseline gap-2 px-1">
        <h2 className="flex-1 text-[13px] font-semibold text-ink">Ptát se v dokumentech</h2>
        {value.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="text-[12px] text-ink-3 hover:text-ink hover:underline">
            zrušit ({value.length})
          </button>
        )}
      </div>
      <p className="mb-2 px-1 text-[12px] text-ink-3">{value.length ? "AI hledá jen v zaškrtnutých." : "Nic nezaškrtnuto = hledá ve všem."}</p>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <DocPicker books={books} value={value} onChange={onChange} compact />
      </div>
    </div>
  );
}

function DocPicker({
  books,
  value,
  onChange,
  compact = false,
  autoFocus = false,
}: {
  books: ScopeBook[];
  value: number[];
  onChange: (ids: number[]) => void;
  compact?: boolean;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const n = normalizeForSearch(q.trim());
    return n ? books.filter((b) => normalizeForSearch(`${b.title} ${b.hint}`).includes(n)) : books;
  }, [books, q]);
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const groups = [
    { key: "sylabus", title: compact ? "Podle sylabu" : "Literatura podle sylabu" },
    { key: "podpurny", title: compact ? "Podpůrné" : "Podpůrné materiály" },
  ] as const;

  return (
    <>
      {(!compact || books.length > 6) && (
        <div className={`relative ${compact ? "mb-2" : "mb-3"}`}>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Hledat dokument…"
            className={inputClass + (compact ? " h-9 pl-9 text-[13px]" : " pl-9")}
            autoFocus={autoFocus}
          />
        </div>
      )}
      <div className={compact ? "space-y-3" : "space-y-4"}>
        {groups.map((g) => {
          const items = filtered.filter((b) => b.group === g.key);
          if (!items.length) return null;
          const allOn = items.every((b) => value.includes(b.id));
          return (
            <section key={g.key}>
              <div className="mb-1 flex items-center px-1">
                <h3 className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3">{g.title}</h3>
                <button
                  type="button"
                  onClick={() =>
                    onChange(allOn ? value.filter((id) => !items.some((b) => b.id === id)) : [...new Set([...value, ...items.map((b) => b.id)])])
                  }
                  className="text-[11px] text-brand-600 hover:underline"
                >
                  {allOn ? "odznačit vše" : "vybrat vše"}
                </button>
              </div>
              <ul>
                {items.map((b) => {
                  const on = value.includes(b.id);
                  const Icon = KIND_META[b.kind].icon;
                  return (
                    <li key={b.id}>
                      <button
                        type="button"
                        onClick={() => toggle(b.id)}
                        title={b.hint ? `${b.title} – ${b.hint}` : b.title}
                        className={`flex w-full items-center rounded-xl text-left ${compact ? "gap-2 px-2 py-1.5" : "gap-3 px-2 py-2"} ${
                          on ? "bg-brand-50" : "hover:bg-surface-2"
                        }`}
                      >
                        <span
                          className={`grid shrink-0 place-items-center rounded-md border ${compact ? "h-4 w-4" : "h-5 w-5"} ${
                            on ? "border-primary bg-primary text-on-primary" : "border-line"
                          }`}
                        >
                          {on && <Check className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} strokeWidth={3} />}
                        </span>
                        {!compact && <Icon className="h-4 w-4 shrink-0 text-ink-3" />}
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate ${compact ? "text-[13px]" : "text-sm"} ${on ? "text-brand-700 font-medium" : ""}`}>{b.title}</span>
                          {b.hint && <span className="block truncate text-[11px] text-ink-3">{b.hint}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {!filtered.length && <p className="py-6 text-center text-sm text-ink-3">Nic nenalezeno.</p>}
      </div>
    </>
  );
}
