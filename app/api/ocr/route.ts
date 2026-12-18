import Anthropic from "@anthropic-ai/sdk";

import { AI_MODEL, FALLBACK, aiErrorMessage, ai } from "@/lib/ai";
import { getSettings } from "@/lib/settings";

/**
 * OCR jedné strany: prohlížeč pošle obrázek strany (JPEG), Claude přepíše text.
 * Strany se posílají po jedné – každý požadavek je malý a rychlý.
 */
export const maxDuration = 120;

const MAX_IMAGE = 4 * 1024 * 1024;

const SYSTEM = `Jsi přesný přepisovač naskenovaných dokumentů (OCR). Dostaneš obrázek jedné strany – nejčastěji český zákon, učebnici práva nebo poznámky.

Přepiš VEŠKERÝ čitelný text přesně tak, jak na straně je:
- česky s diakritikou, beze změn slov, bez oprav, bez překladu a bez vlastních komentářů,
- zachovej čísla paragrafů, odstavců a písmen (§ 132, (1), a)), nadpisy, odrážky a poznámky pod čarou,
- dodrž pořadí čtení (u více sloupců celý levý sloupec, pak pravý); odstavce odděl prázdným řádkem,
- slova rozdělená na konci řádku spoj,
- tabulky přepiš po řádcích, buňky odděl „ | “,
- čitelné ručně psané poznámky přepiš do hranatých závorek: [rukou: …]; nečitelné části označ […].
Záhlaví a zápatí s číslem strany vynech. Odpověz jen přepsaným textem. Když na straně žádný text není, odpověz prázdně.`;

export async function POST(req: Request) {
  const type = req.headers.get("content-type") ?? "";
  const mediaType = (["image/jpeg", "image/png", "image/webp"] as const).find((t) => type.startsWith(t));
  if (!mediaType) return Response.json({ error: "Očekávám obrázek (JPEG/PNG/WebP)." }, { status: 400 });
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > MAX_IMAGE) return Response.json({ error: "Obrázek je moc velký." }, { status: 400 });

  const { ocrModel } = await getSettings();
  const haiku = ocrModel === "haiku";
  try {
    const res = await ai().beta.messages.create({
      model: haiku ? "claude-haiku-5-5" : AI_MODEL,
      max_tokens: 12000,
      system: SYSTEM,
      thinking: { type: "adaptive" },
      output_config: { effort: "low" },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: buf.toString("base64") } },
            { type: "text", text: "Přepiš text z této strany." },
          ],
        },
      ],
      // Haiku záložní přepnutí na serveru nepodporuje
      ...(haiku ? {} : FALLBACK),
    });
    if (res.stop_reason === "refusal") return Response.json({ error: "AI tuto stranu odmítla přečíst." }, { status: 422 });
    const text = res.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return Response.json({ text, truncated: res.stop_reason === "max_tokens" });
  } catch (err) {
    console.error(err);
    const status = err instanceof Anthropic.APIError && err.status ? (err.status >= 500 ? 502 : err.status) : 500;
    return Response.json({ error: aiErrorMessage(err) }, { status });
  }
}
