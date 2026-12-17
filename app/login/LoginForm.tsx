"use client";

import { useActionState } from "react";

import { login } from "@/app/actions/auth";
import { Button, inputClass } from "@/components/ui";

export default function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="rounded-3xl border border-line bg-surface p-6 shadow-sm space-y-4">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="block text-[13px] font-medium text-ink-2 mb-1.5">Heslo</span>
        <input name="password" type="password" autoFocus autoComplete="current-password" required className={inputClass + " h-11"} />
      </label>
      {state?.error && <p className="text-sm text-bad">{state.error}</p>}
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={pending}>
        Vstoupit
      </Button>
    </form>
  );
}
