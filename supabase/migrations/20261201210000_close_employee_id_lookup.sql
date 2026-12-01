-- Sign-in is by work email only; nobody may turn an employee ID into an email (applied as close_employee_id_email_lookup).
revoke execute on function public.portal_login_email(text) from public, anon, authenticated;
grant execute on function public.portal_login_email(text) to service_role;
