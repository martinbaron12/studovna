"use client";

import { AlertTriangle, Check, ChevronDown, ClipboardPaste, FileText, Image as ImageIcon, Pencil, Plus, ScanText, Search, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { addBookPages, createBook, deleteBook, finishBook, searchEverything, updateBook } from "@/app/actions/books";
import { KIND_META } from "@/components/bookKinds";
import Excerpt from "@/components/Excerpt";
import Picker, { type PickerOption } from "@/components/Picker";
import { ACCEPT, extractFile, fileKind, stripExt } from "@/components/extract";
import { imagesToPdf, needsOcr, ocrPages, openPdf, pdfPageToJpeg, prepareImage, uploadOriginal } from "@/components/originals";
import type { ExtractedPage } from "@/components/pdf";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, Field, Modal, ProgressBar, Segmented, inputClass } from "@/components/ui";
import type { BookKind, LiteratureItem } from "@/db/schema";
import type { LibraryHit } from "@/lib/search";
import type { OcrModel } from "@/lib/settings";
import { cleanPdfText } from "@/lib/text";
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

type Category = "sylabus" | "podpurny";

const SUPPORT_KINDS: BookKind[] = ["notes", "book", "law", "other"];

function CategorySwitch({ value, onChange, size }: { value: Category; onChange: (c: Category) => void; size?: "sm" | "md" }) {
  return (
    <Segmented<Category>
      size={size}
      value={value}
      onChange={onChange}
      options={[
        { value: "sylabus", label: "Literatura podle sylabu" },
        { value: "podpurny", label: "Podpůrný dokument" },
      ]}
    />
  );
}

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
      placeholder="Vyber položku ze sylabu…"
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
  ocrModel,
}: {
  subjectId: number;
  subjects: SubjectLite[];
  books: Book[];
  literature: LiteratureItem[];
  ocrModel: OcrModel;
}) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ q: string; hits: LibraryHit[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [editing, setEditing] = useState<Book | null>(null);
  const [preset, setPreset] = useState<string | null>(null);
  const [uploadMode, setUploadMode] = useState<Category | null>(null);
  const [showMissing, setShowMissing] = useState(false);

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
  const litTitles = new Set(literature.map((l) => l.title));
  const support = mine.filter((b) => !b.syllabusItem || !litTitles.has(b.syllabusItem));
  const missing = litStatus.filter((l) => !l.books.length);
  const openUpload = (mode: Category | null, item: string | null = null) => {
    setPreset(item);
    setUploadMode(mode);
    setUploadOpen(true);
  };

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
        <Button variant="primary" size="lg" onClick={() => openUpload(null)}>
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

      {litStatus.length > 0 && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <h2 className="font-semibold flex-1">Literatura podle sylabu</h2>
            <span className="text-[13px] text-ink-3 tabular-nums">
              {litDone}/{litStatus.length} nahráno
            </span>
          </div>
          <ProgressBar value={litDone} max={litStatus.length} className="mt-2" />

          {litDone > 0 && (
            <ul className="mt-3 grid gap-x-4 lg:grid-cols-2">
              {litStatus
                .filter((l) => l.books.length)
                .flatMap((l) => l.books.map((b) => ({ b, l })))
                .map(({ b, l }) => (
                  <BookRow key={b.id} b={b} sub={`${l.title}${l.note ? ` · ${l.note}` : ""}`} onEdit={() => setEditing(b)} />
                ))}
            </ul>
          )}

          {missing.length > 0 && (
            <div className="mt-3 border-t border-line pt-2">
              <button
                onClick={() => setShowMissing((v) => !v)}
                className="flex w-full items-center gap-1.5 rounded-lg px-1 py-1.5 text-[13px] text-ink-2 hover:text-ink"
              >
                <ChevronDown className={`h-4 w-4 transition-transform ${showMissing || litDone === 0 ? "" : "-rotate-90"}`} />
                Ještě chybí ({missing.length})
              </button>
              {(showMissing || litDone === 0) && (
                <ul className="mt-1 grid gap-x-4 lg:grid-cols-2">
                  {missing.map((l) => (
                    <li key={l.title} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-surface-2">
                      <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-line" />
                      <span className="min-w-0 flex-1 truncate text-ink-2" title={l.title}>
                        {l.title}
                        {l.note && <span className="text-ink-3"> · {l.note}</span>}
                      </span>
                      <Badge tone={l.kind === "povinná" ? "brand" : "neutral"} className="shrink-0">
                        {l.kind}
                      </Badge>
                      <button onClick={() => openUpload("sylabus", l.title)} className="shrink-0 font-medium text-brand-600 hover:underline">
                        Nahrát
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>
      )}

      <Card className="p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <h2 className="font-semibold flex-1">
            Podpůrné materiály <span className="font-normal text-ink-3">({support.length})</span>
          </h2>
          <Button size="sm" variant="ghost" onClick={() => openUpload("podpurny")}>
            <Plus className="h-4 w-4" /> Přidat
          </Button>
        </div>
        {support.length === 0 ? (
          <p className="mt-2 text-[13px] text-ink-3">
            Skripta, výpisky, prezentace z přednášek, články, vzorové testy – cokoli mimo literaturu ze sylabu. AI lektor z nich taky čerpá, ale literaturu ze sylabu bere jako hlavní zdroj.
          </p>
        ) : (
          <ul className="mt-2 grid gap-x-4 lg:grid-cols-2">
            {support.map((b) => (
              <BookRow key={b.id} b={b} sub={[KIND_META[b.kind].label, b.author].filter(Boolean).join(" · ")} onEdit={() => setEditing(b)} />
            ))}
          </ul>
        )}
      </Card>

      {others.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-sm text-ink-3 hover:text-ink">Materiály u jiných předmětů ({others.length})</summary>
          <ul className="mt-2 grid gap-x-4 lg:grid-cols-2">
            {others.map((b) => (
              <BookRow key={b.id} b={b} sub={KIND_META[b.kind].label} onEdit={() => setEditing(b)} />
            ))}
          </ul>
        </details>
      )}

      <UploadModal
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setPreset(null);
          setUploadMode(null);
        }}
        subjectId={subjectId}
        subjects={subjects}
        literature={literature}
        books={books}
        preset={preset}
        mode={uploadMode}
        ocrModel={ocrModel}
      />
      {editing && <EditBookModal book={editing} subjects={subjects} literature={literature} books={books} onClose={() => setEditing(null)} />}
    </div>
  );
}

function BookRow({ b, sub, onEdit }: { b: Book; sub: string; onEdit: () => void }) {
  const Icon = KIND_META[b.kind].icon;
  const scanned = b.pageCount > 0 && b.emptyPages / b.pageCount > 0.3;
  return (
    <li className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
        <Icon className="h-4 w-4" />
      </span>
      <Link href={`/knihovna/${b.id}`} className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium group-hover:text-brand-600">{b.title}</span>
        <span className="block truncate text-[12px] text-ink-3" title={sub}>
          {sub}
        </span>
      </Link>
      {scanned && (
        <span title={`${b.emptyPages} stran bez textu – nejspíš sken, nejdou prohledávat`} className="text-warn">
          <AlertTriangle className="h-4 w-4" />
        </span>
      )}
      {b.status === "uploading" ? (
        <Badge tone="warn">{Math.round((b.pagesIndexed / Math.max(1, b.pageCount)) * 100)} %</Badge>
      ) : (
        <span className="shrink-0 text-[12px] tabular-nums text-ink-3">{b.pageCount} s.</span>
      )}
      <button
        onClick={onEdit}
        aria-label={`Upravit ${b.title}`}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-surface hover:text-ink sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
      >
        <Pencil className="h-4 w-4" />
      </button>
    </li>
  );
}

type QueueItem = {
  file: File;
  /** Fotky/skeny nahrané najednou – spojí se do jednoho dokumentu (každá = strana). */
  images?: File[];
  title: string;
  author: string;
  kind: BookKind;
  cat: Category;
  syllabusItem: string | null;
  /** Číst strany bez textu (sken, fotka) pomocí AI. */
  ocr: boolean;
};

/** Hrubý odhad ceny OCR za stranu (Kč) – podle modelu v Nastavení. */
const OCR_PRICE: Record<OcrModel, string> = { opus: "≈ 1 Kč", haiku: "≈ 0,03 Kč" };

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
  mode,
  ocrModel,
}: {
  ocrModel: OcrModel;
  open: boolean;
  onClose: () => void;
  subjectId: number;
  subjects: SubjectLite[];
  literature: LiteratureItem[];
  books: Book[];
  /** Položka sylabu, pro kterou se nahrává (z tlačítka „Nahrát“ v seznamu literatury). */
  preset: string | null;
  /** Výchozí kategorie (tlačítko „Přidat“ u podpůrných materiálů / „Nahrát“ u položky sylabu). */
  mode: Category | null;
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
    const all = [...files].filter((f) => fileKind(f));
    if (all.length < [...files].length) toast("Podporované jsou PDF, fotky/skeny (JPG, PNG), Word (.docx), PowerPoint (.pptx) a text (.txt, .md).", "bad");
    const images = all.filter((f) => fileKind(f) === "image").sort((a, b) => a.name.localeCompare(b.name, "cs", { numeric: true }));
    const ok = all.filter((f) => fileKind(f) !== "image");
    if (images.length) {
      const item = mode === "podpurny" ? null : preset;
      const cat: Category = mode ?? (item ? "sylabus" : "podpurny");
      setQueue((q) => [
        ...q,
        {
          file: images[0],
          images,
          title: images.length > 1 ? `Sken ${new Date().toLocaleDateString("cs-CZ")}` : stripExt(images[0].name),
          author: "",
          kind: cat === "sylabus" ? (kindForItem(literature.find((l) => l.title === item)) ?? "book") : "notes",
          cat,
          syllabusItem: cat === "sylabus" ? item : null,
          ocr: true,
        },
      ]);
    }
    setQueue((q) => [
      ...q,
      ...ok.map((f): QueueItem => {
        const guessed = guessKind(f.name);
        const item = mode === "podpurny" ? null : (preset ?? suggestSyllabusItem(f.name, literature));
        const itemKind = kindForItem(literature.find((l) => l.title === item));
        const cat: Category = mode ?? (item ? "sylabus" : "podpurny");
        return {
          file: f,
          title: stripExt(f.name),
          author: "",
          kind: cat === "sylabus" && itemKind ? itemKind : fileKind(f) === "pdf" ? guessed : guessed === "book" ? ("notes" as BookKind) : guessed,
          cat,
          syllabusItem: cat === "sylabus" ? item : null,
          ocr: true,
        };
      }),
    ]);
  }

  function setItem(i: number, item: string | null) {
    const itemKind = kindForItem(literature.find((l) => l.title === item));
    setQueue((x) => x.map((y, j) => (j === i ? { ...y, syllabusItem: item, kind: itemKind ?? y.kind } : y)));
  }

  function setCat(i: number, cat: Category) {
    setQueue((x) =>
      x.map((y, j) => {
        if (j !== i) return y;
        if (cat === "podpurny") return { ...y, cat, syllabusItem: null, kind: y.kind === "book" || y.kind === "law" ? "notes" : y.kind };
        const item = y.syllabusItem ?? suggestSyllabusItem(y.file.name, literature);
        return { ...y, cat, syllabusItem: item, kind: kindForItem(literature.find((l) => l.title === item)) ?? y.kind };
      }),
    );
  }

  function addPasted() {
    const text = pasteText.trim();
    if (text.length < 20) return toast("Vlož aspoň pár vět textu.", "bad");
    const title = pasteTitle.trim() || `Vložený text ${new Date().toLocaleDateString("cs-CZ")}`;
    const file = new File([text], `${title}.txt`, { type: "text/plain" });
    setQueue((q) => [...q, { file, title, author: "", kind: preset ? "book" : "notes", cat: preset ? "sylabus" : "podpurny", syllabusItem: preset, ocr: false }]);
    setPasteText("");
    setPasteTitle("");
    setPasteOpen(false);
  }

  async function upload() {
    const unassigned = queue.find((q) => q.cat === "sylabus" && !q.syllabusItem);
    if (unassigned) return toast(`U „${unassigned.title}“ vyber položku ze sylabu, nebo ho dej mezi podpůrné dokumenty.`, "bad");
    setBusy(true);
    let ok = 0;
    for (const item of queue) {
      try {
        setProgress({ file: item.title, phase: "Čtu soubor", done: 0, total: 1 });
        const kind = fileKind(item.file);
        let pages: ExtractedPage[];
        let title: string | null = null;
        /** Originál, který si Petka může otevřít (u vloženého textu není potřeba). */
        let original: { blob: Blob; name: string } | null = null;
        let ocrDone = 0;
        let ocrFailed = 0;
        let ocrError: string | null = null;
        const ocrProgress = (done: number, total: number) => setProgress({ file: item.title, phase: "AI čte text (OCR)", done, total });

        if (kind === "image") {
          const imgs = item.images ?? [item.file];
          const prepared: Awaited<ReturnType<typeof prepareImage>>[] = [];
          for (const [i, f] of imgs.entries()) {
            setProgress({ file: item.title, phase: "Připravuji obrázky", done: i, total: imgs.length });
            prepared.push(await prepareImage(f));
          }
          original = { blob: await imagesToPdf(prepared), name: `${item.title || "sken"}.pdf` };
          pages = prepared.map((_, i) => ({ pageNo: i + 1, label: String(i + 1), text: "" }));
          if (item.ocr) {
            const r = await ocrPages(
              pages.map((_, i) => i),
              async (i) => prepared[i].ocr,
              (i, text) => (pages[i].text = cleanPdfText(text)),
              ocrProgress,
            );
            ocrDone = r.done;
            ocrFailed = r.failed;
            ocrError = r.error;
          }
        } else {
          const r = await extractFile(item.file, (done, total) => setProgress({ file: item.title, phase: "Čtu soubor", done, total }));
          pages = r.pages;
          title = r.title;
          if (kind !== "text") original = { blob: item.file, name: item.file.name };
          const targets = pages.map((p, i) => (needsOcr(p.text) ? i : -1)).filter((i) => i >= 0);
          if (kind === "pdf" && item.ocr && targets.length) {
            const pdf = await openPdf(new Uint8Array(await item.file.arrayBuffer()));
            const r2 = await ocrPages(
              targets,
              (i) => pdfPageToJpeg(pdf, i + 1),
              (i, text) => (pages[i].text = cleanPdfText(text)),
              ocrProgress,
            );
            await pdf.cleanup();
            ocrDone = r2.done;
            ocrFailed = r2.failed;
            ocrError = r2.error;
          }
        }
        const finalTitle = item.title || title || item.file.name;
        const bookId = await createBook({
          title: finalTitle,
          author: item.author,
          kind: item.kind,
          subjectId: target,
          fileName: item.file.name,
          syllabusItem: item.cat === "sylabus" ? item.syllabusItem : null,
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
        if (original) {
          try {
            await uploadOriginal(bookId, original.blob, original.name, ocrDone, (done, total) =>
              setProgress({ file: finalTitle, phase: "Ukládám originál", done, total }),
            );
          } catch (e) {
            console.error(e);
            toast(`„${finalTitle}“: text je nahraný, ale originál se nepodařilo uložit (${e instanceof Error ? e.message : "chyba"}).`, "bad");
          }
        }
        await finishBook(bookId);
        if (ocrFailed) toast(`„${finalTitle}“: ${ocrFailed} stran se nepodařilo přečíst${ocrError ? ` – ${ocrError}` : ""}.`, "bad");
        const empty = pages.filter((p) => needsOcr(p.text)).length;
        if (!item.ocr && (kind === "pdf" || kind === "image") && empty / Math.max(1, pages.length) > 0.3)
          toast(`„${finalTitle}“: ${empty} stran bez textu (sken) – v nich nepůjde hledat. Originál si ale otevřeš.`, "bad");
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
            {progress.phase}… {progress.done}/{progress.total} {progress.phase === "Ukládám originál" ? "částí" : progress.phase === "Připravuji obrázky" ? "obrázků" : "stran"}
          </p>
          <ProgressBar value={progress.done} max={progress.total} />
          <p className="text-[12px] text-ink-3">
            {progress.phase.includes("OCR") ? "AI čte každou stranu zvlášť – u delšího skenu to může trvat několik minut." : "Velká kniha může trvat i minutu."} Nezavírej prosím okno.
          </p>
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
            <p className="text-[13px] text-ink-3">PDF (i naskenované), fotky stránek, Word, PowerPoint, .txt, .md – i víc najednou. Víc fotek najednou = jeden dokument.</p>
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
                      {q.images ? <ImageIcon className="w-4 h-4 text-ink-3 shrink-0" /> : <FileText className="w-4 h-4 text-ink-3 shrink-0" />}
                      <span className="text-[12px] text-ink-3 truncate flex-1">
                        {q.images && q.images.length > 1 ? `${q.images.length} ${q.images.length < 5 ? "fotky" : "fotek"} (${q.images[0].name} …)` : q.file.name} ·{" "}
                        {((q.images ?? [q.file]).reduce((a, f) => a + f.size, 0) / 1024 / 1024).toFixed(1)} MB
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
                    {literature.length > 0 && <CategorySwitch size="sm" value={q.cat} onChange={(c) => setCat(i, c)} />}
                    {q.cat === "sylabus" ? (
                      <SyllabusPicker value={q.syllabusItem} onChange={(v) => setItem(i, v)} literature={literature} books={books} />
                    ) : (
                      <div className="flex flex-wrap gap-2 items-center">
                        <input
                          value={q.author}
                          onChange={(e) => setQueue((x) => x.map((y, j) => (j === i ? { ...y, author: e.target.value } : y)))}
                          className={inputClass + " flex-1 min-w-[160px]"}
                          placeholder="Autor / zdroj (nepovinné)"
                          aria-label="Autor"
                        />
                        <Segmented<BookKind>
                          size="sm"
                          value={q.kind}
                          onChange={(k) => setQueue((x) => x.map((y, j) => (j === i ? { ...y, kind: k } : y)))}
                          options={SUPPORT_KINDS.map((k) => ({ value: k, label: KIND_META[k].label.split(" ")[0] }))}
                        />
                      </div>
                    )}
                    {(q.images || fileKind(q.file) === "pdf") && (
                      <button
                        type="button"
                        onClick={() => setQueue((x) => x.map((y, j) => (j === i ? { ...y, ocr: !y.ocr } : y)))}
                        className="flex w-full items-start gap-2.5 rounded-lg px-1 py-1 text-left"
                        aria-pressed={q.ocr}
                      >
                        <span
                          className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border ${q.ocr ? "border-primary bg-primary text-on-primary" : "border-line"}`}
                        >
                          {q.ocr && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                        <span className="text-[13px]">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <ScanText className="h-3.5 w-3.5 text-brand-600" /> Přečíst sken pomocí AI (OCR)
                          </span>
                          <span className="block text-[12px] text-ink-3">
                            {q.images
                              ? `AI přepíše text z ${q.images.length === 1 ? "fotky" : `${q.images.length} fotek`}, aby v nich šlo hledat a ptát se. ${OCR_PRICE[ocrModel]} za stranu.`
                              : `Jen strany bez textové vrstvy (sken). U běžného PDF se nic neplatí. ${OCR_PRICE[ocrModel]} za naskenovanou stranu.`}
                          </span>
                        </span>
                      </button>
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
  const [cat, setCat] = useState<Category>(book.syllabusItem && literature.some((l) => l.title === book.syllabusItem) ? "sylabus" : "podpurny");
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
              if (cat === "sylabus" && !syllabusItem) return toast("Vyber položku ze sylabu, nebo materiál dej mezi podpůrné.", "bad");
              await updateBook(book.id, { title, author, kind, subjectId, syllabusItem: cat === "sylabus" ? syllabusItem : null });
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
          <Field label="Kategorie">
            <CategorySwitch value={cat} onChange={setCat} />
          </Field>
        )}
        {literature.length > 0 && cat === "sylabus" && (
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
