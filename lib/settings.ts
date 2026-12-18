import "server-only";

import { eq } from "drizzle-orm";

import { getDb, schema } from "@/db";

export type AppSettings = {
  dailyGoalMin: number;
  focusMin: number;
  breakMin: number;
  newCardsPerDay: number;
  name: string;
  /** Vlastní pokyny pro AI lektora (jako „CLAUDE.md“) – píše je studentka v Nastavení. */
  aiInstructions: string;
  /** Model pro čtení skenů (OCR): přesnější Opus, nebo levný Haiku. */
  ocrModel: OcrModel;
};

export type OcrModel = "opus" | "haiku";

export const DEFAULT_SETTINGS: AppSettings = {
  dailyGoalMin: 90,
  focusMin: 25,
  breakMin: 5,
  newCardsPerDay: 30,
  name: "",
  aiInstructions: "",
  ocrModel: "opus",
};

export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, "app"));
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<AppSettings>) ?? {}) };
}

export async function saveSettings(patch: Partial<AppSettings>) {
  const db = await getDb();
  const next = { ...(await getSettings()), ...patch };
  await db
    .insert(schema.settings)
    .values({ key: "app", value: next })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: next } });
  return next;
}
