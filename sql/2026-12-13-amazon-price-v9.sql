-- 2026-12-13 Papa Duck: "Can you read transcript and see if we are repricing ok" (Romer the Roamer, "The Best Way to Reprice for
-- Selling Books on Amazon is Here") -> "Yes. We are doing this for Amazon" + "My Amazon sales are dismal" (17 Amazon sales in 30 days
-- vs 104 eBay, ~374 merchant listings).
-- Edge function amazon-price v9 deployed (cloud/amazon-price-v9.ts). Switched on with:
insert into pipeline.config(key,value) values ('amazon_v9','on') on conflict (key) do update set value='on';
-- To go back to the v8 rule: update pipeline.config set value='off' where key='amazon_v9';
-- What v9 changed:
--  * landed-to-landed: v8 set our ITEM price at the competitor's landed price + 50c, so our shipping credit ($3.99-$8.29, read
--    from our own offer) sat on top -> we were ~$4-9 above everyone. Biggest reason for the dismal Amazon sales.
--  * condition-aware: compared with same-or-better condition copies; new_new books now compared with New offers (v8: Used).
--  * age steps: 0-30 days higher of Used buy box / best same-or-better copy (none: 20% over buy box); 31-90 match buy box;
--    91+ match cheapest. Never under cheapest other copy, never under amazon_min ($7.99). All v3-v8 guards kept.
-- One-off sweep cron 'pd-amazon-v9-sweep' (every 3 min, {"hours":1}) unschedules itself at 2026-12-14 01:00 UTC.
-- First live batch (40): 18 changed, 10 same, 7 skip (FBA / not buyable), 5 gone, 0 errors.

-- v10 (same day) - Papa Duck "Yes make that our new policy" (Rule DB): FBA books repriced with the same rules.
insert into pipeline.config(key,value) values ('amazon_fba_reprice','on'),('amazon_fba_min','8.99') on conflict (key) do update set value=excluded.value;
select cron.alter_job((select jobid from cron.job where jobname='pd-amazon-price'), schedule := '17 * * * *');   -- hourly (was every 2 h)
-- FBA first run: 46 checked, 30 changed (6 -> $9.99 fee gap), 13 same, 3 out of stock. Box 3 held ~2 weeks.
