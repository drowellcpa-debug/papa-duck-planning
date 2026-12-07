// Papa Duck - Edge Function "ebay-contact" v1 (2026-12-07).
// Papa Duck: "yes can you send the message for me" - a NEW message to the buyer of an order (not a reply to one they sent).
// Only ever called after Papa Duck approved the exact text in chat (standing rule: nothing goes to a buyer without his yes).
// POST {"item_id":"407391231982","buyer":"gavery","subject":"...","body":"...","pd":"PD-6025"}   header x-backup-secret = cron_secret
// Sends AddMemberMessageAAQToPartner (buyer <-> seller after a sale), logs a 'handled' Launch Pad note.
import postgres from "npm:postgres@3.4.4";
import { XMLParser } from "npm:fast-xml-parser@4";
const xmlp = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false });
const xesc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const arr = (v: any) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const txt = (v: any): string => (v == null ? "" : typeof v === "object" ? String(v["#text"] ?? "") : String(v)).trim();

Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const [cs] = await sql`select value from backup.config where key = 'cron_secret'`;
    if (req.headers.get("x-backup-secret") !== String(cs?.value || "")) return json({ error: "not allowed" }, 403);
    const b = await req.json().catch(() => ({}));
    const itemId = String(b.item_id || "").trim(), buyer = String(b.buyer || "").trim(), body = String(b.body || "").trim().slice(0, 1900);
    const subject = String(b.subject || "About your order").trim().slice(0, 100);
    if (!/^\d{9,15}$/.test(itemId) || !buyer || !body) return json({ error: "item_id, buyer and body are required" }, 400);
    const K = JSON.parse((await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`)[0].decrypted_secret);
    const e = K.ebay;
    const inner = `<ItemID>${itemId}</ItemID><MemberMessage><Subject>${xesc(subject)}</Subject><Body>${xesc(body)}</Body>` +
      `<QuestionType>Shipping</QuestionType><EmailCopyToSender>true</EmailCopyToSender><RecipientID>${xesc(buyer)}</RecipientID></MemberMessage>`;
    const call = "AddMemberMessageAAQToPartner";
    const xml = `<?xml version="1.0" encoding="utf-8"?><${call}Request xmlns="urn:ebay:apis:eBLBaseComponents"><RequesterCredentials><eBayAuthToken>${xesc(e.auth_token)}</eBayAuthToken></RequesterCredentials><ErrorLanguage>en_US</ErrorLanguage><WarningLevel>High</WarningLevel>${inner}</${call}Request>`;
    const r = await fetch("https://api.ebay.com/ws/api.dll", { method: "POST", body: xml, signal: AbortSignal.timeout(60000), headers: {
      "X-EBAY-API-CALL-NAME": call, "X-EBAY-API-SITEID": "0", "X-EBAY-API-COMPATIBILITY-LEVEL": "1193",
      "X-EBAY-API-APP-NAME": e.app_id, "X-EBAY-API-DEV-NAME": e.dev_id, "X-EBAY-API-CERT-NAME": e.cert_id, "Content-Type": "text/xml" } });
    const x = xmlp.parse(await r.text())[call + "Response"] || {};
    const ack = txt(x.Ack);
    const errs = arr(x.Errors).map((er: any) => `${txt(er.SeverityCode)} ${txt(er.ErrorCode)} ${txt(er.LongMessage) || txt(er.ShortMessage)}`).join("; ");
    const ok = ack === "Success" || ack === "Warning";
    if (ok) await sql`select pipeline.alert_add('eBay message', ${"Sent to " + buyer + ": " + subject}, ${"I SENT (you approved it in chat):\n" + body}, ${b.pd || null}, ${"https://www.ebay.com/itm/" + itemId}, 'handled', ${"ebaycontact:" + itemId + ":" + Date.now()})`.catch(() => null);
    return json({ ok, ack, errors: errs || null });
  } catch (err) {
    return json({ ok: false, error: String((err as Error)?.message || err).slice(0, 400) }, 500);
  } finally { await sql.end({ timeout: 3 }); }
});
