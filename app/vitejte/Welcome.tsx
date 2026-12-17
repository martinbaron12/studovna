"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { createSubject } from "@/app/actions/subjects";
import { Button, inputClass } from "@/components/ui";

export default function Welcome() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="min-h-dvh grid place-items-center p-6">
      <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-6 space-y-4">
        <h1 className="font-serif text-2xl font-semibold">Vítej ve Studovně 👋</h1>
        <p className="text-sm text-ink-2">Zatím tu není žádný předmět. Založ první – sylabus pak můžeš doplnit ručně nebo nahrát z PDF v Nastavení.</p>
        <input className={inputClass} placeholder="Název předmětu" value={name} onChange={(e) => setName(e.target.value)} />
        <Button
          variant="primary"
          className="w-full"
          loading={busy}
          disabled={!name.trim()}
          onClick={async () => {
            setBusy(true);
            await createSubject({ name });
            router.push("/");
          }}
        >
          Založit předmět
        </Button>
      </div>
    </div>
  );
}
