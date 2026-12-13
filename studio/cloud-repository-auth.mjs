import {cloudIdentity,createCloudRepositoryStore} from './cloud-repository-store.mjs';
import {createCloudRepositoryHttp} from './cloud-repository-http.mjs';

const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const second=x=>Number.isSafeInteger(x)&&x>=0&&x<=Math.floor(Number.MAX_SAFE_INTEGER/1000);
function issuerValid(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.pathname==='/auth/v1'&&u.href===value}catch{return false}
}
// Only claims already verified by the official SDK are accepted.
// No unverified JWT decoding, custom cryptographic implementation or user_metadata.
export function verifiedStudioClaims(claims,issuer,now){
 // This direct-session verifier must never admit an OAuth delegated token.
 // Product sessions use a separately verified Studio-specific grant boundary.
 if(!claims||Object.hasOwn(claims,'client_id')||!issuerValid(issuer)||claims.iss!==issuer||claims.role!=='authenticated'||claims.aal!=='aal2'||claims.is_anonymous!==false||!uuid(claims.sub)||!uuid(claims.session_id))return null;
 const aud=claims.aud;if(aud!=='authenticated'&&!(Array.isArray(aud)&&aud.length===1&&aud[0]==='authenticated'))return null;
 if(!second(claims.exp)||!second(claims.iat)||claims.exp<=claims.iat||claims.iat*1000>now||claims.exp*1000<=now||claims.exp-claims.iat>3600||Object.hasOwn(claims,'nbf')&&(!second(claims.nbf)||claims.nbf*1000>now))return null;
 if(!Array.isArray(claims.amr)||claims.amr.length>16)return null;
 // Scope intentionally requires TOTP, matching the existing Studio MFA workflow.
 const times=claims.amr.filter(x=>x&&x.method==='totp'&&second(x.timestamp)&&x.timestamp<=claims.iat).map(x=>x.timestamp*1000);
 if(!times.length)return null;
 return cloudIdentity({ownerId:claims.sub,sessionId:claims.session_id,aal:'aal2',anonymous:false,revoked:false,expiresAt:claims.exp*1000,mfaAt:Math.max(...times)},now);
}
// Configure client for the exact trusted Auth project with no persisted server session.
// getClaims verifies the signature; getUser independently checks the account.
// Session existence, revocation and configured lifetime/inactivity policy remain
// a mandatory transactional live-session verifier, not inferred from these calls.
export function createStudioSupabaseOwnerVerifier({client,issuer,clock=Date.now}={}){
 if(!issuerValid(issuer)||typeof client?.auth?.getClaims!=='function'||typeof client?.auth?.getUser!=='function'||typeof clock!=='function')throw Error('Trusted Supabase verifier configuration required');
 return async token=>{
  try{
   if(typeof token!=='string'||token.length<1||token.length>4096||/\s/.test(token))return null;
   const result=await client.auth.getClaims(token);
   if(result?.error)return null;
   const identity=verifiedStudioClaims(result?.data?.claims,issuer,clock());if(!identity)return null;
   const account=await client.auth.getUser(token),user=account?.data?.user;
   if(account?.error||!user||user.id!==identity.ownerId||user.is_anonymous!==false||typeof user.email_confirmed_at!=='string'||!Number.isFinite(Date.parse(user.email_confirmed_at))||Date.parse(user.email_confirmed_at)>clock()||user.deleted_at)return null;
   if(user.banned_until!=null){const until=Date.parse(user.banned_until);if(!Number.isFinite(until)||until>clock())return null}
   return cloudIdentity(identity,clock());
  }catch{return null}
 };
}
// The full candidate runtime cannot be enabled without all trusted adapters.
// It does not install a route or provision a database role.
export function createStudioCloudRepositoryRuntime({enabled=false,client,issuer,pool,login,verifyLiveSession,rateLimit,requestIdentity,clock=Date.now}={}){
 if(enabled!==true)return createCloudRepositoryHttp();
 const verifyOwnerSession=createStudioSupabaseOwnerVerifier({client,issuer,clock});
 const store=createCloudRepositoryStore({pool,login,verifyLiveSession,clock});
 return createCloudRepositoryHttp({enabled:true,store,verifyOwnerSession,rateLimit,requestIdentity,clock});
}
