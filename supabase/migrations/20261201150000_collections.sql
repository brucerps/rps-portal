-- Field collections (Dec 2026): monthly customer lists per employee, visits recorded with GPS, founder/HR reports.
-- Applied to rps-staging on 2026-12-01. Functions record_collection_visit and import_collections are security definer.
insert into public.roles(role_key, display_name) values ('collections', 'Field collections') on conflict (role_key) do nothing;

create or replace function public.has_role(p_role text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employee_roles er join public.roles r on r.id = er.role_id
    join public.profiles p on p.id = er.employee_id and p.active where er.employee_id = auth.uid() and r.role_key = p_role);
$$;
create or replace function public.can_manage_collections() returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.is_hr() or public.has_role('department_head');
$$;

create table if not exists public.collection_items (
  id uuid primary key default gen_random_uuid(),
  assigned_to uuid not null references public.profiles(id),
  due_date date not null,
  customer_name text not null check (length(customer_name) between 1 and 160),
  ref text check (length(ref) <= 80),
  phone1 text check (length(phone1) <= 30), phone2 text check (length(phone2) <= 30),
  address text check (length(address) <= 600),
  guarantor_name text check (length(guarantor_name) <= 160), guarantor_phone text check (length(guarantor_phone) <= 30),
  amount_due numeric(12,2) not null check (amount_due >= 0),
  amount_collected numeric(12,2) not null default 0 check (amount_collected >= 0),
  home_lat double precision, home_lng double precision,
  status text not null default 'pending' check (status in ('pending','collected','partial','promised','not_home','refused','wrong_address','rescheduled')),
  visits int not null default 0, last_visit_at timestamptz, promise_date date, batch text,
  created_by uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists collection_items_emp_day on public.collection_items(assigned_to, due_date);
create index if not exists collection_items_day on public.collection_items(due_date);
alter table public.collection_items enable row level security;
create policy ci_read on public.collection_items for select to authenticated using (assigned_to = auth.uid() or public.can_manage_collections());
create policy ci_manage on public.collection_items for all to authenticated using (public.can_manage_collections()) with check (public.can_manage_collections());

create table if not exists public.collection_visits (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.collection_items(id) on delete cascade,
  employee_id uuid not null default auth.uid() references public.profiles(id),
  at timestamptz not null default now(),
  outcome text not null check (outcome in ('collected','partial','promised','not_home','refused','wrong_address','rescheduled')),
  amount numeric(12,2) not null default 0 check (amount >= 0),
  mode text check (mode in ('cash','upi','cheque','bank')), promise_date date,
  lat double precision, lng double precision, accuracy int, distance_m int,
  note text check (length(note) <= 1000)
);
create index if not exists collection_visits_item on public.collection_visits(item_id);
create index if not exists collection_visits_emp_at on public.collection_visits(employee_id, at desc);
alter table public.collection_visits enable row level security;
create policy cv_read on public.collection_visits for select to authenticated using (employee_id = auth.uid() or public.can_manage_collections());
-- visits are written only through record_collection_visit(); never edited or deleted

create or replace function public.record_collection_visit(p_item uuid, p_outcome text, p_amount numeric, p_mode text,
  p_promise date, p_lat double precision, p_lng double precision, p_accuracy int, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it public.collection_items%rowtype; d int; v_id bigint; e public.profiles%rowtype; v_status text;
begin
  select * into it from public.collection_items where id = p_item for update;
  if not found then raise exception 'Customer not found' using errcode = 'no_data_found'; end if;
  if it.assigned_to <> auth.uid() and not public.can_manage_collections() then
    raise exception 'This customer is assigned to someone else' using errcode = 'insufficient_privilege'; end if;
  if p_outcome in ('collected','partial') and coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount collected' using errcode = 'check_violation'; end if;
  if p_outcome = 'promised' and p_promise is null then raise exception 'Pick the date they promised to pay' using errcode = 'check_violation'; end if;
  if p_lat is not null and it.home_lat is not null then
    d := round(6371000 * 2 * asin(sqrt(power(sin(radians(p_lat - it.home_lat) / 2), 2)
      + cos(radians(it.home_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - it.home_lng) / 2), 2))));
  end if;
  insert into public.collection_visits(item_id, employee_id, outcome, amount, mode, promise_date, lat, lng, accuracy, distance_m, note)
  values (p_item, auth.uid(), p_outcome, case when p_outcome in ('collected','partial') then p_amount else 0 end,
    case when p_outcome in ('collected','partial') then p_mode end, p_promise, p_lat, p_lng, p_accuracy, d, nullif(trim(p_note), ''))
  returning id into v_id;
  v_status := case when p_outcome in ('collected','partial') then
      case when it.amount_collected + p_amount >= it.amount_due then 'collected' else 'partial' end else p_outcome end;
  update public.collection_items set
    amount_collected = amount_collected + case when p_outcome in ('collected','partial') then p_amount else 0 end,
    status = v_status, visits = visits + 1, last_visit_at = now(),
    promise_date = case when p_outcome = 'promised' then p_promise else promise_date end,
    home_lat = case when home_lat is null and p_lat is not null and coalesce(p_accuracy, 999) <= 100 and p_outcome <> 'wrong_address' then p_lat else home_lat end,
    home_lng = case when home_lng is null and p_lat is not null and coalesce(p_accuracy, 999) <= 100 and p_outcome <> 'wrong_address' then p_lng else home_lng end,
    updated_at = now()
  where id = p_item;
  select * into e from public.profiles where id = auth.uid();
  perform public.sheets_post('visit', jsonb_build_object('at', to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI'),
    'code', e.employee_code, 'name', e.full_name, 'customer', it.customer_name, 'ref', it.ref, 'due_date', it.due_date,
    'amount_due', it.amount_due, 'outcome', p_outcome, 'amount', p_amount, 'mode', p_mode, 'promise', p_promise,
    'lat', p_lat, 'lng', p_lng, 'distance_m', d, 'note', p_note));
  return jsonb_build_object('visit', v_id, 'status', v_status, 'distance_m', d);
end $$;
grant execute on function public.record_collection_visit(uuid, text, numeric, text, date, double precision, double precision, int, text) to authenticated;

create or replace function public.import_collections(p_rows jsonb, p_batch text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; v_emp uuid; n int := 0; bad jsonb := '[]'::jsonb; i int := 0; ll text[];
begin
  if not public.can_manage_collections() then raise exception 'Only the founder, HR or a department head can upload collections' using errcode = 'insufficient_privilege'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    select id into v_emp from public.profiles where lower(employee_code) = lower(trim(r->>'employee_code')) and active;
    if v_emp is null then bad := bad || jsonb_build_object('row', i, 'error', 'No active employee with ID ' || coalesce(r->>'employee_code', '(blank)')); continue; end if;
    if coalesce(trim(r->>'customer_name'), '') = '' or (r->>'due_date') is null or (r->>'amount_due') is null then
      bad := bad || jsonb_build_object('row', i, 'error', 'Customer name, date and amount are required'); continue; end if;
    ll := regexp_match(coalesce(r->>'location', ''), '(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)');
    begin
      insert into public.collection_items(assigned_to, due_date, customer_name, ref, phone1, phone2, address, guarantor_name, guarantor_phone,
        amount_due, home_lat, home_lng, batch)
      values (v_emp, (r->>'due_date')::date, trim(r->>'customer_name'), nullif(trim(r->>'ref'), ''), nullif(trim(r->>'phone1'), ''), nullif(trim(r->>'phone2'), ''),
        nullif(trim(r->>'address'), ''), nullif(trim(r->>'guarantor_name'), ''), nullif(trim(r->>'guarantor_phone'), ''),
        (r->>'amount_due')::numeric, ll[1]::double precision, ll[2]::double precision, p_batch);
      n := n + 1;
    exception when others then bad := bad || jsonb_build_object('row', i, 'error', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('added', n, 'errors', bad);
end $$;
grant execute on function public.import_collections(jsonb, text) to authenticated;
