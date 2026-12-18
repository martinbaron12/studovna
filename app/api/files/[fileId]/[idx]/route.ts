import { and, eq, sql } from "drizzle-orm";

import { getDb, schema } from "@/db";
import { FILE_CHUNK } from "@/lib/file-chunks";

/** Části originálních souborů: PUT = nahrání, GET = stažení (appka je celá za heslem – viz proxy.ts). */

async function parse(params: Promise<{ fileId: string; idx: string }>) {
  const p = await params;
  const fileId = Number(p.fileId);
  const idx = Number(p.idx);
  if (!Number.isInteger(fileId) || fileId <= 0 || !Number.isInteger(idx) || idx < 0) return null;
  const db = await getDb();
  const [file] = await db.select().from(schema.bookFiles).where(eq(schema.bookFiles.id, fileId));
  if (!file || idx >= file.chunkCount) return null;
  return { db, file, idx };
}

export async function PUT(req: Request, { params }: { params: Promise<{ fileId: string; idx: string }> }) {
  const ctx = await parse(params);
  if (!ctx) return Response.json({ error: "Soubor nenalezen." }, { status: 404 });
  if (ctx.file.complete) return Response.json({ error: "Soubor je už uložený." }, { status: 409 });
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > FILE_CHUNK) return Response.json({ error: "Neplatná velikost části." }, { status: 400 });
  await ctx.db.execute(
    sql`insert into book_file_chunks (file_id, idx, data) values (${ctx.file.id}, ${ctx.idx}, decode(${buf.toString("base64")}, 'base64'))
        on conflict (file_id, idx) do update set data = excluded.data`,
  );
  return Response.json({ ok: true });
}

export async function GET(_req: Request, { params }: { params: Promise<{ fileId: string; idx: string }> }) {
  const ctx = await parse(params);
  if (!ctx || !ctx.file.complete) return new Response("Nenalezeno", { status: 404 });
  const [row] = await ctx.db
    .select({ b64: sql<string>`encode(${schema.bookFileChunks.data}, 'base64')` })
    .from(schema.bookFileChunks)
    .where(and(eq(schema.bookFileChunks.fileId, ctx.file.id), eq(schema.bookFileChunks.idx, ctx.idx)));
  if (!row) return new Response("Nenalezeno", { status: 404 });
  return new Response(Buffer.from(row.b64, "base64"), {
    headers: {
      "Content-Type": "application/octet-stream",
      // id souboru se při nahrání nového originálu mění → obsah je neměnný
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
