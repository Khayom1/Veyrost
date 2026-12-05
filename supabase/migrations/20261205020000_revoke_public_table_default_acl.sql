-- Prevent future public tables created by the connected migration owner
-- from inheriting broad anon/authenticated table privileges.
-- Existing tables are handled separately by the customer-order ACL migration.
-- This executable migration intentionally targets only postgres: the current
-- migration identity is postgres but is not a member of supabase_admin.
-- The supabase_admin default ACL requires a separately authorized owner session.
-- Sequences/functions and Supabase-managed schemas remain unchanged.

alter default privileges for role postgres in schema public
  revoke all privileges on tables from anon, authenticated;
