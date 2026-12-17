"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { SESSION_COOKIE, SESSION_DAYS, authEnabled, checkPassword, createSessionValue } from "@/lib/session";

export async function login(_prev: { error?: string } | null, form: FormData) {
  if (!authEnabled()) return { error: "Na serveru není nastavené APP_PASSWORD." };
  const password = String(form.get("password") ?? "");
  // jednoduchá brzda proti hádání
  await new Promise((r) => setTimeout(r, 400));
  if (!(await checkPassword(password))) return { error: "Špatné heslo." };
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await createSessionValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  const next = String(form.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
