"use client";

import { BookMarked, Layers, ListChecks, MessageCircle, Pin, Plus, Sparkles, Star, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { createCard, deleteCard, generateCards, type CardStyle } from "@/app/actions/cards";
import { generateQuestions, type Difficulty } from "@/app/actions/quiz";
import { addTopicRef, deleteTopicRef, setTopicConfidence, setTopicStatus, toggleTopicStar } from "@/app/actions/topics";
import ConfidenceDots, { confidenceLabel } from "@/components/ConfidenceDots";
import Excerpt from "@/components/Excerpt";
import NotesEditor from "@/components/NotesEditor";
import Picker from "@/components/Picker";
import StatusPill from "@/components/StatusPill";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, Field, Modal, Segmented, inputClass } from "@/components/ui";
import type { Citation, TopicStatus } from "@/db/schema";
import type { LibraryHit } from "@/lib/search";

type Topic = {
  id: number;
  subjectId: number;
  title: string;
  description: string;
  status: TopicStatus;
  confidence: number;
  starred: boolean;
  notes: string;
  notesUpdatedAt: string | null;
  reviewDue: string | null;
  lastStudied: string | null;
};
type Ref = { id: number; bookId: number; pageFrom: number; pageTo: number; note: string; bookTitle: string };
type CardRow = { id: number; front: string; back: string; source: string; reps: number; intervalDays: number; suspended: boolean; citation: Citation | null };

const AI_PROMPTS = [
  { label: "Vysvětli mi téma", prompt: "Vysvětli mi toto téma srozumitelně a strukturovaně – nejdůležitější pojmy, pravidla a paragrafy, a na co si dát pozor u testu." },
  { label: "Udělej výpisky", prompt: "Udělej mi stručné výpisky k tomuto tématu (odrážky, klíčové §§, lhůty a čísla), které si můžu uložit do poznámek." },
  { label: "Zkoušej mě", prompt: "Vyzkoušej mě z tohoto tématu: polož mi jednu testovou otázku a–e, počkej na mou odpověď, vyhodnoť ji a pak pokračuj další. Začni lehčí a postupně přitvrď." },
  { label: "Zkontroluj poznámky", prompt: "Zkontroluj moje poznámky k tomuto tématu: je v nich něco špatně nebo nepřesně? Co důležitého chybí? Odpověz konkrétně a s odkazy." },
  { label: "Porovnej podobné pojmy", prompt: "Které pojmy nebo instituty z tohoto tématu se snadno zaměňují? Porovnej je v tabulce (rozdíly, §, příklady)." },
];

