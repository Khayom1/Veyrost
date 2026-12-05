-- Revoke broad default TABLE grants for future public objects created by
-- the connected migration owner. Existing tables are handled separately.
-- The connected postgres identity is not a member of supabase_admin, so that
-- role's defaults require a separate authorized owner session.
alter default privileges for role postgres in schema public
  revoke all privileges on tables from anon, authenticated;
