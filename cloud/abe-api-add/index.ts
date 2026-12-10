// Papa Duck - Edge Function "abe-api-add" (2026-12-10). Papa Duck: "Dig deeper you have api" - PD-6606 was received in 3 upload files
// but never showed in his AbeBooks store. The file route only says "received"; this sends ONE book through the Inventory Update API
// ("add" = create or fully replace) and returns AbeBooks' own answer code + message, so a rejection says why. Photos are not sent
// (they go up by file name). POST {pd, title, author?, publisher?, price, binding?, hard?, condition, description, year?, isbn?, qty?, dry?}
// with x-backup-secret. Request (password masked) and response are kept in pipeline.abe_probe.
import postgres from "npm:postgres@3.4.4";
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o, null, 1), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const [cfg] = await sql`select value from backup.config where key = 'cron_secret'`;
    if (req.headers.get("x-backup-secret") !== cfg?.value) return json({ error: "not allowed" }, 403);
    const b = await req.json().catch(() => ({}));
    const pd = String(b.pd || "").toUpperCase();
    if (!/^PD-\w+$/.test(pd) || !b.title || !(Number(b.price) > 0)) return json({ ok: false, error: "need pd, title, price" }, 400);
    const K = JSON.parse((await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`)[0].decrypted_secret).abe;
    const t = [
      `<transactionType>add</transactionType>`, `<vendorBookID>${esc(pd)}</vendorBookID>`,
      b.author ? `<author>${esc(b.author)}</author>` : "", `<title>${esc(b.title)}</title>`,
      b.publisher ? `<publisher>${esc(b.publisher)}</publisher>` : "",
      `<price currency="USD">${Number(b.price).toFixed(2)}</price>`,
      b.binding ? `<binding type="${b.hard ? "hard" : "soft"}">${esc(b.binding)}</binding>` : "",
      `<firstEdition>false</firstEdition>`, `<signed>false</signed>`,
      `<description>${esc(b.description || "")}</description>`,
      b.condition ? `<bookCondition>${esc(b.condition)}</bookCondition>` : "",
      b.isbn ? `<isbn>${esc(b.isbn)}</isbn>` : "",
      b.year ? `<publishYear>${esc(b.year)}</publishYear>` : "",
      `<quantity amount="${Number(b.qty) > 0 ? Math.floor(Number(b.qty)) : 1}"></quantity>`,
    ].filter(Boolean).map((x) => "      " + x).join("\n");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<inventoryUpdateRequest version="1.0">\n  <action name="bookupdate">\n    <username>${esc(K.username)}</username>\n    <password>${esc(K.password)}</password>\n  </action>\n  <AbebookList>\n    <Abebook>\n${t}\n    </Abebook>\n  </AbebookList>\n</inventoryUpdateRequest>\n`;
    const masked = xml.replace(/<password>[^<]*</, "<password>***<");
    const T = "@" + Date.now();
    await sql`insert into pipeline.abe_probe (k, html, at) values (${"abeadd-xml:" + pd + T}, ${masked}, now())`;
    if (b.dry) return json({ ok: true, dry: true, xml: masked });
    const res = await (await fetch("https://inventoryupdate.abebooks.com:10027", { method: "POST", body: xml, headers: { "Content-Type": "text/xml; charset=utf-8" } })).text();
    await sql`insert into pipeline.abe_probe (k, html, at) values (${"abeadd-res:" + pd + T}, ${res}, now())`;
    const code = (/<code>([^<]*)<\/code>/.exec(res) || [])[1] || "", msg = (/<message>([^<]*)<\/message>/.exec(res) || [])[1] || "";
    return json({ ok: code === "600", code, message: msg, raw: res.slice(0, 1500) });
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 400) }, 500);
  } finally { await sql.end({ timeout: 3 }); }
});
