// Papa Duck - Edge Function "hold-takedown" (2026-12-09). Papa Duck: "yes plesae do this now" - PD-0454 / PD-0456 (Vinted holds) slipped
// into night L80 at low prices. Takes a book OFF eBay (EndItem + read back), AbeBooks (DELETE) and Amazon (offer DELETE) - nothing else.
// Airtable is NOT marked sold (pd-writeoff would do that). POST {"items":[{"pd":"PD-0454","itemid":"407..."}]} with x-backup-secret.
import postgres from "npm:postgres@3.4.4";
import { XMLParser } from "npm:fast-xml-parser@4";
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true, parseTagValue: false });
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o, null, 1), { status: s, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const AMZ = "https://sellingpartnerapi-na.amazon.com", MKT = "ATVPDKIKX0DER";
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
    const items = (b.items || []).filter((x: any) => /^PD-\w+$/.test(String(x.pd || "")));
    if (!items.length) return json({ ok: false, error: "send items" }, 400);
    const K = JSON.parse((await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`)[0].decrypted_secret);
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const ebay = async (name: string, inner: string) => {
      const e = K.ebay;
      const r = await call("https://api.ebay.com/ws/api.dll", { method: "POST", headers: { "X-EBAY-API-CALL-NAME": name, "X-EBAY-API-SITEID": "0", "X-EBAY-API-COMPATIBILITY-LEVEL": "1193",
        "X-EBAY-API-APP-NAME": e.app_id, "X-EBAY-API-DEV-NAME": e.dev_id, "X-EBAY-API-CERT-NAME": e.cert_id, "Content-Type": "text/xml" },
        body: `<?xml version="1.0" encoding="utf-8"?><${name}Request xmlns="urn:ebay:apis:eBLBaseComponents"><RequesterCredentials><eBayAuthToken>${esc(e.auth_token)}</eBayAuthToken></RequesterCredentials>${inner}</${name}Request>` });
      const x = parser.parse(r.body)[name + "Response"] || {}, ack = txt(x.Ack);
      if (ack !== "Success" && ack !== "Warning") throw new Error(`eBay ${name}: ${arr(x.Errors).map((z: any) => `${txt(z.ErrorCode)} ${txt(z.LongMessage)}`).join("; ") || ack}`.slice(0, 240));
      return x;
    };
    const ebayStatus = async (id: string) => txt((await ebay("GetItem", `<ItemID>${id}</ItemID><DetailLevel>ReturnSummary</DetailLevel>`)).Item?.SellingStatus?.ListingStatus);
    let amzTok = "";
    const amz = async (method: string, path: string, params: Record<string, string>) => {
      if (!amzTok) amzTok = J((await call("https://api.amazon.com/auth/o2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: K.amazon.refresh_token, client_id: K.amazon.client_id, client_secret: K.amazon.client_secret }).toString() })).body).access_token;
      const r = await call(AMZ + path + "?" + new URLSearchParams(params), { method, headers: { "x-amz-access-token": amzTok, Accept: "application/json", "User-Agent": "PapaDuckCloud/1 (Language=TypeScript)" } }, 5);
      return { status: r.status, j: J(r.body), raw: r.body };
    };
    const out: any[] = [];
    for (const it of items) {
      const pd = String(it.pd).toUpperCase(), itemid = String(it.itemid || "").replace(/\D/g, "");
      const log: Record<string, string> = {}; let bad = false;
      const step = async (n: string, f: () => Promise<string>) => { try { log[n] = await f(); } catch (e) { bad = true; log[n] = "FAILED " + String((e as Error).message).slice(0, 160); } };
      await step("ebay", async () => {
        if (!itemid) return "none (no eBay item #)";
        const s0 = await ebayStatus(itemid);
        if (s0 !== "Active") return `already off eBay (${s0 || "?"})`;
        await ebay("EndItem", `<ItemID>${itemid}</ItemID><EndingReason>NotAvailable</EndingReason>`);
        const s1 = await ebayStatus(itemid);
        if (s1 === "Active") throw new Error("still active after ending");
        return `ended (${s1})`;
      });
      await step("abe", async () => {
        const body = `<?xml version="1.0" encoding="UTF-8"?>\n<inventoryUpdateRequest version="1.0">\n<action name="bookupdate">\n  <username>${esc(K.abe.username)}</username>\n  <password>${esc(K.abe.password)}</password>\n</action>\n<AbebookList>\n  <Abebook>\n    <transactionType>DELETE</transactionType>\n    <vendorBookID>${pd}</vendorBookID>\n  </Abebook>\n</AbebookList>\n</inventoryUpdateRequest>\n`;
        const r = await call("https://inventoryupdate.abebooks.com:10027", { method: "POST", body, headers: { "Content-Type": "text/xml; charset=utf-8" } });
        const x = parser.parse(r.body), bk = findAll(x, "Abebook")[0] || {};
        const code = txt(bk.code) || txt(findAll(x, "code")[0]), msg = txt(bk.message) || txt(findAll(x, "message")[0]);
        if (code === "600") return "deleted";
        if (/not\s*(be\s*)?found|does not exist|no such|not in your inventory/i.test(msg)) return "not on AbeBooks (yet)";
        throw new Error(`AbeBooks code ${code || "?"} ${msg || r.body.slice(0, 100)}`);
      });
      await step("amazon", async () => {
        const path = `/listings/2021-08-01/items/${K.amazon.seller_id}/${encodeURIComponent(pd)}`;
        const g = await amz("GET", path, { marketplaceIds: MKT });
        if (g.status === 404) return "none (not on Amazon)";
        const d = await amz("DELETE", path, { marketplaceIds: MKT });
        if (d.j.status !== "ACCEPTED") throw new Error("offer not removed: " + d.raw.slice(0, 120));
        return "removed";
      });
      out.push({ pd, ok: !bad, log });
    }
    return json({ ok: out.every((o) => o.ok), out });
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 400) }, 500);
  } finally { await sql.end({ timeout: 3 }); }
});
