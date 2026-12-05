-- Prevent future public tables created by either observed migration owner
-- from inheriting broad anon/authenticated table privileges.
-- Existing tables are handled separately by the customer-order ACL migration.
-- This is intentionally limited to TABLES in public; sequences/functions and
-- Supabase-managed schemas retain their existing defaults pending separate review.

alter default privileges for role postgres in schema public
  revoke all privileges on tables from anon, authenticated;

alter default privileges for role supabase_admin in schema public
  revoke all privileges on tables from anon, authenticated;
