// Papa Duck - Edge Function "keepa-history" v1 (2026-12-13). Papa Duck: "Yes please" to adding Romer the Roamer's Keepa lesson
// ("The Keepa Graph Is The Secret to Finding $100+ Profit Selling Books on Amazon") to Scout:
//   * every drop in the sales-rank line is a sale; the used price at that moment is roughly what it sold for
//   * zoom out to a year and ALL TIME - a rare book can sell once a year at $80+ and look dead on a 90-day view
//   * books whose rank disappeared (June 2026): watch the used-seller count - fewer sellers usually means higher prices
//   * a book that keeps going out of stock is a good sign (buyers keep coming, little competition)
// Called by pipeline.scout_call when Scout is about to say PASS / GOODWILL on a book that is on Amazon. Returns the history summary and,
// when it shows real sales at a worthwhile price, flag = true with a one-line note for Papa Duck.
// POST { asin?, isbn?, min?: his listing minimum (default 12) }. Auth: x-backup-secret = backup.config cron_secret, or pin = scout_pin.
// Keepa: 1 token per call (history, no offers). Skips when Keepa has fewer than 5 tokens left.
import postgres from "npm:postgres@3.4.4";
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const KMIN = 21564000;                                  // Keepa minutes -> unix: (k + 21564000) * 60000
const toMs = (k: number) => (k + KMIN) * 60000;
const DAY = 86400000;
function pairs(a: any): [number, number][] { const o: [number, number][] = []; if (!Array.isArray(a)) return o; for (let i = 0; i + 1 < a.length; i += 2) o.push([toMs(a[i]), a[i + 1]]); return o; }
function at(series: [number, number][], t: number): number {   // value in effect at time t (last point at or before t)
  let v = -1; for (const [ts, val] of series) { if (ts > t) break; v = val; } return v;
}
const q = (xs: number[], f: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))]; };
const med = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = (x: number) => Math.round(x * 100) / 100;

Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const body = await req.json().catch(() => ({}));
    const cfg = Object.fromEntries((await sql`select key, value from backup.config where key in ('cron_secret', 'scout_pin', 'keepa_key')`).map((r: any) => [r.key, r.value]));
    if (req.headers.get("x-backup-secret") !== cfg.cron_secret && String(body.pin || "") !== String(cfg.scout_pin || "-")) return json({ error: "not allowed" }, 403);
    if (!cfg.keepa_key) return json({ ok: false, error: "no Keepa key" });
    const asin = String(body.asin || "").trim(), isbn = String(body.isbn || "").replace(/[^0-9Xx]/g, "");
    if (!asin && !isbn) return json({ ok: false, error: "no asin or isbn" });
    const min = Number(body.min) || 12;
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 8000);
    const url = `https://api.keepa.com/product?key=${encodeURIComponent(cfg.keepa_key)}&domain=1&${asin ? "asin=" + encodeURIComponent(asin) : "code=" + isbn}&history=1`;
    const r = await fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(timer));
    const j = await r.json();
    const p = j?.products?.[0];
    if (!p || !Array.isArray(p.csv)) return json({ ok: false, error: "not found on Keepa", tokens: j?.tokensLeft ?? null });
    const now = Date.now();
    const rank = pairs(p.csv[3]), used = pairs(p.csv[2]), usedCount = pairs(p.csv[12]);
    // sales = the rank line dropping (improving) by 20% or more; drops within 12 hours count once
    const sales: { t: number; price: number | null }[] = [];
    let prev = -1, lastSale = 0;
    for (const [t, v] of rank) {
      if (v <= 0) continue;
      if (prev > 0 && v <= prev * 0.8 && t - lastSale > 12 * 3600000) {
        const u = at(used, t);
        sales.push({ t, price: u > 0 ? r2(u / 100) : null });
        lastSale = t;
      }
      prev = v;
    }
    const yr = sales.filter((s) => s.t >= now - 365 * DAY);
    const p365 = yr.map((s) => s.price).filter((x): x is number => x != null);
    const pAll = sales.map((s) => s.price).filter((x): x is number => x != null);
    const years = new Set(sales.map((s) => new Date(s.t).getUTCFullYear()));
    const firstYear = sales.length ? new Date(sales[0].t).getUTCFullYear() : null;
    // out of stock this year: used price going from a price to none (-1)
    let oos = 0, wasIn = false;
    for (const [t, v] of used) { if (t < now - 365 * DAY) { wasIn = v > 0; continue; } if (wasIn && v <= 0) oos++; wasIn = v > 0; }
    const rankNow = rank.length ? rank[rank.length - 1][1] : -1;
    const rankGone = !(rankNow > 0);
    const offNow = usedCount.length ? usedCount[usedCount.length - 1][1] : null;
    const off180 = usedCount.length ? at(usedCount, now - 180 * DAY) : null;
    const usedNow = used.length && used[used.length - 1][1] > 0 ? r2(used[used.length - 1][1] / 100) : null;

    const out: any = {
      ok: true, asin: p.asin, tokens: j.tokensLeft ?? null,
      sales365: yr.length, salesAll: sales.length, years: years.size, first_year: firstYear,
      sold365_low: q(p365, 0.25), sold365_high: q(p365, 0.75), sold365_median: med(p365),   // middle half, so one odd sale doesn't skew it
      soldAll_high: pAll.length ? Math.max(...pAll) : null, soldAll_median: med(pAll), soldAll_q75: q(pAll, 0.75),
      last_sale: sales.length ? new Date(sales[sales.length - 1].t).toISOString().slice(0, 10) : null,
      oos365: oos, rank_now: rankNow > 0 ? rankNow : null, rank_gone: !!rankGone,
      used_offers_now: offNow != null && offNow >= 0 ? offNow : null, used_offers_180d: off180 != null && off180 >= 0 ? off180 : null, used_now: usedNow,
    };
    // the call: real sales at a worthwhile price
    const bits: string[] = [];
    let flag = false;
    if (yr.length >= 2 && out.sold365_median != null && out.sold365_median >= min) {
      flag = true;
      bits.push(`sold ${yr.length} time${yr.length > 1 ? "s" : ""} in the last year, usually $${out.sold365_low.toFixed(2)}–$${out.sold365_high.toFixed(2)} (middle $${out.sold365_median.toFixed(2)})`);
    }
    // rare books: few sales spread over years, at a good price most of the time (median, not one lucky sale)
    if (sales.length >= 3 && years.size >= 2 && out.soldAll_median != null && out.soldAll_median >= Math.max(20, min * 1.5)) {
      flag = true;
      bits.push(`${sales.length} sales since ${firstYear}, middle price $${out.soldAll_median.toFixed(2)}, up to $${out.soldAll_high.toFixed(2)}`);
    }
    if (flag && oos >= 3) bits.push(`goes out of stock often (${oos} times this year)`);
    if (out.rank_gone && out.used_offers_now != null && out.used_offers_180d != null && out.used_offers_now < out.used_offers_180d && usedNow != null && usedNow >= min) {
      flag = true;
      bits.push(`no sales rank now, but used sellers fell from ${out.used_offers_180d} to ${out.used_offers_now} (fewer sellers usually means higher prices; cheapest used $${usedNow.toFixed(2)})`);
    }
    out.flag = flag;
    out.line = flag ? "Amazon history (Keepa): " + bits.join("; ") + ". Price it near what it actually sold for, not the asking price." : "";
    return json(out);
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 300) });
  } finally { await sql.end({ timeout: 3 }); }
});
