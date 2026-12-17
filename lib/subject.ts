import "server-only";

import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";

import { getDb, schema } from "@/db";

export const SUBJECT_COOKIE = "studovna_subject";

export const getSubjects = cache(async () => {
  const db = await getDb();
  return db.select().from(schema.subjects).orderBy(asc(schema.subjects.archived), asc(schema.subjects.sortOrder), asc(schema.subjects.id));
});

/** Aktuálně vybraný předmět (cookie), jinak první nearchivovaný. */
export const getCurrentSubject = cache(async () => {
  const subjects = await getSubjects();
  const jar = await cookies();
  const id = Number(jar.get(SUBJECT_COOKIE)?.value);
  return subjects.find((s) => s.id === id) ?? subjects.find((s) => !s.archived) ?? subjects[0] ?? null;
});

export async function getSubject(id: number) {
  const db = await getDb();
  const [s] = await db.select().from(schema.subjects).where(eq(schema.subjects.id, id));
  return s ?? null;
}
