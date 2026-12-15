-- Add scoped permissions for administrator accounts.
-- Safe to run against the live PostgreSQL database more than once.
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS admin_permissions JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Preserve the existing administrator's current full access.
UPDATE public.users
SET admin_permissions = '{"full_access": true}'::jsonb
WHERE role = 'admin'
  AND COALESCE(admin_permissions, '{}'::jsonb) = '{}'::jsonb;
