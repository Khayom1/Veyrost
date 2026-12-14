import {GitStoreError,gitUuid} from './native-git-store.mjs';
import {createNativeGitTransaction} from './native-git-collaboration-store.mjs';
import {inspectGitBundle,gitOid} from './native-git-pack.mjs';
import {validDraftChanges} from './native-git-draft-policy.mjs';
const fail=code=>{throw new GitStoreError(code)};
const catalog=String.raw`select
 (select nspowner='studio_git_collab_owner'::regrole from pg_namespace where nspname='studio_git_draft_private')
 and not has_schema_privilege(session_user,'studio_git_draft_private','USAGE,CREATE')
 and has_schema_privilege(current_user,'studio_git_draft_private','USAGE')
 and not has_schema_privilege(current_user,'studio_git_draft_private','CREATE')
 and (select count(*)=3 and bool_and(relrowsecurity and relforcerowsecurity and relowner='studio_git_collab_owner'::regrole
  and relname=any(array['drafts','budget','events'])) from pg_class where relnamespace='studio_git_draft_private'::regnamespace and relkind in('r','p'))
 and not exists(select from pg_class c where c.relnamespace='studio_git_draft_private'::regnamespace and c.relkind in('r','p') and
  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
   or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 and (select count(*)=3 and bool_and(polroles=array['studio_git_collab_owner'::regrole::oid] and polcmd='*' and polpermissive
  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')
  from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_git_draft_private'::regnamespace))
 and (select count(*)=7 and bool_and(proowner='studio_git_collab_owner'::regrole)
  from pg_proc where pronamespace='studio_git_draft_private'::regnamespace)
 and (select count(*)=2 and bool_and(prosecdef and proconfig @> array['search_path=""','row_security=on'])
  from pg_proc where oid in('studio_git_draft_private.command(text,jsonb)'::regprocedure,
   'studio_git_draft_private.publish(uuid,integer,text,bytea,jsonb)'::regprocedure))
 and not exists(select from pg_proc p where p.pronamespace='studio_git_draft_private'::regnamespace and
  (has_function_privilege(session_user,p.oid,'EXECUTE') or (has_function_privilege(current_user,p.oid,'EXECUTE')
   and p.oid not in('studio_git_draft_private.command(text,jsonb)'::regprocedure,
    'studio_git_draft_private.publish(uuid,integer,text,bytea,jsonb)'::regprocedure))))
 and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.pronamespace='studio_git_draft_private'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')
 as safe`;
export function createNativeGitDraftStore({pool,verifyLiveSession}){
 const transact=createNativeGitTransaction({pool,verifyLiveSession});
 async function tx(session,work,stillAllowed){
  return transact(session,async c=>{
   if((await c.query(catalog)).rows[0]?.safe!==true)fail('ACCESS_DENIED');
   return work(c);
  },stillAllowed);
 }
 function result(value){
  if(!value||typeof value!=='object'||Buffer.byteLength(JSON.stringify(value))>262144)fail('INTEGRITY');
  if(value.draft&&(!gitUuid(value.draft.draftId)||!gitUuid(value.draft.repositoryId)||
   !Number.isInteger(value.draft.revision)||value.draft.revision<1||value.draft.revision>256||
   !validDraftChanges(value.draft.changes,true)))fail('INTEGRITY');
  return value;
 }
 async function command(session,op,input,stillAllowed){
  return tx(session,async c=>result((await c.query(
   'select studio_git_draft_private.command($1,$2::jsonb) as result',[op,JSON.stringify(input)])).rows[0]?.result),stillAllowed);
 }
 return Object.freeze({
  list:(session,stillAllowed)=>command(session,'list',{},stillAllowed),
  get:(session,draftId,stillAllowed)=>command(session,'get',{draftId},stillAllowed),
  open:(session,input,stillAllowed)=>command(session,'open',input,stillAllowed),
  save:(session,draftId,revision,changes,stillAllowed)=>{
   if(!validDraftChanges(changes,true))fail('INVALID_ARGUMENTS');
   return command(session,'save',{draftId,revision,changes},stillAllowed);
  },
  stage:(session,input,stillAllowed)=>command(session,'stage',input,stillAllowed),
  refresh:(session,input,stillAllowed)=>command(session,'refresh',input,stillAllowed),
  discard:(session,input,stillAllowed)=>command(session,'discard',input,stillAllowed),
  async publish(session,draftId,revision,value,stillAllowed){
   if(!gitUuid(draftId)||!Number.isInteger(revision)||revision<1||revision>255||!gitOid(value?.command?.next))fail('INVALID_ARGUMENTS');
   inspectGitBundle(value.bundle,value.refs);
   return tx(session,async c=>result((await c.query('select studio_git_draft_private.publish($1,$2,$3,$4,$5::jsonb) as result',
    [draftId,revision,value.command.next,value.bundle,JSON.stringify(value.refs)])).rows[0]?.result),stillAllowed);
  }
 });
}
