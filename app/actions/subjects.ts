"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { getDb, schema } from "@/db";
import type { ExamInfo } from "@/db/schema";
import { insertSubject } from "@/db/seed";
import { aiErrorMessage, generateStructured } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { saveSettings, type AppSettings } from "@/lib/settings";
import { SUBJECT_COOKIE } from "@/lib/subject";

async function setSubjectCookie(id: number) {
  const jar = await cookies();
  jar.set(SUBJECT_COOKIE, String(id), { path: "/", maxAge: 365 * 86400, sameSite: "lax", httpOnly: true });
}

export async function selectSubject(id: number) {
  await requireAuth();
  await setSubjectCookie(id);
  revalidatePath("/", "layout");
}

export async function updateSubject(
  id: number,
  data: { name?: string; shortName?: string; emoji?: string; examDate?: string | null; examInfo?: ExamInfo; description?: string; archived?: boolean },
) {
  await requireAuth();
  const db = await getDb();
  if (data.examDate && !/^\d{4}-\d{2}-\d{2}$/.test(data.examDate)) throw new Error("Neplatné datum");
  await db
    .update(schema.subjects)
    .set({
      ...(data.name?.trim() ? { name: data.name.trim() } : {}),
      ...(data.shortName !== undefined ? { shortName: data.shortName.trim() } : {}),
      ...(data.emoji ? { emoji: data.emoji } : {}),
      ...(data.examDate !== undefined ? { examDate: data.examDate || null } : {}),
      ...(data.examInfo ? { examInfo: data.examInfo } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.archived !== undefined ? { archived: data.archived } : {}),
    })
    .where(eq(schema.subjects.id, id));
  revalidatePath("/", "layout");
}

export async function createSubject(data: { name: string; emoji?: string; examDate?: string | null }) {
  await requireAuth();
  const db = await getDb();
  const id = await insertSubject(
    db,
    {
      name: data.name.trim() || "Nový předmět",
      shortName: data.name.trim().split(/\s+/)[0] ?? "",
      emoji: data.emoji || "📘",
      color: "indigo",
      description: "",
      examInfo: {},
      literature: [],
      sections: [{ number: "1", title: "První okruh", topics: [] }],
    },
    data.examDate || null,
  );
  await setSubjectCookie(id);
  revalidatePath("/", "layout");
  return id;
}

export async function deleteSubject(id: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.subjects).where(eq(schema.subjects.id, id));
  const jar = await cookies();
  jar.delete(SUBJECT_COOKIE);
  revalidatePath("/", "layout");
}

const SyllabusOut = z.object({
  name: z.string().describe("Název předmětu / zkoušky"),
  shortName: z.string().describe("Krátký název do menu (1–2 slova)"),
  emoji: z.string().describe("Jedno výstižné emoji"),
  description: z.string().describe("Cíl a obsah zkoušky ve 1–3 větách"),
  examInfo: z.object({
    durationMin: z.number().int().nullable(),
    passPercent: z.number().nullable().describe("Hranice úspěchu v % (např. 60 bodů ze 100 → 60)"),
    maxPoints: z.number().nullable(),
    format: z.string().nullable(),
    allowedAids: z.string().nullable(),
    notes: z.string().nullable(),
  }),
  literature: z.array(
    z.object({ title: z.string(), kind: z.enum(["povinná", "doporučená", "zákon", "jiná"]), note: z.string().nullable() }),
  ),
  sections: z.array(
    z.object({
      number: z.string(),
      title: z.string(),
      topics: z.array(z.object({ title: z.string(), description: z.string().nullable() })),
    }),
  ),
});

/** Nový předmět z textu sylabu (PDF se čte v prohlížeči, sem jde text). */
export async function importSyllabus(text: string, examDate: string | null) {
  await requireAuth();
  const clean = text.trim().slice(0, 120_000);
  if (clean.length < 50) return { ok: false as const, error: "Ze souboru se nepodařilo přečíst text." };
  try {
    const s = await generateStructured({
      schema: SyllabusOut,
      effort: "low",
      system:
        "Převádíš sylabus zkoušky do struktury pro studijní aplikaci. Zachovej přesně názvy okruhů a témat ze sylabu (česky), nic nevymýšlej. Okruhy = hlavní číslované části, témata = odrážky pod nimi. Pokud téma obsahuje výčet, dej ho do popisu. Údaje o zkoušce a literaturu vyplň jen pokud jsou v textu.",
      prompt: `Sylabus:\n\n${clean}`,
    });
    const db = await getDb();
    const id = await insertSubject(
      db,
      {
        name: s.name,
        shortName: s.shortName,
        emoji: s.emoji || "📘",
        color: "indigo",
        description: s.description,
        examInfo: Object.fromEntries(Object.entries(s.examInfo).filter(([, v]) => v !== null && v !== "")) as ExamInfo,
        literature: s.literature.map((l) => ({ title: l.title, kind: l.kind, ...(l.note ? { note: l.note } : {}) })),
        sections: s.sections.map((sec) => ({
          number: sec.number,
          title: sec.title,
          topics: sec.topics.map((t) => ({ title: t.title, description: t.description ?? "" })),
        })),
      },
      examDate,
    );
    await setSubjectCookie(id);
    revalidatePath("/", "layout");
    return { ok: true as const, id, sections: s.sections.length, topics: s.sections.reduce((a, x) => a + x.topics.length, 0) };
  } catch (err) {
    console.error(err);
    return { ok: false as const, error: aiErrorMessage(err) };
  }
}

export async function updateSettings(patch: Partial<AppSettings>) {
  await requireAuth();
  const clean: Partial<AppSettings> = {};
  if (patch.dailyGoalMin !== undefined) clean.dailyGoalMin = Math.max(5, Math.min(720, Math.round(patch.dailyGoalMin)));
  if (patch.focusMin !== undefined) clean.focusMin = Math.max(5, Math.min(120, Math.round(patch.focusMin)));
  if (patch.breakMin !== undefined) clean.breakMin = Math.max(1, Math.min(60, Math.round(patch.breakMin)));
  if (patch.newCardsPerDay !== undefined) clean.newCardsPerDay = Math.max(0, Math.min(500, Math.round(patch.newCardsPerDay)));
  if (patch.name !== undefined) clean.name = patch.name.trim().slice(0, 60);
  if (patch.aiInstructions !== undefined) clean.aiInstructions = patch.aiInstructions.slice(0, 8000);
  if (patch.ocrModel === "opus" || patch.ocrModel === "haiku") clean.ocrModel = patch.ocrModel;
  await saveSettings(clean);
  revalidatePath("/", "layout");
}
