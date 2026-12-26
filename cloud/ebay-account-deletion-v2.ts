// Papa Duck - Edge Function "ebay-account-deletion" v2 (2026-12-26; v2 also blanks the username in saved draft price comps). eBay Marketplace Account Deletion endpoint, needed before the
// Application Growth Check (Browse API limit increase). GET ?challenge_code=... -> {"challengeResponse": sha256hex(code + token + endpoint)}.
// POST (a deleted eBay user) -> logged in pipeline.ebay_account_deletions, cached eBay search rows that mention the username are removed, 204.
// Token lives in pipeline.config ebay_deletion_token (same value typed into the eBay developer portal).
import postgres from "npm:postgres@3.4.4";
const ENDPOINT = "https://gdwxwiwckxthwcsrgywh.supabase.co/functions/v1/ebay-account-deletion";
Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const url = new URL(req.url);
    const code = url.searchParams.get("challenge_code");
    if (req.method === "GET" && code) {
      const [t] = await sql`select value from pipeline.config where key = 'ebay_deletion_token'`;
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code + String(t?.value || "") + ENDPOINT));
      const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
      return new Response(JSON.stringify({ challengeResponse: hex }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const d = body?.notification?.data || {};
      const username = String(d.username || ""), userId = String(d.userId || "");
      await sql`insert into pipeline.ebay_account_deletions (username, user_id, raw) values (${username || null}, ${userId || null}, ${sql.json(body)})`;
      if (username.length >= 3) {
        try { await sql`delete from pipeline.scout_search_cache where position(${'"' + username + '"'} in cast(to_jsonb(scout_search_cache) as text)) > 0`; } catch (_) { /* table shape may differ */ }
        // v2: price comps saved on drafts carry the seller's username - blank it out
        try { await sql`update pipeline.drafts set pricing = regexp_replace(pricing::text, ${'"seller": "' + username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"'}, '"seller": "deleted user"', 'g')::jsonb
                         where strpos(pricing::text, ${'"seller": "' + username + '"'}) > 0`; } catch (_) { /* ignore */ }
        try { await sql`delete from pipeline.ebay_sold_cache where position(${'"' + username + '"'} in cast(to_jsonb(ebay_sold_cache) as text)) > 0`; } catch (_) { /* ignore */ }
      }
      return new Response(null, { status: 204 });
    }
    return new Response("ok", { status: 200 });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e as Error)?.message || e).slice(0, 200) }), { status: 500, headers: { "Content-Type": "application/json" } });
  } finally { await sql.end({ timeout: 3 }); }
});
