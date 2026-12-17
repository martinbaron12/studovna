"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getDb, schema } from "@/db";
import { tutorPersona, aiErrorMessage, generateStructured } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { gatherTopicContext } from "@/lib/context";
import { logStudy, trackActivity } from "./sessions";

const LETTERS = ["a", "b", "c", "d", "e"] as const;

const QuestionsOut = z.object({
  questions: z.array(
    z.object({
      stem: z.string().describe("Zadání otázky."),
      a: z.string(),
      b: z.string(),
      c: z.string(),
      d: z.string(),
      e: z.string(),
      correct: z.enum(LETTERS),
      explanation: z
        .string()
        .describe("Proč je správná odpověď správná a v čem jsou ostatní chybné. NEODKAZUJ na písmena (možnosti se zamíchají) – odkazuj na obsah."),
      lawRef: z.string().describe("Ustanovení, kde je to upraveno, např. „§ 609 OZ“; prázdné, pokud nelze určit."),
      source: z.number().int().describe("Číslo zdroje z podkladů, ze kterého otázka vychází; 0 pokud žádný."),
    }),
  ),
});

export type Difficulty = "lehka" | "stredni" | "tezka";

const DIFF: Record<Difficulty, string> = {
  lehka: "Spíše základní: definice a klíčová pravidla.",
  stredni: "Úroveň skutečné zkoušky: přesné znění pravidel, výjimky, lhůty, záměny podobných institutů.",
  tezka: "Náročné: kombinace pravidel, výjimky z výjimek, krátké modelové situace (kazusy), jemné rozdíly ve formulacích.",
};

function shuffle<T>(arr: T[]) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function generateQuestions(topicId: number, count: number, difficulty: Difficulty = "stredni") {
  await requireAuth();
  try {
    const ctx = await gatherTopicContext(topicId);
    if (!ctx.hasMaterial)
      return { ok: false as const, error: "K tomuto tématu jsem v knihovně nic nenašel. Nahraj materiály do Knihovny (nebo připni strany k tématu) – generuju jen z jejích podkladů." };
    const db = await getDb();
    const existing = await db
      .select({ stem: schema.questions.stem })
      .from(schema.questions)
      .where(eq(schema.questions.topicId, topicId))
      .limit(150);
    const n = Math.max(3, Math.min(20, count));

    const out = await generateStructured({
      schema: QuestionsOut,
      effort: "medium",
      system: `${await tutorPersona()}

Vytváříš testové otázky ve stylu auditorské zkoušky KAČR „Právo v podnikání“: zadání + pět možností a–e, PRÁVĚ JEDNA správná. Pravidla:
- Distraktory musí být věrohodné (záměna lhůt, orgánů, kvór, pojmů, výjimek), ne zjevně absurdní; všechny možnosti podobně dlouhé a stejného typu.
- Nepoužívej možnosti typu „všechny výše uvedené“ / „žádná z uvedených“ / „a) i b)“.
- Správná odpověď musí jednoznačně vyplývat z podkladů; co z nich nevyplývá, nezkoušej.
- Vysvětlení piš tak, aby se z něj dalo učit (1–4 věty) a neodkazuj v něm na písmena.

ZÁSADNÍ PRAVIDLO: vycházej VÝHRADNĚ z dodaných podkladů (úryvky z knihovny a poznámky studentky). Nepoužívej vlastní znalosti práva – žádné lhůty, čísla, paragrafy ani pravidla, která v podkladech nejsou. Když podklady na požadovaný počet nestačí, vytvoř jich méně (klidně žádné).`,
      prompt: `${ctx.header}

Podklady z knihovny:
${ctx.sourcesText}
${existing.length ? `\nTyto otázky už existují – nevytvářej stejné ani velmi podobné:\n${existing.map((e) => `- ${e.stem}`).join("\n")}\n` : ""}
Vytvoř ${n} otázek k tomuto tématu, jen z podkladů výše. Obtížnost: ${DIFF[difficulty]}`,
    });

    const qs = out.questions.filter((q) => q.stem.trim() && LETTERS.every((l) => q[l].trim())).slice(0, n);
    if (!qs.length) return { ok: false as const, error: "V podkladech k tématu jsem nenašel dost informací na otázky. Zkus nahrát nebo připnout relevantní materiál." };

    await db.insert(schema.questions).values(
      qs.map((q) => {
        // Zamíchat pořadí, ať správná odpověď není pořád na stejném místě.
        const opts = shuffle(LETTERS.map((l) => ({ text: q[l].trim(), ok: l === q.correct })));
        return {
          subjectId: ctx.topic.subjectId,
          topicId,
          stem: q.stem.trim(),
          options: opts.map((o) => o.text),
          correct: opts.findIndex((o) => o.ok),
          explanation: q.explanation.trim(),
          lawRef: q.lawRef.trim(),
          citation: ctx.citationFor(q.source),
          source: "ai" as const,
        };
      }),
    );
    revalidatePath("/", "layout");
    return { ok: true as const, count: qs.length };
  } catch (err) {
    console.error(err);
    return { ok: false as const, error: aiErrorMessage(err) };
  }
}

