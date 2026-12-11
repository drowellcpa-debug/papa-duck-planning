// Papa Duck - ebay-orders-check (2026-10-12; v2 2026-12-11 adds buyer, ship-to city/state/country and whether eBay International Shipping
// handles it - "inernational order?"). READ-ONLY: lists eBay orders from the last N days (default 2) with paid/shipped status,
// item, SKU and title, so a missing close-out can be explained. Auth: x-backup-secret = cron_secret. Result -> backup.config 'ebay_orders_check'.
import postgres from "npm:postgres@3.4.4";
const all = (s: string, tag: string) => [...s.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => m[1]);
const one = (s: string, tag: string) => (s.match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`)) || [])[1] || "";
Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const [cs] = await sql`select value from backup.config where key = 'cron_secret'`;
    if (req.headers.get("x-backup-secret") !== String(cs?.value || "")) return new Response("no", { status: 403 });
    const b = await req.json().catch(() => ({}));
    const r = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'papaduck_keys'`;
    const k = r[0] ? JSON.parse(r[0].decrypted_secret).ebay : null;
    if (!k) return new Response("no ebay keys", { status: 500 });
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const days = Number(b.days || 2);
    const now = new Date(), from = new Date(now.getTime() - days * 86400e3);
    const body = `<?xml version="1.0" encoding="utf-8"?><GetOrdersRequest xmlns="urn:ebay:apis:eBLBaseComponents"><RequesterCredentials><eBayAuthToken>${esc(k.auth_token)}</eBayAuthToken></RequesterCredentials>` +
      `<CreateTimeFrom>${from.toISOString()}</CreateTimeFrom><CreateTimeTo>${now.toISOString()}</CreateTimeTo><OrderRole>Seller</OrderRole><OrderStatus>All</OrderStatus><DetailLevel>ReturnAll</DetailLevel><Pagination><EntriesPerPage>100</EntriesPerPage><PageNumber>1</PageNumber></Pagination></GetOrdersRequest>`;
    const x = await fetch("https://api.ebay.com/ws/api.dll", { method: "POST", body, headers: { "X-EBAY-API-CALL-NAME": "GetOrders", "X-EBAY-API-SITEID": "0",
      "X-EBAY-API-COMPATIBILITY-LEVEL": "1193", "X-EBAY-API-APP-NAME": k.app_id, "X-EBAY-API-DEV-NAME": k.dev_id, "X-EBAY-API-CERT-NAME": k.cert_id, "Content-Type": "text/xml" } });
    const t = await x.text();
    const orders = all(t, "Order").map((o) => {
      const sa = (o.match(/<ShippingAddress>([\s\S]*?)<\/ShippingAddress>/) || [])[1] || "";
      return { order: one(o, "OrderID"), status: one(o, "OrderStatus"), created: one(o, "CreatedTime"), paid: one(o, "PaidTime"),
        shipped: one(o, "ShippedTime"), total: one(o, "Total"), buyer: one(o, "BuyerUserID"),
        ship_city: one(sa, "CityName"), ship_state: one(sa, "StateOrProvince"), ship_country: one(sa, "Country"), ship_country_name: one(sa, "CountryName"),
        intl_program: /GlobalShipping|eBayInternationalShipping|IsMultiLegShipping>true/.test(o),
        items: all(o, "Transaction").map((tr) => ({ itemid: one(tr, "ItemID"), sku: one(tr, "SKU"), title: one(tr, "Title").slice(0, 80), qty: one(tr, "QuantityPurchased"), price: one(tr, "TransactionPrice") })) };
    });
    const out = { at: now.toISOString(), ack: one(t, "Ack"), errors: all(t, "LongMessage").join("; ").slice(0, 300), orders };
    await sql`insert into backup.config (key, value) values ('ebay_orders_check', ${JSON.stringify(out)}) on conflict (key) do update set value = excluded.value`;
    return new Response(JSON.stringify(out, null, 1), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e as Error).message || e) }), { status: 500 });
  } finally { await sql.end({ timeout: 2 }); }
});
