import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStudioTeamRuntime,ownsStudioTeamPath,studioOrigin} from '../studio/team-runtime.mjs';
import {teamMigrationPlan} from '../scripts/studio-team-migration-plan.mjs';
const words='/ /git-repositories /git-workspace /api/native-draft /api/developers /api/public-git /internal/revoke'.split(' ');
const url=p=>new Request(studioOrigin+p);
function fixture(overrides={}){
 const pool={options:{user:'studio_collab_runtime_backend',database:'veyrost_studio',max:2,connectionTimeoutMillis:5000,query_timeout:6500,
 ssl:{ca:'fixture only',rejectUnauthorized:true}},connect(){throw Error('no actual SQL expected');}};
 const gateway={revocation:{},verifyBrowserSession:async()=>null,verifyLiveSession:async()=>false,auth:async()=>new Response(null,{status:204})};
 return {enabled:true,pool,gateway,admit:()=>true,...overrides};
}
test('private routing table excludes public guest, publication, native Git and revocation',()=>{
 for(const r of words)assert.equal(ownsStudioTeamPath(r),false,r);
 for(const r of ['/workspace-start','/projects','/organizations','/discussions','/auth/start','/api/profile'])assert.equal(ownsStudioTeamPath(r),true,r);
});
test('disabled and wrong hosting dependencies fail closed',async()=>{
 assert.equal((await createStudioTeamRuntime().fetch(url('/workspace-start'))).status,503);
 const config=fixture();config.pool.options.ssl.rejectUnauthorized=false;assert.throws(()=>createStudioTeamRuntime(config));
 assert.throws(()=>createStudioTeamRuntime(fixture({gateway:{}})));
});
test('exact routes, fixed callback, gate and no remote-origin response',async()=>{
 const app=createStudioTeamRuntime(fixture());
 for(const r of words)assert.equal((await app.fetch(url(r))).status,404,r);
 assert.equal((await app.fetch(new Request('https://elsewhere.invalid/workspace-start'))).status,404);
 assert.equal((await app.fetch(url('/workspace-start?returnTo=/else'))).status,404);
 assert.equal((await app.fetch(url('/workspace-start'))).status,401);
 assert.equal((await app.fetch(url('/repositories'))).headers.get('location'),studioOrigin+'/workspace-start');
 app.stop();assert.equal((await app.fetch(url('/auth/start'))).status,503);assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,0);
});
test('read routes cannot bypass boolean admission',async()=>{
 const untrusted=createStudioTeamRuntime(fixture({admit:()=>({admitted:true})}));
 assert.equal((await untrusted.fetch(url('/workspace-start'))).status,429);assert.equal((await untrusted.fetch(url('/auth/start'))).status,429);
});
test('concurrent host work is bounded; callbacks settlement releases slots',async()=>{
 let release;const pending=new Promise(r=>{release=r});const app=createStudioTeamRuntime(fixture({admit:()=>pending}));
 const reads=Array.from({length:4},()=>app.fetch(url('/workspace-start')));assert.equal(app.activeRequests,4);
 assert.equal((await app.fetch(url('/workspace-start'))).status,503);release(false);
 assert.ok((await Promise.all(reads)).every(r=>r.status===429));assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,0);
});
test('migration is offline only, transactionally gated and pinned',()=>{
 const plan=teamMigrationPlan();assert.equal((plan.sql.match(/^begin;$/gm)||[]).length,1);assert.equal((plan.sql.match(/^commit;$/gm)||[]).length,1);
 assert.ok(!/alter role [^;]+ login password/i.test(plan.sql));assert.ok(plan.sql.includes('pg_try_advisory_xact_lock'));
 assert.throws(()=>teamMigrationPlan(n=>readFileSync(new URL('../studio/'+n,import.meta.url),'utf8')+'\n'),/Unreviewed migration/);
});
test('optional personal modules never go live absent an explicitly supplied matching factory',async()=>{
 const disabled=createStudioTeamRuntime(fixture());assert.equal((await disabled.fetch(url('/personal-projects'))).status,404);
 assert.throws(()=>createStudioTeamRuntime(fixture({personalProjects:true})));
 let config;const app=createStudioTeamRuntime(fixture({personalProjects:true,createPersonalProjectsBackend:opts=>{
  config=opts;return {fetch:async()=>new Response(null,{status:401})};
 }}));
 assert.equal((await app.fetch(url('/personal-projects'))).status,401);assert.ok(config.enabled);assert.equal(config.origin,studioOrigin);
 assert.equal(await config.admit(url('/api/personal-projects')),true);
 const resp=await app.fetch(new Request(studioOrigin+'/api/personal-projects',{method:'POST',headers:{'x-studio-onboarding':'invalid'}}));assert.equal(resp.status,403);
});
