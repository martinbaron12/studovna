import "server-only";

import { cookies } from "next/headers";

import { SESSION_COOKIE, verifySessionValue } from "./session";

/** Pojistka v každé serverové akci (proxy hlídá stránky, tohle i přímé POSTy). */
export async function requireAuth() {
  const jar = await cookies();
  if (!(await verifySessionValue(jar.get(SESSION_COOKIE)?.value))) {
    throw new Error("Nepřihlášeno – obnov stránku a přihlas se.");
  }
}
