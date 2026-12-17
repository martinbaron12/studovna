import type {
  BetaContentBlock,
  BetaMessageParam,
  BetaSearchResultBlockParam,
  BetaTextBlock,
  BetaToolResultBlockParam,
  BetaToolUnion,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";

import { getDb, schema } from "@/db";
import type { ChatSegment, ChatSource, LiteratureItem } from "@/db/schema";
import { AI_MODEL, FALLBACK, tutorPersona, ai, aiErrorMessage, echoableContent } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { getCurrentSubject } from "@/lib/subject";
import { readPages, searchLibrary, searchNotes } from "@/lib/search";
import { itemLabel } from "@/lib/literature";
import { truncate } from "@/lib/text";

const KIND_LABEL = { book: "učebnice", law: "zákon", notes: "skripta/poznámky", other: "podpůrný materiál" } as const;

export const maxDuration = 300;

const Body = z.object({
  chatId: z.number().int().positive().nullable().optional(),
  message: z.string().trim().min(1).max(20000),
  subjectId: z.number().int().positive().nullable().optional(),
  topicId: z.number().int().positive().nullable().optional(),
  /** Omezení na vybrané dokumenty; [] = celá knihovna, vynecháno = ponechat uložené u rozhovoru. */
  bookIds: z.array(z.number().int().positive()).max(100).optional(),
});

const SearchInput = z.object({
  query: z.string().trim().min(1).max(300),
  book_id: z.number().int().positive().optional().nullable(),
});
const ReadInput = z.object({
  book_id: z.number().int().positive(),
  from_page: z.number().int().positive(),
  to_page: z.number().int().positive(),
});

const TOOLS: BetaToolUnion[] = [
  {
    name: "search_library",
    description:
      "Fulltextové vyhledávání v nahraných učebnicích, zákonech a v poznámkách studentky. Vrací nejrelevantnější úryvky se jménem knihy a číslem strany. Hledá se podle klíčových slov (diakritika ani tvar slova nevadí), takže pište krátké dotazy z podstatných slov, např. „promlčecí lhůta počátek běhu“ nebo „§ 1724“. Pro různé aspekty otázky volejte nástroj vícekrát s různými dotazy.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Klíčová slova k vyhledání (česky)." },
        book_id: { type: "integer", description: "Volitelně omezit na jednu knihu (id ze seznamu knihovny)." },
      },
      required: ["query"],
    },
    eager_input_streaming: true,
  },
  {
    name: "read_pages",
    description:
      "Přečte celé strany knihy (max. 5 stran najednou) – použij, když úryvek z vyhledávání nestačí a potřebuješ souvislý kontext.",
    input_schema: {
      type: "object",
      properties: {
        book_id: { type: "integer" },
        from_page: { type: "integer", description: "Pořadové číslo strany v PDF (pageNo z výsledku hledání)." },
        to_page: { type: "integer" },
      },
      required: ["book_id", "from_page", "to_page"],
    },
    eager_input_streaming: true,
  },
];

type Event =
  | { type: "chat"; chatId: number }
  | { type: "status"; text: string }
  | { type: "text"; text: string }
  | { type: "final"; segments: ChatSegment[]; sources: ChatSource[]; searches: string[]; messageId: number }
  | { type: "error"; message: string };

