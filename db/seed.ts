import { count } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";

import * as schema from "./schema";
import { PRAVO, type SeedSubject } from "./seed-data";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = NeonHttpDatabase<any>;

/** Vloží předmět i se sekcemi a tématy (bez transakce – neon-http je nemá). */
export async function insertSubject(db: AnyDb, data: SeedSubject, examDate: string | null = null) {
  const [subject] = await db
    .insert(schema.subjects)
    .values({
      name: data.name,
      shortName: data.shortName,
      emoji: data.emoji,
      color: data.color,
      description: data.description,
      examInfo: data.examInfo,
      literature: data.literature,
      examDate,
    })
    .returning({ id: schema.subjects.id });

  for (const [si, section] of data.sections.entries()) {
    const [sec] = await db
      .insert(schema.sections)
      .values({ subjectId: subject.id, number: section.number, title: section.title, sortOrder: si })
      .returning({ id: schema.sections.id });
    if (section.topics.length) {
      await db.insert(schema.topics).values(
        section.topics.map((t, ti) => ({
          subjectId: subject.id,
          sectionId: sec.id,
          title: t.title,
          description: t.description ?? "",
          sortOrder: ti,
        })),
      );
    }
  }
  return subject.id;
}

export async function seedIfEmpty(db: AnyDb) {
  const [{ n }] = await db.select({ n: count() }).from(schema.subjects);
  if (n > 0) return;
  const id = await insertSubject(db, PRAVO);
  console.log(`🌱 Založen předmět „${PRAVO.name}“ (id ${id}) se sylabem.`);
}
