// A one-use, same-tab instruction for a fixed destination; never authentication.
// This function is serialized into the two existing CSP-controlled scripts.
export function workspaceScopeHint(){
 const key='studio.scope.projects.v1',uuid=x=>typeof x==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(x);
 const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 async function digest(nonce,actor,org){
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('studio-projects:v1:'+nonce+':'+actor+':'+org))));
 }
 return {
  async prepare(actor,org){
   if(!uuid(actor)||!uuid(org))return null;
   try{const nonce=hex(crypto.getRandomValues(new Uint8Array(16))),value=await digest(nonce,actor,org);
    return ()=>{try{sessionStorage.setItem(key,JSON.stringify([Date.now(),nonce,value]))}catch{}};
   }catch{return null;}
  },
  async consume(actor,orgs){
   let raw;try{raw=sessionStorage.getItem(key);sessionStorage.removeItem(key)}catch{return null;}
   if(raw===null)return null;
   try{
    if(typeof raw!=='string'||raw.length>160||!uuid(actor)||!Array.isArray(orgs)||orgs.length>128)return false;
    const [at,nonce,value]=JSON.parse(raw),age=Date.now()-at;
    if(!Number.isSafeInteger(at)||age<0||age>30000||typeof nonce!=='string'||!/^[a-f0-9]{32}$/.test(nonce)||typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))return false;
    // Match only members returned by this destination's own authenticated read.
    const list=orgs.filter(x=>uuid(x?.id));
    const hashes=await Promise.all(list.map(x=>digest(nonce,actor,x.id)));
    return list[hashes.indexOf(value)]?.id||false;
   }catch{return false;}
  }
 };
}
