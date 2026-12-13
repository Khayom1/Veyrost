-- Candidate only. No automatic migration or public RPC. Run only in reviewed isolated DB.
BEGIN;
CREATE SCHEMA IF NOT EXISTS veyrost_privacy;
REVOKE ALL ON SCHEMA veyrost_privacy FROM PUBLIC, anon, authenticated, service_role;

-- Operator-assisted collection, not an unreviewed customer download.
-- Explicit projection prevents new secret columns from silently entering export.
CREATE OR REPLACE FUNCTION veyrost_privacy.collect_subject(subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE profile jsonb;
BEGIN
  IF subject IS NULL THEN RAISE EXCEPTION 'subject_required' USING ERRCODE='22023'; END IF;
  SELECT jsonb_build_object('id',u.id,'email',u.email,'phone',u.phone,
    'created_at',u.created_at,'updated_at',u.updated_at,'email_confirmed_at',u.email_confirmed_at,
    'phone_confirmed_at',u.phone_confirmed_at,'last_sign_in_at',u.last_sign_in_at,
    'full_name',u.raw_user_meta_data->>'full_name')
    INTO profile FROM auth.users u WHERE u.id=subject AND u.deleted_at IS NULL;
  IF profile IS NULL THEN RAISE EXCEPTION 'subject_not_found' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object(
    'schema_version',1,'status','operator_review_required','profile',profile,
    'identities',coalesce((SELECT jsonb_agg(jsonb_build_object('provider',i.provider,'created_at',i.created_at,'last_sign_in_at',i.last_sign_in_at)) FROM auth.identities i WHERE i.user_id=subject),'[]'::jsonb),
    'sessions',coalesce((SELECT jsonb_agg(jsonb_build_object('created_at',s.created_at,'updated_at',s.updated_at,'not_after',s.not_after,'aal',s.aal,'user_agent',s.user_agent,'ip',s.ip)) FROM auth.sessions s WHERE s.user_id=subject),'[]'::jsonb),
    'mfa',coalesce((SELECT jsonb_agg(jsonb_build_object('type',f.factor_type,'status',f.status,'created_at',f.created_at)) FROM auth.mfa_factors f WHERE f.user_id=subject),'[]'::jsonb),
    'consents',coalesce((SELECT jsonb_agg(jsonb_build_object('client_id',c.client_id,'scopes',c.scopes,'granted_at',c.granted_at,'revoked_at',c.revoked_at)) FROM auth.oauth_consents c WHERE c.user_id=subject),'[]'::jsonb),
    'orders',coalesce((SELECT jsonb_agg(jsonb_build_object('id',o.id,'order_number',o.order_number,'email',o.customer_email,'name',o.customer_name,'preferred_contact',o.preferred_contact,'contact_value',o.contact_value,'service_type',o.service_type,'project_title',o.project_title,'description',o.description,'budget_min',o.budget_min,'budget_max',o.budget_max,'budget_currency',o.budget_currency,'deadline',o.deadline,'status',o.status,'customer_message',o.customer_message,'privacy_consent_at',o.privacy_consent_at,'created_at',o.created_at,'updated_at',o.updated_at)) FROM public.orders o WHERE o.customer_id=subject),'[]'::jsonb),
    'replies',coalesce((SELECT jsonb_agg(jsonb_build_object('order_id',r.order_id,'body',r.body,'created_at',r.created_at)) FROM public.order_customer_replies r JOIN public.orders o ON o.id=r.order_id WHERE r.customer_id=subject AND o.customer_id=subject),'[]'::jsonb),
    'order_status_history',coalesce((SELECT jsonb_agg(jsonb_build_object('order_id',e.order_id,'type',e.event_type,'from',e.status_from,'to',e.status_to,'created_at',e.created_at)) FROM public.order_events e JOIN public.orders o ON o.id=e.order_id WHERE o.customer_id=subject),'[]'::jsonb),
    'questionnaires',coalesce((SELECT jsonb_agg(jsonb_build_object('order_id',q.order_id,'questions',q.questions,'created_at',q.created_at,'answered_at',q.answered_at)) FROM public.order_questionnaires q JOIN public.orders o ON o.id=q.order_id WHERE o.customer_id=subject),'[]'::jsonb),
    'releases',coalesce((SELECT jsonb_agg(jsonb_build_object('order_id',r.order_id,'version',r.version,'stage',r.stage,'feedback',r.feedback,'public_consent',r.public_consent,'public_title',r.public_title,'public_summary',r.public_summary,'updated_at',r.updated_at,'published_at',r.published_at)) FROM public.order_project_releases r JOIN public.orders o ON o.id=r.order_id WHERE o.customer_id=subject),'[]'::jsonb),
    'listings',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'make',l.make,'model',l.model,'year',l.year,'price',l.price,'city',l.city,'mileage',l.mileage,'description',l.description,'photo',l.photo,'status',l.status,'sold',l.sold,'created_at',l.created_at,'updated_at',l.updated_at)) FROM public.add_cars_listings l WHERE l.seller_id=subject),'[]'::jsonb),
    'studio',coalesce((SELECT jsonb_agg(jsonb_build_object('project_id',p.project_id,'name',p.name,'slot',p.slot,'workspace',p.workspace,'revision',p.revision,'created_at',p.created_at,'updated_at',p.updated_at)) FROM public.studio_projects p WHERE p.owner_id=subject),'[]'::jsonb),
    'credits',jsonb_build_object('wallets',coalesce((SELECT jsonb_agg(jsonb_build_object('period',w.period,'monthly',w.monthly,'bonus',w.bonus,'created_at',w.created_at)) FROM veyrost_vrc.wallets w WHERE w.user_id=subject),'[]'::jsonb),'events',coalesce((SELECT jsonb_agg(jsonb_build_object('period',e.period,'monthly_delta',e.monthly_delta,'bonus_delta',e.bonus_delta,'created_at',e.created_at)) FROM veyrost_vrc.events e WHERE e.user_id=subject),'[]'::jsonb)),
    'storage_metadata',coalesce((SELECT jsonb_agg(jsonb_build_object('bucket',s.bucket_id,'name',s.name,'created_at',s.created_at,'updated_at',s.updated_at)) FROM storage.objects s WHERE s.owner_id=subject::text OR (s.owner_id IS NULL AND s.owner=subject)),'[]'::jsonb),
    'additional_review_required',jsonb_build_array('third_party_content','support_and_mail','operational_records','product_and_hosting_stores','storage_files','auth_audit_and_backups','staff_and_credit_claims'));
