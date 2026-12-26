// Papa Duck - Edge Function "amazon-offer-fix" v3 (2026-12-25; v2 "convert":true, v3 "remove":true = delete the listing). After the FBA boxes 3/4 were undone, 11 books were re-sent to
// Amazon as merchant offers and sat DISCOVERABLE (not buyable). POST {"skus":["PD-7281"], "fix": false}
//   fix:false -> read-only: summaries, offers, fulfillmentAvailability, issues, attributes (purchasable_offer, fulfillment_availability).
//   fix:true  -> PATCH purchasable_offer + fulfillment_availability (DEFAULT, qty) with the price/qty passed per sku
//                {"items":[{"sku":"PD-7281","price":16.99,"qty":1}], "fix":true}
// Auth: x-backup-secret = backup.config cron_secret.
import postgres from "npm:postgres@3.4.4";
const MKT = "ATVPDKIKX0DER", HOST = "https://sellingpartnerapi-na.amazon.com";
const reply = (o: unknown, s = 200) => new Response(JSON.stringify(o, null, 1), { status: s, headers: { "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const [cs] = await sql`select value from backup.config where key = 'cron_secret'`;
    if (req.headers.get("x-backup-secret") !== String(cs?.value || "")) return reply({ error: "not allowed" }, 403);
    const body = await req.json().catch(() => ({}));
    const r = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`;
    const a = JSON.parse(r[0].decrypted_secret).amazon;
    const t = await fetch("https://api.amazon.com/auth/o2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: a.refresh_token, client_id: a.client_id, client_secret: a.client_secret }).toString() });
    const tok = (await t.json()).access_token;
    const H = { "x-amz-access-token": tok, Accept: "application/json", "Content-Type": "application/json", "User-Agent": "PapaDuckCloud/1 (Language=TypeScript)" };
    const items = (body.items || (body.skus || []).map((s: string) => ({ sku: s }))) as { sku: string; price?: number; qty?: number }[];
    const out: unknown[] = [];
    for (const it of items.slice(0, 20)) {
      const path = `${HOST}/listings/2021-08-01/items/${a.seller_id}/${encodeURIComponent(it.sku)}`;
      // v3 (2026-12-25, Papa Duck: "just remove them from amazon"): {"remove":true,"skus":[...]} deletes the listing (Listings API DELETE).
      if (body.remove) {
        const d = await fetch(`${path}?marketplaceIds=${MKT}`, { method: "DELETE", headers: H });
        const dj = await d.json().catch(() => ({}));
        out.push({ sku: it.sku, delete_http: d.status, status: dj.status, issues: (dj.issues || []).map((i: any) => i.severity + " " + i.message).slice(0, 3) });
        await new Promise((z) => setTimeout(z, 600));
        continue;
      }
      if (body.fix && it.price) {
        const g = await fetch(`${path}?marketplaceIds=${MKT}&includedData=summaries`, { headers: H });
        const gj = await g.json().catch(() => ({}));
        const pt = (gj.summaries || [])[0]?.productType || "ABIS_BOOK";
        const patch = { productType: pt, patches: [
          // v2: an old FBA SKU keeps fulfillmentChannelCode AMAZON_NA after a plain replace - delete that entry first
          ...(body.convert ? [{ op: "delete", path: "/attributes/fulfillment_availability", value: [{ fulfillment_channel_code: "AMAZON_NA" }] }] : []),
          { op: "replace", path: "/attributes/purchasable_offer", value: [{ audience: "ALL", currency: "USD", marketplace_id: MKT,
              our_price: [{ schedule: [{ value_with_tax: Math.round(Number(it.price) * 100) / 100 }] }] }] },
          { op: "replace", path: "/attributes/fulfillment_availability", value: [{ fulfillment_channel_code: "DEFAULT", quantity: Number(it.qty || 1) }] } ] };
        const p = await fetch(`${path}?marketplaceIds=${MKT}&issueLocale=en_US`, { method: "PATCH", headers: H, body: JSON.stringify(patch) });
        const pj = await p.json().catch(() => ({}));
        out.push({ sku: it.sku, patch_http: p.status, status: pj.status, issues: (pj.issues || []).map((i: any) => i.severity + " " + i.message).slice(0, 4) });
        await new Promise((z) => setTimeout(z, 600));
        continue;
      }
      const l = await fetch(`${path}?marketplaceIds=${MKT}&includedData=summaries,offers,fulfillmentAvailability,issues,attributes`, { headers: H });
      const lj = await l.json().catch(() => ({}));
      const at = lj.attributes || {};
      out.push({ sku: it.sku, http: l.status, status: (lj.summaries || [])[0]?.status, offers: lj.offers, fulfillment: lj.fulfillmentAvailability,
        attr_offer: at.purchasable_offer, attr_fa: at.fulfillment_availability, attr_cond: at.condition_type,
        issues: (lj.issues || []).map((i: any) => i.severity + " " + i.code + " " + i.message).slice(0, 4), errors: lj.errors });
      await new Promise((z) => setTimeout(z, 600));
    }
    return reply({ ok: true, out });
  } catch (e) {
    return reply({ ok: false, error: String((e as Error)?.message || e).slice(0, 400) }, 500);
  } finally { await sql.end({ timeout: 3 }); }
});
