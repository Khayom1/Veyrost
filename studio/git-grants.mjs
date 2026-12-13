// Single-instance grant broker. A restart revokes all outstanding grants.
// Only the isolated Git reader gets the authorize capability.
export function createGitGrants(origin){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.origin!==origin||url.hostname==='account.veyrost.com'||url.hostname==='veyrost.com')
  throw Error('Dedicated Git origin required');
 const grants=new Map();
 const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).join('.');
 function revoke(ownerId,repositoryId){
  for(const [key,grant] of grants){
   if(grant.expiresAt<=Date.now()||(grant.identity.ownerId===ownerId&&grant.repositoryId===repositoryId))grants.delete(key);
  }
 }
 async function issue(identity,repositoryId){
  const secret=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const key=await digest(secret);
  const now=Date.now(),expiresAt=Math.min(now+300000,identity.expiresAt);
  if(identity.mfaAt>now||identity.mfaAt<now-300000||expiresAt<=now)throw Error('Expired session');
  revoke(identity.ownerId,repositoryId);
  if(grants.size>=100)throw Error('Capacity');
  grants.set(key,Object.freeze({identity,repositoryId,expiresAt,scope:'git:read',revoked:false}));
  return {secret,expiresAt};
 }
 async function authorize(value){
  const key=await digest(value);
  const grant=grants.get(key);
  if(!grant||grant.expiresAt<=Date.now()){grants.delete(key);return null}
  return grant;
 }
 return {control:Object.freeze({origin,issue,revoke}),authorize};
}
