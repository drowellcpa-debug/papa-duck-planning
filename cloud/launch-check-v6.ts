// launch-check v6 (2026-12-25): Amazon BUYABLE = ok even with an error note; books switched off Amazon count as ok.
// v5 (2026-12-23) Papa Duck: "yes, lets do that" - after PD-7068 (title just "America") was live with 19 photos but never found:
//   if the PD number and title searches miss, also search by AUTHOR (last name + first title word, then author alone).
// v4 (2026-11-01) Papa Duck: "Can you always verify photos you have api and know file names" - {recheck:true} re-checks books already ok
//   (run daily for the last 7 days by pipeline.abe_photo_audit), and AbeBooks books still showing the stock picture 2+ hours after their
//   upload get their photos RE-SENT automatically (pipeline.abe_photos_resend_pds, once per book per day); still no photos 8+ hours after a
//   re-send -> state 'problem' + an alert on his Launch Pad.
// Papa Duck - Edge Function "launch-check" v3 (2026-10-26; v3 = Amazon first, gentler AbeBooks checks, a busy AbeBooks is "waiting" not a problem). Papa Duck: "with api can not you verify that, dig deeper".
// After a Launch Pad night is sent, this checks the LIVE stores (not just "we sent it"):
//   AbeBooks - public search inside his storefront (vci 91371820) by title; the listing block that carries his PD number
//              says data-csa-c-element-type="bookseller-image" (his photos are attached) or "stock-image" (no photos yet).
//              AbeBooks has no read API (the Inventory Update API is add/delete only), so the public page is the source.
//   Amazon   - Listings API GET by SKU = PD: summaries.status (BUYABLE / DISCOVERABLE) and any ERROR issues.
// Results -> pipeline.launch_live_check (night_id, channel, pd, state, detail). States: ok | waiting | problem | not_found.
// POST {night_id, channels?: ["abe","amazon"]}. Auth: x-backup-secret = backup.config cron_secret.
import postgres from "npm:postgres@3.4.4";
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o, null, 1), { status: s, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
const VCI = "91371820", MKT = "ATVPDKIKX0DER", AMZ_HOST = "https://sellingpartnerapi-na.amazon.com";

function words(t: string, n: number) {
  return String(t || "").replace(/['’‘]/g, "").replace(/["“”:;,.!?()\[\]]/g, " ").split(/\s+/).filter(Boolean).slice(0, n).join(" ");
}
async function abeOne(pd: string, title: string, author = ""): Promise<[string, string]> {
  // 1st: keyword search for his own inventory number inside his store (proven 2026-10-24: kn=PD-3474 finds it); then by title; then by author (v5)
  const first = String(author || "").split(/[,;&]| and /i)[0].trim();
  const last = words(first, 8).split(" ").filter((w) => w.length > 1).pop() || "";
  const qs = ["kn=" + encodeURIComponent(pd), "tn=" + encodeURIComponent(words(title, 6)), "tn=" + encodeURIComponent(words(title, 3))];
  if (last) qs.push("an=" + encodeURIComponent(last) + "&tn=" + encodeURIComponent(words(title, 1)), "an=" + encodeURIComponent(words(first, 4)));
  for (const q of qs) {
    if (q === "tn=") continue;
    const u = `https://www.abebooks.com/servlet/SearchResults?vci=${VCI}&${q}&rollup=off`;
    let html = "", code = "";
    for (let a = 0; a < 3; a++) {
      try {
        const r = await fetch(u, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(25000) });
        code = String(r.status);
        if (r.status === 200) { html = await r.text(); break; }
        await sleep(3000 * (a + 1));
      } catch (e) { code = String((e as Error).name || "error"); await sleep(3000 * (a + 1)); }
    }
    // AbeBooks being busy is not a problem with the listing - check again next run
    if (!html) return ["waiting", `AbeBooks did not answer the check (${code}) - will look again in 10 minutes`];
    const blocks = html.split('data-test-id="listing-item-').slice(1);
    const re = new RegExp(pd.replace("-", "\\-") + "(?![0-9])");
    const b = blocks.find((x) => re.test(x));
    if (b) {
      const kind = /data-csa-c-element-type="([a-z-]+)"/.exec(b)?.[1] || "";
      const id = /^([0-9]+)/.exec(b)?.[1] || "";
      if (kind === "bookseller-image") return ["ok", `photos showing (listing ${id})`];
      if (kind === "stock-image") return ["waiting", `no photos yet (listing ${id})`];
      return ["problem", `listing ${id} found, picture type "${kind}"`];
    }
  }
  return ["not_found", "not found in the AbeBooks store search yet"];
}

Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const [cfg] = await sql`select value from backup.config where key = 'cron_secret'`;
    if (req.headers.get("x-backup-secret") !== cfg?.value) return json({ error: "not allowed" }, 403);
    const body = await req.json().catch(() => ({}));
    const nid = Number(body.night_id);
    const want: string[] = body.channels || ["abe", "amazon"];
    const [n] = await sql`select * from pipeline.launch_nights where id = ${nid}`;
    if (!n?.jobs) return json({ ok: false, error: "night has no jobs" }, 400);
    const out: Record<string, number> = {};
    const t0 = Date.now();
    const save = async (ch: string, pd: string, st: string, d: string) => {
      out[ch + ":" + st] = (out[ch + ":" + st] || 0) + 1;
      await sql`insert into pipeline.launch_live_check (night_id, channel, pd, state, detail, checked_at) values (${nid}, ${ch}, ${pd}, ${st}, ${d}, now())
        on conflict (night_id, channel, pd) do update set state = excluded.state, detail = excluded.detail, checked_at = now()`;
    };

    if (want.includes("amazon") && n.jobs.amazon) {
      const vr = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`;
      const A = JSON.parse(vr[0].decrypted_secret).amazon;
      const lr = await fetch("https://api.amazon.com/auth/o2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: A.refresh_token, client_id: A.client_id, client_secret: A.client_secret }).toString() });
      const tok = (await lr.json()).access_token;
      const items = await sql`select pd from pipeline.send_items where job_id = ${Number(n.jobs.amazon)} and state = 'done'`;
      // v6 (2026-12-25): a book he switched off Amazon (drafts.amazon_on = false) counts as done, not "waiting".
      const offAmz = new Set((await sql`select pd from pipeline.drafts where pd = any(${items.map((x: any) => x.pd)}) and amazon_on is false`).map((r: any) => r.pd));
      for (const it of items) {
        let st = "problem", d = "";
        if (offAmz.has(it.pd)) { await save("amazon", it.pd, "ok", "taken off Amazon by Papa Duck's choice - still on eBay and other stores"); continue; }
        try {
          for (let a = 0; a < 4; a++) {
            const r = await fetch(`${AMZ_HOST}/listings/2021-08-01/items/${A.seller_id}/${encodeURIComponent(it.pd)}?` + new URLSearchParams({ marketplaceIds: MKT, includedData: "summaries,issues,offers" }),
              { headers: { "x-amz-access-token": tok, Accept: "application/json", "User-Agent": "PapaDuckCloud/4 (Language=TypeScript)" } });
            if (r.status === 429 || r.status >= 500) { await sleep(2500 * (a + 1)); continue; }
            const j = await r.json().catch(() => ({}));
            if (r.status === 404) { st = "waiting"; d = "Amazon has not created the listing yet"; break; }
            const s = j.summaries?.[0] || {}, status: string[] = s.status || [];
            const errs = (j.issues || []).filter((x: any) => x.severity === "ERROR").map((x: any) => x.message).join("; ");
            const price = j.offers?.[0]?.price?.amount;
            // v6 (2026-12-25, PD-7320): a BUYABLE listing is live even if Amazon also lists an odd error (battery_life_percentage on a book).
            if (errs && !status.includes("BUYABLE")) { st = "problem"; d = errs.slice(0, 300); }
            else if (status.includes("BUYABLE")) { st = "ok"; d = `live, buyable${price ? " at $" + Number(price).toFixed(2) : ""} (ASIN ${s.asin || "?"})` + (errs ? " - Amazon note: " + errs.slice(0, 120) : ""); }
            else { st = "waiting"; d = `Amazon status: ${status.join(", ") || "processing"}`; }
            break;
          }
        } catch (e) { d = String((e as Error).message).slice(0, 200); }
        await save("amazon", it.pd, st, d);
        await sleep(300);
      }
    }
    if (want.includes("abe")) {
      const abeIds = (n.jobs.abe || []).map(Number);
      const rows = await sql`select i.pd, split_part(l, chr(9), 2) as title, split_part(l, chr(9), 3) as author from pipeline.send_items i join pipeline.send_jobs j on j.id = i.job_id
        cross join lateral unnest(string_to_array(j.data_file, chr(10))) l
        where i.job_id = any(${abeIds}) and i.state = 'done' and split_part(l, chr(9), 1) = i.pd`;
      // skip books already confirmed ok (photos never disappear once attached)
      const done = body.recheck ? new Set<string>() : new Set((await sql`select pd from pipeline.launch_live_check where night_id = ${nid} and channel = 'abe' and state = 'ok'`).map((r: any) => r.pd));
      const todo = rows.filter((r: any) => !done.has(r.pd));
      for (let k = 0; k < todo.length; k += 2) {
        if (Date.now() - t0 > 110000) { out.abe_left_for_next_run = todo.length - k; break; }   // the rest next run
        await Promise.all(todo.slice(k, k + 2).map(async (r: any) => { const [st, d] = await abeOne(r.pd, r.title, r.author); await save("abe", r.pd, st, d); }));
        await sleep(1200);
      }
      out.abe_checked = todo.length; out.abe_already_ok = done.size;
      // v4: auto-fix books still showing AbeBooks' stock picture
      const sentAt = (await sql`select max(coalesce(finished_at, updated_at)) t from pipeline.send_jobs where id = any(${abeIds})`)[0]?.t;
      if (sentAt && Date.now() - new Date(sentAt).getTime() > 2 * 3600e3) {
        const noPic = await sql`select c.pd, c.detail from pipeline.launch_live_check c where c.night_id = ${nid} and c.channel = 'abe' and c.state = 'waiting' and c.detail like 'no photos%'`;
        const resend: string[] = [];
        for (const r of noPic as any[]) {
          const [last] = await sql`select max(updated_at) t from pipeline.send_items where pd = ${r.pd} and note like 'photos re-sent%'`;
          const lastT = last?.t ? new Date(last.t).getTime() : 0;
          if (!lastT || Date.now() - lastT > 24 * 3600e3) resend.push(r.pd);
          else if (Date.now() - lastT > 8 * 3600e3) {
            await save("abe", r.pd, "problem", "still no photos on AbeBooks after a re-send");
            await sql`select pipeline.alert_add('AbeBooks', ${r.pd + ": AbeBooks still shows no photos"}, 'Its photos were sent twice and AbeBooks still shows the stock picture. Claude will look at it - tell Claude if you want it checked now.', ${r.pd}, null, 'issue', ${"abenopic:" + r.pd})`.catch(() => null);
          }
        }
        if (resend.length) {
          await sql`select pipeline.abe_photos_resend_pds(${resend}::text[])`;
          out.abe_photos_resent = resend.length;
          await sql`select pipeline.alert_add('AbeBooks', ${"Photos re-sent for " + resend.length + " AbeBooks book" + (resend.length === 1 ? "" : "s")}, ${"AbeBooks was showing the stock picture for " + resend.join(", ") + ". Their photos were sent again automatically - nothing to do."}, null, null, 'handled', ${"abeauto:" + nid + ":" + new Date().toISOString().slice(0, 10)})`.catch(() => null);
        }
      }
    }

    return json({ ok: true, counts: out });
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 400) }, 500);
  } finally { await sql.end({ timeout: 3 }); }
});
