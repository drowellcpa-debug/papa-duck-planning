-- 2026-11-28 Papa Duck: "Should be no difference" / "Yes" -> 27 live books raised to their Drafts full-check price on every store.
-- eBay + Etsy + Amazon + Airtable: pipeline.price_review rows (reviewer 'claude (Drafts price, Papa Duck OK 2026-11-28)',
--   evidence {listed:true, source:'drafts full check', papa_duck_ok:true}) pushed by reprice-push v4 (26 at once, PD-6032 Etsy on the retry).
-- AbeBooks: abe-qty v7 {"pd","price","title"} for each of the 27 (all code 600, photos + qty kept, live page shows the new price);
--   results kept in pipeline.abe_reprice_1128, price_review evidence.ch.abe set to 'done'.
-- abe-qty v8: AbeBooks' store search by PD number (kn=PD-xxxx) stopped finding his books, so with no listing number passed
--   abe-qty now uses audit.live's AbeBooks listing number first, then a title search (Drafts title when none passed).
--   This keeps the "Add copies" box (qty-set, sends pd + qty only) from wrongly answering "not on AbeBooks".
create table if not exists pipeline.abe_reprice_1128 (pd text primary key, title text, price numeric, res jsonb, at timestamptz);
