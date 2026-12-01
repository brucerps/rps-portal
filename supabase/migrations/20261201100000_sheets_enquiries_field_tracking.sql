-- Google Sheets bridge, website enquiries and field sales tracking (Dec 2026)
--
-- * integration_settings: the Google Apps Script web-app URL + shared secret (founder only)
-- * website_enquiries:   "Talk to us" form on rockpapersscissors.in (inserted by the website-enquiry edge function)
--                        -> emails info@ and alerts the founder + sales team inside the portal, copies a row to Google Sheets
-- * field_track:         field sales log: login / logout / punch in / punch out / a location ping every 15 minutes on duty
--                        -> copied to the employee's own tab in the Google Sheet. Rows can't be edited or deleted.
-- * field_sales role, and push_leads_to_sheet() for the Leads export.

insert into public.roles(role_key, display_name) values ('field_sales', 'Field sales') on conflict (role_key) do nothing;

-- ---------- settings
create table if not exists public.integration_settings (
  id int primary key default 1 check (id = 1),
  sheets_url text check (sheets_url is null or sheets_url ~ '^https://script\.google\.com/'),
  sheets_secret text not null default encode(extensions.gen_random_bytes(18), 'hex'),
  notify_email text not null default 'info@rockpapersscissors.in',
  updated_at timestamptz not null default now()
);
insert into public.integration_settings(id) values (1) on conflict do nothing;
alter table public.integration_settings enable row level security;
drop policy if exists integration_settings_admin on public.integration_settings;
create policy integration_settings_admin on public.integration_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.is_sales_team() returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.employee_roles er join public.roles r on r.id = er.role_id
    join public.profiles p on p.id = er.employee_id and p.active
    where er.employee_id = auth.uid() and r.role_key in ('sales','telecaller','lead_generation','department_head','field_sales'));
$$;

-- posts one JSON message to the Google Sheet script (does nothing until the founder saves the script URL)
create or replace function public.sheets_post(p_type text, p_data jsonb) returns void language plpgsql security definer set search_path = public as $$
declare s public.integration_settings%rowtype;
begin
  select * into s from public.integration_settings where id = 1;
  if s.sheets_url is null then return; end if;
  perform net.http_post(url := s.sheets_url,
    body := jsonb_build_object('secret', s.sheets_secret, 'type', p_type, 'data', p_data),
    headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000);
end $$;
revoke all on function public.sheets_post(text, jsonb) from public, anon, authenticated;

-- ---------- website enquiries
create table if not exists public.website_enquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (length(name) between 2 and 120),
  phone text check (length(phone) <= 30),
  email text check (length(email) <= 160),
  company text check (length(company) <= 160),
  service text check (length(service) <= 120),
  budget text check (length(budget) <= 60),
  message text check (length(message) <= 3000),
  page text check (length(page) <= 300),
  consent boolean not null default false,
  ip_hash text,
  status text not null default 'new' check (status in ('new','contacted','added_to_crm','spam')),
  handled_by uuid references public.profiles(id),
  handled_at timestamptz,
  check (phone is not null or email is not null)
);
create index if not exists website_enquiries_created on public.website_enquiries(created_at desc);
create index if not exists website_enquiries_ip on public.website_enquiries(ip_hash, created_at);
alter table public.website_enquiries enable row level security;
drop policy if exists website_enquiries_read on public.website_enquiries;
create policy website_enquiries_read on public.website_enquiries for select to authenticated using (public.is_sales_team());
drop policy if exists website_enquiries_update on public.website_enquiries;
create policy website_enquiries_update on public.website_enquiries for update to authenticated
  using (public.is_sales_team()) with check (public.is_sales_team());

