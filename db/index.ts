import "server-only";

import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonHttpDatabase } from "drizzle-orm/neon-http";

import * as schema from "./schema";
import { databaseUrl } from "./url";

/**
 * Produkce (Vercel): Neon přes HTTP (`DATABASE_URL`).
 * Lokálně bez `DATABASE_URL`: vestavěný Postgres (PGlite) v adresáři `.data/`,
 * takže appka běží hned po `npm run dev` bez jakéhokoli nastavování.
 *
 * Oba drivery mají stejné query API – typujeme jako Neon. Pozor: neon-http
 * neumí transakce, takže je nikde nepoužíváme.
 */
type DB = NeonHttpDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __studovnaDb?: Promise<DB> };

async function createDb(): Promise<DB> {
  const url = databaseUrl();
  if (url) return drizzleNeon(neon(url), { schema });

  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { mkdirSync } = await import("node:fs");
  const dir = process.env.PGLITE_DIR ?? "./.data/pglite";
  mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  return drizzle(client, { schema }) as unknown as DB;
}

export function getDb(): Promise<DB> {
  globalForDb.__studovnaDb ??= createDb();
  return globalForDb.__studovnaDb;
}

export { schema };
