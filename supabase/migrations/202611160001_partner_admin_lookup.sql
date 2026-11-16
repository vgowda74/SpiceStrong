BEGIN;
-- The service role cannot read auth.users directly. This narrow owner-executed
-- view exposes only authorized admin email addresses to the portal server.
-- Do not grant service_role general SELECT access to auth.users.
ALTER VIEW public.partner_admin_emails SET (security_invoker=false,security_barrier=true);
REVOKE ALL ON public.partner_admin_emails FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.partner_admin_emails TO service_role;
COMMIT;
