import { sql } from "drizzle-orm";

/** Začátek dnešního dne v pražském čase (timestamptz). */
export const TODAY_START = sql.raw(`(date_trunc('day', now() at time zone 'Europe/Prague') at time zone 'Europe/Prague')`);

/** Den (YYYY-MM-DD) v pražském čase pro sloupec timestamptz. */
export const pragueDay = (col: string) => sql.raw(`to_char(${col} at time zone 'Europe/Prague', 'YYYY-MM-DD')`);