END $$;
REVOKE ALL ON FUNCTION veyrost_privacy.collect_subject(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Read-only preflight: never cascades automatically or marks a request complete.
CREATE OR REPLACE FUNCTION veyrost_privacy.erasure_preflight(subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE counts jsonb; unknown_fk bigint;
BEGIN
  IF subject IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=subject AND u.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'subject_not_found' USING ERRCODE='22023';
  END IF;
  SELECT count(*) INTO unknown_fk FROM pg_catalog.pg_constraint c
    WHERE c.contype='f' AND c.confrelid='auth.users'::regclass
      AND c.conrelid NOT IN (
        'public.orders'::regclass,'public.order_customer_replies'::regclass,'public.order_events'::regclass,
        'public.order_staff'::regclass,'public.add_cars_listings'::regclass,'public.studio_projects'::regclass,
        'veyrost_vrc.wallets'::regclass,'veyrost_vrc.events'::regclass,'veyrost_vrc.mailbox_claims'::regclass)
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class t JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace WHERE t.oid=c.conrelid AND n.nspname='auth');
  counts := jsonb_build_object(
    'orders',(SELECT count(*) FROM public.orders WHERE customer_id=subject),
    'replies',(SELECT count(*) FROM public.order_customer_replies WHERE customer_id=subject),
    'actor_events',(SELECT count(*) FROM public.order_events WHERE actor_id=subject),
    'staff',(SELECT count(*) FROM public.order_staff WHERE user_id=subject),
    'listings',(SELECT count(*) FROM public.add_cars_listings WHERE seller_id=subject),
    'studio',(SELECT count(*) FROM public.studio_projects WHERE owner_id=subject),
    'wallets',(SELECT count(*) FROM veyrost_vrc.wallets WHERE user_id=subject),
    'credit_events',(SELECT count(*) FROM veyrost_vrc.events WHERE user_id=subject),
    'mailbox_claims',(SELECT count(*) FROM veyrost_vrc.mailbox_claims WHERE user_id=subject),
    'storage_objects',(SELECT count(*) FROM storage.objects WHERE owner_id=subject::text OR (owner_id IS NULL AND owner=subject)),
    'unclassified_foreign_keys',unknown_fk);
  RETURN jsonb_build_object('schema_version',1,'status','manual_review_required','counts',counts,
    'automatic_erasure_allowed',false,
    'external_review_required',true);
END $$;
REVOKE ALL ON FUNCTION veyrost_privacy.erasure_preflight(uuid) FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
