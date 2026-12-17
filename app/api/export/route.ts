import { asc, eq } from "drizzle-orm";

import { getDb, schema } from "@/db";
import { requireAuth } from "@/lib/auth";

/** Export poznámek předmětu jako jeden Markdown soubor (záloha / tisk). */
export async function GET(req: Request) {
  try {
    await requireAuth();
  } catch {
    return new Response("Nepřihlášeno", { status: 401 });
  }
  const subjectId = Number(new URL(req.url).searchParams.get("predmet"));
  const db = await getDb();
  const [subject] = await db.select().from(schema.subjects).where(eq(schema.subjects.id, subjectId));
  if (!subject) return new Response("Nenalezeno", { status: 404 });
  const sections = await db.select().from(schema.sections).where(eq(schema.sections.subjectId, subjectId)).orderBy(asc(schema.sections.sortOrder));
  const topics = await db.select().from(schema.topics).where(eq(schema.topics.subjectId, subjectId)).orderBy(asc(schema.topics.sortOrder));

  let md = `# ${subject.name}\n\n_Export ze Studovny, ${new Date().toLocaleDateString("cs-CZ")}_\n\n`;
  for (const s of sections) {
    md += `\n## ${s.number}. ${s.title}\n\n`;
    for (const t of topics.filter((x) => x.sectionId === s.id)) {
      md += `### ${t.title}\n\n${t.notes.trim() ? t.notes.trim() + "\n\n" : "_bez poznámek_\n\n"}`;
    }
  }
  const name = `poznamky-${subject.shortName || "predmet"}.md`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "-");
  return new Response(md, {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
  });
}
