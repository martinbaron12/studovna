"use client";

import { Archive, Download, FileUp, Plus, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { createSubject, deleteSubject, importSyllabus, selectSubject, updateSettings, updateSubject } from "@/app/actions/subjects";
import { pdfToText } from "@/components/pdf";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, Field, Modal, Segmented, inputClass } from "@/components/ui";
import type { ExamInfo, LiteratureItem } from "@/db/schema";
import type { AppSettings, OcrModel } from "@/lib/settings";

type Subject = {
  id: number;
  name: string;
  shortName: string;
  emoji: string;
  examDate: string | null;
  examInfo: ExamInfo;
  description: string;
  literature: LiteratureItem[];
};

export default function SettingsClient({
  settings,
  subject,
  subjects,
  ai,
}: {
  settings: AppSettings;
  subject: Subject;
  subjects: { id: number; name: string; emoji: string; archived: boolean; examDate: string | null }[];
  ai: { model: string; hasKey: boolean };
}) {
  const router = useRouter();
  const toast = useToast();

  // --- osobní ---
  const [s, setS] = useState(settings);
  // --- předmět ---
  const [name, setName] = useState(subject.name);
  const [emoji, setEmoji] = useState(subject.emoji);
  const [examDate, setExamDate] = useState(subject.examDate ?? "");
  const [info, setInfo] = useState<ExamInfo>(subject.examInfo);
  const [newOpen, setNewOpen] = useState(false);
  // --- pokyny pro AI ---
  const [instr, setInstr] = useState(settings.aiInstructions);
  const [instrSaving, setInstrSaving] = useState(false);
  const instrDirty = instr !== settings.aiInstructions;
  const [ocrModel, setOcrModel] = useState<OcrModel>(settings.ocrModel);

  async function saveSettings() {
    await updateSettings(s);
    toast("Uloženo", "ok");
    router.refresh();
  }
  async function saveInstructions() {
    setInstrSaving(true);
    await updateSettings({ aiInstructions: instr });
    setInstrSaving(false);
    toast("Pokyny uloženy – AI lektor se jimi řídí od další otázky", "ok");
    router.refresh();
  }
  async function saveSubject() {
    await updateSubject(subject.id, { name, emoji, examDate: examDate || null, examInfo: info });
    toast("Předmět uložen", "ok");
    router.refresh();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 items-start">
      <Card className="p-5 space-y-4">
        <h2 className="font-semibold text-lg">
          {subject.emoji} Předmět a zkouška
        </h2>
        <div className="grid grid-cols-[72px_1fr] gap-3">
          <Field label="Ikona">
            <input value={emoji} onChange={(e) => setEmoji(e.target.value)} className={inputClass + " text-center text-lg"} maxLength={4} />
          </Field>
          <Field label="Název">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label="Datum zkoušky" hint="Podle něj se počítá odpočet a doporučené tempo.">
          <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className={inputClass + " w-48"} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Délka (min)">
            <input
              type="number"
              value={info.durationMin ?? ""}
              onChange={(e) => setInfo({ ...info, durationMin: Number(e.target.value) || undefined })}
              className={inputClass}
            />
          </Field>
          <Field label="Hranice (%)">
            <input
              type="number"
              value={info.passPercent ?? ""}
              onChange={(e) => setInfo({ ...info, passPercent: Number(e.target.value) || undefined })}
              className={inputClass}
            />
          </Field>
          <Field label="Max. bodů">
            <input type="number" value={info.maxPoints ?? ""} onChange={(e) => setInfo({ ...info, maxPoints: Number(e.target.value) || undefined })} className={inputClass} />
          </Field>
        </div>
        <Field label="Formát zkoušky">
          <textarea value={info.format ?? ""} onChange={(e) => setInfo({ ...info, format: e.target.value })} rows={2} className={inputClass} />
        </Field>
        <Field label="Povolené pomůcky">
          <textarea value={info.allowedAids ?? ""} onChange={(e) => setInfo({ ...info, allowedAids: e.target.value })} rows={2} className={inputClass} />
        </Field>
        <Field label="Poznámka">
          <textarea value={info.notes ?? ""} onChange={(e) => setInfo({ ...info, notes: e.target.value })} rows={2} className={inputClass} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={saveSubject}>
            Uložit předmět
          </Button>
          <a
            href={`/api/export?predmet=${subject.id}`}
            className="h-10 px-4 inline-flex items-center gap-2 rounded-xl border border-line text-sm font-medium hover:bg-surface-2"
          >
            <Download className="w-4 h-4" /> Export poznámek (.md)
          </a>
        </div>
        {subject.literature.length > 0 && (
          <details className="pt-2">
            <summary className="cursor-pointer text-sm text-ink-2">Literatura a předpisy ze sylabu ({subject.literature.length})</summary>
            <ul className="mt-2 space-y-1 text-[13px] text-ink-2">
              {subject.literature.map((l) => (
                <li key={l.title}>
                  <Badge className="mr-1.5">{l.kind}</Badge>
                  {l.title}
                  {l.note && <span className="text-ink-3"> · {l.note}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <div className="space-y-6">
        <Card className="p-5 space-y-4">
          <h2 className="font-semibold text-lg">Osobní</h2>
          <Field label="Jak ti mám říkat" hint="Pro pozdrav na přehledu.">
            <input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Denní cíl (min)">
              <input type="number" value={s.dailyGoalMin} onChange={(e) => setS({ ...s, dailyGoalMin: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Nových kartiček / den">
              <input type="number" value={s.newCardsPerDay} onChange={(e) => setS({ ...s, newCardsPerDay: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Pomodoro (min)">
              <input type="number" value={s.focusMin} onChange={(e) => setS({ ...s, focusMin: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Pauza (min)">
              <input type="number" value={s.breakMin} onChange={(e) => setS({ ...s, breakMin: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <Button variant="primary" onClick={saveSettings}>
            Uložit
          </Button>
        </Card>

        <Card className="p-5" id="predmety">
          <div className="flex items-center gap-2 mb-3">
            <h2 className="font-semibold text-lg flex-1">Předměty</h2>
            <Button size="sm" variant="soft" onClick={() => setNewOpen(true)}>
              <Plus className="w-4 h-4" /> Nový předmět
            </Button>
          </div>
          <p className="text-[13px] text-ink-2 mb-3">Auditorská zkouška má víc dílčích částí – každou si můžeš vést jako samostatný předmět se svým sylabem.</p>
          <ul className="divide-y divide-line">
            {subjects.map((x) => (
              <li key={x.id} className={`flex items-center gap-2 py-2 ${x.archived ? "opacity-50" : ""}`}>
                <span className="text-lg">{x.emoji}</span>
                <button
                  className="flex-1 min-w-0 text-left text-sm truncate hover:text-brand-600"
                  onClick={async () => {
                    await selectSubject(x.id);
                    router.refresh();
                  }}
                >
                  {x.name}
                  {x.id === subject.id && <Badge tone="brand" className="ml-2">aktuální</Badge>}
                  {x.archived && <Badge className="ml-2">archiv</Badge>}
                </button>
                <button
                  title={x.archived ? "Obnovit" : "Archivovat (zkouška hotová 🎉)"}
                  className="w-8 h-8 grid place-items-center rounded-lg text-ink-3 hover:bg-surface-2"
                  onClick={async () => {
                    await updateSubject(x.id, { archived: !x.archived });
                    router.refresh();
                  }}
                >
                  <Archive className="w-4 h-4" />
                </button>
                <button
                  title="Smazat"
                  className="w-8 h-8 grid place-items-center rounded-lg text-ink-3 hover:bg-bad-bg hover:text-bad"
                  onClick={async () => {
                    if (!confirm(`Smazat předmět „${x.name}“ včetně všech poznámek, kartiček a testů? Tohle nejde vrátit.`)) return;
                    if (prompt(`Pro potvrzení napiš název předmětu: ${x.name}`) !== x.name) return;
                    await deleteSubject(x.id);
                    router.refresh();
                  }}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5 space-y-3" id="ai">
          <h2 className="font-semibold text-lg flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-600" /> AI lektor
          </h2>
          <Field
            label="Moje pokyny pro AI"
            hint="Napiš, jak má lektor odpovídat – tón, délka, forma, na co klást důraz. Platí pro chat i generování kartiček a otázek. Pravidlo „odpovídat jen z nahraných materiálů“ zůstává vždy."
          >
            <textarea
              value={instr}
              onChange={(e) => setInstr(e.target.value)}
              rows={10}
              maxLength={8000}
              placeholder={INSTR_PLACEHOLDER}
              className={inputClass + " h-auto py-2.5 font-mono text-[13px] leading-relaxed"}
            />
          </Field>
          <div className="flex items-center gap-2">
            <Button variant="primary" onClick={saveInstructions} disabled={!instrDirty} loading={instrSaving}>
              Uložit pokyny
            </Button>
            {!instr.trim() && (
              <Button variant="ghost" size="sm" onClick={() => setInstr(INSTR_EXAMPLE)}>
                Vložit příklad
              </Button>
            )}
            <span className="ml-auto text-[12px] tabular-nums text-ink-3">{instr.length}/8000</span>
          </div>
          <div className="border-t border-line pt-3">
            <Field
              label="Čtení skenů a fotek (OCR)"
              hint="Když nahraješ naskenované PDF nebo fotky stránek, AI z nich přepíše text. Přesnější model líp zvládne drobné písmo, tabulky a rukopis; levný stačí na čisté skeny."
            >
              <Segmented<OcrModel>
                size="sm"
                value={ocrModel}
                onChange={async (v) => {
                  setOcrModel(v);
                  await updateSettings({ ocrModel: v });
                  toast("Uloženo", "ok");
                }}
                options={[
                  { value: "opus", label: "Přesné · ≈ 1 Kč/strana" },
                  { value: "haiku", label: "Levné · ≈ 0,03 Kč/strana" },
                ]}
              />
            </Field>
          </div>
          <p className="border-t border-line pt-3 text-[13px] text-ink-3">
            Model: <code className="text-[12px] bg-surface-2 px-1.5 py-0.5 rounded">{ai.model}</code>{" "}
            {ai.hasKey ? <Badge tone="ok">klíč nastaven</Badge> : <Badge tone="warn">bez ANTHROPIC_API_KEY</Badge>}
            <br />
            Odpovídá výhradně z nahraných materiálů a poznámek a cituje strany.
          </p>
        </Card>
      </div>

      {newOpen && <NewSubjectModal onClose={() => setNewOpen(false)} />}
    </div>
  );
}

function NewSubjectModal({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<"pdf" | "empty">("pdf");
  const [name, setName] = useState("");
  const [examDate, setExamDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const toast = useToast();

  async function create() {
    try {
      if (mode === "empty") {
        setBusy("Zakládám…");
        await createSubject({ name, examDate: examDate || null });
      } else {
        if (!file) return;
        setBusy("Čtu PDF…");
        const text = await pdfToText(file);
        setBusy("AI rozebírá sylabus…");
        const res = await importSyllabus(text, examDate || null);
        if (!res.ok) {
          toast(res.error, "bad");
          setBusy(null);
          return;
        }
        toast(`Hotovo: ${res.sections} okruhů, ${res.topics} témat 🎉`, "ok");
      }
      onClose();
      router.push("/sylabus");
      router.refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Chyba", "bad");
      setBusy(null);
    }
  }

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Nový předmět"
      footer={
        <Button variant="primary" loading={!!busy} disabled={mode === "pdf" ? !file : !name.trim()} onClick={create}>
          {busy ?? "Vytvořit"}
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["pdf", "Ze sylabu (PDF)", "AI vytáhne okruhy, témata, literaturu i podmínky zkoušky."],
              ["empty", "Prázdný", "Okruhy a témata si doplníš ručně."],
            ] as const
          ).map(([v, title, desc]) => (
            <button
              key={v}
              onClick={() => setMode(v)}
              className={`rounded-2xl border p-3 text-left ${mode === v ? "border-brand-400 bg-brand-50" : "border-line hover:border-brand-300"}`}
            >
              <span className="block font-medium text-sm">{title}</span>
              <span className="block text-[12px] text-ink-3 mt-0.5">{desc}</span>
            </button>
          ))}
        </div>
        {mode === "pdf" ? (
          <button
            onClick={() => inputRef.current?.click()}
            className="w-full rounded-2xl border-2 border-dashed border-line p-6 text-center hover:border-brand-300"
          >
            <FileUp className="w-7 h-7 mx-auto text-brand-500" />
            <span className="block mt-2 text-sm font-medium">{file ? file.name : "Vybrat PDF se sylabem"}</span>
            <span className="block text-[12px] text-ink-3">Sylaby KAČR najdeš na webu Komory auditorů.</span>
            <input ref={inputRef} type="file" accept="application/pdf" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </button>
        ) : (
          <Field label="Název">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="např. Účetnictví" autoFocus />
          </Field>
        )}
        <Field label="Datum zkoušky (nepovinné)">
          <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className={inputClass + " w-48"} />
        </Field>
      </div>
    </Modal>
  );
}

const INSTR_PLACEHOLDER = `Např.:
- Tykej mi a piš stručně, max. 10 řádků.
- Vždy uveď přesný paragraf a zákon.
- Na konci přidej 1 kontrolní otázku a–e.`;

const INSTR_EXAMPLE = `## Jak se mnou mluvit
- Tykej mi, piš česky, věcně a stručně.
- Nejdřív krátká odpověď (1–3 věty), pak podrobnosti v odrážkách.

## Na co klást důraz
- Vždy uveď přesný paragraf a zkratku zákona (např. § 190 ZOK).
- Upozorni na lhůty, počty, kvóra a výjimky – to bývá v testu.
- Když se pojmy pletou (např. neplatnost × neúčinnost), dej krátké srovnání.

## Procvičování
- Na konci odpovědi polož 1 kontrolní otázku a–e a odpověď mi prozraď až po mé reakci.
`;
