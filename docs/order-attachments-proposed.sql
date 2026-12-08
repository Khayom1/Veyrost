-- Proposed migration: review and test on an isolated Supabase project before applying.
-- Single immutable object per order; 10 MB decimal, including ZIP overhead.
begin;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('order-attachments','order-attachments',false,10000000,array['application/zip']::text[]);
create or replace function veyrost_moderation.can_access_order_attachment(p_name text,p_write boolean)
returns boolean language sql stable security definer set search_path=''
as $$
 select auth.uid() is not null and exists (
   select 1 from public.orders o
   where p_name=o.id::text||'/attachments.zip'
   and (
     (o.customer_id=auth.uid() and (not p_write or o.status in ('submitted','reviewing','awaiting_customer','accepted','in_progress')))
     or (not p_write and o.customer_id<>auth.uid() and o.status not in ('completed','cancelled','rejected')
       and coalesce(auth.jwt()->>'aal','')='aal2'
       and exists(select 1 from public.order_staff s where s.user_id=auth.uid() and s.is_active and s.role in ('owner','operator')))
   )
 );
$$;
revoke all on function veyrost_moderation.can_access_order_attachment(text,boolean) from public,anon,authenticated;
grant execute on function veyrost_moderation.can_access_order_attachment(text,boolean) to authenticated;
create policy order_attachment_insert on storage.objects for insert to authenticated
with check (bucket_id='order-attachments' and veyrost_moderation.can_access_order_attachment(name,true));
create policy order_attachment_read on storage.objects for select to authenticated
using (bucket_id='order-attachments' and veyrost_moderation.can_access_order_attachment(name,false));
-- No public, UPDATE, or DELETE policy. Add controlled erasure via existing account deletion
-- and retention workflow before releasing. Never unpack or execute uploads automatically.
commit;
