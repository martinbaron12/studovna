import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaContentBlock, BetaContentBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { z } from "zod";

import { getSettings } from "./settings";

/** Model lze přepnout proměnnou AI_MODEL (např. claude-sonnet-5-5 pro levnější provoz). */
export const AI_MODEL = process.env.AI_MODEL || "claude-opus-5-5";

/**
 * Když bezpečnostní filtr odmítne dotaz (u právních témat výjimečně), API ho
 * samo zopakuje na záložním modelu – `fallbacks: "default"`.
 */
export const FALLBACK = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default" as const,
};

let _client: Anthropic | null = null;
export function ai() {
  // Bez argumentů: ANTHROPIC_API_KEY, případně přihlášení přes `ant auth login`.
  _client ??= new Anthropic({ maxRetries: 3 });
  return _client;
}

export class AiError extends Error {}

/** Lidská hláška pro chyby API. */
export function aiErrorMessage(err: unknown): string {
  if (err instanceof AiError) return err.message;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)
    return "AI není nastavená: chybí nebo neplatí ANTHROPIC_API_KEY.";
  if (err instanceof Anthropic.RateLimitError) return "AI je teď přetížená (rate limit). Zkus to za chvíli.";
  if (err instanceof Anthropic.APIConnectionError) return "Nepodařilo se spojit s AI. Zkontroluj připojení.";
  if (err instanceof Anthropic.APIError) {
    if (err.status === 529 || err.status === 503) return "AI je momentálně přetížená. Zkus to za chvíli.";
    if (err.status === 400 && /credit|balance/i.test(err.message)) return "Na účtu Anthropic došel kredit.";
    return `Chyba AI (${err.status ?? "?"}): ${err.message}`;
  }
  if (err instanceof Error && /api key|apiKey|authentication/i.test(err.message))
    return "AI není nastavená: chybí ANTHROPIC_API_KEY.";
  return err instanceof Error ? err.message : "Neznámá chyba AI.";
}

export const TUTOR_PERSONA = `Jsi zkušený lektor českého práva, který připravuje kandidátku na auditorskou zkoušku Komory auditorů ČR (KAČR). Píšeš vždy česky, přesně a srozumitelně. Kde to podklady umožňují, uvádíš konkrétní ustanovení (např. „§ 1724 OZ“, „§ 132 ZOK“), protože u zkoušky má k dispozici tištěné zákony a musí rychle najít správný paragraf. Zkouška je test a–e s jednou správnou odpovědí a vychází z právního stavu tři měsíce před termínem – pokud si u něčeho nejsi jistý nebo podklady mohou být zastaralé, řekni to.`;

/** Maximální délka vlastních pokynů (znaky). */
export const MAX_INSTRUCTIONS = 8000;

/**
 * Persona lektora + vlastní pokyny studentky z Nastavení (obdoba CLAUDE.md).
 * Pokyny upravují styl a způsob práce; pravidla o zdrojích (jen z nahraných
 * materiálů) mají přednost – ta jsou v promptech pod tímto blokem.
 */
export async function tutorPersona(): Promise<string> {
  const { aiInstructions } = await getSettings();
  const own = aiInstructions.trim();
  if (!own) return TUTOR_PERSONA;
  return `${TUTOR_PERSONA}

<pokyny_od_studentky>
Studentka si v nastavení appky napsala, jak se máš chovat. Řiď se tím (styl, délka, tón, forma, na co se zaměřit). Jedinou výjimkou je pravidlo, že věcné odpovědi bereš výhradně z jejích nahraných materiálů – to platí vždy.

${own.slice(0, MAX_INSTRUCTIONS)}
</pokyny_od_studentky>`;
}

/**
 * Strukturovaný výstup (JSON podle Zod schématu) – pro generování kartiček,
 * otázek nebo rozbor sylabu.
 */
export async function generateStructured<T extends z.ZodType>(opts: {
  schema: T;
  system: string;
  prompt: string;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<z.infer<T>> {
  const res = await ai().beta.messages.parse({
    model: AI_MODEL,
    max_tokens: opts.maxTokens ?? 16000,
    system: opts.system,
    thinking: { type: "adaptive" },
    output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(opts.schema) },
    messages: [{ role: "user", content: opts.prompt }],
    ...FALLBACK,
  });
  if (res.stop_reason === "refusal") throw new AiError("AI tento požadavek odmítla zpracovat.");
  if (res.stop_reason === "max_tokens") throw new AiError("Odpověď AI byla příliš dlouhá – zkus menší počet položek.");
  if (!res.parsed_output) throw new AiError("AI vrátila neplatný formát. Zkus to znovu.");
  return res.parsed_output as z.infer<T>;
}

/**
 * Při záložním přepnutí uprostřed odpovědi se bloky `thinking`/`tool_use`
 * PŘED posledním blokem `fallback` nesmí posílat zpět (a jejich nástroje se
 * nespouští). Vše ostatní vracíme beze změny.
 */
export function echoableContent(content: BetaContentBlock[]): {
  echo: BetaContentBlockParam[];
  active: BetaContentBlock[];
} {
  const lastFallback = content.findLastIndex((b) => b.type === "fallback");
  if (lastFallback < 0) return { echo: content as unknown as BetaContentBlockParam[], active: content };
  const echo = content.filter(
    (b, i) => i >= lastFallback || !["thinking", "redacted_thinking", "tool_use"].includes(b.type),
  );
  return { echo: echo as unknown as BetaContentBlockParam[], active: content.slice(lastFallback + 1) };
}
