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

-- Operator-only bounded collection. The caller must use a read-only repeatable-read
-- transaction for a consistent multi-page export. Stable keys are explicit;
-- never return the internal sort key or a secret column.
CREATE OR REPLACE FUNCTION veyrost_privacy.collect_page(subject uuid, category text, page_size integer DEFAULT 50, page_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $privacy_body$
DECLARE records jsonb; statement text;
BEGIN
 IF subject IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=subject AND u.deleted_at IS NULL) THEN RAISE EXCEPTION 'subject_not_found' USING ERRCODE='22023'; END IF;
 IF page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 OR page_offset IS NULL OR page_offset NOT BETWEEN 0 AND 100000 THEN RAISE EXCEPTION 'invalid_page' USING ERRCODE='22023'; END IF;
 IF current_setting('transaction_isolation') NOT IN ('repeatable read','serializable') OR current_setting('transaction_read_only')<>'on' THEN RAISE EXCEPTION 'consistent_read_only_transaction_required' USING ERRCODE='25001'; END IF;
 -- Fixed statements, never interpolate subject, category, limit or offset.
 CASE category
 WHEN 'orders' THEN statement := 'SELECT jsonb_build_object(''id'',o.id,''order_number'',o.order_number,''email'',o.customer_email,''name'',o.customer_name,''preferred_contact'',o.preferred_contact,''contact_value'',o.contact_value,''service_type'',o.service_type,''project_title'',o.project_title,''description'',o.description,''budget_min'',o.budget_min,''budget_max'',o.budget_max,''budget_currency'',o.budget_currency,''deadline'',o.deadline,''status'',o.status,''customer_message'',o.customer_message,''privacy_consent_at'',o.privacy_consent_at,''created_at'',o.created_at,''updated_at'',o.updated_at) AS item FROM public.orders o WHERE o.customer_id=$1 ORDER BY o.id';
 WHEN 'replies' THEN statement := 'SELECT jsonb_build_object(''order_id'',r.order_id,''body'',r.body,''created_at'',r.created_at) AS item FROM public.order_customer_replies r JOIN public.orders o ON o.id=r.order_id WHERE r.customer_id=$1 AND o.customer_id=$1 ORDER BY r.order_id,r.created_at,r.body';
 WHEN 'studio' THEN statement := 'SELECT jsonb_build_object(''project_id'',p.project_id,''name'',p.name,''slot'',p.slot,''workspace'',p.workspace,''revision'',p.revision,''created_at'',p.created_at,''updated_at'',p.updated_at) AS item FROM public.studio_projects p WHERE p.owner_id=$1 ORDER BY p.project_id,p.slot';
 WHEN 'listings' THEN statement := 'SELECT jsonb_build_object(''id'',l.id,''make'',l.make,''model'',l.model,''year'',l.year,''price'',l.price,''city'',l.city,''mileage'',l.mileage,''description'',l.description,''photo'',l.photo,''status'',l.status,''sold'',l.sold,''created_at'',l.created_at,''updated_at'',l.updated_at) AS item FROM public.add_cars_listings l WHERE l.seller_id=$1 ORDER BY l.id';
 WHEN 'storage_metadata' THEN statement := 'SELECT jsonb_build_object(''bucket'',s.bucket_id,''name'',s.name,''created_at'',s.created_at,''updated_at'',s.updated_at) AS item FROM storage.objects s WHERE s.owner_id=$1::text OR (s.owner_id IS NULL AND s.owner=$1) ORDER BY s.bucket_id,s.name,s.created_at,s.updated_at';
 WHEN 'profile' THEN statement := 'SELECT jsonb_build_object(''id'',u.id,''email'',u.email,''phone'',u.phone,''created_at'',u.created_at,''updated_at'',u.updated_at,''email_confirmed_at'',u.email_confirmed_at,''phone_confirmed_at'',u.phone_confirmed_at,''last_sign_in_at'',u.last_sign_in_at,''full_name'',u.raw_user_meta_data->>''full_name'') AS item FROM auth.users u  WHERE u.id=$1 AND u.deleted_at IS NULL ORDER BY u.id';
 WHEN 'identities' THEN statement := 'SELECT jsonb_build_object(''provider'',i.provider,''created_at'',i.created_at,''last_sign_in_at'',i.last_sign_in_at) AS item FROM auth.identities i  WHERE i.user_id=$1 ORDER BY i.provider,i.created_at,i.last_sign_in_at';
 WHEN 'sessions' THEN statement := 'SELECT jsonb_build_object(''created_at'',s.created_at,''updated_at'',s.updated_at,''not_after'',s.not_after,''aal'',s.aal,''user_agent'',s.user_agent,''ip'',s.ip) AS item FROM auth.sessions s  WHERE s.user_id=$1 ORDER BY s.created_at,s.updated_at,s.not_after,s.aal,s.user_agent,s.ip';
 WHEN 'mfa' THEN statement := 'SELECT jsonb_build_object(''status'',f.status,''created_at'',f.created_at,''type'',f.factor_type) AS item FROM auth.mfa_factors f  WHERE f.user_id=$1 ORDER BY f.created_at,f.factor_type,f.status';
 WHEN 'consents' THEN statement := 'SELECT jsonb_build_object(''client_id'',c.client_id,''scopes'',c.scopes,''granted_at'',c.granted_at,''revoked_at'',c.revoked_at) AS item FROM auth.oauth_consents c  WHERE c.user_id=$1 ORDER BY c.client_id,c.granted_at,c.revoked_at,c.scopes';
 WHEN 'order_status_history' THEN statement := 'SELECT jsonb_build_object(''order_id'',e.order_id,''created_at'',e.created_at,''type'',e.event_type,''from'',e.status_from,''to'',e.status_to) AS item FROM public.order_events e JOIN public.orders o ON o.id=e.order_id WHERE o.customer_id=$1 ORDER BY e.order_id,e.created_at,e.event_type,e.status_from,e.status_to';
 WHEN 'questionnaires' THEN statement := 'SELECT jsonb_build_object(''order_id'',q.order_id,''questions'',q.questions,''created_at'',q.created_at,''answered_at'',q.answered_at) AS item FROM public.order_questionnaires q JOIN public.orders o ON o.id=q.order_id WHERE o.customer_id=$1 ORDER BY q.order_id,q.created_at,q.answered_at,q.questions';
 WHEN 'releases' THEN statement := 'SELECT jsonb_build_object(''order_id'',r.order_id,''version'',r.version,''stage'',r.stage,''feedback'',r.feedback,''public_consent'',r.public_consent,''public_title'',r.public_title,''public_summary'',r.public_summary,''updated_at'',r.updated_at,''published_at'',r.published_at) AS item FROM public.order_project_releases r JOIN public.orders o ON o.id=r.order_id WHERE o.customer_id=$1 ORDER BY r.order_id,r.version,r.stage,r.updated_at,r.published_at,r.feedback,r.public_consent,r.public_title,r.public_summary';
 WHEN 'credit_wallets' THEN statement := 'SELECT jsonb_build_object(''period'',w.period,''monthly'',w.monthly,''bonus'',w.bonus,''created_at'',w.created_at) AS item FROM veyrost_vrc.wallets w  WHERE w.user_id=$1 ORDER BY w.period,w.created_at,w.monthly,w.bonus';
 WHEN 'credit_events' THEN statement := 'SELECT jsonb_build_object(''period'',e.period,''monthly_delta'',e.monthly_delta,''bonus_delta'',e.bonus_delta,''created_at'',e.created_at) AS item FROM veyrost_vrc.events e  WHERE e.user_id=$1 ORDER BY e.period,e.created_at,e.monthly_delta,e.bonus_delta';
 ELSE RAISE EXCEPTION 'unsupported_category' USING ERRCODE='22023';
 END CASE;
 EXECUTE 'SELECT coalesce(jsonb_agg(item),''[]''::jsonb) FROM ('||statement||' LIMIT $2 OFFSET $3) page' INTO records USING subject,page_size+1,page_offset;
 -- Cap payload as well as row count. Larger individual records need an approved streamed export.
 IF octet_length(records::text)>4194304 THEN RAISE EXCEPTION 'export_page_too_large' USING ERRCODE='54000'; END IF;
 RETURN jsonb_build_object('schema_version',1,'category',category,'status','operator_review_required','items',CASE WHEN jsonb_array_length(records)>page_size THEN records-page_size ELSE records END,'next_offset',CASE WHEN jsonb_array_length(records)>page_size THEN page_offset+page_size ELSE NULL END);
