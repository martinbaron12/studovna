import Link from "next/link";

import { authEnabled, authMisconfigured } from "@/lib/session";
import LoginForm from "./LoginForm";

export const metadata = { title: "Přihlášení" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="min-h-dvh grid place-items-center p-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-primary text-on-primary grid place-items-center text-2xl shadow-lg">§</div>
          <h1 className="mt-4 font-serif text-3xl font-semibold tracking-tight">Studovna</h1>
          <p className="mt-1 text-sm text-ink-2">Příprava na auditorské zkoušky</p>
        </div>
        {authMisconfigured() ? (
          <div className="rounded-2xl border border-warn/30 bg-warn-bg text-warn p-4 text-sm">
            Na serveru chybí proměnná <code>APP_PASSWORD</code>. Nastav ji ve Vercelu (Settings → Environment Variables) a nasaď znovu.
          </div>
        ) : authEnabled() ? (
          <LoginForm next={next ?? "/"} />
        ) : (
          <p className="text-center text-sm text-ink-2">
            Přihlášení je vypnuté (lokální režim). <Link className="text-brand-600 underline" href="/">Pokračovat →</Link>
          </p>
        )}
      </div>
    </div>
  );
}
