create or replace function public.approve_pending_venue(p_id uuid)
 returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  v_venue_id uuid;
  v_place_id text;
  v_category text;
begin
  select venue_category,
         coalesce(place_id, 'manual_' || regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'))
    into v_category, v_place_id
  from public.pending_venues where id = p_id;

  if v_category is null then
    raise exception 'Choose a venue category (nightlife, entertainment or daytime_outdoor) before approving.'
      using errcode = 'P0001';
  end if;

  insert into public.venues (
    place_id, name, address, lat, lng, neighborhood, venue_category,
    vibe_tags, price_level, source, market_id, why_tonight
  )
  select v_place_id, name, address, lat, lng, neighborhood, v_category,
         coalesce(vibe_tags, '{}'), price_level, 'curated', market_id, why_tonight
  from public.pending_venues where id = p_id
  returning id into v_venue_id;

  insert into public.venue_photos (venue_id, photo_url, photo_source)
  select v_venue_id, image_url, 'user' from public.pending_venues
  where id = p_id and image_url is not null;

  update public.pending_venues
  set status = 'approved', reviewed_at = now(), reviewed_by = auth.uid()
  where id = p_id;

  return v_venue_id;
end;
$function$;
