// Papa Duck - Edge Function "hunter-backtest" (2026-11-28, one-off test). Papa Duck: "Dig deeper can you run some statistical numbers
//   and see if there is a better way" / "what I think the bookmine does is that it projects where the market will be in the season".
// READ ONLY. POST {isbns:[up to 20]} with header x-bt (one-off token, sha256 checked) -> for each book, the raw 3-year Keepa facts
//   needed to back-test season forecasts: sold points (each sales-rank drop paired with the used price + $3.99 shipping at that moment),
//   the used price line, and the used-seller count line. Nothing is written anywhere.
import postgres from "npm:postgres@3.4.4";
const KMIN = 21564000;
const HASH = "3aea6345229e51a5bfd487eccd1becc2b070cdf72971186008164336556d80ed";
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
async function sha(s: string) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
const pairs = (csv: any) => { const o: [number, number][] = []; if (!Array.isArray(csv)) return o; for (let i = 0; i + 1 < csv.length; i += 2) o.push([csv[i] + KMIN, csv[i + 1]]); return o; };
Deno.serve(async (req) => {
  if ((await sha(String(req.headers.get("x-bt") || ""))) !== HASH) return json({ error: "not allowed" }, 403);
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const b = await req.json().catch(() => ({}));
    const codes = (Array.isArray(b.isbns) ? b.isbns : []).map(String).filter((x: string) => /^\d{10,13}$/.test(x)).slice(0, 20);
    if (!codes.length) return json({ error: "no isbns" }, 400);
    const key = String((await sql`select value from backup.config where key = 'keepa_key'`)[0]?.value || "");
    const r = await fetch(`https://api.keepa.com/product?key=${encodeURIComponent(key)}&domain=1&code=${codes.join(",")}&stats=365&history=1&days=1095`, { signal: AbortSignal.timeout(60000) });
    const j = await r.json();
    const out = (j.products || []).map((p: any) => {
      const used = pairs(p.csv?.[2]), rank = pairs(p.csv?.[3]), offers = pairs(p.csv?.[12]), amz = pairs(p.csv?.[0]);
      const sold: [number, number][] = [];
      let prev: number | null = null, k = 0, cur = -1;
      for (const [t, v] of rank) {
        if (!(v > 0)) continue;
        while (k < used.length && used[k][0] <= t) { cur = used[k][1]; k++; }
        if (prev != null && v <= prev * 0.95 && cur > 0) sold.push([t, Math.round(cur + 399) / 100]);
        prev = v;
      }
      return { asin: p.asin, isbn: (p.eanList || [])[0] || "", title: String(p.title || "").slice(0, 80), sold,
        used: used.map(([t, v]) => [t, v > 0 ? Math.round(v + 399) / 100 : null]), offers: offers.map(([t, v]) => [t, v]),
        amazon: amz.map(([t, v]) => [t, v > 0 ? v / 100 : null]), drops365: p.stats?.salesRankDrops365 ?? null };
    });
    return json({ ok: true, tokensLeft: j.tokensLeft, tokensConsumed: j.tokensConsumed, products: out });
  } catch (e) { return json({ ok: false, error: String((e as Error).message || e).slice(0, 300) }, 500); }
  finally { await sql.end({ timeout: 2 }); }
});
