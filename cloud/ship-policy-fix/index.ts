// Papa Duck - Edge Function "ship-policy-fix" v1 (2027-01-01).
// ChatGPT flagged 4 flashcard listings shipping Media Mail (USPS Media Mail does not cover flashcards - DMM 173 4.1).
// Papa Duck: "yes please" - switch them to the "Calculated Package" business policy (USPS Ground Advantage), per Rule AQ
// ("Media Mail Calculated, or Calculated Package where Media Mail doesn't legally apply").
// POST {"pds":["PD-7281",...], "dry":true}  -> dry: GetItem only, shows each listing's current shipping policy.
//      without dry: ReviseFixedPriceItem SellerShippingProfile = backup.config ebay_item_ship_policy; draft gets answers.ship_policy = 'Calculated Package'.
// Auth: x-backup-secret = backup.config cron_secret. Uses the store lock 7342001 (same as qty-set / ship-weight-fix).
import postgres from "npm:postgres@3.4.4";
import { XMLParser } from "npm:fast-xml-parser@4";

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true, parseTagValue: false });
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o, null, 1), { status: s, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const arr = (v: any) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const txt = (v: any): string => (v == null ? "" : typeof v === "object" ? String(v["#text"] ?? "") : String(v)).trim();

Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  let locked = false;
  try {
    const [cfg] = await sql`select value from backup.config where key = 'cron_secret'`;
    if (req.headers.get("x-backup-secret") !== cfg?.value) return json({ error: "not allowed" }, 403);
    const b = await req.json().catch(() => ({}));
    const pds: string[] = Array.isArray(b.pds) ? b.pds.map((x: any) => String(x).toUpperCase()).slice(0, 25) : [];
    if (!pds.length) return json({ ok: false, error: "send pds" }, 400);
    const [pp] = await sql`select value from backup.config where key = 'ebay_item_ship_policy'`;
    const shipPolicy = String(pp?.value || "273381986020");
    const rows = await sql`
      select distinct on (upper(d.pd)) d.id, upper(d.pd) pd, d.ident->>'title' title,
        (select i.listing_id from pipeline.send_items i join pipeline.send_jobs j on j.id = i.job_id where upper(i.pd) = upper(d.pd) and i.state = 'done'
           and i.listing_id is not null and j.test = false and j.channel = 'ebay' order by i.id desc limit 1) as ebay_id
      from pipeline.drafts d where upper(d.pd) = any(${pds}::text[]) and d.status = 'sent' order by upper(d.pd), d.id desc`;
    if (!b.dry) {
      for (let a = 0; a < 20 && !locked; a++) { locked = (await sql`select pg_try_advisory_lock(7342001) as ok`)[0].ok; if (!locked) await sleep(3000); }
      if (!locked) return json({ ok: false, error: "the store worker is busy - try again in a minute" }, 409);
    }
    const K = JSON.parse((await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`)[0].decrypted_secret);
    const e = K.ebay, esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const trade = async (name: string, inner: string) => {
      for (let a = 0; ; a++) {
        const r = await fetch("https://api.ebay.com/ws/api.dll", { method: "POST", signal: AbortSignal.timeout(45000), headers: { "X-EBAY-API-CALL-NAME": name, "X-EBAY-API-SITEID": "0",
          "X-EBAY-API-COMPATIBILITY-LEVEL": "1193", "X-EBAY-API-APP-NAME": e.app_id, "X-EBAY-API-DEV-NAME": e.dev_id, "X-EBAY-API-CERT-NAME": e.cert_id, "Content-Type": "text/xml" },
          body: `<?xml version="1.0" encoding="utf-8"?><${name}Request xmlns="urn:ebay:apis:eBLBaseComponents"><RequesterCredentials><eBayAuthToken>${esc(e.auth_token)}</eBayAuthToken></RequesterCredentials>${inner}</${name}Request>` });
        const body = await r.text();
        if ((r.status === 429 || r.status >= 500) && a < 2) { await sleep(2000 * (a + 1)); continue; }
        const x = parser.parse(body)[name + "Response"] || {}, ack = txt(x.Ack);
        const errs = arr(x.Errors).filter((z: any) => txt(z.SeverityCode) === "Error").map((z: any) => `${txt(z.ErrorCode)} ${txt(z.LongMessage)}`).join("; ");
        return { ok: ack === "Success" || ack === "Warning", x, err: errs || (ack ? "" : `HTTP ${r.status}`) };
      }
    };
    const done: any[] = [];
    for (const r of rows as any[]) {
      const out: any = { pd: r.pd, title: r.title, ebay_id: r.ebay_id };
      if (!r.ebay_id) { out.result = "not listed on eBay"; done.push(out); continue; }
      const g = await trade("GetItem", `<ItemID>${r.ebay_id}</ItemID><DetailLevel>ReturnAll</DetailLevel>`);
      const it = g.x.Item || {};
      out.status = txt(it.SellingStatus?.ListingStatus);
      out.was = txt(it.SellerProfiles?.SellerShippingProfile?.ShippingProfileName) || txt(it.SellerProfiles?.SellerShippingProfile?.ShippingProfileID);
      out.services = arr(it.ShippingDetails?.ShippingServiceOptions).map((s: any) => txt(s.ShippingService)).join(", ");
      if (!g.ok) { out.result = "GetItem error: " + g.err.slice(0, 160); done.push(out); continue; }
      if (out.status && out.status !== "Active") { out.result = "not active (" + out.status + ") - skipped"; done.push(out); continue; }
      if (txt(it.SellerProfiles?.SellerShippingProfile?.ShippingProfileID) === shipPolicy) { out.result = "already Calculated Package"; done.push(out); continue; }
      if (b.dry) { out.result = "would switch to Calculated Package"; done.push(out); continue; }
      const v = await trade("ReviseFixedPriceItem", `<Item><ItemID>${r.ebay_id}</ItemID><SellerProfiles><SellerShippingProfile><ShippingProfileID>${shipPolicy}</ShippingProfileID></SellerShippingProfile></SellerProfiles></Item>`);
      out.result = v.ok ? "switched to Calculated Package" : "revise error: " + v.err.slice(0, 200);
      if (v.ok) await sql`update pipeline.drafts set answers = coalesce(answers, '{}'::jsonb) || jsonb_build_object('ship_policy', 'Calculated Package', 'ship_policy_fixed', now()::text) where id = ${r.id}`;
      done.push(out);
    }
    return json({ ok: true, dry: !!b.dry, done });
  } catch (x) {
    return json({ ok: false, error: String((x as Error).message || x).slice(0, 300) }, 500);
  } finally {
    if (locked) await sql`select pg_advisory_unlock(7342001)`.catch(() => {});
    await sql.end({ timeout: 2 });
  }
});
