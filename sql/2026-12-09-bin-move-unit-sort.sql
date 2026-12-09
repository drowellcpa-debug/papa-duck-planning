-- 2026-12-09 Papa Duck: "I want them in one sorting bin and my app can then let me scan the book tag later and move to final bin".
-- Bin 901 = 📥 Unit Sort, a holding bin like 900 Office Hold (bins 900+ never fill and never set the next number - bin_new/bin_status).
-- pipeline.bin_move(p_pd, p_bin, p_who): puts a stickered book in its final bin - cleanup_piles.bin, drafts.bin (+ bin_synced=false
--   so Airtable gets it), unused draft_presets.bin; claims the bin for p_who if nobody has it. Refuses a PD that is on no book.
-- Edge function bin-move (cloud/bin-move/index.ts, verify_jwt off, same station passcode / sorter PINs) calls it.
-- Sorting Helper (sort.html 2026-12-09a): 📥 Unit Sort in the bin picker; labels printed in Unit Sort leave the bin off;
--   📦 Move mode = pick/new/type the final bin, scan each PD label barcode.
create or replace function pipeline.bin_move(p_pd text, p_bin integer, p_who text default null)
returns jsonb language plpgsql as $$
declare k text := 'PD-' || substring(upper(coalesce(p_pd,'')) from '(\d{3,5}[A-Z]?)'); t text; was int; n1 int := 0; n2 int := 0; s jsonb;
begin
  if k is null or k = 'PD-' then return jsonb_build_object('ok', false, 'error', 'That is not a PD label. Scan the barcode on the PD sticker.'); end if;
  if p_bin is null or p_bin < 1 then return jsonb_build_object('ok', false, 'error', 'Pick the bin you are moving books into first.'); end if;
  select coalesce(d.ident->>'title', ''), d.bin into t, was from pipeline.drafts d where upper(d.pd) = k order by d.id desc limit 1;
  if t is null then select coalesce(c.title, ''), c.bin into t, was from pipeline.cleanup_piles c where upper(c.pd) = k order by c.id desc limit 1; end if;
  if t is null and not exists (select 1 from pipeline.draft_presets p where upper(p.pd) = k) then
    return jsonb_build_object('ok', false, 'pd', k, 'error', k || ' is not on any book yet. Check the label.');
  end if;
  update pipeline.cleanup_piles set bin = p_bin where upper(pd) = k and bin is distinct from p_bin; get diagnostics n1 = row_count;
  update pipeline.drafts set bin = p_bin, bin_synced = false where upper(pd) = k and bin is distinct from p_bin; get diagnostics n2 = row_count;
  update pipeline.draft_presets set bin = p_bin where upper(pd) = k and used_at is null;
  if p_who is not null and p_bin < 900 then
    insert into pipeline.bin_claims(bin, who) values (p_bin, p_who) on conflict do nothing;
  end if;
  s := pipeline.bin_status(p_bin);
  return s || jsonb_build_object('ok', true, 'pd', k, 'title', t, 'from', was, 'moved', (n1 + n2) > 0);
end $$;
