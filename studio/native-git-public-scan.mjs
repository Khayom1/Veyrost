import {createHash} from 'node:crypto';
import {nativeGitPublicationObjects} from './native-git-process.mjs';
import {gitLimits} from './native-git-pack.mjs';

// Supplementary literal screening, never a claim that a repository has no
// secrets. These fixed signatures inspect actual reconstructed object bytes.
const signatures=Object.freeze([
 ['private-key','-----BEGIN '+'PRIVATE KEY-----',0],
 ['private-key','-----BEGIN '+'RSA PRIVATE KEY-----',0],
 ['private-key','-----BEGIN '+'EC PRIVATE KEY-----',0],
 ['private-key','-----BEGIN '+'OPENSSH PRIVATE KEY-----',0],
 ['github-token','ghp_',36],
 ['github-token','github_pat_',20],
 ['stripe-live-secret','sk_live_',16],
 ['supabase-secret','sb_secret_',16]
].map(([kind,prefix,min])=>Object.freeze({kind,prefix:Buffer.from(prefix),min})));
const tokenByte=b=>(b>=48&&b<=57)||(b>=65&&b<=90)||(b>=97&&b<=122)||b===95||b===45;
export async function inspectPublicGitCandidate(snapshot){
 const inventory=await nativeGitPublicationObjects(snapshot),deadline=performance.now()+5000,counts=new Map();
 for(const object of inventory.objects){
  if(performance.now()>deadline)throw Object.assign(Error('Publication scan capacity'),{code:'CAPACITY'});
  const found=new Set();
  for(const signature of signatures){
   if(found.has(signature.kind))continue;
   let at=-1,iterations=0;
   while((at=object.bytes.indexOf(signature.prefix,at+1))>=0){
    if((++iterations&1023)===0&&performance.now()>deadline)throw Object.assign(Error('Publication scan capacity'),{code:'CAPACITY'});
    const start=at+signature.prefix.length;
    if(start+signature.min<=object.bytes.length&&object.bytes.subarray(start,start+signature.min).every(tokenByte)){
     found.add(signature.kind);break;
    }
   }
  }
  for(const kind of found)counts.set(kind,(counts.get(kind)||0)+1);
 }
 if(inventory.objects.length>gitLimits.objects||inventory.expandedBytes>gitLimits.expanded)throw Error('Publication scan capacity');
 return Object.freeze({version:'literal-object-v1',objects:inventory.objects.length,expandedBytes:inventory.expandedBytes,
  bundleBytes:snapshot.bundle.length,digest:createHash('sha256').update(snapshot.bundle).digest('hex'),
  findings:[...counts].sort(([a],[b])=>a.localeCompare(b)).map(([kind,objects])=>({kind,objects}))});
}
