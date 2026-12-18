"use client";

import { Download, FileText, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { downloadOriginal, openPdf, renderPdfPage, saveOriginal, type StoredFile } from "@/components/originals";
import { Button } from "@/components/ui";

type PdfDoc = Awaited<ReturnType<typeof openPdf>>;
const docs = new Map<number, Promise<PdfDoc>>();

function loadDoc(file: StoredFile, onProgress: (done: number, total: number) => void) {
  let p = docs.get(file.id);
  if (!p) {
    p = downloadOriginal(file, onProgress).then(openPdf);
    p.catch(() => docs.delete(file.id));
    docs.set(file.id, p);
  }
  return p;
}

/** Originál strany (PDF / sken) vykreslený v prohlížeči – funguje i na iPhonu. */
export default function OriginalView({ file, pageNo }: { file: StoredFile; pageNo: number }) {
  const isPdf = file.mime === "application/pdf";
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<{ phase: "loading" | "ready" | "error"; done: number; total: number; error?: string }>({
    phase: "loading",
    done: 0,
    total: file.chunkCount,
  });

  useEffect(() => {
    if (!isPdf) return;
    let cancelled = false;
    let lastWidth = 0;
    const draw = async () => {
      try {
        const pdf = await loadDoc(file, (done, total) => !cancelled && setState((s) => ({ ...s, done, total })));
        const width = boxRef.current?.clientWidth ?? 0;
        if (cancelled || !canvasRef.current || !width || width === lastWidth) return;
        lastWidth = width;
        if (pageNo > pdf.numPages) throw new Error(`Originál má jen ${pdf.numPages} stran.`);
        await renderPdfPage(pdf, pageNo, canvasRef.current, width);
        if (!cancelled) setState((s) => ({ ...s, phase: "ready" }));
      } catch (e) {
        if (!cancelled) setState((s) => ({ ...s, phase: "error", error: e instanceof Error ? e.message : "Originál se nepodařilo zobrazit." }));
      }
    };
    // vykreslování jedno po druhém – dva souběžné rendery do jednoho canvasu ho nechají prázdný
    let queue = Promise.resolve();
    const schedule = () => {
      queue = queue.then(draw);
    };
    schedule();
    const ro = new ResizeObserver(schedule);
    if (boxRef.current) ro.observe(boxRef.current);
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [file, pageNo, isPdf]);

  if (!isPdf) {
    return (
      <div className="py-10 text-center">
        <FileText className="mx-auto h-8 w-8 text-ink-3" />
        <p className="mt-2 text-sm text-ink-2">{file.name}</p>
        <p className="text-[12px] text-ink-3">Tento typ souboru se nedá zobrazit přímo tady – stáhni si ho a otevři ve Wordu / PowerPointu.</p>
        <Button className="mt-4" onClick={() => void saveOriginal(file)}>
          <Download className="h-4 w-4" /> Stáhnout originál
        </Button>
      </div>
    );
  }

  return (
    <div ref={boxRef} className="relative min-h-[200px]">
      {state.phase === "loading" && (
        <div className="absolute inset-0 grid place-items-center text-[13px] text-ink-3">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Načítám originál{state.total > 1 ? ` (${state.done}/${state.total})` : ""}…
          </span>
        </div>
      )}
      {state.phase === "error" && <p className="py-10 text-center text-sm text-bad">{state.error}</p>}
      <canvas ref={canvasRef} className={`mx-auto block rounded-md shadow-sm ${state.phase === "ready" ? "" : "invisible"}`} />
    </div>
  );
}
