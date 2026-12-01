// Papa Duck - Edge Function "duck-chat" v1 (2026-12-01). The shared in-app chat "Sr Grandpa Duck" for the Book Station, Drafts and Launch Pad.
// Papa Duck: "when questions are asked of me or I need clarification can we talk in the app and have a conversation thread pop up"
//   + "dig deeper ... keep us on the same page" + "all three" + "ok build it the safe way" (= TALK AND SAVE ONLY).
// SAFE BY DESIGN: this function only READS (notes, the thread, read-only facts about a PD via pipeline.duck_context) and only WRITES
//   its own chat rows in pipeline.duck_chat. It never changes listings, prices, numbers, Airtable or the apps. Change requests are
//   saved "for Claude" (for_claude = true); Claude reads unread rows at the start of every session.
// Auth: header x-station-pass = pipeline.config station_passcode or a sorter PIN (same as drafts-api).
//   POST {op:"list"}                                   -> {ok, rows}  (last 60 messages, all apps)
//   POST {op:"say", app, about:{pd?,title?,note?}, body} -> {ok, rows}
import postgres from "npm:postgres@3.4.4";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, x-station-pass" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const MODELS = ["claude-sonnet-5", "claude-sonnet-4-6"];

async function ask(system: string, user: string): Promise<string> {
  let last = "";
  for (const model of MODELS) {
    for (let a = 1; a <= 2; a++) {
      const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(55000),
        headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model, max_tokens: 900, system, messages: [{ role: "user", content: user }] }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return (j.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
      last = `${model} ${r.status} ${JSON.stringify(j).slice(0, 160)}`;
      if (r.status === 404 || r.status === 400) break;                 // model not available on this key -> next model
      if (r.status === 429 || r.status >= 500) { await new Promise((z) => setTimeout(z, 2500 * a)); continue; }
      break;
    }
  }
  throw new Error("The helper could not answer right now (" + last + ")");
}

function parse(raw: string): { reply: string; for_claude: boolean; note: string } {
  try {
    const s = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    const o = JSON.parse(s);
    if (o && typeof o.reply === "string" && o.reply.trim()) return { reply: o.reply.trim(), for_claude: !!o.for_claude, note: String(o.note_for_claude || "").trim() };
  } catch (_) { /* fall through */ }
  return { reply: raw.replace(/```json|```/g, "").trim() || "Sorry, I didn't catch that - can you say it another way?", for_claude: false, note: "" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const pass = String(req.headers.get("x-station-pass") || "");
    const [cfg] = await sql`select value from pipeline.config where key = 'station_passcode'`;
    const [pc] = await sql`select value from pipeline.config where key = 'sorter_pins'`;
    let pins: Record<string, string> = {}; try { pins = JSON.parse(String(pc?.value || "{}")); } catch (_) { pins = {}; }
    if (!cfg || !pass || (pass !== cfg.value && !pins[pass])) return json({ ok: false, error: "bad_passcode" }, 403);
    const b = await req.json().catch(() => ({}));
    const list = async () => [...(await sql`select id, at, who, app, about, body, for_claude, note_for_claude from
        (select * from pipeline.duck_chat order by id desc limit 60) z order by id`)];

    if (b.op === "list") return json({ ok: true, rows: await list() });
    if (b.op !== "say") return json({ ok: false, error: "unknown op" }, 400);

    const body = String(b.body || "").trim().slice(0, 2000);
    if (!body) return json({ ok: false, error: "Type a message first" }, 400);
    const app = String(b.app || "").slice(0, 40) || "app";
    const about = (b.about && typeof b.about === "object") ? b.about : {};
    const [{ n }] = await sql`select count(*)::int n from pipeline.duck_chat where who = 'papa' and at > now() - interval '1 hour'`;
    if (n >= 80) return json({ ok: false, error: "That's a lot of messages this hour - give it a few minutes." }, 429);

    await sql`insert into pipeline.duck_chat (who, app, about, body) values ('papa', ${app}, ${sql.json(about)}, ${body})`;

    // facts: the PD the page is on + any PD numbers typed in the message (read-only lookups)
    const pds = new Set<string>();
    if (about.pd) pds.add(String(about.pd));
    for (const m of body.matchAll(/\bPD[- ]?(\d{3,5})\b/gi)) pds.add(m[1]);
    const facts: unknown[] = [];
    for (const p of [...pds].slice(0, 4)) { const [r] = await sql`select pipeline.duck_context(${p}) as c`; if (r?.c && Object.keys(r.c).length) facts.push(r.c); }

    const notes = await sql`select key, body from pipeline.duck_notes`;
    const note = (k: string) => String(notes.find((x: any) => x.key === k)?.body || "");
    const recent = [...(await sql`select at, who, app, body from (select * from pipeline.duck_chat order by id desc limit 17) z order by id`)].slice(0, -1);
    const thread = recent.map((r: any) => `${r.who === "papa" ? "Papa Duck" : "You"} (${r.app || "app"}): ${String(r.body).slice(0, 600)}`).join("\n");

    const system = `You are "Sr Grandpa Duck", the friendly in-app helper inside Papa Duck's book-selling apps. You share one chat thread across the Book Station, Drafts and the Launch Pad, and Claude (who builds the system) reads this thread at the start of every session - so you and Claude stay on the same page.

NOTEBOOK - how things work and his standing rules:
${note("system")}

WHAT HAPPENED LATELY:
${note("latest")}

HOW TO ANSWER:
- Warm, simple, short (usually 1-4 sentences). Plain words. If you must ask something, ask ONE question, numbered like "1 of 1".
- Only use facts from the notebook, the chat, and the BOOK FACTS below. Never invent prices, ISBNs, editions, sales or app features. If you don't know, say so and offer to save it for Claude.
- You can't change anything (listings, prices, numbers, Airtable, apps). If he asks for a change, a fix, a new feature, or something you can't answer, tell him you've saved it for Claude and set for_claude true with a clear one-line note_for_claude (include PD numbers and exactly what he wants).
- Also set for_claude true when he makes a decision Claude should act on or know about (for example "don't list PD-1234", "raise the price to $20").

Reply with ONLY JSON: {"reply":"<what he sees>","for_claude":false,"note_for_claude":""}`;
    const user = `He is in: ${app}${about.title ? ` - looking at "${String(about.title).slice(0, 120)}"` : ""}${about.pd ? ` (${about.pd})` : ""}${about.note ? `\nOn screen: ${String(about.note).slice(0, 500)}` : ""}
BOOK FACTS (read-only, from the system): ${facts.length ? JSON.stringify(facts).slice(0, 3000) : "none"}
EARLIER IN THIS CHAT:
${thread || "(nothing yet)"}

HIS NEW MESSAGE: ${body}`;

    let out: { reply: string; for_claude: boolean; note: string };
    try { out = parse(await ask(system, user)); }
    catch (e) { out = { reply: "I couldn't think just now (the cloud hiccupped). Your message is saved - try again in a minute, and Claude will see it either way.", for_claude: true, note: "Helper failed to answer: " + String((e as Error).message).slice(0, 200) }; }
    await sql`insert into pipeline.duck_chat (who, app, about, body, for_claude, note_for_claude)
      values ('duck', ${app}, ${sql.json(about)}, ${out.reply.slice(0, 4000)}, ${out.for_claude}, ${out.note.slice(0, 600) || null})`;
    return json({ ok: true, rows: await list() });
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 300) }, 500);
  } finally { await sql.end({ timeout: 2 }); }
});
