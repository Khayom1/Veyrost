-- Entirely synthetic, including IDs and credential markers. Never use live input.
CREATE ROLE postgres NOLOGIN INHERIT CREATEDB CREATEROLE REPLICATION BYPASSRLS;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE authenticator NOLOGIN NOINHERIT;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE supabase_auth_admin NOLOGIN NOINHERIT CREATEROLE;
CREATE ROLE supabase_storage_admin NOLOGIN NOINHERIT CREATEROLE;
GRANT anon, authenticated, service_role TO authenticator WITH INHERIT FALSE;
CREATE SCHEMA extensions AUTHORIZATION postgres;
CREATE SCHEMA auth AUTHORIZATION supabase_admin;
CREATE SCHEMA storage AUTHORIZATION supabase_admin;
CREATE EXTENSION pg_stat_statements WITH SCHEMA extensions VERSION '1.11';
CREATE EXTENSION pgcrypto WITH SCHEMA extensions VERSION '1.3';
CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions VERSION '1.1';
CREATE EXTENSION supabase_vault VERSION '0.3.2';
CREATE TABLE auth.users(id uuid PRIMARY KEY, encrypted_password text, email_confirmed_at timestamptz);
CREATE TABLE auth.identities(id uuid PRIMARY KEY, user_id uuid REFERENCES auth.users);
CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users,status text);
CREATE TABLE storage.buckets(id text PRIMARY KEY);
CREATE TABLE storage.objects(id uuid PRIMARY KEY);
CREATE TABLE public.orders(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users,body jsonb);
ALTER TABLE auth.users OWNER TO supabase_auth_admin;
ALTER TABLE auth.identities OWNER TO supabase_auth_admin;
ALTER TABLE auth.mfa_factors OWNER TO supabase_auth_admin;
ALTER TABLE public.orders OWNER TO postgres;
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT(id,user_id) ON public.orders TO authenticated;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
CREATE POLICY own_orders ON public.orders TO authenticated
 USING(user_id = nullif(current_setting('request.jwt.claim.sub',true),'')::uuid);
INSERT INTO auth.users VALUES
 ('00000000-0000-4000-8000-000000000001','synthetic-only','2026-12-14'),
 ('00000000-0000-4000-8000-000000000002','synthetic-only','2026-12-14');
INSERT INTO auth.identities VALUES
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001');
INSERT INTO auth.mfa_factors VALUES
 ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','verified');
INSERT INTO public.orders VALUES
 ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','{"fixture":1}'),
 ('00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000002','{"fixture":2}');
CREATE TABLE public.fixture_events(id bigint GENERATED ALWAYS AS IDENTITY,event text);
CREATE FUNCTION extensions.fixture_event() RETURNS event_trigger LANGUAGE plpgsql AS $$
BEGIN INSERT INTO public.fixture_events(event) VALUES (tg_event); END $$;
CREATE EVENT TRIGGER fixture_1 ON ddl_command_end EXECUTE FUNCTION extensions.fixture_event();
CREATE EVENT TRIGGER fixture_2 ON ddl_command_end EXECUTE FUNCTION extensions.fixture_event();
CREATE EVENT TRIGGER fixture_3 ON ddl_command_end EXECUTE FUNCTION extensions.fixture_event();
CREATE EVENT TRIGGER fixture_4 ON ddl_command_end EXECUTE FUNCTION extensions.fixture_event();
CREATE EVENT TRIGGER fixture_5 ON sql_drop EXECUTE FUNCTION extensions.fixture_event();
CREATE EVENT TRIGGER fixture_6 ON sql_drop EXECUTE FUNCTION extensions.fixture_event();
ALTER EVENT TRIGGER fixture_1 ENABLE ALWAYS;
ALTER EVENT TRIGGER fixture_2 ENABLE REPLICA;
