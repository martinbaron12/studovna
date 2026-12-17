"use client";

import { AlertTriangle, Check, ClipboardPaste, FileText, ListChecks, Search, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { addBookPages, createBook, deleteBook, finishBook, searchEverything, updateBook } from "@/app/actions/books";
import { KIND_META } from "@/components/bookKinds";
import Excerpt from "@/components/Excerpt";
import Picker, { type PickerOption } from "@/components/Picker";
import { ACCEPT, extractFile, fileKind, stripExt } from "@/components/extract";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, EmptyState, Field, Modal, ProgressBar, Segmented, inputClass } from "@/components/ui";
import type { BookKind, LiteratureItem } from "@/db/schema";
import type { LibraryHit } from "@/lib/search";
import { kindForItem, suggestSyllabusItem } from "@/lib/literature";
import { normalizeForSearch } from "@/lib/text";

type Book = {
  id: number;
  title: string;
  author: string;
  kind: BookKind;
  subjectId: number | null;
  syllabusItem: string | null;
  pageCount: number;
  pagesIndexed: number;
  emptyPages: number;
  charCount: number;
  status: "uploading" | "ready";
  createdAt: string;
};
type SubjectLite = { id: number; name: string; emoji: string };

const LIT_GROUP: Record<LiteratureItem["kind"], string> = {
  povinná: "Povinná literatura",
  doporučená: "Doporučená literatura",
  zákon: "Zákony",
  jiná: "Ostatní",
};

/** Možnosti pro výběr položky sylabu (u položek, které už mají materiál, je to vidět). */
function literatureOptions(literature: LiteratureItem[], books: Book[], selfId?: number): PickerOption<string>[] {
  return literature.map((l) => {
    const taken = books.filter((b) => b.syllabusItem === l.title && b.id !== selfId);
    return {
      value: l.title,
      label: l.title,
      group: LIT_GROUP[l.kind],
      hint: [l.note, taken.length ? `✓ už přiřazeno: ${taken.map((b) => b.title).join(", ")}` : ""].filter(Boolean).join(" · ") || undefined,
    };
  });
}

function SyllabusPicker({
  value,
  onChange,
  literature,
  books,
  selfId,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  literature: LiteratureItem[];
  books: Book[];
  selfId?: number;
}) {
  return (
    <Picker<string>
      value={value}
      onChange={onChange}
      emptyLabel="— není ze sylabu (podpůrný materiál) —"
      options={literatureOptions(literature, books, selfId)}
      searchable
      searchPlaceholder="Hledat – název, číslo zákona…"
      ariaLabel="Položka sylabu"
      className={inputClass + " h-10 text-left"}
    />
  );
}


