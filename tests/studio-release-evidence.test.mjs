import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {receipt,rollback} from '../scripts/studio-release-evidence.mjs';

const now=Date.UTC(2026,11,20,14),observedAt=new Date(now).toISOString(),candidate='a'.repeat(40),fallback='11111111-1111-4111-a111-111111111111',guestAsset='b'.repeat(64);
const yes=keys=>Object.fromEntries(keys.split(' ').map(k=>[k,true]));
function fixture(phase='private-candidate'){
 const input={schema:1,policy:{phase,candidate,fallback,guestAsset,personal:true},observations:{}};
 function set(name,source,value){input.observations[name]={source,observedAt,candidate,value};}
 set('ci','github-exact-head',{head:candidate,...yes('draftReviewed allRequiredPassed privateProviderTestPassed manualPromotionOnly')});
 set('guest','public-site-and-deployment',{origin:'https://studio.veyrost.com',path:'/boot.js',assetSha256:guestAsset,deployment:fallback,singleVersion100:true,httpStatus:200,privatePathsClosed:true});
 set('recovery','private-recovery-operator',yes('accountableCustodian offlineRestoreVerified holdAndSuppressionVerified isolatedNoEgress restoreStateRetired'));
 set('account','account-catalog-snapshot',{version:1,ok:phase==='before-registration',blocked:phase==='before-registration'?[]:['no_registered_clients_before_activation'],checked_relations:10,unguarded_relations:0});
 set('team','studio-team-catalog',{stage:'team_catalog_present',dedicated_base:true,team_schemas:4,team_roles:3,forced_tables:true,scoped_commands:true,restricted_membership:true});
 set('roles','studio-role-catalog',{role_count:7,...yes('role_contracts membership_contracts identity_enrollment')});
 set('personal','studio-personal-catalog',{tables:3,...yes('force_rls scoped_command scoped_policies')});
 set('host','private-host-operator',yes('existingNoExtraFee protectedSingleWriter privateIngress retainedEncryptedVolume verifiedPrivateBackup durableStore nonRootNode24 trustedBridge rollbackRehearsed'));
 set('provider','private-provider-operator',yes('beforeRegistrationRecordVerified onlyApprovedRegistration canonicalCallback issuerAndClientPinned peerVerified channelBindingVerified privateRevocationReady restrictedSessionsOnly'));
 set('journey','private-acceptance-operator',yes('twoIndependentAccounts personalAndCompany membershipIsolation projectAndChat logoutRevocation desktopAndPhone noPublicRouting'));return input;
}
for (const [phase,expected] of [['private-candidate','CUTOVER_REVIEW_ONLY'],['before-registration','REGISTRATION_REVIEW_ONLY']])test(phase+' never grants authority',()=>{const r=receipt(fixture(phase),now);assert.equal(r.state,expected);assert.equal(r.canActivate,false);});
for(const gate of Object.keys(fixture().observations)){
 test(gate+': missing, stale, wrong source/head and extra field cannot satisfy',()=>{
  for(const bad of ['missing','stale','future','label','sha','extra']){
   const p=fixture(),a=p.observations[gate];if(bad==='missing')delete p.observations[gate];
   else if(bad==='stale'||bad==='future')a.observedAt=new Date(now+(bad==='future'?1:-3600001)).toISOString();
   else if(bad==='label')a.source='self-asserted';else if(bad==='sha')a.candidate='0'.repeat(40);else a.value.freeText='private-token';
   const result=receipt(p,now);assert.equal(result.state,'HOLD');assert.notEqual(result.gates.find(g=>g.name===gate)?.status,'PASS');assert.equal(JSON.stringify(result).includes('private-token'),false);
  }
 });
}
test('exact private boundary: pending CI, guest asset and route drift, forced tables, role matrix, protected recovery and false TLS all hold',()=>{
 for(const [g,k,v] of [['ci','allRequiredPassed',false],['ci','privateProviderTestPassed',false],['guest','assetSha256','c'.repeat(64)],['guest','privatePathsClosed',false],['guest','singleVersion100',false],['recovery','holdAndSuppressionVerified',false],['account','unguarded_relations',1],['account','blocked',['direct_session_hook','no_registered_clients_before_activation']],['team','forced_tables',false],['roles','role_count',6],['personal','tables',4],['host','existingNoExtraFee',false],['provider','channelBindingVerified',false],['journey','membershipIsolation',false]]){const p=fixture();p.observations[g].value[k]=v;assert.equal(receipt(p,now).state,'HOLD',g+k);}
});
test('post-registration does not recycle the zero-client pre-registration evidence',()=>{const p=fixture('before-registration');p.policy.phase='private-candidate';assert.equal(receipt(p,now).next,'verify_account_catalog_at_current_phase');});
test('unspecified, malformed or untrusted JSON yields no leaked details',()=>{for(const v of [[],null,{schema:'user password!'},JSON.parse('{"__proto__":{}}')]){const r=receipt(v,now);assert.equal(r.state,'INVALID_INPUT');assert(!JSON.stringify(r).includes('user password'));}});
test('fixed rollback order; no action transacted, no records removed',()=>{
 const decision=(phase,assetsMatch=true,id=fallback)=>rollback({phase,assetsMatch,observedVersion:id,fallback});
 for(const [phase,action] of [['unrouted','leave_guest_unchanged'],['routed','operator_review_restore_guest_route_first'],['edge_removed','operator_verify_drain_retain_records'],['drained','operator_verify_guest_and_preserve_data']]){const r=decision(phase);assert.equal(r.next,action);assert.equal(r.canMutate,false);assert.equal(r.retainRecords,true);}
 assert.equal(decision('edge_removed',false).next,'verify_guest_before_drain');assert.equal(decision('unrouted',true,'22222222-2222-4222-a222-222222222222').next,'investigate_guest_drift_without_writes');
});
test('CLI accepts only bounded stdin and fixed modes; outputs no raw input',()=>{
 const exe=fileURLToPath(new URL('../scripts/studio-release-evidence.mjs',import.meta.url));
 for(const [cmd,s,code] of [['preflight','{private-value',2],['activate','{}',2],['preflight','x'.repeat(33000),2],['preflight',JSON.stringify({...fixture(),observations:{}}),1]]){
  const child=spawnSync(process.execPath,[exe,cmd],{input:s,encoding:'utf8'});assert.equal(child.status,code);assert(!child.stdout.includes('private-value'));assert.equal(JSON.parse(child.stdout).canActivate,false);
 }
});

test('fingerprint binds redacted passing evidence, independent of JSON key order',()=>{
 const p=fixture();const h=receipt(p,now).evidenceFingerprint;
 p.observations.account.value=Object.fromEntries(Object.entries(p.observations.account.value).reverse());
 assert.equal(receipt(p,now).evidenceFingerprint,h);p.observations.account.value.checked_relations++;
 const r=receipt(p,now);assert.equal(r.state,'CUTOVER_REVIEW_ONLY');assert.notEqual(r.evidenceFingerprint,h);
});
