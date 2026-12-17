import { mkdirSync } from "node:fs";

import { config } from "dotenv";

import { databaseUrl } from "./url";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

async function main() {
  const url = databaseUrl();
  const start = Date.now();
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-http");
    const { migrate } = await import("drizzle-orm/neon-http/migrator");
    const db = drizzle(neon(url));
    console.log("⏳ Migrace na Neon…");
    await migrate(db, { migrationsFolder: "./db/migrations" });
    const { seedIfEmpty } = await import("./seed");
    await seedIfEmpty(db as never);
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const dir = process.env.PGLITE_DIR ?? "./.data/pglite";
    mkdirSync(dir, { recursive: true });
    const client = new PGlite(dir);
    const db = drizzle(client);
    console.log("⏳ Migrace lokální databáze (.data/pglite)…");
    await migrate(db, { migrationsFolder: "./db/migrations" });
    const { seedIfEmpty } = await import("./seed");
    await seedIfEmpty(db as never);
    await client.close();
  }
  console.log(`✅ Hotovo za ${Date.now() - start} ms`);
}

main().catch((err) => {
  console.error("❌ Migrace selhala:", err);
  process.exit(1);
});
