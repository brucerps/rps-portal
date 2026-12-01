-- Field trips (Dec 2026): Start trip with selfie → lunch break → back → End trip; on-phone odometer; daily summary.
-- Applied to rps-staging through the Supabase MCP as migrations "field_trips_selfies_daily" and "field_days_round_fix"
-- (full function bodies are in supabase_migrations.schema_migrations and visible with pg_get_functiondef):
--   public.field_days(p_emp uuid, p_from date, p_to date)  one row per employee per IST day: trip start/end + locations,
--       selfie, lunch start/end/minutes, worked minutes (trip minus lunch), km (phone odometer, or straight lines between
--       points if larger/missing), points, gaps > 25 min outside lunch, collections assigned/visited/due/collected.
--       Callable by the employee for themselves, or by founder / HR / department heads for anyone.
--   public.field_days_internal(uuid, date)  same, as jsonb, for the Google Sheet "Daily summary" (not callable by users)
--   public.field_track_after_insert()       sends every event (with km and selfie link) to the Sheet; on trip end / punch out
--       also sends that day's summary row.
alter table public.field_track drop constraint if exists field_track_kind_check;
alter table public.field_track add constraint field_track_kind_check
  check (kind in ('consent','login','logout','punch_in','punch_out','ping','trip_start','lunch_start','lunch_end','trip_end'));
alter table public.field_track add column if not exists trip_m int check (trip_m between 0 and 500000);
alter table public.field_track add column if not exists photo_path text check (length(photo_path) <= 300);
alter table public.field_track add column if not exists photo_url text check (length(photo_url) <= 2000);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('field-photos', 'field-photos', false, 2097152, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
create policy field_photos_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'field-photos' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_employee());
create policy field_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'field-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin() or public.is_hr()));
