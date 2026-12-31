// Papa Duck - Edge Function "amazon-price" v12 (2026-12-30). PER-BOOK FLOOR. Papa Duck (Life of Fred PD-0346 went $25.99 -> $7.99 on
//   Amazon and sold for a 49c profit while eBay was $27.99 and its July season is ~$20-24): "the book should be at 28" ... "this should be
//   the case for all vinted books, can you fix those that are out there, I dont want to loose money" ... "it needs to be run and fixed stat".
//   Floor (never priced under it, and raised straight to it - no +20%/run cap):
//     - Vinted books (Book Station vendor Vinted): the eBay list price (Airtable Listed Price, else the price sent) - also never under
//       its Duck Hunter season target.
//     - every other book: the book's own minimum from Drafts (pricing.min, the eBay offer floor), never under $9.95.
//   Like the commercial repricers: when a competitor is cheaper the book just waits at its floor.
// Papa Duck - Edge Function "amazon-price" v11 (2026-12-16; v1 2026-10-26).
// v11 (2026-12-16): the $10 fee gap is now a switch, config amazon_fba_fee_gap (off = gone). Amazon drops Low-Price FBA rates for
//   Media from 2027-01-15; Papa Duck: "yes change automatically Dec 31" -> cron pd-fba-2027-switch turns it off and sets
//   amazon_fba_min 10.99 on 2026-12-31.
// (v10 header follows)
// Papa Duck - Edge Function "amazon-price" v10 (2026-12-13; v1 2026-10-26). Papa Duck: "yes give amazon its own price and change there please".
// Amazon gets its OWN price, separate from eBay / AbeBooks / Etsy:
//   competitors' lowest USED price for the same ASIN (our own offer left out) + $0.50, rounded UP to .99
//   -> never the lowest (his rule), never under the Amazon minimum (config amazon_min, default $7.99).
//   Sanity: if that would be more than 3x the eBay price, nothing changes and the row is flagged for Claude.
//   No other used seller -> keep the eBay price.
// v3 (2026-10-29, PD-3590): a RAISE is capped at +20% per run (config amazon_max_raise_pct, default 20).
// v4 (2026-10-30): once Amazon flags a book for a pricing error, pipeline.amazon_price_ceiling holds its price down.
// v6 (2026-11-14, PD-3681) RULE CU - Papa Duck: "go ahead and take it off amazon if there is ever an issue of price take it off
//   make the rule please" ... "automatically". A merchant listing Amazon switched off for a PRICING error is now TAKEN OFF
//   Amazon right away (DELETE listing; it stays on eBay / AbeBooks / Etsy at his price). No more re-pricing lower to reinstate it.
//   A 'handled' note goes on the Launch Pad and open pricing-error notes for that book are closed.
// v7 (2026-11-23, PD-3768): price_error:true now ALWAYS takes it off, even when the API still says BUYABLE. Before, a
//   pricing-error SKU the API showed as BUYABLE fell through to normal re-pricing ($25.99 -> $30.99) instead of removal.
// v8 (2026-11-23, PD-3768) - Papa Duck "Yes" to: stop Amazon raising a book more than a few dollars above its eBay price.
//   A RAISE never goes above eBay price + config amazon_max_over_ebay (default $3.00), rounded down to .99. PD-3768 was raised
//   $25.99 -> $30.99 (other seller $29.99 + 50c) and Amazon switched it off as a suspected pricing error. Prices already above
//   that line are not lowered by this rule (only raises are held).
// v9 (2026-12-13) - Papa Duck "Yes. We are doing this for Amazon" (after Romer the Roamer's repricing video) + "My Amazon sales are dismal".
//   1. LANDED price: buyers compare price + shipping. v8 put our ITEM price at the other seller's landed price + 50c, so with our
//      shipping credit on top we sat about $4.50 above them. Now we compare landed to landed (our shipping read from our own offer).
//   2. CONDITION: our copy is compared with copies in the SAME OR BETTER condition (a Like New copy is not priced against Acceptable).
//      New books are compared with New offers (v8 compared them with Used).
//   3. AGE steps (days since first listed on Amazon):
//        0-30  fresh : the Used buy box or the cheapest same-or-better-condition copy, whichever is HIGHER;
//                      if nobody else has our condition or better: 20% above the buy box (or above the cheapest copy).
//        31-90       : match the buy box (no buy box: cheapest same-or-better copy, else cheapest copy + 50c).
//        91+   slow  : match the cheapest copy to move it.
//      Never under the cheapest other copy (landed), never under the Amazon minimum. Rounded to .99.
//   All v3-v8 guards stay: +20% raise cap per run, never raised more than $3 over eBay, pricing-error ceiling, Rule CU, 3x-eBay flag.
//   config amazon_v9 = 'on' uses these rules on live runs; anything else = the v8 rule (dry runs always show the v9 rule).
// v10 (2026-12-13) - Papa Duck "Yes make that our new policy" (FBA books on the same rules; 2 of ~46 FBA books sold in 6 weeks because
//   FBA prices were set once at send time - Rule CM, list + $3 - and never moved):
//   * FBA books in shipped boxes (pipeline.fba_items 'ready' + fba_ship 'done') are repriced with the v9 rules; landed = our price
//     (Amazon ships free), age = days since the box label. config amazon_fba_reprice = 'on' (anything else = FBA left alone).
//   * FBA floor config amazon_fba_min (default $8.99). Raises: +20% per run and never above 1.5x the starting FBA price.
//   * The $10 fee gap: Amazon's Low-Price FBA rate (about $0.86 cheaper fulfilment) applies under $10, so an FBA price of
//     $10.00-$10.99 nets no more than $9.99 (and sells slower) -> it is set to $9.99.
//   * An FBA pricing error is never "taken off" (that would strand the stock) - left to pipeline.fba_issue_check().
//   * Books whose last check said "not on Amazon any more" are skipped until they are listed again (they were eating the
//     40-a-run budget). Cron moved to hourly (each book about every 6-8 hours).
// Only touches our MERCHANT listings and (v10) FBA books in shipped boxes.
// Results -> pipeline.amazon_prices. POST {} = do up to `max` books not priced in the last `hours` (default 40 / 6h);
// {"dry":true} = work out the prices, change nothing; {"pds":["PD-1"]} = just these (the hours filter is skipped);
// {"pds":[...],"price_error":true} = Amazon emailed a pricing error for these SKUs -> take them off.
// Auth: x-backup-secret.
import postgres from "npm:postgres@3.4.4";
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o, null, 1), { status: s, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const HOST = "https://sellingpartnerapi-na.amazon.com", MKT = "ATVPDKIKX0DER";
const r2 = (x: number) => Math.round(x * 100) / 100;
const down99 = (x: number) => Math.max(0.99, Math.floor(x + 0.01) - 0.01);   // 25.19 -> 24.99
const near99 = (x: number) => Math.max(0.99, Math.round(x + 0.01) - 0.01);   // 12.40 -> 11.99, 12.60 -> 12.99
const up99 = (x: number) => Math.max(0.99, Math.ceil(x + 0.01 - 1e-9) - 0.01); // 7.50 -> 7.99
const RANK: Record<string, number> = { poor: 0, acceptable: 1, good: 2, very_good: 3, verygood: 3, like_new: 4, likenew: 4, mint: 4, collectible: 4, new: 5 };
const rankOf = (c: string) => RANK[String(c || "").toLowerCase().replace(/^used_|^new_/, "").replace(/\s+/g, "_")] ?? 2;

Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  const t0 = Date.now(); const log: any[] = [];
  try {
    const [cfg] = await sql`select value from backup.config where key = 'cron_secret'`;
    if (req.headers.get("x-backup-secret") !== cfg?.value) return json({ error: "not allowed" }, 403);
    const body = await req.json().catch(() => ({}));
    const dry = !!body.dry, max = Number(body.max || 40);
    const pdFilter: string[] | null = body.pds || null;
    const hours = pdFilter || body.all ? 0 : Number(body.hours || 6), offset = Number(body.offset || 0);   // v9: {"all":true,"offset":n} for previews
    const conf = Object.fromEntries((await sql`select key, value from pipeline.config`).map((r: any) => [r.key, r.value]));
    const minAmz = Number(conf.amazon_min) || 7.99, over = Number(conf.amazon_over_low) || 0.5;
    const maxRaise = (Number(conf.amazon_max_raise_pct) || 20) / 100;
    const overEbay = conf.amazon_max_over_ebay != null && conf.amazon_max_over_ebay !== "" ? Number(conf.amazon_max_over_ebay) : 3;   // v8
    const v9 = dry || conf.amazon_v9 === "on" || body.v9 === true;   // v9
    const fbaOn = v9 && (conf.amazon_fba_reprice === "on" || body.fba === true);   // v10
    const fbaMin = Number(conf.amazon_fba_min) || 8.99;
    const feeGap = conf.amazon_fba_fee_gap !== "off";   // v11: switch (Amazon ends Low-Price FBA for Media on 2027-01-15)
    const A = JSON.parse((await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`)[0].decrypted_secret).amazon;
    const lr = await fetch("https://api.amazon.com/auth/o2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: A.refresh_token, client_id: A.client_id, client_secret: A.client_secret }).toString() });
    const tok = (await lr.json()).access_token; if (!tok) throw new Error("Amazon login failed");
    const api = async (method: string, path: string, b?: unknown) => {
      for (let a = 0; a < 5; a++) {
        const r = await fetch(HOST + path, { method, body: b ? JSON.stringify(b) : undefined,
          headers: { "x-amz-access-token": tok, "Content-Type": "application/json", Accept: "application/json", "User-Agent": "PapaDuckCloud/10 (Language=TypeScript)" } });
        const t = await r.text();
        if (r.status === 429 || r.status >= 500) { await sleep(2500 * (a + 1)); continue; }
        let j: any = {}; try { j = JSON.parse(t || "{}"); } catch { /* raw */ }
        return { status: r.status, j, raw: t };
      }
      return { status: 429, j: {}, raw: "busy" };
    };
    const ceil = Object.fromEntries((await sql`select pd, ceiling from pipeline.amazon_price_ceiling`).map((r: any) => [r.pd, Number(r.ceiling)]));
    const rows: any[] = await sql`
      with s as (select distinct on (i.pd) i.pd, (i.payload->>'price')::numeric ebay_price, i.payload->>'asin' asin, i.payload->>'cond' cond from pipeline.send_items i
                 join pipeline.send_jobs j on j.id = i.job_id where j.channel = 'amazon' and j.test = false and i.state = 'done' order by i.pd, i.id desc),
           f as (select i.pd, min(j.created_at) first_at, max(j.created_at) last_at from pipeline.send_items i join pipeline.send_jobs j on j.id = i.job_id
                 where j.channel = 'amazon' and j.test = false and i.state = 'done' group by i.pd),
           m as (select s.pd, s.ebay_price, s.asin, s.cond, f.first_at, f.last_at, false fba from s join f using (pd)),
           b as (select distinct on (fi.pd) fi.pd, fi.price ebay_price, fi.asin, fi.cond, coalesce(sh.label_at, fi.created_at) first_at,
                        coalesce(sh.label_at, fi.created_at) last_at, true fba
                 from pipeline.fba_items fi join pipeline.fba_ship sh on sh.box = fi.box and sh.state = 'done'
                 where fi.status = 'ready' and ${fbaOn} order by fi.pd, fi.id desc),
           u as (select * from m where pd not in (select pd from b) union all select * from b),
           g as (select distinct on (pd) pd, state, checked_at from pipeline.amazon_prices where not dry order by pd, checked_at desc)
      select u.*, floor(extract(epoch from now() - u.first_at) / 86400)::int age, fl.vinted, fl.min_p, fl.ebay_now, fl.hold_target from u left join g using (pd)
      left join lateral (select coalesce(d.answers->'station'->>'vendor','') ilike '%vinted%' vinted, nullif(d.pricing->>'min','')::numeric min_p,
          (select nullif(r.fields->>'Listed Price','')::numeric from backup.airtable_records r where r.table_id = 'tblKxgB4q7v9SPqze' and not coalesce(r.deleted_in_airtable,false)
             and upper(r.fields->>'Tracking Number') = upper(u.pd) limit 1) ebay_now,
          (select max(h.target) from hunter.holds h where upper(h.pd) = upper(u.pd)) hold_target
        from pipeline.drafts d where upper(d.pd) = upper(u.pd) order by d.id desc limit 1) fl on true
      where (${pdFilter}::text[] is null or u.pd = any(${pdFilter}::text[]))
        and (${pdFilter}::text[] is not null or g.state is distinct from 'gone' or g.checked_at < u.last_at)
        and (${hours} = 0 or not exists (select 1 from pipeline.amazon_prices p where p.pd = u.pd and p.checked_at > now() - make_interval(hours => ${hours}) and not p.dry))
      order by u.pd limit ${max} offset ${offset}`;
    for (const r of rows) {
      if (Date.now() - t0 > 120000) break;
      const out: any = { pd: r.pd, asin: r.asin, ebay: Number(r.ebay_price), fba: !!r.fba };
      try {
        const path = `/listings/2021-08-01/items/${A.seller_id}/${encodeURIComponent(r.pd)}`;
        const g = await api("GET", path + "?" + new URLSearchParams({ marketplaceIds: MKT, includedData: "summaries,offers,fulfillmentAvailability,issues", issueLocale: "en_US" }));
        if (g.status === 404) { out.result = "not on Amazon any more (sold or removed)"; out.state = "gone"; }
        else {
          const s = g.j.summaries?.[0] || {}, st: string[] = s.status || [];
          const fc = g.j.fulfillmentAvailability?.[0]?.fulfillmentChannelCode || "DEFAULT";
          out.asin = out.asin || s.asin; out.cur = Number(g.j.offers?.[0]?.price?.amount || 0);
          const issues = (g.j.issues || []).map((i: any) => `${i.code || ""} ${(i.categories || []).join(",")} ${i.message || ""}`).join(" | ");
          // switched off for a (suspected) pricing error: Amazon's issues say so (and it is not buyable), OR the caller saw Amazon's
          // pricing-error email for this SKU (body.price_error - the hourly email watch). v7: price_error wins even if the API says BUYABLE.
          const priceOff = (!st.includes("BUYABLE") && /pric|18555|INVALID_PRICE/i.test(issues)) || !!body.price_error;
          const isFba = fc !== "DEFAULT";
          if (isFba && !fbaOn) { out.result = "FBA - not touched"; out.state = "skip"; }
          else if (isFba && priceOff) { out.result = "FBA pricing error - not taken off (stock is at Amazon); fba_issue_check handles it"; out.state = "skip"; }
          else if (priceOff) {
            // RULE CU (2026-11-14): any Amazon pricing error -> take it off Amazon at once (stays on the other stores).
            out.why = `Amazon switched it off for a pricing error (${(issues || "pricing-error email").slice(0, 300)})`;
            if (dry) { out.state = "dry"; out.result = "would take it off Amazon (pricing error)"; }
            else {
              const del = await api("DELETE", path + "?" + new URLSearchParams({ marketplaceIds: MKT }));
              const ok = del.j.status === "ACCEPTED";
              out.state = ok ? "removed" : "error";
              out.result = ok ? "taken off Amazon (pricing error) - stays on eBay" : "tried to take it off Amazon, refused: " + del.raw.slice(0, 160);
              if (ok) {
                const price = out.cur > 0 ? " at $" + out.cur.toFixed(2) : "";
                await sql`select pipeline.alert_add('Amazon', ${r.pd + ": taken off Amazon (pricing error)"}, ${"Amazon switched it off for a suspected pricing error" + price + ". Taken off Amazon automatically - it stays on eBay and your other stores. Nothing to do."}, ${r.pd}, null, 'handled', ${"amzpriceoff:" + r.pd})`.catch(() => null);
                await sql`update pipeline.alerts set done_at = now() where pd = ${r.pd} and done_at is null and kind <> 'handled' and title ilike '%pricing error%'`.catch(() => null);
              } else {
                await sql`select pipeline.alert_add('Amazon', ${r.pd + ": Amazon pricing error - could not take it off"}, ${"Amazon switched it off for a pricing error and Claude could not remove it: " + del.raw.slice(0, 160) + ". Remove it in Seller Central."}, ${r.pd}, null, 'urgent', ${"amzpriceofffail:" + r.pd + ":" + new Date().toISOString().slice(0, 10)})`.catch(() => null);
              }
            }
          }
          else if (!st.includes("BUYABLE")) { out.result = "not buyable (" + (st.join(",") || "processing") + ") - not touched"; out.state = "skip"; }
          else {
            await sleep(2100);   // getItemOffers: 0.5 requests / second
            const isNew = String(r.cond || "").startsWith("new");
            const o = await api("GET", `/products/pricing/v0/items/${encodeURIComponent(out.asin)}/offers?MarketplaceId=${MKT}&ItemCondition=${v9 && isNew ? "New" : "Used"}`);
            const offers: any[] = o.j.payload?.Offers || [];
            const landed = (x: any) => Number(x.ListingPrice?.Amount || 0) + Number(x.Shipping?.Amount || 0);
            const mine = offers.find((x) => x.SellerId === A.seller_id);
            const oth = offers.filter((x) => x.SellerId !== A.seller_id && landed(x) > 0);
            const others = oth.map(landed);
            out.low = others.length ? Math.min(...others) : null; out.sellers = others.length;
            let want: number;
            if (out.low == null) { want = Math.max(isFba ? fbaMin : minAmz, out.ebay); out.why = "no other " + (isNew && v9 ? "new" : "used") + " seller - eBay price kept (never under the Amazon minimum)"; }
            else if (v9) {
              // v9: landed-to-landed, condition-aware, steps down with age
              const ship = isFba ? 0 : mine ? Number(mine.Shipping?.Amount || 0) : (conf.amazon_ship_credit != null && conf.amazon_ship_credit !== "" ? Number(conf.amazon_ship_credit) : 3.99);
              const our = isNew ? 5 : rankOf(r.cond);
              const bbRow = (o.j.payload?.Summary?.BuyBoxPrices || []).find((b: any) => String(b.condition || "").toLowerCase() === (isNew ? "new" : "used"));
              const bbWin = oth.find((x) => x.IsBuyBoxWinner);
              const bb: number | null = bbRow ? Number(bbRow.LandedPrice?.Amount || 0) || null : bbWin ? landed(bbWin) : null;
              const same = oth.filter((x) => isNew || rankOf(x.SubCondition) >= our).map(landed);
              const best: number | null = same.length ? Math.min(...same) : null;
              const age = Number(r.age ?? 0);
              let tgt: number, how: string;
              if (age <= 30) {
                if (best != null) { tgt = Math.max(bb ?? 0, best); how = `fresh (${age}d): higher of buy box ${bb != null ? "$" + bb.toFixed(2) : "-"} / best same-or-better copy $${best.toFixed(2)}`; }
                else { tgt = (bb ?? out.low) * 1.2; how = `fresh (${age}d): nobody else at ${String(r.cond || "").replace(/^used_/, "")} or better -> 20% over ${bb != null ? "buy box $" + bb.toFixed(2) : "cheapest $" + out.low.toFixed(2)}`; }
              } else if (age <= 90) {
                if (bb != null) { tgt = bb; how = `${age}d: match buy box $${bb.toFixed(2)}`; }
                else if (best != null) { tgt = best; how = `${age}d: no buy box - match best same-or-better copy $${best.toFixed(2)}`; }
                else { tgt = out.low + over; how = `${age}d: no buy box - cheapest $${out.low.toFixed(2)} + $${over.toFixed(2)}`; }
              } else { tgt = out.low; how = `slow (${age}d): match cheapest $${out.low.toFixed(2)}`; }
              tgt = Math.max(tgt, out.low);
              want = near99(tgt - ship);
              if (want + ship < out.low - 0.005) want = up99(out.low - ship);
              want = Math.max(isFba ? fbaMin : minAmz, want);
              out.bb = bb; out.best = best; out.ship = ship; out.age = age;
              out.why = `${how} -> landed $${tgt.toFixed(2)} - our shipping $${ship.toFixed(2)} = $${want.toFixed(2)}`;
              if (want > out.ebay * 3) { out.state = "flag"; out.result = `would be $${want.toFixed(2)}, over 3x the eBay price - not changed, Claude to look`; }
            }
            else {
              want = Math.max(minAmz, Math.ceil(out.low + over) - 0.01);
              out.why = `lowest other used $${out.low.toFixed(2)} + $${over.toFixed(2)} -> $${want.toFixed(2)}`;
              if (want > out.ebay * 3) { out.state = "flag"; out.result = `would be $${want.toFixed(2)}, over 3x the eBay price - not changed, Claude to look`; }
            }
            if (out.cur > 0 && want > out.cur * (1 + maxRaise)) {
              const cap = Math.max(isFba ? fbaMin : minAmz, down99(out.cur * (1 + maxRaise)));
              if (cap > out.cur) { out.why += ` · raise capped at +${Math.round(maxRaise * 100)}% this run -> $${cap.toFixed(2)} (keeps climbing next run)`; want = cap; }
            }
            // v8: a raise never goes more than $overEbay above the eBay price (prices already above that line are left alone, not lowered)
            if (isFba && out.ebay > 0 && want > out.cur && want > out.ebay * 1.5) {
              const held = Math.max(out.cur, down99(out.ebay * 1.5));
              out.why += ` · held at $${held.toFixed(2)} (FBA never raised above 1.5x its starting price $${out.ebay.toFixed(2)})`;
              want = held; if (out.state === "flag") out.state = undefined;
            }
            if (!isFba && out.ebay > 0 && want > out.cur) {
              const lineE = Math.max(minAmz, down99(out.ebay + overEbay));
              if (want > lineE) {
                const held = Math.max(out.cur, lineE);
                out.why += ` · held at $${held.toFixed(2)} (never raised more than $${overEbay.toFixed(2)} over the eBay price $${out.ebay.toFixed(2)})`;
                want = held; if (out.state === "flag") out.state = undefined;
              }
            }
            // v12: per-book floor (see header). Applied after the raise caps so a book under its floor goes straight back up.
            {
              const eb = Number(r.ebay_now) > 0 ? Number(r.ebay_now) : out.ebay;
              const floorP = r.vinted ? Math.max(eb || 0, Number(r.hold_target) || 0, 9.95) : Math.max(Number(r.min_p) || 0, 9.95);
              out.floor = r2(floorP);
              if (want < floorP - 0.005) { want = floorP; out.why += ` · floor $${floorP.toFixed(2)} (${r.vinted ? "Vinted book: its eBay price" + (Number(r.hold_target) > eb ? " / season target" : "") : "its own minimum"}) - waits there rather than going lower`; if (out.state === "flag") out.state = undefined; }
            }
            if (ceil[r.pd] != null && want > ceil[r.pd]) {
              out.why += ` · held at $${ceil[r.pd].toFixed(2)} (Amazon flagged this book for a pricing error before - never raised above that)`;
              want = Math.max(minAmz, ceil[r.pd]); if (out.state === "flag") out.state = undefined;
            }
            // v10: the $10 fee gap - an FBA price of $10.00-$10.99 nets no more than $9.99 (Low-Price FBA rate under $10)
            if (v9 && isFba && feeGap && want >= 10 && want <= 10.995) { want = Math.max(9.99, fbaMin); out.why += " · $10 fee gap -> $9.99 (Low-Price FBA rate is about $0.86 cheaper under $10)"; }
            want = r2(want); out.new = want;
            if (!out.state) {
              if (Math.abs(want - out.cur) < 0.005) { out.state = "same"; out.result = "already right"; }
              else if (dry) { out.state = "dry"; out.result = `would change $${out.cur.toFixed(2)} -> $${want.toFixed(2)}`; }
              else {
                const p = await api("PATCH", path + "?" + new URLSearchParams({ marketplaceIds: MKT, issueLocale: "en_US" }), { productType: s.productType || "ABIS_BOOK",
                  patches: [{ op: "replace", path: "/attributes/purchasable_offer", value: [{ audience: "ALL", currency: "USD", marketplace_id: MKT, our_price: [{ schedule: [{ value_with_tax: want }] }] }] }] });
                if (p.j.status === "ACCEPTED") { out.state = "changed"; out.result = `$${out.cur.toFixed(2)} -> $${want.toFixed(2)}`; }
                else { out.state = "error"; out.result = "Amazon refused: " + p.raw.slice(0, 200); }
              }
            }
          }
        }
      } catch (e) { out.state = "error"; out.result = String((e as Error).message).slice(0, 200); }
      log.push(out);
      await sql`insert into pipeline.amazon_prices (pd, asin, ebay_price, old_price, low_other, new_price, state, note, dry)
        values (${r.pd}, ${out.asin || null}, ${out.ebay}, ${out.cur || null}, ${out.low ?? null}, ${out.new ?? null}, ${out.state}, ${(out.why ? out.why + " · " : "") + (out.result || "")}, ${dry})`;
    }
    return json({ ok: true, dry, done: log.length, left: rows.length - log.length, secs: Math.round((Date.now() - t0) / 1000), log });
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 400), log }, 500);
  } finally { await sql.end({ timeout: 3 }); }
});
