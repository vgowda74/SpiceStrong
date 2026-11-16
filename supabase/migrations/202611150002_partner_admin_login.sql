BEGIN;
-- Only the server can resolve admin email addresses for magic-link delivery.
CREATE VIEW public.partner_admin_emails WITH(security_invoker=true) AS
 SELECT u.email FROM auth.users u JOIN public.partner_admins a ON a.user_id=u.id;
REVOKE ALL ON public.partner_admin_emails FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.partner_admin_emails TO service_role;
COMMIT;
