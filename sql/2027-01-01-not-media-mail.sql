-- 2027-01-01: ChatGPT caught 4 flashcard listings on Media Mail (USPS DMM 173 4.1 does not cover flashcards, maps, posters, games).
-- Papa Duck: "yes please". Fixed live with edge fn ship-policy-fix (PD-7281, PD-7341, PD-7343, PD-7344 -> Calculated Package).
-- Root cause: flashcards scanned as books (format Other, kind not 'item') went in the eBay BOOK run, which always used Media Mail Calculated.
-- Fix: book-run rows where pipeline.not_media_mail() is true now carry ship_policy = backup.config ebay_item_ship_policy (Calculated Package).
create or replace function pipeline.not_media_mail(p_ident jsonb, p_pricing jsonb) returns boolean language sql immutable set search_path to 'pipeline','pg_catalog' as $f$
  select concat_ws(' ', p_ident->>'title', p_ident->>'subtitle_or_series', p_pricing->>'ebay_title') ~* 'flash[ -]?cards?'
      or (lower(coalesce(p_ident->>'format','')) = 'other'
          and concat_ws(' ', p_ident->>'title', p_pricing->>'ebay_title') ~* '\m(road maps?|maps?|posters?|puzzles?|stickers?|board games?|card games?|playing cards|cards on a ring)\M')
$f$;
-- launch_build_files book run (Step 1) gained, right after 'wmaj', wmaj,:
--   'ship_policy', case when pipeline.not_media_mail(ident, pricing) then coalesce((select value from backup.config where key = 'ebay_item_ship_policy'), '273381986020') end,
