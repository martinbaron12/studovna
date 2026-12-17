"use client";

import { BookOpen, FileText, MessageCircle, NotebookPen, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { searchEverything } from "@/app/actions/books";
import type { LibraryHit, NotesHit } from "@/lib/search";
import { normalizeForSearch, truncate } from "@/lib/text";
import { useTopicsList } from "./TopicsContext";

type Item = { key: string; kind: "topic" | "note" | "book" | "ask"; title: string; sub?: string; href: string; marks?: [number, number][] };

/** ⌘K – rychlé hledání v tématech, poznámkách a knihách. */
export default function CommandPalette({ subjectId, variant }: { subjectId: number; variant: "sidebar" | "icon" }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      {variant === "sidebar" ? (
        <button
          onClick={() => setOpen(true)}
          className="w-full flex items-center gap-2 h-9 px-3 rounded-xl border border-line bg-surface text-[13px] text-ink-3 hover:border-brand-300"
        >
          <Search className="w-4 h-4" />
          <span className="flex-1 text-left">Hledat…</span>
          <kbd className="text-[11px] font-sans px-1.5 rounded border border-line">⌘K</kbd>
        </button>
      ) : (
        <button onClick={() => setOpen(true)} className="w-10 h-10 grid place-items-center rounded-xl text-ink-2 hover:bg-surface-2" aria-label="Hledat">
          <Search className="w-5 h-5" />
        </button>
      )}
      {open && <Palette subjectId={subjectId} onClose={() => setOpen(false)} />}
    </>
  );
}

function Palette({ subjectId, onClose }: { subjectId: number; onClose: () => void }) {
  const router = useRouter();
  const topics = useTopicsList();
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<{ hits: LibraryHit[]; notes: NotesHit[]; q: string }>({ hits: [], notes: [], q: "" });
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 3) return;
    const id = setTimeout(async () => {
      const res = await searchEverything(query, { subjectId });
      setRemote({ ...res, q: query });
    }, 250);
    return () => clearTimeout(id);
  }, [q, subjectId]);

  const items = useMemo<Item[]>(() => {
    const query = q.trim();
    if (!query) return topics.slice(0, 8).map((t) => ({ key: `t${t.id}`, kind: "topic", title: t.title, sub: t.section, href: `/sylabus/${t.id}` }));
    const nq = normalizeForSearch(query);
    const words = nq.split(/\s+/).filter(Boolean);
    const topicItems: Item[] = topics
      .filter((t) => {
        const hay = normalizeForSearch(`${t.title} ${t.section}`);
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 6)
      .map((t) => ({ key: `t${t.id}`, kind: "topic", title: t.title, sub: t.section, href: `/sylabus/${t.id}` }));
    const fresh = remote.q === query.trim();
    const noteItems: Item[] = fresh
      ? remote.notes.map((n) => ({ key: `n${n.topicId}`, kind: "note", title: n.topicTitle, sub: truncate(n.excerpt.replace(/\s+/g, " "), 140), href: `/sylabus/${n.topicId}` }))
      : [];
    const bookItems: Item[] = fresh
      ? remote.hits.slice(0, 8).map((h) => ({
          key: `b${h.pageId}`,
          kind: "book",
          title: `${h.bookTitle} · s. ${h.label}`,
          sub: truncate(h.excerpt.replace(/\s+/g, " "), 160),
          href: `/knihovna/${h.bookId}?strana=${h.pageNo}&q=${encodeURIComponent(query)}`,
        }))
      : [];
    return [
      ...topicItems,
      ...noteItems,
      ...bookItems,
      { key: "ask", kind: "ask", title: `Zeptat se AI: „${truncate(query, 60)}“`, href: `/zeptej-se?q=${encodeURIComponent(query)}` },
    ];
  }, [q, topics, remote]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (it: Item | undefined) => {
    if (!it) return;
    onClose();
    router.push(it.href);
  };

  const icons = { topic: BookOpen, note: NotebookPen, book: FileText, ask: MessageCircle };
  const groupLabel = { topic: "Témata", note: "Poznámky", book: "Knihovna", ask: "" };

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-start justify-center p-3 pt-[10vh]" role="dialog" aria-modal="true" aria-label="Hledání">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-xl rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden animate-pop">
        <div className="flex items-center gap-2 px-4 border-b border-line">
          <Search className="w-4 h-4 text-ink-3" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(items.length - 1, a + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(items[active]);
              }
            }}
            placeholder="Téma, pojem, paragraf…"
            className="flex-1 h-14 bg-transparent text-[15px] text-ink placeholder:text-ink-3 focus:outline-none"
          />
          <kbd className="text-[11px] text-ink-3 px-1.5 rounded border border-line">Esc</kbd>
        </div>
        <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-2">
          {items.map((it, i) => {
            const Icon = icons[it.kind];
            const header = (i === 0 || items[i - 1].kind !== it.kind) && groupLabel[it.kind] ? groupLabel[it.kind] : null;
            return (
              <div key={it.key}>
                {header && <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-3">{header}</p>}
                <button
                  data-i={i}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(it)}
                  className={`w-full flex items-start gap-3 px-3 py-2 rounded-xl text-left ${i === active ? "bg-brand-50" : ""}`}
                >
                  <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${it.kind === "ask" ? "text-brand-600" : "text-ink-3"}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm truncate ${it.kind === "ask" ? "text-brand-700 font-medium" : "text-ink"}`}>{it.title}</span>
                    {it.sub && <span className="block text-[12px] text-ink-3 line-clamp-2">{it.sub}</span>}
                  </span>
                </button>
              </div>
            );
          })}
          {q.trim().length >= 3 && remote.q !== q.trim() && <p className="px-3 py-2 text-[12px] text-ink-3">Hledám v knihách…</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