export async function POST(req: Request) {
  try {
    await requireAuth();
  } catch {
    return Response.json({ error: "Nepřihlášeno" }, { status: 401 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Neplatný požadavek" }, { status: 400 });
  const body = parsed.data;
  const db = await getDb();

  // --- konverzace ---------------------------------------------------------
  let chatId = body.chatId ?? null;
  let subjectId: number | null = body.subjectId ?? (await getCurrentSubject())?.id ?? null;
  let topicId = body.topicId ?? null;
  let scope: number[] = body.bookIds ?? [];
  if (chatId) {
    const [chat] = await db.select().from(schema.chats).where(eq(schema.chats.id, chatId));
    if (!chat) return Response.json({ error: "Konverzace neexistuje" }, { status: 404 });
    subjectId = chat.subjectId;
    topicId = chat.topicId;
    if (body.bookIds === undefined) scope = chat.bookIds ?? [];
    else if (JSON.stringify(body.bookIds) !== JSON.stringify(chat.bookIds ?? []))
      await db.update(schema.chats).set({ bookIds: body.bookIds }).where(eq(schema.chats.id, chatId));
  } else {
    const [chat] = await db
      .insert(schema.chats)
      .values({ subjectId, topicId, bookIds: scope, title: truncate(body.message.replace(/\s+/g, " "), 70) })
      .returning({ id: schema.chats.id });
    chatId = chat.id;
  }

  const history = await db
    .select({ role: schema.chatMessages.role, text: schema.chatMessages.text })
    .from(schema.chatMessages)
    .where(eq(schema.chatMessages.chatId, chatId))
    .orderBy(asc(schema.chatMessages.id));
  await db.insert(schema.chatMessages).values({ chatId, role: "user", text: body.message });
  await db.update(schema.chats).set({ updatedAt: new Date() }).where(eq(schema.chats.id, chatId));

  const system = await buildSystem(subjectId, scope);
  const topicContext = topicId ? await buildTopicContext(topicId) : "";

  // Předchozí kola posíláme jen jako text (bez starých výsledků hledání) –
  // levnější a model si v případě potřeby vyhledá znovu.
  const messages: BetaMessageParam[] = [];
  for (const m of history.slice(-20)) {
    if (!m.text.trim()) continue;
    const last = messages.at(-1);
    if (last && last.role === m.role) last.content = `${last.content as string}\n\n${m.text}`;
    else messages.push({ role: m.role, content: m.text });
  }
  if (messages[0]?.role === "assistant") messages.shift();
  const userText = topicContext ? `${topicContext}\n\n---\n\n${body.message}` : body.message;
  if (messages.at(-1)?.role === "user") messages.push({ role: "assistant", content: "(bez odpovědi)" });
  messages.push({ role: "user", content: userText });

  const finalChatId = chatId;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: Event) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      send({ type: "chat", chatId: finalChatId });

      const sources: (ChatSource & { order: number })[] = []; // podle search_result_index
      const searches: string[] = [];
      const textBlocks: BetaTextBlock[] = [];

      try {
        for (let iter = 0; iter < 10; iter++) {
          const s = ai().beta.messages.stream({
            model: AI_MODEL,
            max_tokens: 32000,
            system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
            thinking: { type: "adaptive" },
            output_config: { effort: "medium" },
            tools: TOOLS,
            messages,
            cache_control: { type: "ephemeral" },
            ...FALLBACK,
          });
          s.on("text", (delta) => send({ type: "text", text: delta }));
          const msg = await s.finalMessage();

          const { echo, active } = echoableContent(msg.content as BetaContentBlock[]);
          textBlocks.push(...(active.filter((b) => b.type === "text") as BetaTextBlock[]));

          if (msg.stop_reason === "refusal") {
            send({ type: "text", text: "\n\n_(AI tuto otázku odmítla zodpovědět.)_" });
            textBlocks.push({ type: "text", text: "\n\n_(AI tuto otázku odmítla zodpovědět.)_", citations: null } as BetaTextBlock);
            break;
          }
          const toolUses = active.filter((b) => b.type === "tool_use");
          if (msg.stop_reason === "max_tokens") {
            const note = "\n\n_(Odpověď byla useknuta – je příliš dlouhá.)_";
            send({ type: "text", text: note });
            textBlocks.push({ type: "text", text: note, citations: null } as BetaTextBlock);
            break;
          }
          if (msg.stop_reason !== "tool_use" || !toolUses.length) break;

          messages.push({ role: "assistant", content: echo });
          const results: BetaToolResultBlockParam[] = [];
          for (const tu of toolUses) {
            if (tu.type !== "tool_use") continue;
            results.push(await runTool(tu.id, tu.name, tu.input, { subjectId, scope, sources, searches, send }));
          }
          messages.push({ role: "user", content: results });
        }

        // --- citace → segmenty ------------------------------------------------
        const used = new Map<number, number>(); // search_result_index → číslo zdroje
        const segments: ChatSegment[] = [];
        for (const block of textBlocks) {
          const refs: number[] = [];
          for (const c of block.citations ?? []) {
            if (c.type !== "search_result_location") continue;
            const src = sources[c.search_result_index];
            if (!src) continue;
            if (!used.has(c.search_result_index)) used.set(c.search_result_index, used.size + 1);
            const n = used.get(c.search_result_index)!;
            if (!refs.includes(n)) refs.push(n);
          }
          const prev = segments.at(-1);
          if (prev && !prev.refs.length && !refs.length) prev.text += block.text;
          else segments.push({ text: block.text, refs });
        }
        const citedSources: ChatSource[] = [...used.entries()].map(([idx, n]) => {
          const { order: _order, ...src } = sources[idx];
          void _order;
          return { ...src, n };
        });
        citedSources.sort((a, b) => a.n - b.n);

        const fullText = segments.map((s) => s.text).join("").trim();
        const [saved] = await db
          .insert(schema.chatMessages)
          .values({
            chatId: finalChatId,
            role: "assistant",
            text: fullText || "(prázdná odpověď)",
            segments,
            sources: citedSources,
            searches,
          })
          .returning({ id: schema.chatMessages.id });
        await db.update(schema.chats).set({ updatedAt: new Date() }).where(eq(schema.chats.id, finalChatId));
        send({ type: "final", segments, sources: citedSources, searches, messageId: saved.id });
      } catch (err) {
        console.error("chat error", err);
        send({ type: "error", message: aiErrorMessage(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function runTool(
  id: string,
  name: string,
  input: unknown,
  ctx: {
    subjectId: number | null;
    /** Vybrané dokumenty ([] = celá knihovna). */
    scope: number[];
    sources: (ChatSource & { order: number })[];
    searches: string[];
    send: (e: Event) => void;
  },
): Promise<BetaToolResultBlockParam> {
  const fail = (msg: string): BetaToolResultBlockParam => ({
    type: "tool_result",
    tool_use_id: id,
    is_error: true,
    content: msg,
  });

  if (name === "search_library") {
    const p = SearchInput.safeParse(input);
    if (!p.success) return fail(`Neplatný vstup: ${JSON.stringify(input)}. Očekávám {"query": string, "book_id"?: number}.`);
    if (p.data.book_id && ctx.scope.length && !ctx.scope.includes(p.data.book_id))
      return fail(`Dokument book_id ${p.data.book_id} není mezi dokumenty, které studentka pro tuto otázku vybrala. Hledej jen ve vybraných.`);
    ctx.searches.push(p.data.query);
    ctx.send({ type: "status", text: `Hledám: „${p.data.query}“` });
    const [hits, notes] = await Promise.all([
      searchLibrary(p.data.query, { subjectId: ctx.subjectId, bookId: p.data.book_id, bookIds: ctx.scope, limit: 6 }),
      p.data.book_id || ctx.scope.length ? Promise.resolve([]) : searchNotes(p.data.query, ctx.subjectId, 2),
    ]);
    if (!hits.length && !notes.length) {
      return {
        type: "tool_result",
        tool_use_id: id,
        content: "Nic nenalezeno. Zkus jiná klíčová slova (synonyma, jiný tvar slova, číslo paragrafu, název zákona). Pokud nic nenajdeš ani po několika pokusech, NEODPOVÍDEJ z vlastních znalostí – řekni, že to v nahraných materiálech není.",
      };
    }
    const blocks: BetaSearchResultBlockParam[] = [];
    for (const h of hits) {
      ctx.sources.push({
        order: ctx.sources.length,
        n: 0,
        kind: "book",
        bookId: h.bookId,
        page: h.pageNo,
        label: h.label,
        title: h.bookTitle,
        excerpt: truncate(h.excerpt, 600),
      });
      blocks.push({
        type: "search_result",
        source: `kniha:${h.bookId}/strana:${h.pageNo}`,
        title: `${h.bookTitle}, s. ${h.label} (book_id ${h.bookId}, pageNo ${h.pageNo})`,
        content: [{ type: "text", text: h.excerpt }],
        citations: { enabled: true },
      });
    }
    for (const n of notes) {
      ctx.sources.push({
        order: ctx.sources.length,
        n: 0,
        kind: "notes",
        topicId: n.topicId,
        title: `Moje poznámky: ${n.topicTitle}`,
        excerpt: truncate(n.excerpt, 600),
      });
      blocks.push({
        type: "search_result",
        source: `poznamky:${n.topicId}`,
        title: `Poznámky studentky k tématu „${n.topicTitle}“`,
        content: [{ type: "text", text: n.excerpt }],
        citations: { enabled: true },
      });
    }
    return { type: "tool_result", tool_use_id: id, content: blocks };
  }

  if (name === "read_pages") {
    const p = ReadInput.safeParse(input);
    if (!p.success) return fail(`Neplatný vstup: ${JSON.stringify(input)}.`);
    if (ctx.scope.length && !ctx.scope.includes(p.data.book_id))
      return fail(`Dokument book_id ${p.data.book_id} není mezi dokumenty, které studentka pro tuto otázku vybrala.`);
    const res = await readPages(p.data.book_id, p.data.from_page, p.data.to_page);
    if (!res || !res.pages.length) return fail("Kniha nebo strany nenalezeny.");
    ctx.send({ type: "status", text: `Čtu: ${truncate(res.book.title, 40)}, s. ${res.pages[0].label || res.pages[0].pageNo}–${res.pages.at(-1)!.label || res.pages.at(-1)!.pageNo}` });
    const blocks: BetaSearchResultBlockParam[] = res.pages.map((pg) => {
      ctx.sources.push({
        order: ctx.sources.length,
        n: 0,
        kind: "book",
        bookId: res.book.id,
        page: pg.pageNo,
        label: pg.label || String(pg.pageNo),
        title: res.book.title,
        excerpt: truncate(pg.text, 600),
      });
      return {
        type: "search_result",
        source: `kniha:${res.book.id}/strana:${pg.pageNo}`,
        title: `${res.book.title}, s. ${pg.label || pg.pageNo}`,
        content: [{ type: "text", text: pg.text || "(prázdná strana)" }],
        citations: { enabled: true },
      };
    });
    return { type: "tool_result", tool_use_id: id, content: blocks };
  }

  return fail(`Neznámý nástroj ${name}.`);
}

async function buildSystem(subjectId: number | null, scope: number[] = []) {
  const db = await getDb();
  const books = await db
    .select({ id: schema.books.id, title: schema.books.title, kind: schema.books.kind, pages: schema.books.pageCount, subjectId: schema.books.subjectId, syllabusItem: schema.books.syllabusItem })
    .from(schema.books)
    .where(eq(schema.books.status, "ready"))
    .orderBy(asc(schema.books.id));

  let syllabus = "";
  let literature: LiteratureItem[] = [];
  if (subjectId) {
    const [subject] = await db.select().from(schema.subjects).where(eq(schema.subjects.id, subjectId));
    const secs = await db.select().from(schema.sections).where(eq(schema.sections.subjectId, subjectId)).orderBy(asc(schema.sections.sortOrder));
    const tps = await db
      .select({ sectionId: schema.topics.sectionId, title: schema.topics.title })
      .from(schema.topics)
      .where(eq(schema.topics.subjectId, subjectId))
      .orderBy(asc(schema.topics.sortOrder));
    if (subject) {
      literature = subject.literature;
      syllabus =
        `\n\n<sylabus predmet="${subject.name}">\n` +
        secs
          .map((s) => `${s.number}. ${s.title}\n` + tps.filter((t) => t.sectionId === s.id).map((t) => `   - ${t.title}`).join("\n"))
          .join("\n") +
        `\n</sylabus>` +
        (subject.examInfo.format ? `\nFormát zkoušky: ${subject.examInfo.format}` : "");
    }
  }

  const inSubject = books.filter((b) => !subjectId || !b.subjectId || b.subjectId === subjectId);
  const scoped = scope.length ? books.filter((b) => scope.includes(b.id)) : [];
  const relevant = scoped.length ? scoped : inSubject;
  const describe = (b: (typeof relevant)[number]) => {
    const item = literature.find((l) => l.title === b.syllabusItem);
    const tag = item ? `ZE SYLABU: „${item.title}“ – ${itemLabel(item)}` : "podpůrný materiál, není v seznamu literatury sylabu";
    return `- [book_id ${b.id}] ${b.title} (${KIND_LABEL[b.kind]}, ${b.pages} s.) – ${tag}`;
  };
  const missing = scoped.length ? [] : literature.filter((l) => l.kind !== "jiná" && !relevant.some((b) => b.syllabusItem === l.title));
  const library =
    (scoped.length
      ? `STUDENTKA OMEZILA ROZHOVOR NA TYTO DOKUMENTY – hledej a čti výhradně v nich (nástroje jiné ani nedovolí). Když v nich odpověď není, řekni to a případně navrhni, ať výběr dokumentů rozšíří.\n`
      : "") +
    (relevant.length ? relevant.map(describe).join("\n") : "(zatím žádné nahrané materiály)") +
    (missing.length ? `\n\nLiteratura a předpisy ze sylabu, které zatím NEJSOU nahrané:\n${missing.map((l) => `- ${l.title} (${itemLabel(l)})`).join("\n")}` : "");

  return `${await tutorPersona()}

Máš k dispozici její knihovnu (učebnice, zákony, skripta a podpůrné materiály, které nahrála) a její vlastní poznámky přes nástroje search_library a read_pages.

ZÁSADNÍ PRAVIDLO – odpovídáš VÝHRADNĚ z jejích nahraných materiálů:
- Ke každé věcné otázce NEJDŘÍV hledej v knihovně (klidně několikrát s různými klíčovými slovy, synonymy, číslem paragrafu). Když úryvek nestačí, přečti si okolní strany přes read_pages.
- Každé věcné tvrzení (definice, lhůty, čísla, paragrafy, výjimky) musí vycházet z nalezených úryvků a být citované, aby si mohla dohledat stranu.
- NEPOUŽÍVEJ vlastní znalosti práva, internet ani „obecně platí“. Ani jako doplněk, ani když si jsi jistý. Nedoplňuj paragrafy, lhůty ani čísla, které v úryvcích nejsou.
- Pokud materiály odpověď neobsahují (nebo jen zčásti), řekni to jasně: co v materiálech je (s citací) a co v nich chybí. Navrhni, jaký materiál by mohla nahrát nebo jak otázku přeformulovat.
- Pokud je knihovna prázdná, neodpovídej věcně – vysvětli, že nejdřív musí nahrát materiály do Knihovny.
- Materiály označené „ZE SYLABU“ jsou závazné podklady ke zkoušce – mají přednost. Podpůrné materiály ber jako doplněk; když odpověď stojí jen na nich, řekni to (např. „podle tvých výpisků…“). Když si podklady odporují, upozorni na to a dej přednost zákonu, pak povinné literatuře.
- Pokud sylabus u položky omezuje rozsah (např. jen určité kapitoly nebo paragrafy, „obecná znalost“), zohledni to – upozorni, když se otázka týká části mimo požadovaný rozsah.
- Když odpověď chybí a v seznamu nenahraných položek sylabu je zdroj, kde by byla, doporuč nahrát právě ten.
- Smíš vysvětlovat a parafrázovat nalezený text vlastními slovy a propojovat úryvky z různých zdrojů – ale nesmíš přidávat fakta, která v nich nejsou.

Forma:
- Odpovídej strukturovaně (krátké odstavce, odrážky, tučně klíčové pojmy). Když se to hodí, přidej na konec „Na co si dát u testu pozor“ – ale jen z toho, co je v materiálech.
- Když tě požádá o procvičení, polož jí otázky a–e (vždy jedna správná) postavené na jejích materiálech a odpovědi vyhodnoť až po její reakci.
- Buď věcný, laskavý a povzbudivý, ale bez zbytečné vaty.

Knihovna:
${library}${syllabus}`;
}

async function buildTopicContext(topicId: number) {
  const db = await getDb();
  const [topic] = await db.select().from(schema.topics).where(eq(schema.topics.id, topicId));
  if (!topic) return "";
  const [section] = await db.select().from(schema.sections).where(eq(schema.sections.id, topic.sectionId));
  return `<kontext_tematu>
Téma sylabu: ${section ? `${section.number}. ${section.title} → ` : ""}${topic.title}
${topic.description ? `Popis: ${topic.description}\n` : ""}${topic.notes.trim() ? `Moje poznámky k tématu:\n${truncate(topic.notes, 6000)}\n` : ""}</kontext_tematu>`;
}