const ManualQ = z.object({
  subjectId: z.number().int().positive(),
  topicId: z.number().int().positive().nullable(),
  stem: z.string().trim().min(3),
  options: z.array(z.string().trim().min(1)).min(2).max(6),
  correct: z.number().int().min(0),
  explanation: z.string().trim().default(""),
  lawRef: z.string().trim().default(""),
});

export async function saveQuestion(data: z.input<typeof ManualQ>, id?: number) {
  await requireAuth();
  const q = ManualQ.parse(data);
  if (q.correct >= q.options.length) throw new Error("Neplatná správná odpověď");
  const db = await getDb();
  if (id) await db.update(schema.questions).set(q).where(eq(schema.questions.id, id));
  else await db.insert(schema.questions).values({ ...q, source: "manual" });
  revalidatePath("/", "layout");
}

export async function deleteQuestion(id: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.questions).where(eq(schema.questions.id, id));
  revalidatePath("/", "layout");
}

export async function setQuestionFlag(id: number, flagged: boolean) {
  await requireAuth();
  const db = await getDb();
  await db.update(schema.questions).set({ flagged }).where(eq(schema.questions.id, id));
  revalidatePath("/", "layout");
}

type QStat = { questionId: number; seen: number; correct: number; lastCorrect: boolean };

async function questionStats(questionIds: number[]): Promise<Map<number, QStat>> {
  if (!questionIds.length) return new Map();
  const db = await getDb();
  const res = await db.execute<{ question_id: number; seen: number; correct: number; last_correct: boolean }>(sql`
    select question_id,
           count(*)::int as seen,
           sum(case when is_correct then 1 else 0 end)::int as correct,
           (array_agg(is_correct order by answered_at desc))[1] as last_correct
    from quiz_answers
    where question_id in ${questionIds}
    group by question_id`);
  return new Map(
    res.rows.map((r) => [Number(r.question_id), { questionId: Number(r.question_id), seen: Number(r.seen), correct: Number(r.correct), lastCorrect: Boolean(r.last_correct) }]),
  );
}

