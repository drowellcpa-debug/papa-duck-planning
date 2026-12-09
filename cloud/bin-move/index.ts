// Papa Duck - Edge Function "bin-move" (2026-12-09). The Sorting Helper's 📦 Move mode.
// Papa Duck: "I want them in one sorting bin and my app can then let me scan the book tag later and move to final bin".
// Books get their PD label at the storage unit and go in 📥 Unit Sort (bin 901); later each label is scanned here and the book
// moves to its final bin (pipeline.bin_move: Quick check row + draft + preset). Same passcode / sorter PINs as station-api.
// POST {pd, bin} with header x-station-pass.
import postgres from "npm:postgres@3.4.4";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, x-station-pass" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const [cfg] = await sql`select value from pipeline.config where key = 'station_passcode'`;
    const [pc] = await sql`select value from pipeline.config where key = 'sorter_pins'`;
    let pins: Record<string, string> = {}; try { pins = JSON.parse(String(pc?.value || "{}")); } catch (_) { pins = {}; }
    const pass = String(req.headers.get("x-station-pass") || "");
    const pinWho = pass && pins[pass] ? String(pins[pass]) : "";
    if (!cfg || !pass || (pass !== cfg.value && !pinWho)) return json({ ok: false, error: "bad_passcode" }, 403);
    let b: any; try { b = await req.json(); } catch (_) { return json({ ok: false, error: "bad request" }, 400); }
    const who = pinWho || String(b.who || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 40) || "station";
    const n = Number(b.bin) > 0 ? Math.floor(Number(b.bin)) : 0;
    const [r] = await sql`select pipeline.bin_move(${String(b.pd || "")}, ${n || null}::int, ${who}) s`;
    const st: any = r.s;
    return json(st, st && st.ok === false ? 409 : 200);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e).slice(0, 300) }, 500);
  } finally { await sql.end({ timeout: 2 }); }
});
