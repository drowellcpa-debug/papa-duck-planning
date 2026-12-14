// Papa Duck - Edge Function "scout-shelf" v1 (2026-12-13). Papa Duck (after Romer the Roamer's shelf-scan video): "how do I know what
// shelf to go to. also he shows listing price on the book to pull". Scout's shelf reader, moved out on its own so it can also say WHERE
// each spine sits on the photo (book x %, shelf y %) - Scout v21 draws a price tag on every book to pull. pipeline.scout_call sends
// action 'shelf' here; every other Scout action still goes to the "scout" function (v36). Same answer shape as scout's shelf action + x / y.
// v2 (2026-12-13, Papa Duck "Yes add dvd and cd please"): body.media = "books" (default) | "dvd" | "cd" | "games" - the same reader for
//   DVD / Blu-ray, music CD and video-game cases. Each item comes back with title (+ "author" = artist / studio / platform) and format.
// Auth: body.pin = backup.config.scout_pin. Secret: ANTHROPIC_API_KEY. Model: pipeline.config shelf_model, else claude_model.
import postgres from "npm:postgres@3.4.4";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function claude(model: string, content: any, maxTokens = 1500): Promise<any> {
  let last = "", temp = true;
  for (let a = 1; a <= 3; a++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
      headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: maxTokens, ...(temp ? { temperature: 0 } : {}), messages: [{ role: "user", content }] }) });
    const j = await r.json();
    if (r.ok) {
      const raw = (j.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").replace(/```json|```/g, "").trim();
      try { return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { last = "answer was not JSON"; continue; }
    }
    last = `${r.status} ${JSON.stringify(j).slice(0, 200)}`;
    if (r.status === 400 && temp && /temperature/i.test(last)) { temp = false; continue; }   // newer models take no temperature
    if (r.status === 429 || r.status >= 500) { await sleep(3000 * a); continue; }
    break;
  }
  throw new Error("Claude call failed: " + last);
}
const MEDIA: Record<string, { what: string; who: string; fmt: string; extra: string }> = {
  dvd: { what: "DVD and Blu-ray movie or TV cases", who: "studio or main actor if printed, else empty", fmt: "DVD | Blu-ray | 4K | Box set | VHS | Other",
         extra: "Use the movie or show title exactly as printed (with season number for TV). A Blu-ray case is usually blue-topped; say Blu-ray only when you can see it." },
  cd: { what: "music CD cases", who: "the artist or band", fmt: "CD | Box set | Cassette | Other", extra: "Title = the album name. Put the artist in author." },
  games: { what: "video game cases", who: "the console or platform (e.g. PS2, Xbox 360, Nintendo DS)", fmt: "Game | Other", extra: "Title = the game name. Put the platform in author." },
};
const shelfPrompt = (media: string) => {
  const m = MEDIA[media];
  if (!m) return SHELF_PROMPT;
  return SHELF_PROMPT.replace("This photo shows one or two shelves of books, spines out.", `This photo shows one or two shelves of ${m.what}, spines out.`)
    .replace("Read EVERY spine", `Read EVERY case spine (${m.extra})`).replace('"author":""', '"author":"' + m.who + '"')
    .replace('"format":"Hardcover | Paperback | Other"', '"format":"' + m.fmt + '"')
    .replace("Include every book you can see", "Include every case you can see").replace("Books lying flat", "Cases lying flat");
};
const SHELF_PROMPT = `Papa Duck is in a thrift store looking at a bookshelf. This photo shows one or two shelves of books, spines out.
Read EVERY spine on each shelf, in order from LEFT to RIGHT. Shelves go from top to bottom (shelf 1 is the top shelf in the photo).
Include every book you can see, even ones you cannot read, so the positions stay correct for counting. For an unreadable spine give title "" and readable false, with a short look note (color, thickness).
Books lying flat or stacked sideways: list each one in the order they sit, with note "lying flat".
Never invent a title. If you can read part of it, give just that part and readable "partial".
Also say WHERE each spine sits in the photo so a price tag can be drawn on it: "x" = the middle of that spine, as a percent of the photo's
width (0 = left edge, 100 = right edge); and for each shelf "y" = the middle height of that row of spines, as a percent of the photo's height
(0 = top, 100 = bottom). Whole numbers are fine.
Respond with ONLY JSON, no fences:
{"shelves":[{"shelf":1,"y":30,"books":[{"pos":1,"x":4,"title":"","author":"","readable":"yes | partial | no","look":"short color/size note","format":"Hardcover | Paperback | Other"}]}],
 "notes":"one short line about the photo (glare, too far, cut off)"}`;
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const t0 = Date.now();
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const body = await req.json().catch(() => ({}));
    const [pin] = await sql`select value from backup.config where key = 'scout_pin'`;
    if (!pin || String(body.pin || "") !== pin.value) return json({ error: "Wrong PIN" }, 403);
    const cm = Object.fromEntries((await sql`select key, value from pipeline.config where key in ('shelf_model', 'claude_model')`).map((r: any) => [r.key, r.value]));
    const shots: any[] = Array.isArray(body.images) ? body.images.filter((x: any) => x && x.data).slice(0, 4) : [];
    if (!shots.length && body.image) shots.push({ data: body.image, mt: body.mt });
    if (!shots.length && typeof body.url === "string" && /^https:\/\/raw\.githubusercontent\.com\/drowellcpa-debug\//.test(body.url)) {   // test photos only
      const buf = new Uint8Array(await (await fetch(body.url)).arrayBuffer()); let bin = ""; for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode(...buf.subarray(i, i + 32768));
      shots.push({ data: btoa(bin), mt: "image/jpeg" });
    }
    if (!shots.length) return json({ error: "No photo" }, 400);
    const out: any = await claude(cm.shelf_model || cm.claude_model || "claude-sonnet-4-6", [
      ...shots.map((x) => ({ type: "image", source: { type: "base64", media_type: x.mt || "image/jpeg", data: x.data } })),
      { type: "text", text: (shots.length > 1 ? `These ${shots.length} photos are different shelves. Number the shelves across all photos in order: photo 1 first (top to bottom), then photo 2.\n\n` : "") + shelfPrompt(String(body.media || "books")) },
    ], 8000);
    const pct = (v: any) => { const n = Number(v); return isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null; };
    const shelves = (out.shelves || []).map((sh: any, i: number) => ({
      shelf: i + 1, y: pct(sh.y),
      books: (sh.books || []).map((b: any, k: number) => ({
        pos: k + 1, x: pct(b.x), title: String(b.title || "").trim(), author: String(b.author || "").trim(),
        readable: b.readable === true ? "yes" : String(b.readable || (b.title ? "yes" : "no")),
        look: String(b.look || ""), format: String(b.format || ""),
      })),
    }));
    return json({ ok: true, media: String(body.media || "books"), shelves, notes: String(out.notes || ""), secs: Math.round((Date.now() - t0) / 1000) });
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 300) }, 500);
  } finally { await sql.end({ timeout: 3 }); }
});
