import { defineConfig } from "drizzle-kit";

// `drizzle-kit generate` databázi nepotřebuje – migrace se spouští přes `npm run db:migrate`.
export default defineConfig({
  schema: "./db/schema.ts",
  out: "./db/migrations",
  dialect: "postgresql",
  strict: true,
  verbose: true,
});
