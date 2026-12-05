-- 2026-12-04 Papa Duck: "pd 0376 and 0377 from vinted please verify if listed at right price and holding?"
-- PD-0376 (hold 50, ready since Nov 30) was photographed tonight. Its price landed at 06:10:31 UTC and the auto-list ran right then,
-- but the family-friendly check only landed at 06:11:02 - so it stopped with a NEED card ("Missing: your OK on the family-friendly check").
-- Fix 1: trigger zz_drafts_hold_ready_autolist now fires AFTER UPDATE OF pricing, ident, answers (was pricing only), so the auto-list
--        retries the moment the family check (ident.audience) or an answer lands.
-- Fix 2: pipeline.hold_auto_list closes the 'holdauto:<id>' NEED card when the book lists.
-- Ran hold_auto_list(50): PD-0376 Sent at $22.99 (Keepa today $27.18 delivered - $4.50), 🚩 eBay 10 copies avg $48.30 delivered.
-- PD-0377 (hold 25): holding on the Hold Shelf, draft $29.99 = Mar season top $34.25 - $4.50; lists itself around March.
drop trigger zz_drafts_hold_ready_autolist on pipeline.drafts;
create trigger zz_drafts_hold_ready_autolist after update of pricing, ident, answers on pipeline.drafts for each row execute function pipeline.drafts_hold_ready_autolist();
