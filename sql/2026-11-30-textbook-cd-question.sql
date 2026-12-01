-- 2026-11-30: Textbook CD / access code — the Book Station now ASKS (Station v64).
-- Papa Duck: "when I click textbooks you need to ask if cd is inlcuded right in the papa duck app. I did not get any CDs for these"
-- Default (No, or not answered): "No CD, DVD or online access code is included."
-- Yes: "A CD, DVD or access code is included but has not been verified or tested and is not guaranteed to work."
-- The Station's answer travels in answers.tell ("💿 TEXTBOOK CD/ACCESS CODE: INCLUDED" / "NONE") and answers.station.cd if present.
-- Any older sentence is swapped out, so the trigger is safe to re-run.
create or replace function pipeline.drafts_textbook_codes()
 returns trigger
 language plpgsql
 set search_path to 'pipeline', 'pg_catalog'
as $function$
declare
  s_old  text := 'Any CDs, DVDs or online access codes have not been verified or tested and are not guaranteed to work.';
  s_no   text := 'No CD, DVD or online access code is included.';
  s_yes  text := 'A CD, DVD or access code is included but has not been verified or tested and is not guaranteed to work.';
  li_old text := '<li>⚠️ Any CDs, DVDs or online access codes have not been verified or tested and are not guaranteed to work</li>';
  li_no  text := '<li>❌ No CD, DVD or online access code is included</li>';
  li_yes text := '<li>⚠️ A CD, DVD or access code is included but has not been verified or tested and is not guaranteed to work</li>';
  inc boolean; s text; li text;
  b1 text; b2 text; nb1 text; nb2 text; p int; q int;
begin
  if new.built_at is not null or new.pricing is null or not pipeline.is_textbook(new.ident, new.pricing) then return new; end if;
  inc := coalesce(new.answers->'station'->>'cd', '') = 'yes'
         or coalesce(new.answers->>'tell', '') ~ 'CD/ACCESS CODE: INCLUDED';
  s  := case when inc then s_yes else s_no end;
  li := case when inc then li_yes else li_no end;
  b1 := coalesce(new.pricing->>'b1', ''); b2 := coalesce(new.pricing->>'b2', '');
  if b1 <> '' and strpos(b1, s) = 0 then
    nb1 := btrim(replace(replace(replace(b1, s_old, ''), s_no, ''), s_yes, ''));
    nb1 := regexp_replace(nb1, '\s{2,}', ' ', 'g');
    new.pricing := jsonb_set(new.pricing, '{b1}', to_jsonb(nb1 || ' ' || s));
  end if;
  if b2 <> '' and strpos(b2, li) = 0 then
    nb2 := replace(replace(replace(b2, li_old, ''), li_no, ''), li_yes, '');
    p := strpos(nb2, '📋');
    if p > 0 then
      q := strpos(substr(nb2, p), '<ul>');
      if q > 0 then
        nb2 := substr(nb2, 1, p + q + 2) || li || substr(nb2, p + q + 3);
        new.pricing := jsonb_set(new.pricing, '{b2}', to_jsonb(nb2));
      end if;
    end if;
  end if;
  return new;
end $function$;
