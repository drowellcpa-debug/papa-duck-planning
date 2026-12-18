// Papa Duck - Edge Function "ebay-relist" v1 (2026-12-18). Papa Duck: "Yes please" (put PD-2507 back on eBay after the AbeBooks buyer
// cancelled). Relists an eBay listing that was ENDED when the book sold elsewhere (RelistFixedPriceItem - same photos, text and
// item specifics), quantity 1, optional new price. Then points the Airtable Inventory record at the new ItemID (Status Listed, Qty 1).
// POST {"pd":"PD-2507","itemid":"407181187217","price":11.99}  header x-backup-secret = backup.config cron_secret.
import postgres from "npm:postgres@3.4.4";
import { XMLParser } from "npm:fast-xml-parser@4";
const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false });
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o, null, 1), { status: s, headers: { "Content-Type": "application/json" } });
const txt = (v: any): string => (v == null ? "" : typeof v === "object" ? String(v["#text"] ?? "") : String(v)).trim();
const arr = (v: any) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const BASE = "appdMXzb9U4sdXpAr", T_INV = "tblKxgB4q7v9SPqze";
const F = { TRACK: "fldxiwKYi6z1t0iDx", ITEMID: "fldKGZyyXy0Gjox5b", QTY: "fld7MrQXX1D8iD0ap", STATUS: "fldK5pTHj5iCEmf0w" };
Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const [cs] = await sql`select value from backup.config where key = 'cron_secret'`;
    if (req.headers.get("x-backup-secret") !== String(cs?.value || "")) return json({ error: "not allowed" }, 403);
    const b = await req.json().catch(() => ({}));
    const pd = String(b.pd || "").toUpperCase(), itemid = String(b.itemid || "").replace(/\D/g, ""), price = Number(b.price || 0);
    if (!/^PD-\d{4,5}$/.test(pd) || !itemid) return json({ error: "need pd and itemid" }, 400);
    const k = JSON.parse((await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`)[0].decrypted_secret);
    const e = k.ebay, esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const trade = async (name: string, inner: string) => {
      const r = await fetch("https://api.ebay.com/ws/api.dll", { method: "POST", headers: { "X-EBAY-API-CALL-NAME": name, "X-EBAY-API-SITEID": "0",
        "X-EBAY-API-COMPATIBILITY-LEVEL": "1193", "X-EBAY-API-APP-NAME": e.app_id, "X-EBAY-API-DEV-NAME": e.dev_id, "X-EBAY-API-CERT-NAME": e.cert_id, "Content-Type": "text/xml" },
        body: `<?xml version="1.0" encoding="utf-8"?><${name}Request xmlns="urn:ebay:apis:eBLBaseComponents"><RequesterCredentials><eBayAuthToken>${esc(e.auth_token)}</eBayAuthToken></RequesterCredentials>${inner}</${name}Request>` });
      return parser.parse(await r.text())[name + "Response"] || {};
    };
    const cur = await trade("GetItem", `<ItemID>${itemid}</ItemID><DetailLevel>ReturnSummary</DetailLevel>`);
    const status = txt(cur.Item?.SellingStatus?.ListingStatus), sku = txt(cur.Item?.SKU).toUpperCase();
    if (sku && sku !== pd) return json({ ok: false, error: `eBay item ${itemid} is SKU ${sku}, not ${pd}` });
    if (status === "Active") return json({ ok: true, already: "still active on eBay", itemid });
    const x = await trade("RelistFixedPriceItem", `<Item><ItemID>${itemid}</ItemID><Quantity>1</Quantity>${price > 0 ? `<StartPrice>${price.toFixed(2)}</StartPrice>` : ""}</Item>`);
    const ack = txt(x.Ack), newId = txt(x.ItemID);
    if ((ack !== "Success" && ack !== "Warning") || !newId) return json({ ok: false, ack, errors: arr(x.Errors).map((z: any) => txt(z.LongMessage)) });
    let airtable = "not updated";
    const tok = k.airtable?.token;
    if (tok) {
      const q = new URLSearchParams([["filterByFormula", `{Tracking Number}='${pd}'`], ["returnFieldsByFieldId", "true"]]);
      const rr = await fetch(`https://api.airtable.com/v0/${BASE}/${T_INV}?${q}`, { headers: { Authorization: "Bearer " + tok } }).then((r) => r.json()).catch(() => ({}));
      const rec = (rr.records || [])[0];
      if (rec) {
        const p = await fetch(`https://api.airtable.com/v0/${BASE}/${T_INV}`, { method: "PATCH", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" },
          body: JSON.stringify({ typecast: true, records: [{ id: rec.id, fields: { [F.ITEMID]: newId, [F.QTY]: 1, [F.STATUS]: "Listed" } }] }) });
        airtable = p.ok ? "Inventory -> Listed, Qty 1, new ItemID" : "Airtable refused " + p.status;
      }
    }
    return json({ ok: true, pd, old_itemid: itemid, new_itemid: newId, price: price || null, ack, warnings: arr(x.Errors).map((z: any) => txt(z.ShortMessage)), airtable });
  } catch (err) {
    return json({ ok: false, error: String((err as Error)?.message || err).slice(0, 300) }, 500);
  } finally { await sql.end({ timeout: 2 }); }
});