create or replace function public.website_enquiry_after_insert() returns trigger language plpgsql security definer set search_path = public as $$
declare s public.integration_settings%rowtype; v_html text; e text;
begin
  select * into s from public.integration_settings where id = 1;
  e := format('%s%s%s', coalesce(new.phone, ''), case when new.phone is not null and new.email is not null then ' · ' else '' end, coalesce(new.email, ''));
  -- email alert
  v_html := format('<h2 style="margin:0 0 8px">New website enquiry</h2><p><b>%s</b>%s<br>%s</p><p><b>Wants:</b> %s%s</p><p>%s</p><p style="color:#666">From %s · %s</p><p><a href="https://brucerps.github.io/rps-portal/">Open the portal</a> to reply and add it to the CRM.</p>',
    replace(replace(new.name,'<','&lt;'),'>','&gt;'),
    case when new.company is not null then ' · ' || replace(replace(new.company,'<','&lt;'),'>','&gt;') else '' end,
    replace(replace(e,'<','&lt;'),'>','&gt;'),
    coalesce(replace(replace(new.service,'<','&lt;'),'>','&gt;'), 'Not said'),
    case when new.budget is not null then ' · budget ' || replace(replace(new.budget,'<','&lt;'),'>','&gt;') else '' end,
    replace(replace(replace(coalesce(new.message,''),'<','&lt;'),'>','&gt;'), E'\n', '<br>'),
    coalesce(new.page, 'rockpapersscissors.in'),
    to_char(new.created_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM'));
  insert into public.email_outbox(kind, to_email, subject, html, payload)
  values ('notice', s.notify_email, 'New enquiry: ' || new.name || coalesce(' · ' || new.company, ''), v_html, jsonb_build_object('enquiry_id', new.id));
  -- in-portal alert for the founder and the sales team
  insert into public.notifications(recipient_id, title, body, entity_type, entity_id)
  select distinct p.id, 'New website enquiry', new.name || coalesce(' · ' || new.company, '') || ' · ' || e, 'website_enquiry', new.id
  from public.profiles p join public.employee_roles er on er.employee_id = p.id join public.roles r on r.id = er.role_id
  where p.active and r.role_key in ('admin','sales','telecaller','department_head');
  -- Google Sheet
  perform public.sheets_post('enquiry', jsonb_build_object('id', new.id, 'at', to_char(new.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI'),
    'name', new.name, 'phone', new.phone, 'email', new.email, 'company', new.company, 'service', new.service, 'budget', new.budget,
    'message', new.message, 'page', new.page));
  return new;
end $$;
drop trigger if exists website_enquiry_after_insert on public.website_enquiries;
create trigger website_enquiry_after_insert after insert on public.website_enquiries for each row execute function public.website_enquiry_after_insert();

-- ---------- field sales tracking
create table if not exists public.field_track (
  id bigint generated always as identity primary key,
  employee_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('consent','login','logout','punch_in','punch_out','ping')),
  at timestamptz not null default now(),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  accuracy int,
  battery int check (battery between 0 and 100),
  source text check (source in ('app','web')),
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  check (at <= created_at + interval '5 minutes' and at >= created_at - interval '7 days')   -- no back-dating beyond an offline week
);
create index if not exists field_track_emp_at on public.field_track(employee_id, at desc);
alter table public.field_track enable row level security;
drop policy if exists field_track_insert_own on public.field_track;
create policy field_track_insert_own on public.field_track for insert to authenticated
  with check (employee_id = auth.uid() and public.is_active_employee());
drop policy if exists field_track_read on public.field_track;
create policy field_track_read on public.field_track for select to authenticated
  using (employee_id = auth.uid() or public.is_admin() or public.is_hr());
-- no update / delete policies: the log can't be changed after it is written

create or replace function public.field_track_after_insert() returns trigger language plpgsql security definer set search_path = public as $$
declare p public.profiles%rowtype;
begin
  select * into p from public.profiles where id = new.employee_id;
  perform public.sheets_post('track', jsonb_build_object('code', p.employee_code, 'name', p.full_name, 'kind', new.kind,
    'at', to_char(new.at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'), 'lat', new.lat, 'lng', new.lng,
    'accuracy', new.accuracy, 'battery', new.battery, 'source', new.source, 'note', new.note));
  return new;
end $$;
drop trigger if exists field_track_after_insert on public.field_track;
create trigger field_track_after_insert after insert on public.field_track for each row execute function public.field_track_after_insert();

-- ---------- leads export
-- every lead the caller is allowed to see, flattened for CSV / Excel / Google Sheets
create or replace function public.leads_export() returns table (
  lead_code text, business text, contact_name text, designation text, phone text, email text, city text, state text, industry text,
  website text, instagram text, status text, stage text, services text, why_now text, estimated_value numeric, assigned_to text,
  next_action_at timestamptz, created_at timestamptz, source text
) language sql stable security invoker set search_path = public as $$
  select l.lead_code, c.name, ct.full_name, ct.designation, ct.phone_e164, ct.email, c.city, c.state, c.industry,
    c.website, c.instagram_url, l.status::text, l.custom_stage, array_to_string(l.service_interests, ', '), l.why_now, l.estimated_value,
    a.full_name, l.next_action_at, l.created_at, s.source_name
  from public.leads l
  join public.companies c on c.id = l.company_id
  left join public.contacts ct on ct.id = l.contact_id
  left join public.profiles a on a.id = l.assigned_to
  left join public.lead_sources s on s.id = l.source_id
  order by l.created_at desc;
$$;
grant execute on function public.leads_export() to authenticated;

-- founder: rewrite the "Leads" tab of the Google Sheet with every lead
create or replace function public.push_leads_to_sheet() returns int language plpgsql security definer set search_path = public as $$
declare v jsonb; n int;
begin
  if not public.is_admin() then raise exception 'Only the founder can send leads to Google Sheets' using errcode = 'insufficient_privilege'; end if;
  if (select sheets_url from public.integration_settings where id = 1) is null then
    raise exception 'Connect the Google Sheet first (Settings → Google Sheets)' using errcode = 'no_data_found'; end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb), count(*) into v, n from public.leads_export() x;
  perform public.sheets_post('leads', v);
  return n;
end $$;
grant execute on function public.push_leads_to_sheet() to authenticated;

-- founder: send a test row to check the connection
create or replace function public.sheets_test() returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only the founder can do this' using errcode = 'insufficient_privilege'; end if;
  perform public.sheets_post('test', jsonb_build_object('at', to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS')));
end $$;
grant execute on function public.sheets_test() to authenticated;

-- live updates in the portal
do $$ begin
  begin alter publication supabase_realtime add table public.website_enquiries; exception when others then null; end;
  begin alter publication supabase_realtime add table public.field_track; exception when others then null; end;
end $$;