export default function TopicClient({
  topic,
  refs,
  cards,
  quiz,
  passages,
  chats,
  books,
  next,
}: {
  topic: Topic;
  refs: Ref[];
  cards: CardRow[];
  quiz: { questions: number; answered: number; correct: number };
  passages: LibraryHit[];
  chats: { id: number; title: string; when: string }[];
  books: { id: number; title: string; pageCount: number }[];
  next: { id: number; title: string } | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [genCards, setGenCards] = useState(false);
  const [genQs, setGenQs] = useState(false);
  const [addCard, setAddCard] = useState(false);
  const [showCards, setShowCards] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);

  const run = (fn: () => Promise<unknown>, msg?: string) =>
    start(async () => {
      try {
        await fn();
        if (msg) toast(msg, "ok");
      } catch (e) {
        toast(e instanceof Error ? e.message : "Chyba", "bad");
      }
    });

  const askAi = (prompt: string) => router.push(`/zeptej-se?tema=${topic.id}&q=${encodeURIComponent(prompt)}`);
  const accuracy = quiz.answered ? quiz.correct / quiz.answered : null;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      {/* --- Levý sloupec: hlavička + poznámky --- */}
      <div className="min-w-0 space-y-5">
        <header>
          <div className="flex items-start gap-3">
            <h1 className="flex-1 font-serif text-[28px] sm:text-[34px] leading-tight font-semibold tracking-tight">{topic.title}</h1>
            <button
              onClick={() => run(() => toggleTopicStar(topic.id))}
              className={`mt-2 ${topic.starred ? "text-amber-500" : "text-ink-3/50 hover:text-amber-500"}`}
              aria-label="Hvězdička"
            >
              <Star className="w-6 h-6" fill={topic.starred ? "currentColor" : "none"} />
            </button>
          </div>
          {topic.description && <p className="mt-2 text-ink-2">{topic.description}</p>}

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
            <StatusPill size="md" value={topic.status} onChange={(s) => run(() => setTopicStatus(topic.id, s), "Stav uložen")} />
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-ink-3">Jak to umím:</span>
              <ConfidenceDots value={topic.confidence} onChange={(v) => run(() => setTopicConfidence(topic.id, v))} disabled={pending} />
              <span className="text-[12px] text-ink-3 w-16">{topic.confidence ? confidenceLabel(topic.confidence) : ""}</span>
            </div>
            <span className="text-[12px] text-ink-3">
              {topic.lastStudied && `Naposledy ${topic.lastStudied}`}
              {topic.reviewDue && ` · opakovat ${new Date(topic.reviewDue) <= new Date() ? "teď" : new Date(topic.reviewDue).toLocaleDateString("cs-CZ")}`}
            </span>
          </div>
        </header>

        <NotesEditor topicId={topic.id} initial={topic.notes} updatedAt={topic.notesUpdatedAt} />

        {next && (
          <div className="flex justify-end">
            <Link href={`/sylabus/${next.id}`} className="text-sm text-ink-2 hover:text-brand-600">
              Další téma: <span className="font-medium">{next.title}</span> →
            </Link>
          </div>
        )}
      </div>

      {/* --- Pravý sloupec --- */}
      <aside className="space-y-4">
        <Card className="p-4">
          <h2 className="flex items-center gap-2 font-semibold text-[15px] mb-3">
            <Sparkles className="w-4 h-4 text-brand-600" /> AI lektor
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {AI_PROMPTS.map((p) => (
              <button
                key={p.label}
                onClick={() => askAi(p.prompt)}
                className="h-8 px-3 rounded-full border border-line text-[12.5px] text-ink-2 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
              >
                {p.label}
              </button>
            ))}
          </div>
          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new FormData(e.currentTarget).get("q")?.toString().trim();
              if (q) askAi(q);
            }}
          >
            <input name="q" placeholder="Vlastní otázka k tématu…" className={inputClass + " h-9"} />
          </form>
          {chats.length > 0 && (
            <ul className="mt-3 pt-3 border-t border-line space-y-1">
              {chats.map((c) => (
                <li key={c.id}>
                  <Link href={`/zeptej-se/${c.id}`} className="flex items-center gap-2 text-[13px] py-0.5 text-ink-2 hover:text-brand-600">
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="flex-1 truncate">{c.title}</span>
                    <span className="text-[11px] text-ink-3">{c.when}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <Layers className="w-4 h-4 text-brand-600" />
            <h2 className="font-semibold text-[15px] flex-1">Kartičky</h2>
            <Badge>{cards.length}</Badge>
          </div>
          <p className="text-[13px] text-ink-2">
            {cards.length
              ? `${cards.filter((c) => c.reps === 0).length} nových, ${cards.filter((c) => c.intervalDays >= 21).length} dobře zažitých.`
              : "K tématu zatím nejsou žádné kartičky."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="soft" onClick={() => setGenCards(true)}>
              <Sparkles className="w-3.5 h-3.5" /> Vytvořit pomocí AI
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAddCard(true)}>
              <Plus className="w-3.5 h-3.5" /> Ručně
            </Button>
            {cards.length > 0 && (
              <>
                <Link href={`/karticky/uceni?tema=${topic.id}`} className="h-8 px-3 inline-flex items-center rounded-lg text-[13px] font-medium text-brand-700 hover:bg-brand-50">
                  Učit se →
                </Link>
                <Button size="sm" variant="ghost" onClick={() => setShowCards((s) => !s)}>
                  {showCards ? "Skrýt" : "Zobrazit"}
                </Button>
              </>
            )}
          </div>
          {showCards && (
            <ul className="mt-3 space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {cards.map((c) => (
                <li key={c.id} className="group rounded-xl border border-line p-2.5 text-[13px]">
                  <p className="font-medium">{c.front}</p>
                  <p className="mt-1 text-ink-2 whitespace-pre-line">{c.back}</p>
                  <div className="mt-1.5 flex items-center gap-2 text-[11px] text-ink-3">
                    {c.source === "ai" && <span>AI</span>}
                    {c.citation && (
                      <Link href={`/knihovna/${c.citation.bookId}?strana=${c.citation.page}`} className="hover:text-brand-600 truncate">
                        📖 {c.citation.title}, s. {c.citation.label}
                      </Link>
                    )}
                    <button
                      onClick={() => confirm("Smazat kartičku?") && run(() => deleteCard(c.id), "Smazáno")}
                      className="ml-auto opacity-0 group-hover:opacity-100 text-ink-3 hover:text-bad"
                      aria-label="Smazat kartičku"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <ListChecks className="w-4 h-4 text-brand-600" />
            <h2 className="font-semibold text-[15px] flex-1">Testové otázky</h2>
            <Badge>{quiz.questions}</Badge>
          </div>
          <p className="text-[13px] text-ink-2">
            {quiz.questions === 0
              ? "Nech si vygenerovat otázky a–e ve stylu zkoušky."
              : accuracy === null
                ? "Zatím jsi je nezkoušela."
                : `Úspěšnost ${Math.round(accuracy * 100)} % z ${quiz.answered} odpovědí.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="soft" onClick={() => setGenQs(true)}>
              <Sparkles className="w-3.5 h-3.5" /> Vygenerovat otázky
            </Button>
            {quiz.questions > 0 && (
              <Link href={`/testy?tema=${topic.id}`} className="h-8 px-3 inline-flex items-center rounded-lg text-[13px] font-medium text-brand-700 hover:bg-brand-50">
                Procvičit →
              </Link>
            )}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <BookMarked className="w-4 h-4 text-brand-600" />
            <h2 className="font-semibold text-[15px] flex-1">V knihách</h2>
            {books.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setPinOpen(true)}>
                <Pin className="w-3.5 h-3.5" /> Připnout strany
              </Button>
            )}
          </div>
          {refs.length > 0 && (
            <ul className="mb-3 space-y-1.5">
              {refs.map((r) => (
                <li key={r.id} className="group flex items-center gap-2 text-[13px]">
                  <Pin className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                  <Link href={`/knihovna/${r.bookId}?strana=${r.pageFrom}`} className="flex-1 min-w-0 truncate hover:text-brand-600">
                    {r.bookTitle}, s. {r.pageFrom}
                    {r.pageTo > r.pageFrom && `–${r.pageTo}`}
                    {r.note && <span className="text-ink-3"> · {r.note}</span>}
                  </Link>
                  <button onClick={() => run(() => deleteTopicRef(r.id))} className="opacity-0 group-hover:opacity-100 text-ink-3 hover:text-bad" aria-label="Odepnout">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {books.length === 0 ? (
            <p className="text-[13px] text-ink-2">
              Nahraj učebnice a zákony do{" "}
              <Link href="/knihovna" className="text-brand-600 hover:underline">
                Knihovny
              </Link>{" "}
              – tady se pak ukážou relevantní pasáže a AI z nich bude citovat.
            </p>
          ) : passages.length === 0 ? (
            <p className="text-[13px] text-ink-3">Žádné pasáže nenalezeny podle názvu tématu.</p>
          ) : (
            <ul className="space-y-2.5">
              {passages.map((p) => (
                <li key={p.pageId} className="rounded-xl bg-surface-2/60 p-2.5">
                  <div className="flex items-center gap-2 text-[12px]">
                    <Link
                      href={`/knihovna/${p.bookId}?strana=${p.pageNo}&q=${encodeURIComponent(topic.title)}`}
                      className="flex-1 min-w-0 truncate font-medium text-ink-2 hover:text-brand-600"
                    >
                      {p.bookTitle} · s. {p.label}
                    </Link>
                    {!refs.some((r) => r.bookId === p.bookId && r.pageFrom === p.pageNo) && (
                      <button
                        onClick={() => run(() => addTopicRef(topic.id, p.bookId, p.pageNo, p.pageNo), "Připnuto k tématu")}
                        className="text-ink-3 hover:text-brand-600"
                        title="Připnout k tématu"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[12.5px] text-ink-2 line-clamp-4">
                    <Excerpt text={p.excerpt} marks={p.marks} />
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </aside>

      <GenerateCardsModal open={genCards} onClose={() => setGenCards(false)} topicId={topic.id} />
      <GenerateQuestionsModal open={genQs} onClose={() => setGenQs(false)} topicId={topic.id} />
      <AddCardModal open={addCard} onClose={() => setAddCard(false)} subjectId={topic.subjectId} topicId={topic.id} />
      <PinModal open={pinOpen} onClose={() => setPinOpen(false)} topicId={topic.id} books={books} />
    </div>
  );
}

function GenerateCardsModal({ open, onClose, topicId }: { open: boolean; onClose: () => void; topicId: number }) {
  const [count, setCount] = useState(10);
  const [style, setStyle] = useState<CardStyle>("mix");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const router = useRouter();
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="Kartičky pomocí AI"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Zrušit
          </Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const res = await generateCards(topicId, count, style);
              setBusy(false);
              if (res.ok) {
                toast(`Přidáno ${res.count} kartiček ✨`, "ok");
                onClose();
                router.refresh();
              } else toast(res.error, "bad");
            }}
          >
            {busy ? "Vytvářím… (až minuta)" : "Vytvořit"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-2">
          AI projde tvoje poznámky a pasáže z knihovny k tomuto tématu a vytvoří kartičky. Ty pak najdeš v sekci Kartičky – můžeš je upravit nebo smazat.
        </p>
        <Field label="Zaměření">
          <Segmented<CardStyle>
            value={style}
            onChange={setStyle}
            options={[
              { value: "mix", label: "Mix" },
              { value: "pojmy", label: "Pojmy" },
              { value: "paragrafy", label: "Kde je to v zákoně" },
              { value: "lhuty", label: "Lhůty a čísla" },
            ]}
          />
        </Field>
        <Field label={`Počet: ${count}`}>
          <input type="range" min={5} max={30} step={1} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full accent-[var(--primary)]" />
        </Field>
      </div>
    </Modal>
  );
}

function GenerateQuestionsModal({ open, onClose, topicId }: { open: boolean; onClose: () => void; topicId: number }) {
  const [count, setCount] = useState(8);
  const [difficulty, setDifficulty] = useState<Difficulty>("stredni");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const router = useRouter();
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="Testové otázky pomocí AI"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Zrušit
          </Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const res = await generateQuestions(topicId, count, difficulty);
              setBusy(false);
              if (res.ok) {
                toast(`Přidáno ${res.count} otázek ✨`, "ok");
                onClose();
                router.refresh();
              } else toast(res.error, "bad");
            }}
          >
            {busy ? "Vytvářím… (až minuta)" : "Vygenerovat"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-2">Otázky a–e s jednou správnou odpovědí, vysvětlením a odkazem na paragraf – stejně jako u zkoušky KAČR.</p>
        <Field label="Obtížnost">
          <Segmented<Difficulty>
            value={difficulty}
            onChange={setDifficulty}
            options={[
              { value: "lehka", label: "Lehká" },
              { value: "stredni", label: "Jako u zkoušky" },
              { value: "tezka", label: "Těžká" },
            ]}
          />
        </Field>
        <Field label={`Počet: ${count}`}>
          <input type="range" min={3} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full accent-[var(--primary)]" />
        </Field>
      </div>
    </Modal>
  );
}

function AddCardModal({ open, onClose, subjectId, topicId }: { open: boolean; onClose: () => void; subjectId: number; topicId: number }) {
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const router = useRouter();
  async function save(again: boolean) {
    setBusy(true);
    try {
      await createCard({ subjectId, topicId, front, back });
      toast("Kartička přidána", "ok");
      setFront("");
      setBack("");
      router.refresh();
      if (!again) onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Chyba", "bad");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nová kartička"
      footer={
        <>
          <Button variant="ghost" onClick={() => save(true)} disabled={!front.trim() || !back.trim()} loading={busy}>
            Uložit a další
          </Button>
          <Button variant="primary" onClick={() => save(false)} disabled={!front.trim() || !back.trim()} loading={busy}>
            Uložit
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Přední strana (otázka)">
          <textarea value={front} onChange={(e) => setFront(e.target.value)} rows={2} className={inputClass} autoFocus />
        </Field>
        <Field label="Zadní strana (odpověď)" hint="Podporuje Markdown (**tučně**, odrážky).">
          <textarea value={back} onChange={(e) => setBack(e.target.value)} rows={4} className={inputClass} />
        </Field>
      </div>
    </Modal>
  );
}

function PinModal({ open, onClose, topicId, books }: { open: boolean; onClose: () => void; topicId: number; books: { id: number; title: string; pageCount: number }[] }) {
  const [bookId, setBookId] = useState<number | null>(books[0]?.id ?? null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const toast = useToast();
  const router = useRouter();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Připnout strany k tématu"
      footer={
        <Button
          variant="primary"
          disabled={!bookId || !Number(from)}
          onClick={async () => {
            await addTopicRef(topicId, bookId!, Number(from), Number(to) || Number(from), note);
            toast("Připnuto", "ok");
            setFrom("");
            setTo("");
            setNote("");
            onClose();
            router.refresh();
          }}
        >
          Připnout
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-2">Připnuté strany uvidíš u tématu a AI z nich bude vycházet přednostně při tvorbě kartiček a otázek.</p>
        <Field label="Kniha">
          <Picker
            value={bookId}
            onChange={setBookId}
            options={books.map((b) => ({ value: b.id, label: b.title, hint: `${b.pageCount} stran` }))}
            className={inputClass + " h-10"}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Od strany (v PDF)">
            <input value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={inputClass} />
          </Field>
          <Field label="Do strany">
            <input value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={inputClass} placeholder={from} />
          </Field>
        </div>
        <Field label="Poznámka (nepovinné)">
          <input value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} placeholder="např. kapitola 4.2" />
        </Field>
      </div>
    </Modal>
  );
}
