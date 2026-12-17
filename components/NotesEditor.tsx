"use client";

import { Bold, Eye, Heading2, List, Pencil, Table } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { saveTopicNotes } from "@/app/actions/topics";
import Markdown from "./Markdown";

type SaveState = "saved" | "dirty" | "saving" | "error";

/** Poznámky v Markdownu s automatickým ukládáním. */
export default function NotesEditor({ topicId, initial, updatedAt }: { topicId: number; initial: string; updatedAt: string | null }) {
  const [value, setValue] = useState(initial);
  const [mode, setMode] = useState<"edit" | "preview">(initial.trim() ? "preview" : "edit");
  const [state, setState] = useState<SaveState>("saved");
  const [savedAt, setSavedAt] = useState(updatedAt);
  const ref = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function save() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const v = latest.current;
    setState("saving");
    try {
      const at = await saveTopicNotes(topicId, v);
      if (latest.current === v) setState("saved");
      setSavedAt(at);
    } catch {
      setState("error");
    }
  }

  function change(v: string) {
    setValue(v);
    latest.current = v;
    setState("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 1200);
  }

  // Neztratit rozepsané při odchodu ze stránky
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (timer.current) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBefore);
    return () => {
      window.removeEventListener("beforeunload", onBefore);
      if (timer.current) {
        clearTimeout(timer.current);
        saveTopicNotes(topicId, latest.current).catch(() => {});
      }
    };
  }, [topicId]);

  // Auto-výška
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.max(320, el.scrollHeight + 4) + "px";
  }, [value, mode]);

  function wrap(before: string, after = before, placeholder = "text") {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const sel = value.slice(s, e) || placeholder;
    const next = value.slice(0, s) + before + sel + after + value.slice(e);
    change(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + sel.length);
    });
  }
  function linePrefix(prefix: string) {
    const el = ref.current;
    if (!el) return;
    const s = el.selectionStart;
    const lineStart = value.lastIndexOf("\n", s - 1) + 1;
    change(value.slice(0, lineStart) + prefix + value.slice(lineStart));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + prefix.length, s + prefix.length);
    });
  }
  function insert(text: string) {
    const el = ref.current;
    if (!el) return;
    const s = el.selectionStart;
    change(value.slice(0, s) + text + value.slice(el.selectionEnd));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + text.length, s + text.length);
    });
  }

  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  const status =
    state === "saving" ? "Ukládám…" : state === "dirty" ? "Neuloženo" : state === "error" ? "Chyba ukládání – zkus znovu" : savedAt ? "Uloženo" : "";

  const tool = "w-8 h-8 grid place-items-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink";

  return (
    <div className="rounded-2xl border border-line bg-surface">
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-line">
        <div className="inline-flex p-0.5 rounded-lg bg-surface-2 mr-1">
          <button
            onClick={() => setMode("edit")}
            className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1 ${mode === "edit" ? "bg-surface shadow-sm text-ink" : "text-ink-2"}`}
          >
            <Pencil className="w-3.5 h-3.5" /> Psát
          </button>
          <button
            onClick={() => {
              if (timer.current) save();
              setMode("preview");
            }}
            className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1 ${mode === "preview" ? "bg-surface shadow-sm text-ink" : "text-ink-2"}`}
          >
            <Eye className="w-3.5 h-3.5" /> Náhled
          </button>
        </div>
        {mode === "edit" && (
          <>
            <button className={tool} title="Tučně (⌘B)" onClick={() => wrap("**")}>
              <Bold className="w-4 h-4" />
            </button>
            <button className={tool} title="Nadpis" onClick={() => linePrefix("## ")}>
              <Heading2 className="w-4 h-4" />
            </button>
            <button className={tool} title="Odrážka" onClick={() => linePrefix("- ")}>
              <List className="w-4 h-4" />
            </button>
            <button className={tool} title="Tabulka" onClick={() => insert("\n| Pojem | Pravidlo | § |\n|---|---|---|\n|  |  |  |\n")}>
              <Table className="w-4 h-4" />
            </button>
            <button className={`${tool} font-serif text-[15px]`} title="Vložit §" onClick={() => insert("§ ")}>
              §
            </button>
          </>
        )}
        <span className={`ml-auto text-[11px] pr-2 ${state === "error" ? "text-bad" : state === "dirty" ? "text-warn" : "text-ink-3"}`}>
          {words > 0 && `${words} slov · `}
          {status}
        </span>
      </div>
      {mode === "edit" ? (
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => change(e.target.value)}
          onBlur={() => timer.current && save()}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "b") {
              e.preventDefault();
              wrap("**");
            }
            if ((e.metaKey || e.ctrlKey) && e.key === "s") {
              e.preventDefault();
              save();
            }
          }}
          placeholder={"Piš vlastními slovy – nejlépe se učíš, když látku přeformuluješ.\n\n## Klíčové pojmy\n- …\n\n## Paragrafy\n- § … OZ – …\n\n## Chytáky do testu\n- …"}
          className="block w-full resize-none bg-transparent px-5 py-4 text-[15px] leading-relaxed text-ink placeholder:text-ink-3/70 focus:outline-none font-serif"
          spellCheck
          lang="cs"
        />
      ) : value.trim() ? (
        <div className="px-5 py-4 min-h-[200px] cursor-text font-serif text-[15.5px]" onDoubleClick={() => setMode("edit")}>
          <Markdown>{value}</Markdown>
        </div>
      ) : (
        <button onClick={() => setMode("edit")} className="w-full px-5 py-12 text-sm text-ink-3 hover:text-ink-2">
          Zatím žádné poznámky. Klikni a začni psát ✍️
        </button>
      )}
    </div>
  );
}
