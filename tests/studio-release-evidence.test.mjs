import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {receipt,rollback,pilotWindow} from '../scripts/studio-release-evidence.mjs';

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
// Restricted-pilot change-window evidence; all fixtures are synthetic.
const future=(ms)=>new Date(now+ms).toISOString();
function pilotFixture(phase='private_staged'){
 const p={schema:1,mode:'restricted-workspace-pilot',phase,policy:{candidate,fallback,guestAsset,approvedRevision:3,cap:2,
  windowStarts:future(-10000),windowEnds:future(60000)},observations:{}};
 const add=(name,source,value)=>{p.observations[name]={source,observedAt,candidate,value};};
 add('source','exact-draft-and-artifact-review',{head:candidate,artifactDisposition:'approved-detached-pilot-artifact',
  ...yes('requiredPassed signedDisposablePairing nativeBridgePairing notPromotedByCI')});
 add('guest','public-guest-and-control-plane',{origin:'https://studio.veyrost.com',fallback,assetSha256:guestAsset,
  baselineAt100:true,baselineGuestLandingIntact:true,pilotRoute:phase==='restricted_routed'?'restricted-only':'closed'});
 add('stage','protected-native-stage-operator',yes('existingProtectedNativeHost noNewFee canStageWithZeroPublicTraffic noVersionPreview explicitOperatorScope pinnedArtifactAndReversibleRule rollbackTargetProved noPublicSignup noNativeGitGrants'+(phase==='unrouted'?'':' privateStageVerified twoAccountOperatorEvidence')));
 add('roster','count-only-roster-owner',{reviewedRevision:3,cap:2,count:2,expiresAt:future(120000),
  ...yes('exactProtectedPinMatched active unknownDenied outsideScopeDenied')});
 add('rollback','private-rollback-operator',{admissionFrozen:false,durableRevocationAcknowledged:false,reverseLinkRetainedUntilAcknowledged:false,hostDrained:false,recordsRetained:true});
 return p;
}
function assess(p){const r=pilotWindow(p,now);assert.equal(r.canActivate,false);if(r.state!=='INVALID_INPUT'){assert.equal(r.canMutate,false);assert.equal(r.retainRecords,true);}return r;}
test('approved restricted scope never authorizes activation or mutation, even when all gates pass',()=>{
 for(const [phase,state] of [['unrouted','PRIVATE_STAGE_REVIEW_ONLY'],['private_staged','RESTRICTED_ROUTE_REVIEW_ONLY'],['restricted_routed','RESTRICTED_PILOT_MONITOR_ONLY']]){
  const f=pilotFixture(phase),r=assess(f);assert.equal(r.state,state);assert(r.gates.every(x=>x.status==='PASS'));
  for(const k of ['approvedRevision','count','rosterDigest','approved-detached-pilot-artifact'])assert(!JSON.stringify(r).includes(k));
 }
});
test('green Draft is not a detached reviewed artifact and never authorizes pilot staging/route',()=>{
 for(const phase of ['unrouted','private_staged','restricted_routed']){
  const f=pilotFixture(phase);f.observations.source.value.artifactDisposition='draft-only';
  const r=assess(f);assert.equal(r.state,'HOLD');
  assert.equal(r.next,phase==='restricted_routed'?'operator_review_close_only_pilot_edge_restore_guest_first':'complete_artifact_review_without_promoting_draft');
 }
});
for(const [label,stage,change] of [
 ['head mismatch','source',v=>v.head='0'.repeat(40)],['missing required check','source',v=>v.requiredPassed=false],
 ['transport not checked on exact head','source',v=>v.nativeBridgePairing=false],['auto promotion','source',v=>v.notPromotedByCI=false],
 ['public route wildcard','guest',v=>v.pilotRoute='unrestricted'],['wrong fallback','guest',v=>v.fallback='22222222-2222-4222-a222-222222222222'],
 ['guest asset drift','guest',v=>v.assetSha256='2'.repeat(64)],['traffic split','guest',v=>v.baselineAt100=false],
 ['staging not proven','stage',v=>v.canStageWithZeroPublicTraffic=false],['Cloudflare-only stage','stage',v=>v.existingProtectedNativeHost=false],
 ['new charge','stage',v=>v.noNewFee=false],['preview hostname','stage',v=>v.noVersionPreview=false],['missing rollback rehearsal','stage',v=>v.rollbackTargetProved=false],
 ['open signup','stage',v=>v.noPublicSignup=false],['unrelated Git power','stage',v=>v.noNativeGitGrants=false],
 ['empty roster','roster',v=>v.count=0],['over cap','roster',v=>v.count=3],['rollback roster','roster',v=>v.reviewedRevision=2],['pin mismatch','roster',v=>v.exactProtectedPinMatched=false],
 ['roster expires inside window','roster',v=>v.expiresAt=future(3000)],['external enrollment','roster',v=>v.unknownDenied=false],['secret-bearing field','roster',v=>v.subjects=['secret']],
 ])test('pilot holds: '+label,()=>{
  const f=pilotFixture();change(f.observations[stage].value);const r=assess(f);assert.equal(r.state,'HOLD');assert.equal(r.gates.find(x=>x.name===stage).status,'BLOCKED');assert(!JSON.stringify(r).includes('secret'));
 });
