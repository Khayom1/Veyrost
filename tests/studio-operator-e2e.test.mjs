import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {prepare,verify,canonicalOrigin,browserProbes} from '../scripts/studio-operator-e2e.mjs';
export const uid=n=>n.repeat(8)+'-'+n.repeat(4)+'-4'+n.repeat(3)+'-8'+n.repeat(3)+'-'+n.repeat(12);
const now=Date.now();
const sample=()=>({schema:1,origin:canonicalOrigin,commit:'a'.repeat(40),guestBootSha256:'b'.repeat(64),approvedAt:new Date(now).toISOString(),run:'007aa907bb08',approval:'release-0000000000000000',
 scope:{attestedDedicatedAccounts:true,attestedTestFixturesOnly:true,interactiveLoginApproved:true,testOnlyRevocationApproved:true,testOnlyLogoutApproved:true},
 fixtures:{A:{orgId:uid('1'),projectId:uid('2')},B:{orgId:uid('3'),projectId:uid('4')}}});
const fake=(fail=null,rejectAt=null)=>{const ops=[],approvals=[];return {ops,approvals,hooks:{enterGuest:async()=>ops.push('guest_open'),approve:async s=>{approvals.push(s);return s!==rejectAt;},probe:async(a,b)=>{const p=ops.push(a+'_'+b);return p===fail?'UNEXPECTED_RESPONSE':'PASS';}}};};
test('canonical approved plan yields an inert dry-run and redacts identifiers',()=>{
 const f=sample(),r=prepare(f,now),s=JSON.stringify(r);assert.equal(r.state,'READY_FOR_PRIVATE_OPERATOR_REVIEW');assert.equal(r.canActivate,false);assert.equal(r.canTearDown,false);
 for(const secret of [f.approval,f.run,f.fixtures.A.projectId,f.fixtures.B.orgId]) assert(!s.includes(secret));
});
for(const [label,fn] of [['HTTP',p=>p.origin='http://studio.veyrost.com'],['localhost',p=>p.origin='http://127.0.0.1:8123'],['userinfo',p=>p.origin='https://user@studio.veyrost.com'],
 ['port',p=>p.origin='https://studio.veyrost.com:443'],['path',p=>p.origin+='/'],['domain suffix',p=>p.origin+='.invalid'],
 ['query',p=>p.origin+='?q=1'],['expired',p=>p.approvedAt=new Date(now-1800001).toISOString()],['future',p=>p.approvedAt=new Date(now+1).toISOString()],
 ['production identifiers',p=>{p.sessionCookie='not-allowed';}],['scope',p=>p.scope.testOnlyRevocationApproved=false],['teardown',p=>p.scope.teardownApproved=true],
 ['aliases',p=>p.fixtures.A.orgId=p.fixtures.B.orgId],['non UUID',p=>p.fixtures.A.projectId={toString:'bad'}]])test('dry-run blocks '+label,async()=>{
 const f=sample(),h=fake();fn(f);assert.equal(prepare(f,now).state,'HOLD_INVALID_SCOPE');assert.equal((await verify(f,h.hooks,()=>now)).state,'HOLD_INVALID_SCOPE');assert.deepEqual(h.ops,[]);
});
test('pass, revocation and logout occur in order; no teardown action',async()=>{
 const f=fake(),r=await verify(sample(),f.hooks,()=>now);
 assert.equal(r.state,'OPERATOR_OBSERVATIONS_COMPLETE_NOT_RELEASE_AUTHORIZATION');assert.deepEqual(f.approvals,['dedicated_scope','a_signed_in','b_signed_in','a_revoked_outside_harness','b_logged_out_manually']);
 assert.deepEqual(f.ops,['guest_open','guest_root','guest_guest','A_owner','B_owner','A_cross','B_cross','guest_anonymous','A_owner','A_revoked','B_owner','B_revoked','guest_anonymous','guest_root','guest_guest']);
 assert.equal(r.canTearDown,false);assert.equal(r.canActivate,false);
});
test('failed boundary closes before revocation prompt; no unrelated actions',async()=>{
 const f=fake(6),r=await verify(sample(),f.hooks,()=>now);assert.equal(r.checks.bidirectional_denial,'UNEXPECTED_RESPONSE');
 assert.deepEqual(f.approvals,['dedicated_scope','a_signed_in','b_signed_in']);assert.equal(r.checks.a_denied_after_revocation,'NOT_RUN');
});
test('without explicit per-phase operator input, do not mark state change',async()=>{
 const f=fake(null,'a_revoked_outside_harness'),r=await verify(sample(),f.hooks,()=>now);assert.equal(r.state,'HOLD_OPERATOR_NOT_CONFIRMED');assert(!f.ops.includes('A_revoked'));assert(!f.approvals.includes('b_logged_out_manually'));
});
test('expired input during the run fails closed and stops before sensitive steps',async()=>{
 let t=now;const f=fake();const old=f.hooks.probe;f.hooks.probe=async (...args)=>{if(args[1]==='cross')t+=1800001;return old(...args);};
 const r=await verify(sample(),f.hooks,()=>t);assert.equal(r.checks.bidirectional_denial,'INCONCLUSIVE');assert(!f.approvals.includes('a_revoked_outside_harness'));
});
test('disposable browser adapter requires explicit loopback and cannot select another remote origin',()=>{
 assert.throws(()=>browserProbes({origin:'http://127.0.0.1:1234',pages:{}}));assert.throws(()=>browserProbes({origin:'https://test.invalid',pages:{},allowDisposableLoopback:true}));
});
test('CLI dry-run is free of Playwright or network; invalid/large/live noninteractive inputs fail closed',()=>{
 const f=sample(),exe=fileURLToPath(new URL('../scripts/studio-operator-e2e.mjs',import.meta.url));
 for(const [arg,input,code] of [['--dry-run',JSON.stringify(f),0],['--dry-run','x'.repeat(8193),1],['--operator',JSON.stringify(f),1],['--clean-test-data','{}',1]]){
  const r=spawnSync(process.execPath,[exe,arg],{input,encoding:'utf8',timeout:10000});assert.equal(r.status,code);assert.equal(r.stderr,'');
  assert.equal(JSON.parse(r.stdout).canTearDown,false);assert(!r.stdout.includes(uid('1')));
 }
});
