-- Hide submitter_email from the anon key. All current reads/writes of it use the service role.
-- NOTE: anon now has column-level SELECT. A NEW column added to pending_events is NOT readable
-- by anon until added here: grant select (new_col) on public.pending_events to anon;
revoke select on public.pending_events from anon;
grant select (id, event_name, date, start_time, venue_name, address, price, ticket_link, vibe_tags, image_url, status, created_at, description, neighborhood, city, end_time, display_order, featured, category, lat, lng, state, is_private_location, private_location_note, source, external_id, likes, like_count, price_level, why_tonight, venue_id, market_id, is_recurring, recurrence_frequency, recurrence_days, recurrence_end_date, parent_event_id) on public.pending_events to anon;
