// Single-instance grant broker. A restart revokes all outstanding grants.
// Only the isolated Git reader gets the authorize capability.
import {cloudIdentity} from './cloud-repository-store.mjs';
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
export function createGitGrants(origin){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.origin!==origin||['account.veyrost.com','veyrost.com','www.veyrost.com','studio.veyrost.com'].includes(url.hostname.replace(/\.$/,'')))
  throw Error('Dedicated Git origin required');
 const grants=new Map(),pending=new Set();
 const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).join('.');
 function revoke(ownerId,repositoryId){
  for(const ticket of pending){
   if(ticket.ownerId===ownerId&&ticket.repositoryId===repositoryId)pending.delete(ticket);
  }
  for(const [key,grant] of grants){
   if(grant.expiresAt<=Date.now()||(grant.identity.ownerId===ownerId&&grant.repositoryId===repositoryId))grants.delete(key);
  }
 }
 async function issue(session,repositoryId){
  const start=Date.now(),identity=cloudIdentity(session,start);
  if(!identity||!uuid(repositoryId)||identity.mfaAt<=start-300000)throw Error('Invalid Git authorization');
  if(pending.size>=100)throw Error('Capacity');
  const ticket={ownerId:identity.ownerId,repositoryId};
  pending.add(ticket);
  try{
   const secret=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
   const key=await digest(secret);
   const now=Date.now(),expiresAt=Math.min(identity.mfaAt+300000,identity.expiresAt);
   if(!pending.has(ticket)||now<start||expiresAt<=now)throw Error('Expired or revoked session');
   revoke(identity.ownerId,repositoryId);
   if(grants.size>=100)throw Error('Capacity');
   grants.set(key,Object.freeze({identity,repositoryId,expiresAt,scope:'git:read',revoked:false}));
   return {secret,expiresAt};
  }finally{pending.delete(ticket)}
 }
 async function authorize(value){
  if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{43}$/.test(value))return null;
  const key=await digest(value);
  const grant=grants.get(key);
  if(!grant||grant.expiresAt<=Date.now()){grants.delete(key);return null}
  return grant;
 }
 return {control:Object.freeze({origin,issue,revoke}),authorize};
}
