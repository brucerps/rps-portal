-- Security hardening (Dec 2026), applied to rps-staging as "security_hardening_dec2026".
-- 1. The public (anon) key has no table access; all data goes through sign-in + row-level security.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
-- 2. SECURITY DEFINER functions: not callable with the public key (except the sign-in lookup);
--    trigger functions and internal helpers are not callable through the API at all.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, p.proname, p.prorettype = 'trigger'::regtype is_trg
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.is_trg or f.proname in ('sheets_post','field_days_internal','queue_access_mail','mark_overdue_followups','founder_emails') then
      execute format('revoke execute on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;
grant execute on function public.portal_login_email(text) to anon;
-- 3. Every public function has a fixed search_path.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop execute format('alter function %s set search_path = public, pg_temp', f.sig); end loop;
end $$;
-- 4. The mailer only runs for the scheduled job, which sends integration_settings.cron_key as x-cron-key.
alter table public.integration_settings add column if not exists cron_key text not null default encode(extensions.gen_random_bytes(24), 'hex');
select cron.alter_job(j.jobid, command := $cmd$select net.http_post(url := 'https://rcnvbrpoheefipuaxlmx.supabase.co/functions/v1/mailer',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select cron_key from public.integration_settings where id = 1)),
  body := '{"source":"cron"}'::jsonb, timeout_milliseconds := 5000)$cmd$)
from cron.job j where j.jobname = 'rps-mailer';
-- 5. Backend-only functions stay backend-only (the loop above must not widen them to signed-in users).
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and p.proname in ('engine_add_lead','engine_claim_batch','engine_known_companies','engine_plan_today',
      'expected_band','find_possible_duplicates_engine','is_suppressed','maya_log_run','purge_unused_employee','refresh_next_action','score_band')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