export async function startQuiz(opts: {
  subjectId: number;
  mode: "practice" | "exam" | "mistakes";
  topicIds?: number[];
  count: number;
  timeLimitMin?: number | null;
}) {
  await requireAuth();
  const db = await getDb();
  const where = [eq(schema.questions.subjectId, opts.subjectId), eq(schema.questions.flagged, false)];
  if (opts.topicIds?.length) where.push(inArray(schema.questions.topicId, opts.topicIds));
  const pool = await db
    .select({ id: schema.questions.id, topicId: schema.questions.topicId })
    .from(schema.questions)
    .where(and(...where));
  if (!pool.length) return { ok: false as const, error: "Zatím tu nejsou žádné otázky. Nech si je vygenerovat u témat." };

  const stats = await questionStats(pool.map((p) => p.id));
  const count = Math.max(1, Math.min(200, opts.count));
  let picked: number[];

  if (opts.mode === "mistakes") {
    const wrong = pool.filter((p) => stats.get(p.id) && !stats.get(p.id)!.lastCorrect);
    if (!wrong.length) return { ok: false as const, error: "Žádné chyby k opakování – skvělé! 🎉" };
    picked = shuffle(wrong).slice(0, count).map((p) => p.id);
  } else if (opts.mode === "exam") {
    // Rovnoměrně napříč tématy (round-robin), v rámci tématu náhodně.
    const byTopic = new Map<number, number[]>();
    for (const p of shuffle(pool)) {
      const k = p.topicId ?? 0;
      byTopic.set(k, [...(byTopic.get(k) ?? []), p.id]);
    }
    const queues = shuffle([...byTopic.values()]);
    picked = [];
    while (picked.length < count && queues.some((q) => q.length)) {
      for (const q of queues) if (q.length && picked.length < count) picked.push(q.shift()!);
    }
    picked = shuffle(picked);
  } else {
    // Procvičování: nejdřív chybné a nevyzkoušené, pak nejméně jisté.
    const prio = (id: number) => {
      const s = stats.get(id);
      if (!s) return 3;
      if (!s.lastCorrect) return 4;
      const acc = s.correct / s.seen;
      return acc < 0.7 ? 2 : s.seen < 2 ? 1 : 0;
    };
    picked = shuffle(pool)
      .map((p) => ({ id: p.id, pr: prio(p.id) + Math.random() * 0.9 }))
      .sort((a, b) => b.pr - a.pr)
      .slice(0, count)
      .map((p) => p.id);
    picked = shuffle(picked);
  }

  const title =
    opts.mode === "exam" ? "Simulace zkoušky" : opts.mode === "mistakes" ? "Oprava chyb" : opts.topicIds?.length === 1 ? "Procvičování tématu" : "Procvičování";
  const [a] = await db
    .insert(schema.quizAttempts)
    .values({
      subjectId: opts.subjectId,
      mode: opts.mode,
      title,
      questionIds: picked,
      total: picked.length,
      timeLimitSec: opts.timeLimitMin ? Math.round(opts.timeLimitMin * 60) : null,
    })
    .returning({ id: schema.quizAttempts.id });
  return { ok: true as const, attemptId: a.id };
}

export async function answerQuestion(attemptId: number, questionId: number, chosen: number | null, seconds: number) {
  await requireAuth();
  const db = await getDb();
  const [attempt] = await db.select().from(schema.quizAttempts).where(eq(schema.quizAttempts.id, attemptId));
  if (!attempt || attempt.finishedAt) throw new Error("Test už skončil.");
  if (!attempt.questionIds.includes(questionId)) throw new Error("Otázka do testu nepatří.");
  const [q] = await db.select().from(schema.questions).where(eq(schema.questions.id, questionId));
  if (!q) throw new Error("Otázka neexistuje.");
  const isCorrect = chosen !== null && chosen === q.correct;
  await db
    .insert(schema.quizAnswers)
    .values({ attemptId, questionId, chosen, isCorrect })
    .onConflictDoUpdate({
      target: [schema.quizAnswers.attemptId, schema.quizAnswers.questionId],
      set: { chosen, isCorrect, answeredAt: new Date() },
    });
  if (attempt.mode !== "exam") {
    await trackActivity("quiz", seconds, attempt.subjectId);
    return { reveal: true as const, isCorrect, correct: q.correct, explanation: q.explanation, lawRef: q.lawRef, citation: q.citation };
  }
  return { reveal: false as const };
}

export async function finishQuiz(attemptId: number) {
  await requireAuth();
  const db = await getDb();
  const [attempt] = await db.select().from(schema.quizAttempts).where(eq(schema.quizAttempts.id, attemptId));
  if (!attempt) throw new Error("Test neexistuje");
  if (attempt.finishedAt) return;
  const answers = await db.select().from(schema.quizAnswers).where(eq(schema.quizAnswers.attemptId, attemptId));
  const score = answers.filter((a) => a.isCorrect).length;
  const now = new Date();
  await db.update(schema.quizAttempts).set({ finishedAt: now, score }).where(eq(schema.quizAttempts.id, attemptId));
  if (attempt.mode === "exam") {
    const minutes = (now.getTime() - attempt.startedAt.getTime()) / 60000;
    const cap = attempt.timeLimitSec ? attempt.timeLimitSec / 60 + 2 : 180;
    await logStudy({ kind: "quiz", minutes: Math.min(minutes, cap), subjectId: attempt.subjectId, note: "Simulace zkoušky" });
  }
  // Témata, ve kterých se chybovalo, si zaslouží dřívější opakování.
  revalidatePath("/", "layout");
}

export async function deleteAttempt(attemptId: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.quizAttempts).where(eq(schema.quizAttempts.id, attemptId));
  revalidatePath("/", "layout");
}
