// Papa Duck - Edge Function "unpaid-guard" (2026-12-11). Papa Duck: "yes, make that a rule, but be able to put them back if it does not go
// through, make it automtic" (3 Sobotta atlases: offers accepted, international buyer, not paid yet - still for sale on AbeBooks + Etsy).
// Every 15 min (cron pd-unpaid-guard): eBay GetOrders (last 10 days).
//   * an order NOT PAID yet, one-copy PD book -> taken off AbeBooks (delete), Etsy (inactive) and Amazon (offer removed); eBay keeps it.
//     Logged in pipeline.unpaid_holds + a Launch Pad FYI.
//   * that order later PAID -> 'paid' (the normal sale flow finishes the job).
//   * that order CANCELLED -> the book goes back: Etsy listing re-activated, AbeBooks + Amazon re-sent (pipeline.unpaid_restore_jobs).
// Auth: x-backup-secret = backup.config cron_secret. POST {} (or {"dry":true}).
import postgres from "npm:postgres@3.4.4";
import { XMLParser } from "npm:fast-xml-parser@4";
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true, parseTagValue: false });
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o, null, 1), { status: s, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ETSY_CLIENT = "n9os0m3u7hm64f7cdqzb2fgu", ETSY_SHOP = "65331509", AMZ = "https://sellingpartnerapi-na.amazon.com", MKT = "ATVPDKIKX0DER";
const arr = (v: any) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const txt = (v: any): string => (v == null ? "" : typeof v === "object" ? String(v["#text"] ?? "") : String(v)).trim();
const J = (b: string) => { try { return JSON.parse(b || "{}"); } catch { return {}; } };
const findAll = (o: any, key: string, out: any[] = []): any[] => {
  if (!o || typeof o !== "object") return out;
  for (const [k, v] of Object.entries(o)) { if (k === key) out.push(...arr(v)); else if (v && typeof v === "object") arr(v).forEach((c: any) => findAll(c, key, out)); }
  return out;
};
async function call(url: string, init: any = {}, tries = 3): Promise<{ status: number; body: string }> {
  for (let a = 0; ; a++) {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(45000) });
    const body = await r.text();
    if ((r.status === 429 || r.status >= 500) && a < tries - 1) { await sleep(2000 * (a + 1)); continue; }
    return { status: r.status, body };
  }
}
Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const [cfg] = await sql`select value from backup.config where key = 'cron_secret'`;
    if (req.headers.get("x-backup-secret") !== cfg?.value) return json({ error: "not allowed" }, 403);
    const b = await req.json().catch(() => ({}));
    const vr = await sql`select id, decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`;
    const K = JSON.parse(vr[0].decrypted_secret);
    const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const ebay = async (name: string, inner: string) => {
      const e = K.ebay;
      const r = await call("https://api.ebay.com/ws/api.dll", { method: "POST", headers: { "X-EBAY-API-CALL-NAME": name, "X-EBAY-API-SITEID": "0", "X-EBAY-API-COMPATIBILITY-LEVEL": "1193",
        "X-EBAY-API-APP-NAME": e.app_id, "X-EBAY-API-DEV-NAME": e.dev_id, "X-EBAY-API-CERT-NAME": e.cert_id, "Content-Type": "text/xml" },
        body: `<?xml version="1.0" encoding="utf-8"?><${name}Request xmlns="urn:ebay:apis:eBLBaseComponents"><RequesterCredentials><eBayAuthToken>${esc(e.auth_token)}</eBayAuthToken></RequesterCredentials>${inner}</${name}Request>` });
      const x = parser.parse(r.body)[name + "Response"] || {}, ack = txt(x.Ack);
      if (ack !== "Success" && ack !== "Warning") throw new Error(`eBay ${name}: ${arr(x.Errors).map((z: any) => `${txt(z.ErrorCode)} ${txt(z.LongMessage)}`).join("; ") || ack}`.slice(0, 240));
      return x;
    };
    const orderInfo = (o: any) => ({ id: txt(o.OrderID), status: txt(o.OrderStatus), paid: txt(o.PaidTime), buyer: txt(o.BuyerUserID),
      tx: arr(o.TransactionArray?.Transaction).map((t: any) => ({ sku: txt(t.Item?.SKU).toUpperCase(), item: txt(t.Item?.ItemID) })) });
    // --- AbeBooks / Etsy / Amazon helpers (same calls as hold-takedown / pd-writeoff) ---
    const abeDelete = async (pd: string) => {
      const body = `<?xml version="1.0" encoding="UTF-8"?>\n<inventoryUpdateRequest version="1.0">\n<action name="bookupdate">\n  <username>${esc(K.abe.username)}</username>\n  <password>${esc(K.abe.password)}</password>\n</action>\n<AbebookList>\n  <Abebook>\n    <transactionType>DELETE</transactionType>\n    <vendorBookID>${pd}</vendorBookID>\n  </Abebook>\n</AbebookList>\n</inventoryUpdateRequest>\n`;
      const r = await call("https://inventoryupdate.abebooks.com:10027", { method: "POST", body, headers: { "Content-Type": "text/xml; charset=utf-8" } });
      const x = parser.parse(r.body), bk = findAll(x, "Abebook")[0] || {};
      const code = txt(bk.code) || txt(findAll(x, "code")[0]), msg = txt(bk.message) || txt(findAll(x, "message")[0]);
      if (code === "600") return "deleted";
      if (/not\s*(be\s*)?found|does not exist|no such|not in your inventory/i.test(msg)) return "none";
      throw new Error(`AbeBooks code ${code || "?"} ${msg || r.body.slice(0, 100)}`);
    };
    const etsyTok = async () => {
      const e = K.etsy;
      if (e.access_token && (e.expires_at || 0) > Date.now() + 5 * 60e3) return e.access_token;
      const r = await call("https://api.etsy.com/v3/public/oauth/token", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grant_type: "refresh_token", client_id: ETSY_CLIENT, refresh_token: e.refresh_token }) });
      const j = J(r.body);
      if (!j.access_token || !j.refresh_token) throw new Error(`Etsy token refresh failed (${r.status})`);
      e.access_token = j.access_token; e.refresh_token = j.refresh_token; e.expires_at = Date.now() + Number(j.expires_in || 3600) * 1000;
      const cur = JSON.parse((await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`)[0].decrypted_secret);
      cur.etsy = K.etsy; await sql`select vault.update_secret(${vr[0].id}::uuid, ${JSON.stringify(cur)})`;
      return e.access_token;
    };
    const etsy = async (method: string, path: string, form?: Record<string, string>) => {
      const tok = await etsyTok();
      const h: Record<string, string> = { "x-api-key": `${ETSY_CLIENT}:${K.etsy.shared_secret}`, Authorization: "Bearer " + tok, Accept: "application/json" };
      if (form) h["Content-Type"] = "application/x-www-form-urlencoded";
      const r = await call("https://openapi.etsy.com/v3/application" + path, { method, headers: h, body: form ? new URLSearchParams(form).toString() : undefined });
      if (r.status >= 300) throw new Error(`Etsy ${r.status} ${r.body.slice(0, 160)}`);
      return J(r.body);
    };
    const etsyId = async (pd: string) => String((await sql`select i.listing_id from pipeline.send_items i join pipeline.send_jobs j on j.id = i.job_id
       where j.channel = 'etsy' and j.test = false and i.pd = ${pd} and coalesce(i.listing_id,'') <> '' order by i.id desc limit 1`)[0]?.listing_id || "").replace(/\D/g, "");
    let amzTok = "";
    const amz = async (method: string, path: string, params: Record<string, string>) => {
      if (!amzTok) amzTok = J((await call("https://api.amazon.com/auth/o2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: K.amazon.refresh_token, client_id: K.amazon.client_id, client_secret: K.amazon.client_secret }).toString() })).body).access_token;
      const r = await call(AMZ + path + "?" + new URLSearchParams(params), { method, headers: { "x-amz-access-token": amzTok, Accept: "application/json", "User-Agent": "PapaDuckCloud/1 (Language=TypeScript)" } }, 5);
      return { status: r.status, j: J(r.body), raw: r.body };
    };
    const takedown = async (pd: string) => {
      const log: Record<string, string> = {};
      const step = async (n: string, f: () => Promise<string>) => { try { log[n] = await f(); } catch (e) { log[n] = "FAILED " + String((e as Error).message).slice(0, 160); } };
      await step("abe", () => abeDelete(pd));
      await step("etsy", async () => {
        const lid = await etsyId(pd); if (!lid) return "none";
        await sql`select pg_advisory_lock(7342001)`;
        try {
          const cur = await etsy("GET", `/listings/${lid}`);
          if (cur.state !== "active") return "none (" + cur.state + ")";
          await etsy("PATCH", `/shops/${ETSY_SHOP}/listings/${lid}`, { state: "inactive" });
          const back = await etsy("GET", `/listings/${lid}`);
          if (back.state === "active") throw new Error("still active");
          return "inactive:" + lid;
        } finally { await sql`select pg_advisory_unlock(7342001)`; }
      });
      await step("amazon", async () => {
        const path = `/listings/2021-08-01/items/${K.amazon.seller_id}/${encodeURIComponent(pd)}`;
        const g = await amz("GET", path, { marketplaceIds: MKT });
        if (g.status === 404) return "none";
        const d = await amz("DELETE", path, { marketplaceIds: MKT });
        if (d.j.status !== "ACCEPTED") throw new Error("offer not removed: " + d.raw.slice(0, 120));
        return "removed";
      });
      return log;
    };
    const restore = async (pd: string, log: any) => {
      const out: Record<string, string> = {};
      if (String(log?.etsy || "").startsWith("inactive:")) {
        const lid = String(log.etsy).split(":")[1];
        try {
          await sql`select pg_advisory_lock(7342001)`;
          try { await etsy("PATCH", `/shops/${ETSY_SHOP}/listings/${lid}`, { state: "active" }); out.etsy = "active again"; }
          finally { await sql`select pg_advisory_unlock(7342001)`; }
        } catch (e) { out.etsy = "FAILED " + String((e as Error).message).slice(0, 160); }
      }
      const [r] = await sql`select pipeline.unpaid_restore_jobs(${pd}, ${log?.abe === "deleted"}, ${log?.amazon === "removed"}) j`;
      out.resend = JSON.stringify(r.j);
      return out;
    };
    // --- 1) unpaid orders from the last 10 days ---
    const now = new Date(), from = new Date(now.getTime() - 10 * 86400e3);
    const x = await ebay("GetOrders", `<CreateTimeFrom>${from.toISOString()}</CreateTimeFrom><CreateTimeTo>${now.toISOString()}</CreateTimeTo><OrderRole>Seller</OrderRole><OrderStatus>All</OrderStatus><DetailLevel>ReturnAll</DetailLevel><Pagination><EntriesPerPage>200</EntriesPerPage><PageNumber>1</PageNumber></Pagination>`);
    const orders = arr(x.OrderArray?.Order).map(orderInfo);
    const report: any = { checked: orders.length, held: [], paid: [], restored: [], skipped: [] };
    for (const o of orders) {
      if (o.status !== "Active" || o.paid) continue;
      for (const t of o.tx) {
        if (!/^PD-\d{4,5}[A-Z]?$/.test(t.sku)) continue;
        const [ex] = await sql`select 1 from pipeline.unpaid_holds where order_id = ${o.id} and pd = ${t.sku}`;
        if (ex) continue;
        const [d] = await sql`select coalesce(nullif(answers->'station'->>'qty','')::int, 1) q from pipeline.drafts where upper(pd) = ${t.sku} order by id desc limit 1`;
        if (Number(d?.q || 1) > 1) {   // more copies on the shelf - the other stores still have one to sell
          await sql`insert into pipeline.unpaid_holds (order_id, pd, item_id, buyer, state, log) values (${o.id}, ${t.sku}, ${t.item}, ${o.buyer}, 'skipped', ${sql.json({ why: "more than one copy" })})`;
          report.skipped.push(t.sku); continue;
        }
        if (b.dry) { report.held.push({ pd: t.sku, order: o.id, dry: true }); continue; }
        const log = await takedown(t.sku);
        await sql`insert into pipeline.unpaid_holds (order_id, pd, item_id, buyer, state, log) values (${o.id}, ${t.sku}, ${t.item}, ${o.buyer}, 'held', ${sql.json(log)})`;
        await sql`select pipeline.alert_add('eBay', ${"⏳ Waiting for payment: " + t.sku + " - taken off the other stores"},
          ${"eBay order " + o.id + " (buyer " + o.buyer + ") is not paid yet, so this book was taken off " + Object.entries(log).map(([k, v]) => k + ": " + v).join(", ") + ". It goes back up by itself if the order is cancelled. Don't ship until eBay says paid."},
          ${t.sku}, null, 'fyi', ${"unpaidhold:" + o.id + ":" + t.sku})`.catch(() => null);
        report.held.push({ pd: t.sku, order: o.id, log });
      }
    }
    // --- 2) follow up on books we are holding ---
    const held = await sql`select * from pipeline.unpaid_holds where state = 'held'`;
    for (const h of held) {
      let o = orders.find((z) => z.id === h.order_id);
      if (!o) { try { const y = await ebay("GetOrders", `<OrderIDArray><OrderID>${esc(h.order_id)}</OrderID></OrderIDArray><OrderRole>Seller</OrderRole><DetailLevel>ReturnAll</DetailLevel>`); o = arr(y.OrderArray?.Order).map(orderInfo)[0]; } catch (_) { o = undefined; } }
      if (!o) continue;
      if (o.paid || o.status === "Completed") {
        await sql`update pipeline.unpaid_holds set state = 'paid', done_at = now() where order_id = ${h.order_id} and pd = ${h.pd}`;
        report.paid.push(h.pd);
      } else if (/Cancel|Inactive/i.test(o.status)) {
        if (b.dry) { report.restored.push({ pd: h.pd, dry: true }); continue; }
        const r = await restore(h.pd, h.log);
        await sql`update pipeline.unpaid_holds set state = 'restored', done_at = now(), log = log || ${sql.json({ restore: r })} where order_id = ${h.order_id} and pd = ${h.pd}`;
        await sql`select pipeline.alert_add('eBay', ${"↩️ Back up for sale: " + h.pd + " (unpaid eBay order cancelled)"},
          ${"eBay order " + h.order_id + " was cancelled without payment, so this book went back on the other stores: " + Object.entries(r).map(([k, v]) => k + ": " + v).join(", ")},
          ${h.pd}, null, 'fyi', ${"unpaidback:" + h.order_id + ":" + h.pd})`.catch(() => null);
        report.restored.push({ pd: h.pd, r });
      }
    }
    return json({ ok: true, ...report });
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 400) }, 500);
  } finally { await sql.end({ timeout: 3 }); }
});
