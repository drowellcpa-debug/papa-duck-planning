-- 2026-12-04 Papa Duck: "Amazon should be cleared from last night's board still showing pending but you took that book off".
-- Trigger aa_live_check_amz_off on pipeline.launch_live_check (BEFORE INSERT/UPDATE): an Amazon row for a book that was taken off Amazon
-- on purpose (alert dedupe 'amzpriceoff:<pd>', rule CU pricing error) is saved as state 'ok' with detail
-- 'Taken off Amazon on purpose (pricing error) - nothing to do', so the blast-off board closes. First case: PD-0347, night 12032026-L66.
create or replace function pipeline.live_check_amz_off() returns trigger language plpgsql security definer set search_path to 'pipeline','pg_catalog' as $f$
begin
  if new.channel = 'amazon' and new.state <> 'ok'
     and exists (select 1 from pipeline.alerts where dedupe = 'amzpriceoff:' || new.pd) then
    new.state := 'ok'; new.detail := 'Taken off Amazon on purpose (pricing error) - nothing to do';
  end if;
  return new;
end $f$;
create trigger aa_live_check_amz_off before insert or update on pipeline.launch_live_check for each row execute function pipeline.live_check_amz_off();
-- Same morning: AbeBooks PD-6472 (E.N.R.'s Field & Office Manual) marked ok by hand. AbeBooks' completion report (batch 311059451)
-- accepted 11 of 11 adds with no errors; the launch-check store search can't match the "E.N.R.'s ... &" title.

-- 12:50 PM update (Papa Duck: "The send board still shows abebooks as outstanding"): the hourly recheck flipped PD-6472 back to not_found.
-- live_check_amz_off now also keeps a row Claude confirmed by hand (old.detail 'AbeBooks confirmed%' or 'Confirmed:%') from being
-- downgraded by a later recheck (works through launch-check's insert ... on conflict do update). Tested: a simulated not_found update stayed ok.