export default function LibraryClient({
  subjectId,
  subjects,
  books,
  literature,
}: {
  subjectId: number;
  subjects: SubjectLite[];
  books: Book[];
  literature: LiteratureItem[];
}) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ q: string; hits: LibraryHit[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [editing, setEditing] = useState<Book | null>(null);
  const [preset, setPreset] = useState<string | null>(null);

  const mine = books.filter((b) => !b.subjectId || b.subjectId === subjectId);
  const others = books.filter((b) => b.subjectId && b.subjectId !== subjectId);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    const q = query.trim();
    if (q.length < 2) return setResults(null);
    setSearching(true);
    const res = await searchEverything(q, { subjectId });
    setResults({ q, hits: res.hits });
    setSearching(false);
  }

  // Které položky sylabu už mají přiřazený materiál
  const litStatus = useMemo(
    () =>
      literature
        .filter((l) => l.kind !== "jiná")
        .map((l) => ({ ...l, books: books.filter((b) => b.syllabusItem === l.title) })),
    [books, literature],
  );
  const litDone = litStatus.filter((l) => l.books.length).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <form onSubmit={search} className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value.trim()) setResults(null);
            }}
            placeholder="Hledat ve všech knihách – pojem, věta, § 1724…"
            className={inputClass + " pl-9 h-11"}
          />
        </form>
        <Button variant="primary" size="lg" onClick={() => setUploadOpen(true)}>
          <Upload className="w-4 h-4" /> Nahrát materiály
        </Button>
      </div>

      {results && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-3">
            <h2 className="font-semibold flex-1">
              Výsledky pro „{results.q}“ <span className="text-ink-3 font-normal">({results.hits.length})</span>
            </h2>
            <Link href={`/zeptej-se?q=${encodeURIComponent(results.q)}`} className="text-[13px] text-brand-600 hover:underline">
              Zeptat se AI →
            </Link>
          </div>
          {searching ? (
            <p className="text-sm text-ink-3">Hledám…</p>
          ) : results.hits.length === 0 ? (
            <p className="text-sm text-ink-3">Nic nenalezeno. Zkus jiné slovo nebo kratší tvar.</p>
          ) : (
            <ul className="divide-y divide-line">
              {results.hits.map((h) => (
                <li key={h.pageId} className="py-3">
                  <Link href={`/knihovna/${h.bookId}?strana=${h.pageNo}&q=${encodeURIComponent(results.q)}`} className="block group">
                    <p className="text-[13px] font-medium text-ink-2 group-hover:text-brand-600">
                      {h.bookTitle} · s. {h.label}
                    </p>
                    <p className="mt-1 text-sm text-ink-2 line-clamp-3">
                      <Excerpt text={h.excerpt} marks={h.marks} />
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {books.some((b) => b.status === "uploading") && (
        <p className="text-sm text-warn bg-warn-bg rounded-xl px-4 py-2.5">Některá kniha se ještě nahrává – nezavírej okno, dokud nahrávání nedoběhne.</p>
      )}

      {mine.length === 0 ? (
        <Card>
          <EmptyState
            icon="📚"
            title="Knihovna je zatím prázdná"
            action={
              <Button variant="primary" onClick={() => setUploadOpen(true)}>
                <Upload className="w-4 h-4" /> Nahrát první materiál
              </Button>
            }
          >
            Nahraj učebnice, zákony (třeba z e-Sbírky nebo zakonyprolidi.cz jako PDF), skripta nebo jakékoli podpůrné materiály – PDF, Word, PowerPoint, text, nebo jen vložený text. Zpracuje se přímo v prohlížeči a na server se ukládá jen text, ne soubor. AI lektor odpovídá výhradně z těchto materiálů.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-5">
          {[
            { title: "Literatura a zákony", items: mine.filter((b) => b.kind === "book" || b.kind === "law") },
            { title: "Skripta a podpůrné materiály", items: mine.filter((b) => b.kind === "notes" || b.kind === "other") },
          ]
            .filter((g) => g.items.length)
            .map((g) => (
              <section key={g.title}>
                <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-ink-3">
                  {g.title} <span className="font-normal">({g.items.length})</span>
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {g.items.map((b) => (
                    <BookCard key={b.id} b={b} onEdit={() => setEditing(b)} />
                  ))}
                </div>
              </section>
            ))}
        </div>
      )}

      {others.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-sm text-ink-3 hover:text-ink">Knihy u jiných předmětů ({others.length})</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {others.map((b) => (
              <BookCard key={b.id} b={b} onEdit={() => setEditing(b)} />
            ))}
          </div>
        </details>
      )}

      {litStatus.length > 0 && (
        <Card className="p-5">
          <div className="flex items-baseline gap-2">
            <h2 className="font-semibold flex-1">Literatura a předpisy podle sylabu</h2>
            <span className="text-[13px] text-ink-3">
              {litDone}/{litStatus.length} nahráno
            </span>
          </div>
          <p className="text-[13px] text-ink-2 mt-0.5 mb-3">
            Materiál k položce přiřadíš při nahrávání nebo přes „Upravit“ u materiálu – název souboru nehraje roli. AI lektor pak ví, že jde o literaturu ze sylabu.
          </p>
          <ul className="grid gap-x-6 gap-y-1.5 md:grid-cols-2">
            {litStatus.map((l) => {
              const have = l.books.length > 0;
              return (
                <li key={l.title} className="group flex items-start gap-2 text-[13px]">
                  <span className={`mt-0.5 w-4 h-4 shrink-0 rounded-full grid place-items-center ${have ? "bg-ok text-white" : "border border-line"}`}>
                    {have && <Check className="w-3 h-3" strokeWidth={3} />}
                  </span>
                  <span className={`flex-1 ${have ? "text-ink" : "text-ink-2"}`}>
                    {l.title}
                    {l.note && <span className="text-ink-3"> · {l.note}</span>}
                    <Badge tone={l.kind === "povinná" ? "brand" : "neutral"} className="ml-1.5 align-middle">
                      {l.kind}
                    </Badge>
                    {have && (
                      <span className="block text-[12px] text-ink-3">
                        →{" "}
                        {l.books.map((b, i) => (
                          <span key={b.id}>
                            {i > 0 && ", "}
                            <Link href={`/knihovna/${b.id}`} className="hover:text-brand-600 hover:underline">
                              {b.title}
                            </Link>
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                  {!have && (
                    <button
                      onClick={() => {
                        setPreset(l.title);
                        setUploadOpen(true);
                      }}
                      className="shrink-0 text-[12px] text-brand-600 hover:underline sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                    >
                      Nahrát
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <UploadModal
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setPreset(null);
        }}
        subjectId={subjectId}
        subjects={subjects}
        literature={literature}
        books={books}
        preset={preset}
      />
      {editing && <EditBookModal book={editing} subjects={subjects} literature={literature} books={books} onClose={() => setEditing(null)} />}
    </div>
  );
}

function BookCard({ b, onEdit }: { b: Book; onEdit: () => void }) {
  const Icon = KIND_META[b.kind].icon;
  const scanned = b.pageCount > 0 && b.emptyPages / b.pageCount > 0.3;
  return (
    <Card className="p-4 flex flex-col">
      <div className="flex items-start gap-3">
        <span className="w-10 h-12 shrink-0 rounded-lg bg-brand-50 text-brand-700 grid place-items-center">
          <Icon className="w-5 h-5" />
        </span>
        <div className="flex-1 min-w-0">
          <Link href={`/knihovna/${b.id}`} className="font-semibold leading-snug hover:text-brand-600 line-clamp-2">
            {b.title}
          </Link>
          {b.author && <p className="text-[12px] text-ink-3 truncate">{b.author}</p>}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge>{KIND_META[b.kind].label}</Badge>
            {b.syllabusItem && (
              <Badge tone="brand" title={b.syllabusItem}>
                <ListChecks className="w-3 h-3" /> sylabus
              </Badge>
            )}
            <Badge>{b.pageCount} s.</Badge>
            {b.status === "uploading" && <Badge tone="warn">nahrává se {Math.round((b.pagesIndexed / Math.max(1, b.pageCount)) * 100)} %</Badge>}
          </div>
        </div>
      </div>
      {scanned && (
        <p className="mt-3 flex gap-1.5 text-[12px] text-warn">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          {b.emptyPages} stran bez textu – nejspíš sken. Tyto strany nejdou prohledávat.
        </p>
      )}
      <div className="mt-auto pt-3 flex gap-2">
        <Link href={`/knihovna/${b.id}`} className="h-8 px-3 inline-flex items-center rounded-lg text-[13px] font-medium bg-brand-50 text-brand-700 hover:bg-brand-100">
          Otevřít
        </Link>
        <Button size="sm" variant="ghost" onClick={onEdit}>
          Upravit
        </Button>
      </div>
    </Card>
  );
}

type QueueItem = { file: File; title: string; author: string; kind: BookKind; syllabusItem: string | null };

function guessKind(name: string): BookKind {
  const n = normalizeForSearch(name);
  if (/zakon|zakonik|sb\b|\d+_\d{4}|\d+-\d{4}/.test(n)) return "law";
  if (/skript|poznam|vypisk/.test(n)) return "notes";
  return "book";
}

function UploadModal({
  open,
  onClose,
  subjectId,
  subjects,
  literature,
  books,
  preset,
}: {
  open: boolean;
  onClose: () => void;
  subjectId: number;
  subjects: SubjectLite[];
  literature: LiteratureItem[];
  books: Book[];
  /** Položka sylabu, pro kterou se nahrává (z tlačítka „Nahrát“ v seznamu literatury). */
  preset: string | null;
}) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [target, setTarget] = useState<number | null>(subjectId);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ file: string; phase: string; done: number; total: number } | null>(null);
  const [drag, setDrag] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteText, setPasteText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();

  useEffect(() => {
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [busy]);

  function addFiles(files: FileList | File[]) {
    const ok = [...files].filter((f) => fileKind(f));
    if (ok.length < [...files].length) toast("Podporované jsou PDF, Word (.docx), PowerPoint (.pptx) a text (.txt, .md).", "bad");
    setQueue((q) => [
      ...q,
      ...ok.map((f) => {
        const guessed = guessKind(f.name);
        const item = preset ?? suggestSyllabusItem(f.name, literature);
        const itemKind = kindForItem(literature.find((l) => l.title === item));
        return {
          file: f,
          title: stripExt(f.name),
          author: "",
          kind: itemKind ?? (fileKind(f) === "pdf" || guessed !== "book" ? guessed : ("other" as BookKind)),
          syllabusItem: item,
        };
      }),
    ]);
  }

  function setItem(i: number, item: string | null) {
    const itemKind = kindForItem(literature.find((l) => l.title === item));
    setQueue((x) => x.map((y, j) => (j === i ? { ...y, syllabusItem: item, kind: itemKind ?? (item ? y.kind : y.kind === "book" || y.kind === "law" ? "other" : y.kind) } : y)));
  }

  function addPasted() {
    const text = pasteText.trim();
    if (text.length < 20) return toast("Vlož aspoň pár vět textu.", "bad");
    const title = pasteTitle.trim() || `Vložený text ${new Date().toLocaleDateString("cs-CZ")}`;
    const file = new File([text], `${title}.txt`, { type: "text/plain" });
    setQueue((q) => [...q, { file, title, author: "", kind: "other", syllabusItem: preset }]);
    setPasteText("");
    setPasteTitle("");
    setPasteOpen(false);
  }

  async function upload() {
    setBusy(true);
    let ok = 0;
    for (const item of queue) {
      try {
        setProgress({ file: item.title, phase: "Čtu soubor", done: 0, total: 1 });
        const { pages, title } = await extractFile(item.file, (done, total) => setProgress({ file: item.title, phase: "Čtu soubor", done, total }));
        const finalTitle = item.title || title || item.file.name;
        const bookId = await createBook({
          title: finalTitle,
          author: item.author,
          kind: item.kind,
          subjectId: target,
          fileName: item.file.name,
          syllabusItem: item.syllabusItem,
          pageCount: pages.length,
        });
        // dávky max ~1,5 MB textu
        let batch: typeof pages = [];
        let size = 0;
        let sent = 0;
        const flush = async () => {
          if (!batch.length) return;
          await addBookPages(bookId, batch);
          sent += batch.length;
          setProgress({ file: finalTitle, phase: "Indexuji", done: sent, total: pages.length });
          batch = [];
          size = 0;
        };
        for (const p of pages) {
          batch.push(p);
          size += p.text.length * 2;
          if (batch.length >= 60 || size > 1_500_000) await flush();
        }
        await flush();
        await finishBook(bookId);
        const empty = pages.filter((p) => p.text.trim().length < 20).length;
        if (fileKind(item.file) === "pdf" && empty / Math.max(1, pages.length) > 0.3)
          toast(`„${finalTitle}“: ${empty} stran bez textu – PDF je asi naskenované, tyto strany nepůjde prohledávat.`, "bad");
        ok++;
      } catch (e) {
        console.error(e);
        toast(`„${item.title}“ se nepodařilo nahrát: ${e instanceof Error ? e.message : "chyba"}`, "bad");
      }
    }
    setBusy(false);
    setProgress(null);
    setQueue([]);
    if (ok) {
      toast(`Nahráno ${ok} ${ok === 1 ? "materiál" : ok < 5 ? "materiály" : "materiálů"} 📚`, "ok");
      onClose();
      router.refresh();
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="Nahrát materiály"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Zrušit
          </Button>
          <Button variant="primary" onClick={upload} disabled={!queue.length} loading={busy}>
            Nahrát {queue.length > 1 ? `(${queue.length})` : ""}
          </Button>
        </>
      }
    >
      {progress ? (
        <div className="py-6 space-y-3">
          <p className="font-medium">{progress.file}</p>
          <p className="text-sm text-ink-2">
            {progress.phase}… {progress.done}/{progress.total} stran
          </p>
          <ProgressBar value={progress.done} max={progress.total} />
          <p className="text-[12px] text-ink-3">Velká kniha může trvat i minutu. Nezavírej prosím okno.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {preset && (
            <p className="rounded-xl bg-brand-50 px-3 py-2 text-[13px] text-brand-800">
              Nahráváš: <b>{preset}</b>. Soubor se k této položce sylabu přiřadí bez ohledu na jeho název.
            </p>
          )}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${drag ? "border-brand-400 bg-brand-50" : "border-line hover:border-brand-300"}`}
          >
            <Upload className="w-8 h-8 mx-auto text-brand-500" />
            <p className="mt-2 font-medium">Přetáhni sem soubory nebo klikni</p>
            <p className="text-[13px] text-ink-3">PDF, Word, PowerPoint, .txt, .md – i víc najednou. Text se čte v prohlížeči – soubor se nikam neposílá.</p>
            <input ref={inputRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
          </div>

          {pasteOpen ? (
            <div className="rounded-xl border border-line p-3 space-y-2">
              <input value={pasteTitle} onChange={(e) => setPasteTitle(e.target.value)} className={inputClass} placeholder="Název (např. Výpisky z přednášky – s.r.o.)" aria-label="Název" />
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={8}
                className={inputClass + " h-auto py-2 font-mono text-[13px]"}
                placeholder="Sem vlož text – článek, výpisky, část zákona, e-mail od lektora…"
                aria-label="Text"
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setPasteOpen(false)}>
                  Zrušit
                </Button>
                <Button size="sm" onClick={addPasted} disabled={!pasteText.trim()}>
                  Přidat
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setPasteOpen(true)}>
              <ClipboardPaste className="w-4 h-4" /> Vložit text místo souboru
            </Button>
          )}

          {queue.length > 0 && (
            <>
              <ul className="space-y-3">
                {queue.map((q, i) => (
                  <li key={i} className="rounded-xl border border-line p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-ink-3 shrink-0" />
                      <span className="text-[12px] text-ink-3 truncate flex-1">
                        {q.file.name} · {(q.file.size / 1024 / 1024).toFixed(1)} MB
                      </span>
                      <button onClick={() => setQueue((x) => x.filter((_, j) => j !== i))} className="text-ink-3 hover:text-bad" aria-label="Odebrat">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <input
                      value={q.title}
                      onChange={(e) => setQueue((x) => x.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))}
                      className={inputClass}
                      placeholder="Název"
                      aria-label="Název"
                    />
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        value={q.author}
                        onChange={(e) => setQueue((x) => x.map((y, j) => (j === i ? { ...y, author: e.target.value } : y)))}
                        className={inputClass + " flex-1 min-w-[160px]"}
                        placeholder="Autor (nepovinné)"
                        aria-label="Autor"
                      />
                      <Segmented<BookKind>
                        size="sm"
                        value={q.kind}
                        onChange={(k) => setQueue((x) => x.map((y, j) => (j === i ? { ...y, kind: k } : y)))}
                        options={(Object.keys(KIND_META) as BookKind[]).map((k) => ({ value: k, label: KIND_META[k].label.split(" ")[0] }))}
                      />
                    </div>
                    {literature.length > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[12px] text-ink-3 shrink-0">Ze sylabu:</span>
                        <div className="flex-1 min-w-0">
                          <SyllabusPicker value={q.syllabusItem} onChange={(v) => setItem(i, v)} literature={literature} books={books} />
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <Field label="Předmět">
                <Picker
                  value={target}
                  onChange={setTarget}
                  emptyLabel="Všechny předměty (sdílené)"
                  options={subjects.map((s) => ({ value: s.id, label: s.name, emoji: s.emoji }))}
                  className={inputClass + " h-10"}
                />
              </Field>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

function EditBookModal({
  book,
  subjects,
  literature,
  books,
  onClose,
}: {
  book: Book;
  subjects: SubjectLite[];
  literature: LiteratureItem[];
  books: Book[];
  onClose: () => void;
}) {
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [kind, setKind] = useState<BookKind>(book.kind);
  const [subjectId, setSubjectId] = useState<number | null>(book.subjectId);
  const [syllabusItem, setSyllabusItem] = useState<string | null>(book.syllabusItem);
  const router = useRouter();
  const toast = useToast();
  return (
    <Modal
      open
      onClose={onClose}
      title="Upravit materiál"
      footer={
        <>
          <Button
            variant="danger"
            className="mr-auto"
            onClick={async () => {
              if (!confirm(`Smazat „${book.title}“ z knihovny? Připnuté strany u témat se odepnou.`)) return;
              await deleteBook(book.id);
              toast("Smazáno", "ok");
              onClose();
              router.refresh();
            }}
          >
            <Trash2 className="w-4 h-4" /> Smazat
          </Button>
          <Button
            variant="primary"
            onClick={async () => {
              await updateBook(book.id, { title, author, kind, subjectId, syllabusItem });
              toast("Uloženo", "ok");
              onClose();
              router.refresh();
            }}
          >
            Uložit
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Název">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Autor">
          <input value={author} onChange={(e) => setAuthor(e.target.value)} className={inputClass} />
        </Field>
        {literature.length > 0 && (
          <Field label="Položka sylabu">
            <SyllabusPicker
              value={syllabusItem}
              onChange={(v) => {
                setSyllabusItem(v);
                const k = kindForItem(literature.find((l) => l.title === v));
                if (k) setKind(k);
              }}
              literature={literature}
              books={books}
              selfId={book.id}
            />
          </Field>
        )}
        <Field label="Typ">
          <Segmented<BookKind> value={kind} onChange={setKind} options={(Object.keys(KIND_META) as BookKind[]).map((k) => ({ value: k, label: KIND_META[k].label }))} />
        </Field>
        <Field label="Předmět">
          <Picker
            value={subjectId}
            onChange={setSubjectId}
            emptyLabel="Všechny předměty (sdílené)"
            options={subjects.map((s) => ({ value: s.id, label: s.name, emoji: s.emoji }))}
            className={inputClass + " h-10"}
          />
        </Field>
        <p className="text-[12px] text-ink-3">
          {book.pageCount} stran · {Math.round(book.charCount / 1000)} tis. znaků textu
          {book.emptyPages > 0 && ` · ${book.emptyPages} stran bez textu`}
        </p>
      </div>
    </Modal>
  );
}
