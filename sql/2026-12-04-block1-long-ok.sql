-- 2026-12-04 10:35 PM Papa Duck: "this has happend the last several nights, something I am doing?" -> "yes, please fix, I need this more automatic"
-- Books sat on "pricing" for up to an hour (PD-6548 80 min): the writer's Block 1 came out over 700 chars, price-worker sends it back
-- for a full rewrite (up to 3 tries), each retry waits its turn. Worse on old books with lots of wear (10 over on 12/04 vs 0-3 usual).
-- Fix (database side, price-worker untouched): BEFORE UPDATE OF pricing trigger drafts_b1_length_ok - when the ONLY failed check is
-- "Block 1 is N characters" with N <= 1000 (eBay's limit), the check is cleared and price_stale set false (pricing.b1_long_ok = N).
-- Skipped if he edited the draft while it was being priced (updated_at > price_claimed_at) or it's already built. Writer still asked for 250-600.
-- Tested in rollback: 715 chars -> stale false, checks cleared; 1100 chars -> still retried.
create or replace function pipeline.drafts_b1_length_ok() returns trigger language plpgsql security definer set search_path to 'pipeline','pg_catalog' as $f$
declare cf jsonb := coalesce(new.pricing->'checks_failed','[]'::jsonb); x text; n int; ok boolean := true;
begin
  if new.built_at is not null or not coalesce(new.price_stale,false) or jsonb_array_length(cf) = 0 then return new; end if;
  if old.price_claimed_at is not null and new.updated_at > old.price_claimed_at then return new; end if;
  for x in select jsonb_array_elements_text(cf) loop
    n := (regexp_match(x, '^Block 1 is (\d+) characters'))[1]::int;
    if n is null or n > 1000 then ok := false; end if;
  end loop;
  if ok and length(coalesce(new.pricing->>'b1','')) <= 1000 then
    new.pricing := new.pricing || jsonb_build_object('checks_failed', '[]'::jsonb, 'b1_long_ok', length(new.pricing->>'b1'));
    new.price_stale := false;
  end if;
  return new;
end $f$;
create trigger drafts_b1_length_ok before update of pricing on pipeline.drafts for each row execute function pipeline.drafts_b1_length_ok();
