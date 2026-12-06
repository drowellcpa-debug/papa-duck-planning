-- 2026-12-06 Papa Duck: "no I am scanning them too so take that off please" / "I decided to list them".
-- The 11/6 pins/jewelry skip (trigger drafts_skip_pins -> pipeline.drafts_skip_pins_fn) is OFF; jewelry is priced by items-worker like any item.
alter table pipeline.drafts disable trigger drafts_skip_pins;
-- The 14 skipped pieces (drafts 1572-1593) got ident.pin_ok = true, the SKIP flag removed, item_stale = true -> re-priced.
-- To turn the skip back on: alter table pipeline.drafts enable trigger drafts_skip_pins;
