import test from 'node:test';
import assert from 'node:assert/strict';
import {createPostgresMcpStore} from '../studio/mcp-postgres-store.mjs';
import {readFile} from 'node:fs/promises';
const ownerId='11111111-1111-4111-8111-111111111111',projectId='22222222-2222-4222-8222-222222222222',sessionId='33333333-3333-4333-8333-333333333333',grantId='44444444-4444-4444-8444-444444444444',other='55555555-5555-4555-8555-555555555555',now=1800000000000;
const runtimeLogin='studio_mcp_test_login',scopes=['studio:project:read','studio:project:propose'];
const identity={ownerId,projectId,sessionId,grantId,clientId:'fixture',tokenId:'fixture-token',scopes,expiresAt:now+600000,now};
function fixture({revoked=false,foreign=false,unsafe=false,failRollback=false,rolePatch={}}={}){
 const calls=[],releases=[];const result=rows=>({rows,rowCount:rows.length});
 const client={release:e=>releases.push(e),query:async(sql,params=[])=>{
  calls.push({sql,params});if(sql==='rollback'&&failRollback)throw Error('rollback');
  if(sql.includes('pg_catalog.pg_roles'))return result([{role:'studio_mcp_runtime',login:runtimeLogin,rolsuper:unsafe,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolreplication:false,rolinherit:false,other_member:false,limiter_member:false,...rolePatch}]);
  if(sql.includes('from studio_mcp_private.consents'))return result([{grant_id:grantId,owner_id:ownerId,project_id:projectId,session_id:sessionId,client_id:'fixture',scopes,expires_at:new Date(now+600000),revoked:false}]);
  if(sql.includes('from studio_mcp_private.revoked_tokens'))return result(revoked?[{}]:[]);
  if(sql.includes('studio_mcp_private.live_session'))return result([{session_id:sessionId,owner_id:ownerId,aal:'aal2',anonymous:false,not_after:null}]);
  if(sql.includes('from public.studio_projects'))return result([{owner_id:foreign?other:ownerId,project_id:projectId,name:'Test',revision:'4',workspace:{name:'Test',active:'a.txt',files:[{path:'a.txt',source:'before'}]}}]);
  if(sql.includes('count(*)'))return result([{count:0}]);
  if(sql.startsWith('update public.studio_projects'))return {rows:[],rowCount:1};
  return result([]);
 }};
 const store=createPostgresMcpStore({pool:{connect:async()=>client},runtimeLogin});return {store,calls,releases};
}
test('transaction-bound grant read, exact role, owner lock and parameterized source access',async()=>{
 const f=fixture(),auth=await f.store.authorizationSnapshot(identity);
 assert.equal(auth.project.projectId,projectId);assert.equal(auth.tokenRevoked,false);
 assert.ok(!f.calls.some(c=>c.sql.includes('name,workspace,revision')));
 assert.equal(f.calls.at(-1).sql,'commit');assert.equal(f.releases.length,1);
 const data=await f.store.readAuthorizedProject(identity);
 assert.equal(data.project.revision,4);assert.equal(data.project.files[0].source,'before');
 const query=f.calls.find(c=>c.sql.includes('workspace,revision'));assert.deepEqual(query.params,[ownerId,projectId]);assert.ok(!query.sql.includes(projectId));
 assert.ok(f.calls.some(c=>c.sql.includes('pg_advisory_xact_lock')));
});
test('revoked, foreign and unsafe credentials fail before returning source; rollback releases connection',async()=>{
 const r=fixture({revoked:true});assert.equal(await r.store.readAuthorizedProject(identity),null);assert.ok(!r.calls.some(c=>c.sql.includes('workspace,revision')));
 const f=fixture({foreign:true});assert.equal(await f.store.readAuthorizedProject(identity),null);
 const u=fixture({unsafe:true});await assert.rejects(()=>u.store.readAuthorizedProject(identity));assert.equal(u.calls.at(-1).sql,'rollback');assert.equal(u.releases.length,1);
 const x=fixture({failRollback:true});await assert.rejects(()=>x.store.transaction(async()=>{throw Error('failure')}));assert.ok(x.releases[0] instanceof Error);
});
test('revision-checked update retains unrelated workspace fields and refuses cross-owner transaction',async()=>{
 const f=fixture();
 const result=await f.store.transaction(async tx=>{
  const p=await tx.lockAuthorizedProject(identity,now,'studio:project:propose');
  assert.equal(p.revision,4);
  assert.equal(await tx.replaceProjectFiles({ownerId,projectId,expectedRevision:3,nextRevision:4,files:p.files}),false);
  assert.equal(await tx.replaceProjectFiles({ownerId,projectId,expectedRevision:4,nextRevision:5,files:[{path:'a.txt',source:'after'}]}),true);
  return true;
 });
 assert.equal(result,true);const update=f.calls.find(c=>c.sql.startsWith('update public.studio_projects'));assert.deepEqual(JSON.parse(update.params[0]),{name:'Test',active:'a.txt',files:[{path:'a.txt',source:'after'}]});assert.deepEqual(update.params.slice(1),[5,ownerId,projectId,4]);
 const x=fixture();await assert.rejects(()=>x.store.transaction(async tx=>{await tx.lockOwnerProject(ownerId,projectId);await tx.lockOwnerProject(other,projectId)}));assert.equal(x.calls.at(-1).sql,'rollback');
});
test('candidate SQL is private, RLS-forced and never grants public API access',async()=>{
 const sql=await readFile(new URL('../studio/mcp-storage-candidate.sql',import.meta.url),'utf8');
 assert.match(sql,/nologin noinherit nobypassrls/);assert.match(sql,/force row level security/);assert.match(sql,/revoke all on schema studio_mcp_private from public, anon, authenticated/);assert.match(sql,/for share of s,u/);assert.match(sql,/studio_revision_guard/);assert.doesNotMatch(sql,/grant (?:all|select|insert|update|delete).* to (?:anon|authenticated|public)\b/i);
});


test('Runtime rejects inherited, replicated or mixed-role login before invoking transaction callback',async()=>{
 for(const flag of ['rolinherit','rolreplication','other_member','limiter_member']){
  for(const value of [true,undefined]){
   const f=fixture({rolePatch:{[flag]:value}});let called=false;
   await assert.rejects(()=>f.store.transaction(async()=>{called=true}),/Unsafe database role/);
   assert.equal(called,false);assert.equal(f.calls.at(-1).sql,'rollback');assert.equal(f.releases.length,1);
  }
 }
 const valid=fixture();assert.equal(await valid.store.transaction(async()=>true),true);assert.equal(valid.calls.at(-1).sql,'commit');
});
