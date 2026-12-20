// Offline, reporting only. No environment configuration, subprocess, database, network or writes.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const reSha=/^[a-f0-9]{40}$/u, reDigest=/^[a-f0-9]{64}$/u;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const ttl=60*60*1000;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const fields=(x,expected)=>obj(x)&&Object.keys(x).length===expected.length&&expected.every(k=>Object.hasOwn(x,k));
const num=n=>Number.isSafeInteger(n)&&n>=0;
const str=(v,re)=>typeof v==='string'&&re.test(v);
const timestamp=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const all=(x,keys)=>fields(x,keys)&&keys.every(k=>x[k]===true);
const catalogBlocks=['authenticated_role','direct_session_function','direct_session_hook','no_registered_clients_before_activation','public_surface_inventory','rls_guard_coverage'];
const sourceLabels={ci:'github-exact-head',guest:'public-site-and-deployment',recovery:'private-recovery-operator',account:'account-catalog-snapshot',team:'studio-team-catalog',roles:'studio-role-catalog',personal:'studio-personal-catalog',host:'private-host-operator',provider:'private-provider-operator',journey:'private-acceptance-operator'};
const checks={
 ci:(v,p)=>fields(v,['head','draftReviewed','allRequiredPassed','privateProviderTestPassed','manualPromotionOnly'])&&v.head===p.candidate&&['draftReviewed','allRequiredPassed','privateProviderTestPassed','manualPromotionOnly'].every(k=>v[k]===true),
 guest:(v,p)=>fields(v,['origin','path','assetSha256','deployment','singleVersion100','httpStatus','privatePathsClosed'])&&v.origin==='https://studio.veyrost.com'&&v.path==='/boot.js'&&v.assetSha256===p.guestAsset&&v.deployment===p.fallback&&v.singleVersion100===true&&v.httpStatus===200&&v.privatePathsClosed===true,
 recovery:v=>all(v,['accountableCustodian','offlineRestoreVerified','holdAndSuppressionVerified','isolatedNoEgress','restoreStateRetired']),
 // Before registration, require the actual SQL to pass all six checks. Keep the reviewed
 // historical baseline out of post-registration snapshots: registered candidates cannot
 // pass the deliberate BEFORE-registration assertion. Other five guards must STILL pass.
 account:(v,p)=>fields(v,['version','ok','blocked','checked_relations','unguarded_relations'])&&v.version===1&&num(v.checked_relations)&&v.checked_relations>0&&v.unguarded_relations===0&&Array.isArray(v.blocked)&&v.blocked.every(k=>catalogBlocks.includes(k))&&(p.phase==='before-registration'?v.ok===true&&v.blocked.length===0:v.ok===false&&v.blocked.length===1&&v.blocked[0]==='no_registered_clients_before_activation'),
 team:v=>fields(v,['stage','dedicated_base','team_schemas','team_roles','forced_tables','scoped_commands','restricted_membership'])&&v.stage==='team_catalog_present'&&v.team_schemas===4&&v.team_roles===3&&['dedicated_base','forced_tables','scoped_commands','restricted_membership'].every(k=>v[k]===true),
 roles:v=>fields(v,['role_count','role_contracts','membership_contracts','identity_enrollment'])&&v.role_count===7&&['role_contracts','membership_contracts','identity_enrollment'].every(k=>v[k]===true),
 personal:v=>fields(v,['tables','force_rls','scoped_command','scoped_policies'])&&v.tables===3&&['force_rls','scoped_command','scoped_policies'].every(k=>v[k]===true),
 host:v=>all(v,['existingNoExtraFee','protectedSingleWriter','privateIngress','retainedEncryptedVolume','verifiedPrivateBackup','durableStore','nonRootNode24','trustedBridge','rollbackRehearsed']),
 provider:v=>all(v,['beforeRegistrationRecordVerified','onlyApprovedRegistration','canonicalCallback','issuerAndClientPinned','peerVerified','channelBindingVerified','privateRevocationReady','restrictedSessionsOnly']),
 journey:v=>all(v,['twoIndependentAccounts','personalAndCompany','membershipIsolation','projectAndChat','logoutRevocation','desktopAndPhone','noPublicRouting']),
};
const next={ci:'review_exact_head_and_required_checks',guest:'reconcile_public_guest_and_fallback',recovery:'obtain_private_accountable_restore_receipt',account:'verify_account_catalog_at_current_phase',team:'review_dedicated_team_catalog',roles:'verify_exact_restricted_login_matrix',personal:'verify_personal_extension_catalog',host:'verify_existing_eligible_private_host',provider:'verify_registered_private_provider',journey:'verify_private_two_account_product_journey'};
const policyOK=p=>fields(p,['candidate','fallback','guestAsset','phase','personal'])&&str(p.candidate,reSha)&&str(p.fallback,uuid)&&str(p.guestAsset,reDigest)&&['before-registration','private-candidate'].includes(p.phase)&&p.personal===true;
const reject=()=>({schema:1,mode:'advisory-only',state:'INVALID_INPUT',next:'collect_redacted_pinned_evidence',canActivate:false,gates:[]});
const canonical=v=>Array.isArray(v)?v.map(canonical):obj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=s=>createHash('sha256').update(s).digest('hex');
export function receipt(input,now=Date.now()){
 if(!fields(input,['schema','policy','observations'])||input.schema!==1||!policyOK(input.policy)||!obj(input.observations)||Object.keys(input.observations).some(k=>!Object.hasOwn(checks,k))||!Number.isSafeInteger(now))return reject();
 const {policy:p,observations:o}=input;
 const gates=[]; const required=Object.keys(checks).filter(k=>p.phase!=='before-registration'||!['provider','journey','roles'].includes(k));
 for(const name of required){
  const a=o[name];let status='MISSING';
  if(Object.hasOwn(o,name)){
   if(!fields(a,['source','observedAt','candidate','value'])||a.source!==sourceLabels[name]||a.candidate!==p.candidate||!timestamp(a.observedAt))status='INVALID';
   else{const age=now-Date.parse(a.observedAt); status=age<0||age>ttl?'STALE':checks[name](a.value,p)?'PASS':'BLOCKED';}
  }
  gates.push({name,status});
 }
 const bad=gates.find(g=>g.status!=='PASS');
 const result={schema:1,mode:'advisory-only',state:bad?'HOLD':p.phase==='before-registration'?'REGISTRATION_REVIEW_ONLY':'CUTOVER_REVIEW_ONLY',next:bad?next[bad.name]:p.phase==='before-registration'?'seek_separate_registration_review':'seek_separate_operator_cutover_review',canActivate:false,gates};
 // Only known, low-sensitivity pins and redacted checks are returned. No operator or customer IDs,
 // URI from input, free-form diagnostics or provider payload. This digest is not a signature.
 result.candidate=p.candidate;result.fallback=p.fallback;result.guestAsset=p.guestAsset;result.phase=p.phase;
 result.evidenceFingerprint=digest(JSON.stringify([...gates.map(g=>[g.name,g.status,timestamp(o[g.name]?.observedAt)?o[g.name].observedAt:null,g.status==='PASS'?canonical(o[g.name].value):null]),p.candidate,p.fallback,p.guestAsset,p.phase]));return result;
}
export function rollback(input){
 if(!fields(input,['fallback','observedVersion','phase','assetsMatch'])||!str(input.fallback,uuid)||!str(input.observedVersion,uuid)||typeof input.assetsMatch!=='boolean'||!['unrouted','routed','edge_removed','drained'].includes(input.phase))return reject();
 const healthy=input.observedVersion===input.fallback&&input.assetsMatch;
 const actions={unrouted:healthy?'leave_guest_unchanged':'investigate_guest_drift_without_writes',routed:'operator_review_restore_guest_route_first',edge_removed:healthy?'operator_verify_drain_retain_records':'verify_guest_before_drain',drained:healthy?'operator_verify_guest_and_preserve_data':'investigate_guest_drift_without_writes'};
 return {schema:1,mode:'advisory-only',state:'ROLLBACK_REVIEW',next:actions[input.phase],canActivate:false,canMutate:false,retainRecords:true,fallback:input.fallback};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let result;try{
  const [cmd,...rest]=process.argv.slice(2);if(rest.length||!['preflight','rollback'].includes(cmd))throw Error();
  let n=0;const b=[];for await(const c of process.stdin){n+=c.length;if(n>32768)throw Error();b.push(c);}
  const input=JSON.parse(Buffer.concat(b).toString('utf8'));result=cmd==='preflight'?receipt(input):rollback(input);
 }catch{result=reject();}
 console.log(JSON.stringify(result));process.exitCode=result.state==='INVALID_INPUT'?2:result.state==='HOLD'?1:0;
}
