import {GitStoreError,gitUuid} from './native-git-store.mjs';
import {createNativeGitTransaction} from './native-git-collaboration-store.mjs';
import {gitRefs,inspectGitBundle} from './native-git-pack.mjs';
import {validNativeImport,importName} from './native-git-import.mjs';
const fail=code=>{throw new GitStoreError(code)};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const catalog="select\n (select nspowner='studio_git_collab_owner'::regrole from pg_namespace where nspname='studio_git_import_private')\n and not has_schema_privilege(session_user,'studio_git_import_private','USAGE,CREATE')\n and has_schema_privilege(current_user,'studio_git_import_private','USAGE')\n and not has_schema_privilege(current_user,'studio_git_import_private','CREATE')\n and not has_function_privilege(current_user,'studio_git_private.reserve(uuid,bigint,integer)','EXECUTE')\n and not has_function_privilege(session_user,'studio_git_private.reserve(uuid,bigint,integer)','EXECUTE')\n and (select count(*)=1 and bool_and(relname='receipts' and relrowsecurity and relforcerowsecurity and relowner='studio_git_collab_owner'::regrole)\n  from pg_class where relnamespace='studio_git_import_private'::regnamespace and relkind in('r','p'))\n and not exists(select from pg_class c where c.relnamespace='studio_git_import_private'::regnamespace and c.relkind in('r','p') and\n  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')\n   or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))\n and (select count(*)=1 and bool_and(polroles=array['studio_git_collab_owner'::regrole::oid] and polcmd='*' and polpermissive\n  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')\n  from pg_policy where polrelid='studio_git_import_private.receipts'::regclass)\n and (select count(*)=1 and bool_and(tgname='retained_import' and tgenabled='O' and tgtype=27 and\n  tgfoid='studio_git_import_private.immutable()'::regprocedure)\n  from pg_trigger where not tgisinternal and tgrelid='studio_git_import_private.receipts'::regclass)\n and (select count(*)=3 and bool_and(proowner='studio_git_collab_owner'::regrole)\n  from pg_proc where pronamespace='studio_git_import_private'::regnamespace)\n and (select prosecdef and proconfig @> array['search_path=\"\"','row_security=on']\n  from pg_proc where oid='studio_git_import_private.command(text,jsonb,bytea,jsonb,jsonb)'::regprocedure)\n and not exists(select from pg_proc p where p.pronamespace='studio_git_import_private'::regnamespace and\n  (has_function_privilege(session_user,p.oid,'EXECUTE') or (has_function_privilege(current_user,p.oid,'EXECUTE')\n   and p.oid<>'studio_git_import_private.command(text,jsonb,bytea,jsonb,jsonb)'::regprocedure)))\n and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a\n  where p.pronamespace='studio_git_import_private'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')\n as safe";
export function validImportReceipt(v){
 return exact(v,['requestId','repositoryId','name','digest','bundleBytes','objects','expandedBytes','refs','createdAt'])&&
  gitUuid(v.requestId)&&gitUuid(v.repositoryId)&&importName(v.name)&&typeof v.digest==='string'&&/^[a-f0-9]{64}$/.test(v.digest)&&
  Number.isSafeInteger(v.bundleBytes)&&v.bundleBytes>=32&&v.bundleBytes<=4194304&&
  Number.isSafeInteger(v.objects)&&v.objects>=1&&v.objects<=2048&&
  Number.isSafeInteger(v.expandedBytes)&&v.expandedBytes>=1&&v.expandedBytes<=16777216&&gitRefs(v.refs)&&
  typeof v.createdAt==='string'&&v.createdAt.length<=40&&Number.isFinite(Date.parse(v.createdAt));
}
export function createNativeGitImportStore({pool,verifyLiveSession}){
 const tx=createNativeGitTransaction({pool,verifyLiveSession});
 return Object.freeze({
  async run(session,data,bundle,candidate,stillAllowed){
   if(!validNativeImport(data)||data.action==='inspect')fail('INVALID_ARGUMENTS');
   let refs=null,proof=null;
   if(data.action==='create'){
    if(!candidate||candidate.digest!==data.digest||!gitRefs(candidate.refs))fail('INVALID_ARGUMENTS');
    inspectGitBundle(bundle,candidate.refs);refs=candidate.refs;proof={objects:candidate.objects,expandedBytes:candidate.expandedBytes};
   }else if(bundle!==null||candidate!==null)fail('INVALID_ARGUMENTS');
   return tx(session,async c=>{
    if((await c.query(catalog)).rows[0]?.safe!==true)fail('ACCESS_DENIED');
    const {action,...input}=data;
    const out=(await c.query('select studio_git_import_private.command($1,$2::jsonb,$3,$4::jsonb,$5::jsonb) as result',
     [action,JSON.stringify(input),bundle,refs===null?null:JSON.stringify(refs),proof===null?null:JSON.stringify(proof)])).rows[0]?.result;
    if(!out||Buffer.byteLength(JSON.stringify(out))>32768)fail('INTEGRITY');
    if(action==='check'){if(!exact(out,['ready'])||out.ready!==true)fail('INTEGRITY');}
    else if(action==='list'){if(!exact(out,['imports'])||!Array.isArray(out.imports)||out.imports.length>8||!out.imports.every(validImportReceipt))fail('INTEGRITY');}
    else if(!exact(out,['import','replayed'])||!validImportReceipt(out.import)||typeof out.replayed!=='boolean')fail('INTEGRITY');
    return out;
   },stillAllowed);
  }
 });
}
