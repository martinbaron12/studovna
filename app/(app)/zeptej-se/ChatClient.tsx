"use client";

import { ArrowLeft, ArrowUp, BookOpen, Check, Copy, MessageCircle, NotebookPen, Plus, Search, Square, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { appendToNotes, deleteChat } from "@/app/actions/chat";
import Markdown, { segmentsToMarkdown } from "@/components/Markdown";
import DocScope, { DocPanel, type ScopeBook } from "@/components/DocScope";
import { usePrevUrl } from "@/components/nav-history";
import Picker from "@/components/Picker";
import { useToast } from "@/components/Toast";
import { useTopicsList } from "@/components/TopicsContext";
import { Button, Modal } from "@/components/ui";
import type { ChatSegment, ChatSource } from "@/db/schema";
import { fmtRelative } from "@/lib/dates";

type Msg = {
  id: number | string;
  role: "user" | "assistant";
  text: string;
  segments?: ChatSegment[] | null;
  sources?: ChatSource[] | null;
  searches?: string[] | null;
  streaming?: boolean;
  status?: string;
  error?: string;
};

const STARTERS = [
  "Jaký je rozdíl mezi promlčením a prekluzí? Uveď příklady lhůt.",
  "Shrň mi orgány akciové společnosti v monistickém a dualistickém systému.",
  "Kdy může zaměstnavatel dát výpověď? Vyjmenuj výpovědní důvody.",
  "Jaké jsou způsoby řešení úpadku a čím se liší?",
];

export default function ChatClient({
  subjectId,
  chats,
  chatId: initialChatId,
  initialMessages,
  topic: initialTopic,
  autoSend,
  books,
  initialScope,
}: {
  subjectId: number;
  chats: { id: number; title: string; updatedAt: string }[];
  chatId: number | null;
  initialMessages: Msg[];
  topic: { id: number; title: string } | null;
  autoSend: string | null;
  books: ScopeBook[];
  initialScope: number[];
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [input, setInput] = useState("");
  const [chatId, setChatId] = useState(initialChatId);
  const [topic, setTopic] = useState(initialTopic);
  const [scope, setScope] = useState<number[]>(initialScope);
  const prevUrl = usePrevUrl();
  const back = backTarget(prevUrl, topic);
  const [busy, setBusy] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const sentAuto = useRef(false);

  // Automaticky dolů jen když je u konce – když si čte výš (nebo zdroj), necháme ji být.
  const atBottom = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      atBottom.current = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 240;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (atBottom.current) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || busy) return;
    setInput("");
    setBusy(true);
    atBottom.current = true;
    const tempId = `a${Date.now()}`;
    setMessages((m) => [...m, { id: `u${Date.now()}`, role: "user", text: msg }, { id: tempId, role: "assistant", text: "", streaming: true, status: "Přemýšlím…" }]);
    const update = (fn: (m: Msg) => Msg) => setMessages((all) => all.map((x) => (x.id === tempId ? fn(x) : x)));

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let newChatId = chatId;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId, message: msg, subjectId, topicId: topic?.id ?? null, bookIds: scope }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: `Chyba ${res.status}` }));
        throw new Error(err.error ?? "Chyba");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.type === "chat") {
            newChatId = ev.chatId;
            if (!chatId) {
              setChatId(ev.chatId);
              window.history.replaceState(null, "", `/zeptej-se/${ev.chatId}`);
            }
          } else if (ev.type === "status") {
            update((m) => ({ ...m, status: ev.text, searches: [...(m.searches ?? []), ...(ev.text.startsWith("Hledám") ? [ev.text.slice(8)] : [])] }));
          } else if (ev.type === "text") {
            update((m) => ({ ...m, text: m.text + ev.text, status: undefined }));
          } else if (ev.type === "final") {
            update((m) => ({ ...m, id: ev.messageId, segments: ev.segments, sources: ev.sources, searches: ev.searches, streaming: false, status: undefined }));
          } else if (ev.type === "error") {
            update((m) => ({ ...m, streaming: false, status: undefined, error: ev.message }));
          }
        }
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") update((m) => ({ ...m, streaming: false, status: undefined, error: m.text ? undefined : "Zastaveno." }));
      else update((m) => ({ ...m, streaming: false, status: undefined, error: e instanceof Error ? e.message : "Chyba" }));
    } finally {
      setBusy(false);
      abortRef.current = null;
      update((m) => ({ ...m, streaming: false }));
      if (newChatId) router.refresh();
      taRef.current?.focus();
    }
  }

  useEffect(() => {
    if (autoSend && !sentAuto.current) {
      sentAuto.current = true;
      void send(autoSend);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chatList = (
    <div className="space-y-1">
      <Link
        href="/zeptej-se"
        onClick={() => setListOpen(false)}
        className="flex items-center gap-2 h-10 px-3 rounded-xl bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover"
      >
        <Plus className="w-4 h-4" /> Nový rozhovor
      </Link>
      <div className="pt-2 space-y-0.5">
        {chats.length === 0 && <p className="px-3 py-2 text-[13px] text-ink-3">Zatím žádné rozhovory.</p>}
        {chats.map((c) => (
          <div key={c.id} className={`group flex items-center rounded-xl ${c.id === chatId ? "bg-brand-50" : "hover:bg-surface-2"}`}>
            <Link href={`/zeptej-se/${c.id}`} onClick={() => setListOpen(false)} className="flex-1 min-w-0 px-3 py-2">
              <span className={`block text-[13px] truncate ${c.id === chatId ? "text-brand-700 font-medium" : "text-ink"}`}>{c.title}</span>
              <span className="block text-[11px] text-ink-3">{fmtRelative(c.updatedAt)}</span>
            </Link>
            <button
              onClick={async () => {
                if (!confirm("Smazat rozhovor?")) return;
                await deleteChat(c.id);
                if (c.id === chatId) router.push("/zeptej-se");
                else router.refresh();
              }}
              className="opacity-0 group-hover:opacity-100 p-2 text-ink-3 hover:text-bad"
              aria-label="Smazat rozhovor"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="grid lg:grid-cols-[240px_minmax(0,1fr)] gap-6 -my-2">
      <aside className="hidden lg:flex flex-col gap-5 sticky top-6 self-start h-[calc(100dvh-5rem)]">
        <div className={`shrink-0 overflow-y-auto ${books.length ? "max-h-[38%]" : "max-h-full"}`}>{chatList}</div>
        {books.length > 0 && (
          <div className="flex min-h-0 flex-1 flex-col border-t border-line pt-4">
            <DocPanel books={books} value={scope} onChange={setScope} />
          </div>
        )}
      </aside>

      <div className="min-w-0 flex flex-col min-h-[calc(100dvh-9rem)] lg:min-h-[calc(100dvh-5rem)]">
        <div className="flex items-center gap-2 mb-4">
          {back && (
            <Link
              href={back.href}
              className="h-9 pl-2 pr-3 rounded-xl text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" /> {back.label}
            </Link>
          )}
          <button onClick={() => setListOpen(true)} className="lg:hidden h-9 px-3 rounded-xl border border-line text-[13px] flex items-center gap-1.5">
            <MessageCircle className="w-4 h-4" /> Rozhovory
          </button>
          <h1 className="text-xl font-semibold flex-1 truncate">{messages.length ? (chats.find((c) => c.id === chatId)?.title ?? "Rozhovor") : "Zeptej se"}</h1>
        </div>

        {messages.length === 0 ? (
          <div className="flex-1 grid place-items-center py-8">
            <div className="max-w-xl text-center">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-brand-50 text-brand-700 grid place-items-center text-2xl">§</div>
              <h2 className="mt-4 font-serif text-2xl font-semibold">Na co se chceš zeptat?</h2>
              <p className="mt-2 text-sm text-ink-2">
                Odpovídám podle tvých nahraných knih, zákonů a poznámek – u každého tvrzení najdeš odkaz na knihu a stranu. Když v materiálech něco není, řeknu to.
              </p>
              <p className="mt-1 text-[13px] text-ink-3">
                Jak mám odpovídat (tón, délka, důraz)? Nastav si to v{" "}
                <Link href="/nastaveni#ai" className="text-brand-600 hover:underline">
                  Nastavení → AI lektor
                </Link>
                .
              </p>
              <div className="mt-6 grid gap-2 sm:grid-cols-2 text-left">
                {STARTERS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-xl border border-line bg-surface p-3 text-[13px] text-ink-2 hover:border-brand-300 hover:text-ink">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 space-y-6 pb-4">
            {messages.map((m) => (m.role === "user" ? <UserBubble key={m.id} text={m.text} /> : <AssistantMessage key={m.id} m={m} topicId={topic?.id ?? null} />))}
            <div ref={bottomRef} className="h-px scroll-mb-36" />
          </div>
        )}

        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-0 z-20 mt-2 -mx-2 px-2 pt-2 pb-3 lg:pb-5 bg-bg">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-8 h-8 bg-gradient-to-t from-bg to-transparent" />
          <DocScope books={books} value={scope} onChange={setScope} />
          {topic && (
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-brand-50 text-brand-700 pl-3 pr-1 h-7 text-[12px]">
              <BookOpen className="w-3.5 h-3.5" /> Kontext: {topic.title}
              {!chatId && (
                <button onClick={() => setTopic(null)} className="w-5 h-5 grid place-items-center rounded-full hover:bg-brand-100" aria-label="Odebrat kontext">
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-lg shadow-black/5 focus-within:border-brand-300"
          >
            <textarea
              ref={taRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = Math.min(220, e.target.scrollHeight) + "px";
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(input);
                }
              }}
              rows={1}
              placeholder="Napiš otázku… (Enter odešle, Shift+Enter nový řádek)"
              className="flex-1 resize-none bg-transparent px-2 py-2 text-[15px] text-ink placeholder:text-ink-3 focus:outline-none max-h-[220px]"
              autoFocus
            />
            {busy ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="w-10 h-10 shrink-0 grid place-items-center rounded-xl bg-surface-2 text-ink hover:bg-line"
                aria-label="Zastavit"
              >
                <Square className="w-4 h-4" fill="currentColor" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="w-10 h-10 shrink-0 grid place-items-center rounded-xl bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-40"
                aria-label="Odeslat"
              >
                <ArrowUp className="w-5 h-5" />
              </button>
            )}
          </form>
          <p className="mt-1.5 text-center text-[11px] text-ink-3">AI se může mýlit – důležité věci si ověř v zákoně (odkazy u odpovědí).</p>
        </div>
      </div>

      <Modal open={listOpen} onClose={() => setListOpen(false)} title="Rozhovory" size="sm">
        {chatList}
      </Modal>
    </div>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-50 text-ink px-4 py-2.5 text-[15px] whitespace-pre-wrap">{text}</div>
    </div>
  );
}

function AssistantMessage({ m, topicId }: { m: Msg; topicId: number | null }) {
  const [active, setActive] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const toast = useToast();
  const md = useMemo(() => (m.segments?.length ? segmentsToMarkdown(m.segments) : m.text), [m.segments, m.text]);
  const sources = m.sources ?? [];

  return (
    <div className="group">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="w-6 h-6 rounded-lg bg-primary text-on-primary grid place-items-center text-[12px]">§</span>
        {m.searches && m.searches.length > 0 && (
          <span className="flex items-center gap-1 text-[12px] text-ink-3 min-w-0 truncate">
            <Search className="w-3 h-3 shrink-0" /> {m.searches.map((s) => s.replace(/^„|“$/g, "")).join(" · ")}
          </span>
        )}
      </div>

      {m.text ? (
        <div className="text-[15px] text-ink pl-8">
          <Markdown onCite={(n) => setActive(n === active ? null : n)}>{md}</Markdown>
          {m.streaming && <span className="inline-block w-2 h-4 bg-brand-400 animate-pulse align-middle ml-0.5 rounded-sm" />}
        </div>
      ) : m.streaming ? (
        <div className="pl-8 flex items-center gap-2 text-sm text-ink-3">
          <span className="typing inline-flex gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-400" />
            <span className="w-1.5 h-1.5 rounded-full bg-brand-400" />
            <span className="w-1.5 h-1.5 rounded-full bg-brand-400" />
          </span>
          {m.status}
        </div>
      ) : null}
      {m.streaming && m.text && m.status && <p className="pl-8 mt-1 text-[12px] text-ink-3">{m.status}</p>}
      {m.error && <p className="pl-8 mt-2 text-sm text-bad bg-bad-bg rounded-xl px-3 py-2 inline-block">{m.error}</p>}

      {sources.length > 0 && (
        <div className="pl-8 mt-3 grid gap-2 sm:grid-cols-2">
          {sources.map((s) => {
            const href = s.kind === "book" ? `/knihovna/${s.bookId}?strana=${s.page}` : `/sylabus/${s.topicId}`;
            return (
              <Link
                key={s.n}
                href={href}
                className={`block rounded-xl border p-2.5 text-[12px] transition-colors ${active === s.n ? "border-brand-400 bg-brand-50" : "border-line hover:border-brand-300"}`}
              >
                <span className="flex items-center gap-1.5 font-medium text-ink-2">
                  <span className="min-w-5 h-5 px-1 rounded-md bg-brand-100 text-brand-700 grid place-items-center text-[11px] font-semibold">{s.n}</span>
                  {s.kind === "notes" ? <NotebookPen className="w-3.5 h-3.5" /> : <BookOpen className="w-3.5 h-3.5" />}
                  <span className="truncate">
                    {s.title}
                    {s.kind === "book" && `, s. ${s.label}`}
                  </span>
                </span>
                <span className="mt-1 block text-ink-3 line-clamp-2">{s.excerpt}</span>
              </Link>
            );
          })}
        </div>
      )}

      {!m.streaming && m.text && (
        <div className="pl-8 mt-2 flex gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(m.text);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="h-7 px-2 inline-flex items-center gap-1 rounded-lg text-[12px] text-ink-3 hover:bg-surface-2 hover:text-ink"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Zkopírováno" : "Kopírovat"}
          </button>
          <button
            onClick={() => setSaveOpen(true)}
            className="h-7 px-2 inline-flex items-center gap-1 rounded-lg text-[12px] text-ink-3 hover:bg-surface-2 hover:text-ink"
          >
            <NotebookPen className="w-3.5 h-3.5" /> Uložit do poznámek
          </button>
        </div>
      )}
      {saveOpen && (
        <SaveToNotes
          defaultTopic={topicId}
          markdown={withSourcesFootnote(m.text, sources)}
          onClose={() => setSaveOpen(false)}
          onSaved={() => toast("Uloženo do poznámek ✍️", "ok")}
        />
      )}
    </div>
  );
}

function withSourcesFootnote(text: string, sources: ChatSource[]) {
  const books = sources.filter((s) => s.kind === "book");
  if (!books.length) return text;
  return `${text}\n\n_Zdroje: ${books.map((s) => `${s.title}, s. ${s.label}`).join("; ")}_`;
}

function SaveToNotes({ defaultTopic, markdown, onClose, onSaved }: { defaultTopic: number | null; markdown: string; onClose: () => void; onSaved: () => void }) {
  const topics = useTopicsList();
  const [topicId, setTopicId] = useState<number | null>(defaultTopic);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title="Uložit do poznámek"
      footer={
        <Button
          variant="primary"
          disabled={!topicId}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            await appendToNotes(topicId!, markdown);
            setBusy(false);
            onSaved();
            onClose();
          }}
        >
          Připojit k poznámkám
        </Button>
      }
    >
      <p className="text-sm text-ink-2 mb-3">Odpověď se připojí na konec poznámek vybraného tématu – pak si ji můžeš upravit vlastními slovy.</p>
      <Picker
        value={topicId}
        onChange={setTopicId}
        options={topics.map((t) => ({ value: t.id, label: t.title, group: t.section }))}
        placeholder="Vyber téma…"
        className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-sm"
      />
    </Modal>
  );
}

/** Kam vede „Zpět“ v chatu: na stránku, odkud přišla (téma, kniha, knihovna…), jinak na téma z kontextu. */
function backTarget(prev: string | null, topic: { id: number; title: string } | null): { href: string; label: string } | null {
  if (prev && !prev.startsWith("/zeptej-se")) {
    const label = prev.startsWith("/sylabus/")
      ? "Zpět na téma"
      : prev.startsWith("/knihovna/")
        ? "Zpět do knihy"
        : prev.startsWith("/knihovna")
          ? "Knihovna"
          : prev.startsWith("/testy")
            ? "Zpět na test"
            : prev.startsWith("/karticky")
              ? "Kartičky"
              : prev.startsWith("/sylabus")
                ? "Sylabus"
                : "Zpět";
    return { href: prev, label };
  }
  if (topic) return { href: `/sylabus/${topic.id}`, label: "Zpět na téma" };
  return null;
}
