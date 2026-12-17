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
          className={`inline-flex h-7 items-center gap-1.5 rounded-full border pl-2.5 pr-3 text-[12px] font-medium transition-colors ${
            selected.length ? "border-brand-300 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-2 hover:border-brand-300 hover:text-ink"
          }`}
        >
          <Library className="h-3.5 w-3.5" />
          {selected.length ? `Jen ve vybraných (${selected.length})` : "Hledat ve všech materiálech"}
        </button>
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
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<number[]>(value);
  const filtered = useMemo(() => {
    const n = normalizeForSearch(q.trim());
    return n ? books.filter((b) => normalizeForSearch(`${b.title} ${b.hint}`).includes(n)) : books;
  }, [books, q]);
  const toggle = (id: number) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const groups = [
    { key: "sylabus", title: "Literatura podle sylabu" },
    { key: "podpurny", title: "Podpůrné materiály" },
  ] as const;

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
      <div className="relative mb-3">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hledat dokument…" className={inputClass + " pl-9"} autoFocus />
      </div>
      <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1">
        {groups.map((g) => {
          const items = filtered.filter((b) => b.group === g.key);
          if (!items.length) return null;
          const allOn = items.every((b) => sel.includes(b.id));
          return (
            <section key={g.key}>
              <div className="mb-1 flex items-center">
                <h3 className="flex-1 text-[12px] font-semibold uppercase tracking-wide text-ink-3">{g.title}</h3>
                <button
                  type="button"
                  onClick={() => setSel((s) => (allOn ? s.filter((id) => !items.some((b) => b.id === id)) : [...new Set([...s, ...items.map((b) => b.id)])]))}
                  className="text-[12px] text-brand-600 hover:underline"
                >
                  {allOn ? "odznačit vše" : "vybrat vše"}
                </button>
              </div>
              <ul>
                {items.map((b) => {
                  const on = sel.includes(b.id);
                  const Icon = KIND_META[b.kind].icon;
                  return (
                    <li key={b.id}>
                      <button
                        type="button"
                        onClick={() => toggle(b.id)}
                        className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left ${on ? "bg-brand-50" : "hover:bg-surface-2"}`}
                      >
                        <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${on ? "border-primary bg-primary text-on-primary" : "border-line"}`}>
                          {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                        </span>
                        <Icon className="h-4 w-4 shrink-0 text-ink-3" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{b.title}</span>
                          {b.hint && <span className="block truncate text-[12px] text-ink-3">{b.hint}</span>}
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
    </Modal>
  );
}
