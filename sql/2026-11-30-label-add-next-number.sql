-- 2026-11-30 Papa Duck: "I may want to add a book to the bin, can you have it so I can print a label to the amazon sku printer in my office,
--   I will start using your numbers, can you grab the next number in my sequence" ... "in the book station".
-- pipeline.label_add: hands out the NEXT number in his sticker sequence (6000-9999: highest ever used + 1, never reused),
-- puts the book in the bin as a LIST sticker (so it shows on the bin's duck board), and returns what to print.
-- p_pile_id: a Quick check LIST row with no number yet gets the number instead of a new row.
create or replace function pipeline.label_add(p_title text, p_bin integer, p_who text, p_pile_id bigint default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'pipeline', 'pg_catalog'
as $function$
declare n int; k text; t text := left(btrim(coalesce(p_title, '')), 200); r record; nid bigint;
begin
  perform pg_advisory_xact_lock(hashtext('pd_label_next'));
  if p_pile_id is not null then
    select id, title, pd into r from pipeline.cleanup_piles where id = p_pile_id;
    if found and r.pd is not null then
      return jsonb_build_object('ok', true, 'reprint', true, 'id', r.id, 'pd', upper(r.pd), 'title', coalesce(nullif(t, ''), r.title), 'bin', p_bin);
    end if;
    if found and t = '' then t := coalesce(r.title, ''); end if;
  end if;
  if t = '' then return jsonb_build_object('ok', false, 'error', 'Type the book title first'); end if;
  select greatest(
      coalesce((select value::int from pipeline.config where key = 'label_next_pd'), 0) - 1,
      coalesce((select max(substring(upper(pd) from '^PD-(\d{4})$')::int) from pipeline.cleanup_piles where upper(pd) ~ '^PD-[6-9]\d{3}$'), 0),
      coalesce((select max(substring(upper(pd) from '^PD-(\d{4})$')::int) from pipeline.drafts where upper(pd) ~ '^PD-[6-9]\d{3}$'), 0),
      coalesce((select max(substring(upper(pd) from '^PD-(\d{4})$')::int) from pipeline.drafts_deleted where upper(pd) ~ '^PD-[6-9]\d{3}$'), 0),
      coalesce((select max(substring(upper(pd) from '^PD-(\d{4})$')::int) from pipeline.draft_presets where upper(pd) ~ '^PD-[6-9]\d{3}$'), 0),
      5999) + 1 into n;
  -- the Station's saved list holds an old PD-9999 test, so it is not used for "highest"; any number used ANYWHERE is still skipped
  while exists (select 1 from pipeline.cleanup_piles where upper(pd) = 'PD-' || n)
     or exists (select 1 from pipeline.drafts where upper(pd) = 'PD-' || n)
     or exists (select 1 from pipeline.drafts_deleted where upper(pd) = 'PD-' || n)
     or exists (select 1 from pipeline.draft_presets where upper(pd) = 'PD-' || n)
     or exists (select 1 from pipeline.station_books where upper(label) = 'PD-' || n) loop
    n := n + 1;
  end loop;
  if n > 9999 then return jsonb_build_object('ok', false, 'error', 'The 6000-9999 numbers are used up - tell Claude'); end if;
  k := 'PD-' || n;
  if p_pile_id is not null and exists (select 1 from pipeline.cleanup_piles where id = p_pile_id and pd is null) then
    update pipeline.cleanup_piles set pd = k, title = t, bin = coalesce(case when p_bin > 0 then p_bin end, bin), pile = 'LIST' where id = p_pile_id returning id into nid;
  else
    insert into pipeline.cleanup_piles (batch, pile, pile_suggested, title, pd, bin, reason)
    values ('Station ' || to_char(now() at time zone 'America/Los_Angeles', 'YYYY-MM-DD'), 'LIST', 'LIST', t, k,
            case when p_bin > 0 then p_bin end, 'Printed label from the Book Station (' || coalesce(nullif(p_who, ''), 'station') || ')')
    returning id into nid;
  end if;
  insert into pipeline.config (key, value) values ('label_next_pd', (n + 1)::text)
    on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true, 'id', nid, 'pd', k, 'title', t, 'bin', case when p_bin > 0 then p_bin end,
    'bin_status', case when p_bin > 0 then pipeline.bin_status(p_bin) else '{}'::jsonb end);
end $function$;
