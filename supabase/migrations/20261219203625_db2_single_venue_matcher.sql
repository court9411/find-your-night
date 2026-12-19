drop trigger if exists trg_set_event_venue_id on public.pending_events;
drop function if exists public.set_event_venue_id();
drop function if exists public.match_venue_for_event(text, double precision, double precision);

create or replace function public.normalize_street_key(p text)
returns text language sql immutable set search_path to 'public' as $$
  select btrim(regexp_replace(
    public.normalize_street(p),
    '\s+(st|ave|rd|blvd|dr|pl|ln|way|pkwy|plz|sq|ct|ter|hwy)$', ''));
$$;

create or replace function public.pending_events_link_venue()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  n text := public.normalize_venue_name(new.venue_name);
  sk text := public.normalize_street_key(new.address);
  hit uuid;
  hits int;
  should_match boolean;
begin
  should_match := new.venue_id is null and (
    tg_op = 'INSERT'
    or new.venue_name is distinct from old.venue_name
    or new.address is distinct from old.address);

  if should_match then
    if length(n) >= 4 then
      select count(*), min(v.id::text)::uuid into hits, hit
      from public.venues v where public.normalize_venue_name(v.name) = n;
      if hits = 1 then new.venue_id := hit; end if;
    end if;
    if new.venue_id is null and length(n) >= 6 then
      select count(*), min(v.id::text)::uuid into hits, hit
      from public.venues v
      where public.normalize_venue_name(v.name) like n || '%'
         or (length(public.normalize_venue_name(v.name)) >= 8
             and n like public.normalize_venue_name(v.name) || '%');
      if hits = 1 then new.venue_id := hit; end if;
    end if;
    if new.venue_id is null and sk ~ '^\d+ \S' then
      select count(*), min(v.id::text)::uuid into hits, hit
      from public.venues v where public.normalize_street_key(v.address) = sk;
      if hits = 1 then new.venue_id := hit; end if;
    end if;
  end if;

  if new.venue_id is not null then
    if tg_op = 'UPDATE' and new.venue_id is distinct from old.venue_id then
      select v.lat, v.lng, coalesce(v.neighborhood, new.neighborhood), coalesce(v.market_id, new.market_id)
        into new.lat, new.lng, new.neighborhood, new.market_id
      from public.venues v where v.id = new.venue_id;
    else
      select coalesce(new.lat, v.lat), coalesce(new.lng, v.lng),
             coalesce(new.neighborhood, v.neighborhood), coalesce(new.market_id, v.market_id)
        into new.lat, new.lng, new.neighborhood, new.market_id
      from public.venues v where v.id = new.venue_id;
    end if;
  end if;

  if new.market_id is null and (select count(*) from public.markets) = 1 then
    select id into new.market_id from public.markets;
  end if;
  return new;
end;
$function$;

create or replace view public.events_needing_venue as
  select id, event_name, venue_name, address, date, status, created_at
  from public.pending_events
  where venue_id is null and status in ('pending','approved')
    and coalesce(is_private_location, false) = false;
revoke all on public.events_needing_venue from anon, authenticated;