test('stale/future evidence, opening outside window and window extension do not qualify',()=>{
 for(const delta of [-900001,1]){const f=pilotFixture();f.observations.roster.observedAt=future(delta);assert.equal(assess(f).gates.at(-1).status,'STALE');}
 for(const phase of ['private_staged','restricted_routed']){
  const early=pilotFixture(phase);early.policy.windowStarts=future(1000);
  const r=assess(early);assert.equal(r.state,'HOLD');assert.equal(r.next,phase==='restricted_routed'?'operator_review_close_only_pilot_edge_restore_guest_first':'wait_for_independently_approved_pilot_window');
 }
 const expired=pilotFixture('restricted_routed');expired.policy.windowEnds=future(-1);assert.equal(assess(expired).next,'operator_review_close_only_pilot_edge_restore_guest_first');
 const extended=pilotFixture();extended.policy.windowEnds=future(7200001);assert.equal(assess(extended).state,'INVALID_INPUT');
});
test('urgent edge closure need not wait on provider; do not drain until acknowledged revocation',()=>{
 const f=pilotFixture('restricted_routed');delete f.observations.roster;
 assert.equal(assess(f).next,'operator_review_close_only_pilot_edge_restore_guest_first');
 f.phase='edge_closed';
 assert.equal(assess(f).next,'verify_original_guest_and_closed_pilot_edge');
 f.observations.guest.value.pilotRoute='closed';delete f.observations.source;
 assert.equal(assess(f).next,'operator_review_freeze_open_eligibility_only');
 const r=f.observations.rollback.value;r.admissionFrozen=true;
 assert.equal(assess(f).next,'retain_reverse_binding_until_durable_revocation_acknowledgement');
 r.durableRevocationAcknowledged=true;
 assert.equal(assess(f).next,'verify_freeze_revocation_path_and_record_retention_without_drain');
 r.reverseLinkRetainedUntilAcknowledged=true;f.phase='revoked';
 assert.equal(assess(f).next,'operator_review_private_drain_and_keep_records');
 f.phase='drained';r.hostDrained=true;
 assert.equal(assess(f).next,'keep_original_guest_and_protected_records');
 r.recordsRetained=false;
 assert.equal(assess(f).state,'HOLD');
});
test('expired pilot can still plan safe rollback; unproved early drain never completes',()=>{
 const f=pilotFixture('drained');f.policy.windowEnds=future(-1);
 f.observations.rollback.value.hostDrained=true;
 assert.equal(assess(f).state,'HOLD');
 assert(!assess(f).next.includes('keep_original_guest_and_protected_records'));
});
test('pilot-window is a normal offline CLI, no release or rollback execution mode',()=>{
 const exe=fileURLToPath(new URL('../scripts/studio-release-evidence.mjs',import.meta.url));
 const f=pilotFixture(),runtimeNow=Date.now(),iso=ms=>new Date(runtimeNow+ms).toISOString();
 f.policy.windowStarts=iso(-10000);f.policy.windowEnds=iso(60000);
 f.observations.roster.value.expiresAt=iso(120000);
 for(const observation of Object.values(f.observations))observation.observedAt=iso(-1000);
 for(const [cmd,code] of [['pilot-window',0],['activate',2],['stage',2]]){
  const r=spawnSync(process.execPath,[exe,cmd],{input:JSON.stringify(f),encoding:'utf8'});
  assert.equal(r.status,code);assert.equal(r.stderr,'');assert.equal(JSON.parse(r.stdout).canActivate,false);
 }
});
