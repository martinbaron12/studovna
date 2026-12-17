"use client";

import { ArrowLeft, Flag, Pencil, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { deleteQuestion, saveQuestion, setQuestionFlag } from "@/app/actions/quiz";
import Picker from "@/components/Picker";
import { useToast } from "@/components/Toast";
import { useTopicsList } from "@/components/TopicsContext";
import { Badge, Button, Card, Field, Modal, inputClass } from "@/components/ui";
import { normalizeForSearch } from "@/lib/text";

type Q = { id: number; topicId: number | null; stem: string; options: string[]; correct: number; explanation: string; lawRef: string; flagged: boolean; source: string };
const LETTERS = "abcdefgh";

export default function QuestionBank({ subjectId, questions }: { subjectId: number; questions: Q[] }) {
  const topics = useTopicsList();
  const [topicId, setTopicId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Q | "new" | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [limit, setLimit] = useState(60);
  const router = useRouter();
  const toast = useToast();
  const topicTitle = new Map(topics.map((t) => [t.id, t.title]));

  const list = useMemo(() => {
    const q = normalizeForSearch(query.trim());
    return questions.filter((x) => (!topicId || x.topicId === topicId) && (!q || normalizeForSearch(`${x.stem} ${x.options.join(" ")} ${x.lawRef}`).includes(q)));
  }, [questions, topicId, query]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Link href="/testy" className="h-9 px-3 inline-flex items-center gap-1.5 rounded-xl text-sm text-ink-2 hover:bg-surface-2">
          <ArrowLeft className="w-4 h-4" /> Testy
        </Link>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Hledat v otázkách…" className={inputClass + " pl-9 h-9"} />
        </div>
        <Picker
          value={topicId}
          onChange={setTopicId}
          emptyLabel="Všechna témata"
          options={topics.map((t) => ({ value: t.id, label: t.title, group: t.section }))}
          className="h-9 px-3 rounded-xl border border-line bg-surface text-[13px] min-w-[200px] max-w-[280px]"
        />
        <Button size="sm" variant="soft" className="h-9" onClick={() => setEditing("new")}>
          <Plus className="w-4 h-4" /> Vlastní otázka
        </Button>
      </div>

      <Card className="divide-y divide-line">
        {list.length === 0 && <p className="p-8 text-center text-sm text-ink-3">Žádné otázky. Generují se u jednotlivých témat v Sylabu.</p>}
        {list.slice(0, limit).map((q) => (
          <div key={q.id} className={`p-4 ${q.flagged ? "opacity-50" : ""}`}>
            <button onClick={() => setOpen(open === q.id ? null : q.id)} className="w-full text-left">
              <p className="text-[11px] text-ink-3 flex gap-2">
                {q.topicId && <span>{topicTitle.get(q.topicId)}</span>}
                {q.lawRef && <span>· {q.lawRef}</span>}
                {q.flagged && <Badge tone="warn">vyřazena</Badge>}
              </p>
              <p className="mt-0.5 text-[14.5px]">{q.stem}</p>
            </button>
            {open === q.id && (
              <div className="mt-3 animate-pop">
                <ul className="space-y-1">
                  {q.options.map((o, i) => (
                    <li key={i} className={`rounded-lg px-3 py-1.5 text-[13.5px] ${i === q.correct ? "bg-ok-bg font-medium" : "text-ink-2"}`}>
                      {LETTERS[i]}) {o}
                    </li>
                  ))}
                </ul>
                {q.explanation && <p className="mt-2 text-[13px] text-ink-2">{q.explanation}</p>}
                <div className="mt-2 flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(q)}>
                    <Pencil className="w-3.5 h-3.5" /> Upravit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await setQuestionFlag(q.id, !q.flagged);
                      router.refresh();
                    }}
                  >
                    <Flag className="w-3.5 h-3.5" /> {q.flagged ? "Vrátit do testů" : "Vyřadit"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      if (!confirm("Smazat otázku i s historií odpovědí?")) return;
                      await deleteQuestion(q.id);
                      toast("Smazáno", "ok");
                      router.refresh();
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Smazat
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}
      </Card>
      {list.length > limit && (
        <div className="text-center">
          <Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + 100)}>
            Zobrazit další ({list.length - limit})
          </Button>
        </div>
      )}
      {editing && <QuestionEditor q={editing} subjectId={subjectId} onClose={() => setEditing(null)} />}
    </div>
  );
}

function QuestionEditor({ q, subjectId, onClose }: { q: Q | "new"; subjectId: number; onClose: () => void }) {
  const topics = useTopicsList();
  const isNew = q === "new";
  const [stem, setStem] = useState(isNew ? "" : q.stem);
  const [options, setOptions] = useState<string[]>(isNew ? ["", "", "", "", ""] : q.options);
  const [correct, setCorrect] = useState(isNew ? 0 : q.correct);
  const [explanation, setExplanation] = useState(isNew ? "" : q.explanation);
  const [lawRef, setLawRef] = useState(isNew ? "" : q.lawRef);
  const [topicId, setTopicId] = useState<number | null>(isNew ? null : q.topicId);
  const router = useRouter();
  const toast = useToast();
  const valid = stem.trim() && options.every((o) => o.trim());
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={isNew ? "Nová otázka" : "Upravit otázku"}
      footer={
        <Button
          variant="primary"
          disabled={!valid}
          onClick={async () => {
            await saveQuestion({ subjectId, topicId, stem, options, correct, explanation, lawRef }, isNew ? undefined : q.id);
            toast("Uloženo", "ok");
            onClose();
            router.refresh();
          }}
        >
          Uložit
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Téma">
          <Picker value={topicId} onChange={setTopicId} emptyLabel="Bez tématu" options={topics.map((t) => ({ value: t.id, label: t.title, group: t.section }))} className={inputClass + " h-10"} />
        </Field>
        <Field label="Zadání">
          <textarea value={stem} onChange={(e) => setStem(e.target.value)} rows={3} className={inputClass} />
        </Field>
        <div className="space-y-2">
          <span className="block text-[13px] font-medium text-ink-2">Možnosti (klikni na písmeno správné odpovědi)</span>
          {options.map((o, i) => (
            <div key={i} className="flex gap-2 items-center">
              <button
                type="button"
                onClick={() => setCorrect(i)}
                className={`w-8 h-8 shrink-0 rounded-full font-semibold text-sm ${correct === i ? "bg-ok text-white" : "bg-surface-2 text-ink-2"}`}
                aria-label={`Správná odpověď ${LETTERS[i]}`}
              >
                {LETTERS[i]}
              </button>
              <input value={o} onChange={(e) => setOptions((x) => x.map((y, j) => (j === i ? e.target.value : y)))} className={inputClass} />
            </div>
          ))}
        </div>
        <Field label="Vysvětlení">
          <textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={3} className={inputClass} />
        </Field>
        <Field label="Ustanovení (např. § 609 OZ)">
          <input value={lawRef} onChange={(e) => setLawRef(e.target.value)} className={inputClass} />
        </Field>
      </div>
    </Modal>
  );
}