END $privacy_body$;
REVOKE ALL ON FUNCTION veyrost_privacy.collect_page(uuid,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;

-- Explicit, narrowly scoped erasure for two user-owned product tables.
-- This is not account deletion. It does not touch orders, credits, Auth or files.
-- Caller must have independently approved each resource, frozen product writes
-- and checked holds. The transaction and snapshot guard prevent silent stale plans.
CREATE OR REPLACE FUNCTION veyrost_privacy.erase_owned_product_rows(subject uuid, expected jsonb, approved boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $privacy_body$
DECLARE plan jsonb; listings_count bigint; studio_count bigint;
BEGIN
 IF approved IS DISTINCT FROM true OR expected IS NULL THEN RAISE EXCEPTION 'operator_approval_required' USING ERRCODE='22023'; END IF;
 IF current_setting('transaction_isolation')<>'serializable' THEN RAISE EXCEPTION 'serializable_transaction_required' USING ERRCODE='25001'; END IF;
 -- Lock only the two candidate product tables to serialize local writes.
 LOCK TABLE public.add_cars_listings,public.studio_projects IN SHARE ROW EXCLUSIVE MODE;
 -- A future child relation may cascade or retain records not covered by the plan.
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_constraint WHERE contype='f' AND confrelid IN ('public.add_cars_listings'::regclass,'public.studio_projects'::regclass)) THEN RAISE EXCEPTION 'unclassified_product_child_relation' USING ERRCODE='55000'; END IF;
 plan:=veyrost_privacy.erasure_preflight(subject);
 IF plan->'counts' IS DISTINCT FROM expected THEN RAISE EXCEPTION 'stale_erasure_plan' USING ERRCODE='40001'; END IF;
 IF (expected->>'unclassified_foreign_keys')::bigint<>0 OR (expected->>'staff')::bigint<>0 OR (expected->>'storage_objects')::bigint<>0 THEN RAISE EXCEPTION 'unresolved_dependency' USING ERRCODE='55000'; END IF;
 DELETE FROM public.add_cars_listings WHERE seller_id=subject;
 GET DIAGNOSTICS listings_count=ROW_COUNT;
 DELETE FROM public.studio_projects WHERE owner_id=subject;
 GET DIAGNOSTICS studio_count=ROW_COUNT;
 IF listings_count<>(expected->>'listings')::bigint OR studio_count<>(expected->>'studio')::bigint THEN RAISE EXCEPTION 'row_count_changed' USING ERRCODE='40001'; END IF;
 RETURN jsonb_build_object('status','product_rows_erased_pending_external_verification','listings',listings_count,'studio',studio_count,'account_erased',false);
END $privacy_body$;
REVOKE ALL ON FUNCTION veyrost_privacy.erase_owned_product_rows(uuid,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;


-- Complete structured snapshot for an operator using one read-only transaction.
-- This function deliberately does not claim external/file/backup coverage.
CREATE OR REPLACE FUNCTION veyrost_privacy.collect_structured_snapshot(subject uuid, max_rows integer DEFAULT 10000, max_bytes integer DEFAULT 16777216)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $snapshot_body$
DECLARE category text; offset_value integer; page jsonb; items jsonb; result jsonb := '{}'::jsonb; row_count bigint := 0; byte_count bigint := 0; envelope jsonb;
BEGIN
 IF max_rows IS NULL OR max_rows NOT BETWEEN 1 AND 100000 OR max_bytes IS NULL OR max_bytes NOT BETWEEN 1 AND 67108864 THEN RAISE EXCEPTION 'invalid_export_limits' USING ERRCODE='22023'; END IF;
 IF current_setting('transaction_isolation') NOT IN ('repeatable read','serializable') OR current_setting('transaction_read_only')<>'on' THEN RAISE EXCEPTION 'consistent_read_only_transaction_required' USING ERRCODE='25001'; END IF;
 FOREACH category IN ARRAY ARRAY['profile','identities','sessions','mfa','consents','orders','replies','order_status_history','questionnaires','releases','listings','studio','credit_wallets','credit_events','storage_metadata'] LOOP
  items := '[]'::jsonb;
  offset_value := 0;
  LOOP
   page := veyrost_privacy.collect_page(subject,category,100,offset_value);
   row_count := row_count+jsonb_array_length(page->'items');
   byte_count := byte_count+octet_length((page->'items')::text);
   IF row_count>max_rows OR byte_count>max_bytes THEN RAISE EXCEPTION 'export_budget_exceeded' USING ERRCODE='54000'; END IF;
   items := items||(page->'items');
   EXIT WHEN page->>'next_offset' IS NULL;
   IF (page->>'next_offset')::integer<>offset_value+100 THEN RAISE EXCEPTION 'invalid_export_cursor' USING ERRCODE='55000'; END IF;
   offset_value := (page->>'next_offset')::integer;
  END LOOP;
  result := result||jsonb_build_object(category,items);
 END LOOP;
 IF jsonb_array_length(result->'profile')<>1 OR result#>>'{profile,0,id}' IS DISTINCT FROM subject::text THEN RAISE EXCEPTION 'subject_mismatch' USING ERRCODE='55000'; END IF;
 envelope := jsonb_build_object('schema_version',1,'status','operator_review_required','structured_database_complete',true,'full_export_complete',false,'subject',subject,'data',result,'review',jsonb_build_array('third_party_content','support_and_mail','operational_records','product_and_hosting_stores','storage_files','auth_audit_and_backups','staff_and_credit_claims'));
 IF octet_length(envelope::text)>max_bytes THEN RAISE EXCEPTION 'export_budget_exceeded' USING ERRCODE='54000'; END IF;
 RETURN envelope;
END $snapshot_body$;
REVOKE ALL ON FUNCTION veyrost_privacy.collect_structured_snapshot(uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;


-- Private, operator-controlled evidence ledger. No public API or automatic erasure.
-- Case identifiers are not Auth foreign keys: evidence survives approved identity
-- deletion. They remain personal data and require their own approved retention.
CREATE TABLE IF NOT EXISTS veyrost_privacy.cases (
 request_id uuid PRIMARY KEY,
 subject uuid NOT NULL,
 opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 evidence_expires_at timestamptz NOT NULL,
 retention_approval text NOT NULL CHECK (length(retention_approval) BETWEEN 1 AND 128),
 CHECK (evidence_expires_at>opened_at),
 UNIQUE(request_id,subject)
);
CREATE TABLE IF NOT EXISTS veyrost_privacy.processor_evidence (
 request_id uuid NOT NULL,
 subject uuid NOT NULL,
 resource_id text NOT NULL CHECK (resource_id ~ '^[a-z0-9][a-z0-9._/-]{0,127}$'),
 operation text NOT NULL CHECK(operation IN ('export','erasure','retention','backup','revocation')),
 disposition text NOT NULL CHECK(disposition IN ('pending','verified','blocked','failed')),
 evidence_sha256 text CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 verified_at timestamptz,
 PRIMARY KEY(request_id,resource_id,operation),
 FOREIGN KEY(request_id,subject) REFERENCES veyrost_privacy.cases(request_id,subject) ON DELETE RESTRICT,
 CHECK ((disposition='verified' AND evidence_sha256 IS NOT NULL AND verified_at IS NOT NULL)
     OR (disposition<>'verified' AND evidence_sha256 IS NULL AND verified_at IS NULL))
);
ALTER TABLE veyrost_privacy.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE veyrost_privacy.processor_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE veyrost_privacy.cases,veyrost_privacy.processor_evidence FROM PUBLIC,anon,authenticated,service_role;

-- Read the evidence coverage, never infer full erasure or export from a digest.
-- Expected pairs must come from independently approved inventory.
CREATE OR REPLACE FUNCTION veyrost_privacy.evidence_coverage(case_id uuid, expected_subject uuid, expected jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $coverage_body$
DECLARE missing integer; unverified integer; unexpected integer; expired boolean;
BEGIN
 IF case_id IS NULL OR expected_subject IS NULL OR expected IS NULL OR jsonb_typeof(expected)<>'array' THEN RAISE EXCEPTION 'invalid_case_inventory' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(expected) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'invalid_case_inventory' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(expected) e WHERE jsonb_typeof(e)<>'object' OR coalesce(e->>'resource_id','') !~ '^[a-z0-9][a-z0-9._/-]{0,127}$' OR coalesce(e->>'operation','') NOT IN ('export','erasure','retention','backup','revocation')) THEN RAISE EXCEPTION 'invalid_case_inventory' USING ERRCODE='22023'; END IF;
 IF (SELECT count(DISTINCT (e->>'resource_id',e->>'operation')) FROM jsonb_array_elements(expected) e)<>jsonb_array_length(expected) THEN RAISE EXCEPTION 'duplicate_case_inventory' USING ERRCODE='22023'; END IF;
 SELECT c.evidence_expires_at<=statement_timestamp() INTO expired FROM veyrost_privacy.cases c WHERE c.request_id=case_id AND c.subject=expected_subject;
 IF NOT FOUND THEN RAISE EXCEPTION 'case_not_found' USING ERRCODE='22023'; END IF;
 SELECT count(*) FILTER(WHERE p.request_id IS NULL),count(*) FILTER(WHERE p.request_id IS NOT NULL AND (p.disposition<>'verified' OR p.verified_at>statement_timestamp()))
 INTO missing,unverified FROM jsonb_array_elements(expected) e LEFT JOIN veyrost_privacy.processor_evidence p ON p.request_id=case_id AND p.subject=expected_subject AND p.resource_id=e->>'resource_id' AND p.operation=e->>'operation';
 SELECT count(*) INTO unexpected FROM veyrost_privacy.processor_evidence p WHERE p.request_id=case_id AND p.subject=expected_subject AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(expected) e WHERE p.resource_id=e->>'resource_id' AND p.operation=e->>'operation');
 RETURN jsonb_build_object('missing',missing,'unverified',unverified,'unexpected',unexpected,'expired',expired,'coverage_verified',missing=0 AND unverified=0 AND unexpected=0 AND NOT expired,'account_erased',false,'full_export_complete',false);
END $coverage_body$;
REVOKE ALL ON FUNCTION veyrost_privacy.evidence_coverage(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

COMMIT;
