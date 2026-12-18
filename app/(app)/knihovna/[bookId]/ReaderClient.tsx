"use client";

import { ChevronLeft, ChevronRight, Download, ExternalLink, Loader2, MessageCircle, ScanText, Search, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { addBookPages, finishBook, getEmptyPages, searchEverything } from "@/app/actions/books";
import BackLink from "@/components/BackLink";
import { KIND_META } from "@/components/bookKinds";
import Excerpt from "@/components/Excerpt";
import OriginalView from "@/components/OriginalView";
import { downloadOriginal, ocrPages, openOriginalInTab, openPdf, pdfPageToJpeg, saveOriginal, type StoredFile } from "@/components/originals";
import { useToast } from "@/components/Toast";
import { cleanPdfText } from "@/lib/text";
import { Badge, Card, Segmented, inputClass } from "@/components/ui";
import type { BookKind } from "@/db/schema";
import type { LibraryHit } from "@/lib/search";

type Props = {
  book: { id: number; title: string; author: string; kind: BookKind; pageCount: number; emptyPages: number };
  page: { pageNo: number; label: string; text: string; marks: [number, number][] };
  query: string;
  /** Originální soubor (PDF, sken…), pokud je uložený. */
  file: StoredFile | null;
};

type View = "text" | "original";
const VIEW_KEY = "studovna:reader-view";

export default function ReaderClient({ book, page, query, file }: Props) {
  const router = useRouter();
  const [view, setViewState] = useState<View>("text");
  const toast = useToast();
  const [ocr, setOcr] = useState<{ done: number; total: number } | null>(null);
  const canOcr = file?.mime === "application/pdf" && book.emptyPages > 0;

  /** Dodatečné OCR stran bez textu (např. sken nahraný dřív, než OCR fungovalo). */
  async function runOcr() {
    if (!file || ocr) return;
    try {
      setOcr({ done: 0, total: 0 });
      const empty = await getEmptyPages(book.id);
      if (!empty.length) {
        setOcr(null);
        return toast("Všechny strany už text mají.", "ok");
      }
      setOcr({ done: 0, total: empty.length });
      const pdf = await openPdf(await downloadOriginal(file));
      const results: { pageNo: number; label: string; text: string }[] = [];
      const r = await ocrPages(
        empty.map((_, i) => i),
        (i) => pdfPageToJpeg(pdf, empty[i].pageNo),
        (i, text) => {
          const t = cleanPdfText(text);
          if (t) results.push({ pageNo: empty[i].pageNo, label: empty[i].label, text: t });
        },
        (done, total) => setOcr({ done, total }),
      );
      await pdf.cleanup();
      for (let i = 0; i < results.length; i += 60) await addBookPages(book.id, results.slice(i, i + 60));
      await finishBook(book.id);
      toast(
        r.failed ? `Přečteno ${results.length} stran, ${r.failed} se nepodařilo${r.error ? ` – ${r.error}` : ""}.` : `Hotovo – přečteno ${results.length} stran.`,
        r.failed ? "bad" : "ok",
      );
      router.refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "OCR selhalo.", "bad");
    } finally {
      setOcr(null);
    }
  }
  const setView = (v: View) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  };
  // po načtení: naposledy zvolený pohled; strana bez textu (sken) rovnou jako originál
  useEffect(() => {
    if (!file) return;
    const t = setTimeout(() => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(VIEW_KEY);
      } catch {}
      if (saved === "original" || (!page.text.trim() && file.mime === "application/pdf")) setViewState("original");
    }, 0);
    return () => clearTimeout(t);
  }, [file, page.text]);
  const [q, setQ] = useState(query);
  const [hits, setHits] = useState<LibraryHit[] | null>(null);
  const [jump, setJump] = useState(String(page.pageNo));
  const go = (n: number, keepQ = query) =>
    router.push(`/knihovna/${book.id}?strana=${Math.max(1, Math.min(book.pageCount, n))}${keepQ ? `&q=${encodeURIComponent(keepQ)}` : ""}`);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft" && page.pageNo > 1) go(page.pageNo - 1);
      if (e.key === "ArrowRight" && page.pageNo < book.pageCount) go(page.pageNo + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // při otevření s dotazem rovnou ukázat výsledky v knize
  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    searchEverything(query, { bookId: book.id }).then((r) => !cancelled && setHits(r.hits));
    return () => {
      cancelled = true;
    };
  }, [query, book.id]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    const r = await searchEverything(q, { bookId: book.id });
    setHits(r.hits);
  }

  const askPrompt = `Vysvětli mi obsah strany ${page.label} z knihy „${book.title}“ (book_id ${book.id}, pageNo ${page.pageNo}) – shrň hlavní myšlenky srozumitelně a uveď související paragrafy.`;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <BackLink href="/knihovna" label="Knihovna" className="mb-2" />
        <div className="flex flex-wrap items-start gap-3 mb-4">
          <div className="flex-1 min-w-0">
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight">{book.title}</h1>
            <p className="mt-1 text-sm text-ink-2 flex items-center gap-2">
              <Badge>{KIND_META[book.kind].label}</Badge>
              {book.author}
            </p>
          </div>
        </div>

        <div className="sticky top-14 lg:top-0 z-10 -mx-1 px-1 py-2 bg-bg/90 backdrop-blur flex items-center gap-2">
          <button
            onClick={() => go(page.pageNo - 1)}
            disabled={page.pageNo <= 1}
            className="w-9 h-9 grid place-items-center rounded-xl border border-line bg-surface hover:border-brand-300 disabled:opacity-40"
            aria-label="Předchozí strana"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              go(Number(jump) || 1);
            }}
            className="flex items-center gap-1.5 text-sm text-ink-2"
          >
            <input value={jump} onChange={(e) => setJump(e.target.value.replace(/\D/g, ""))} className={inputClass + " w-16 h-9 text-center"} aria-label="Strana" inputMode="numeric" />
            <span>/ {book.pageCount}</span>
          </form>
          <button
            onClick={() => go(page.pageNo + 1)}
            disabled={page.pageNo >= book.pageCount}
            className="w-9 h-9 grid place-items-center rounded-xl border border-line bg-surface hover:border-brand-300 disabled:opacity-40"
            aria-label="Další strana"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {page.label !== String(page.pageNo) && <span className="text-[12px] text-ink-3">tištěná strana {page.label}</span>}
          <Link
            href={`/zeptej-se?kniha=${book.id}`}
            className="ml-auto h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface text-ink-2 text-[13px] font-medium hover:border-brand-300 hover:text-ink"
            title="Otevře chat omezený jen na tento dokument"
          >
            <MessageCircle className="w-4 h-4" /> <span className="hidden sm:inline">Zeptat se na dokument</span>
          </Link>
          <Link
            href={`/zeptej-se?kniha=${book.id}&q=${encodeURIComponent(askPrompt)}`}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-xl bg-brand-50 text-brand-700 text-[13px] font-medium hover:bg-brand-100"
          >
            <Sparkles className="w-4 h-4" /> <span className="hidden sm:inline">Vysvětli tuto stranu</span>
          </Link>
        </div>

        {file && (
          <div className="mt-2 flex items-center gap-2">
            <Segmented<View>
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: "text", label: "Text" },
                { value: "original", label: "Originál" },
              ]}
            />
            <div className="ml-auto flex items-center gap-3">
              {file.mime === "application/pdf" && (
                <button
                  type="button"
                  onClick={() => void openOriginalInTab(file)}
                  className="inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"
                  title="Otevře PDF v prohlížeči – plná kvalita, přibližování"
                >
                  <ExternalLink className="h-4 w-4" /> <span className="hidden sm:inline">Otevřít PDF</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void saveOriginal(file)}
                className="inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"
                title={`${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB`}
              >
                <Download className="h-4 w-4" /> <span className="hidden sm:inline">Stáhnout</span>
              </button>
            </div>
          </div>
        )}
        {canOcr && (
          <div className="mt-2 flex flex-wrap items-center gap-3 rounded-xl bg-brand-50 px-3 py-2 text-[13px] text-brand-800">
            <ScanText className="h-4 w-4 shrink-0" />
            <span className="flex-1 min-w-[200px]">
              {ocr
                ? ocr.total
                  ? `AI čte strany… ${ocr.done}/${ocr.total}`
                  : "Připravuji…"
                : book.emptyPages === 1
                  ? "1 strana nemá text (sken) – zatím v ní nejde hledat ani se na ni ptát."
                  : `${book.emptyPages} ${book.emptyPages < 5 ? "strany nemají" : "stran nemá"} text (sken) – zatím v nich nejde hledat ani se na ně ptát.`}
            </span>
            <button
              type="button"
              onClick={() => void runOcr()}
              disabled={!!ocr}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
            >
              {ocr && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Přečíst pomocí AI · {book.emptyPages * 0.03 < 1 ? "< 1 Kč" : `≈ ${Math.round(book.emptyPages * 0.03)} Kč`}
            </button>
          </div>
        )}

        <Card className={`mt-2 ${view === "original" && file ? "p-2 sm:p-4" : "p-5 sm:p-8"}`}>
          {view === "original" && file ? (
            <OriginalView file={file} pageNo={page.pageNo} />
          ) : page.text.trim() ? (
            <div className="font-serif text-[16px] leading-[1.75] text-ink">
              <Excerpt text={page.text} marks={page.marks} />
            </div>
          ) : (
            <p className="text-sm text-ink-3 py-10 text-center">
              Na této straně není žádný text (prázdná strana nebo sken).
              {file && (
                <button type="button" onClick={() => setView("original")} className="ml-1 text-brand-600 hover:underline">
                  Zobrazit originál
                </button>
              )}
            </p>
          )}
        </Card>
        <p className="mt-2 text-[12px] text-ink-3 text-center">Tip: listuj šipkami ← →</p>
      </div>

      <aside className="space-y-4">
        <Card className="p-4">
          <form onSubmit={search} className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hledat v této knize…" className={inputClass + " pl-9 pr-8"} />
            {hits && (
              <button
                type="button"
                onClick={() => {
                  setHits(null);
                  setQ("");
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink"
                aria-label="Zrušit hledání"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>
          {hits && (
            <ul className="mt-3 space-y-1 max-h-[60vh] overflow-y-auto">
              {hits.length === 0 && <li className="text-[13px] text-ink-3">Nic nenalezeno.</li>}
              {hits
                .slice()
                .sort((a, b) => a.pageNo - b.pageNo)
                .map((h) => (
                  <li key={h.pageId}>
                    <button
                      onClick={() => go(h.pageNo, q)}
                      className={`w-full text-left rounded-lg px-2.5 py-2 hover:bg-surface-2 ${h.pageNo === page.pageNo ? "bg-brand-50" : ""}`}
                    >
                      <span className="block text-[12px] font-semibold text-ink-2">s. {h.label}</span>
                      <span className="block text-[12px] text-ink-2 line-clamp-3">
                        <Excerpt text={h.excerpt.slice(0, 260)} marks={h.marks.filter((m) => m[1] <= 260)} />
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </aside>
    </div>
  );
}
