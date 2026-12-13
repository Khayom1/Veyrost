// Cryptographic primitives for the future isolated credential service.
// NOT exposed by the Studio Worker. Never log ciphertext, plaintext or key material.
const encoder=new TextEncoder(),decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const envs=new Set(["development","staging","production"]);
const to64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
function from64(value){
 const bytes=Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0));
 if(to64(bytes)!==value)throw new Error("Invalid envelope");
 return bytes;
}
function contextAAD(context){
 const {ownerId,projectId,environment,name,version,keyId}=context||{};
 if(typeof ownerId!=="string"||typeof projectId!=="string"||typeof name!=="string"||typeof keyId!=="string"||!uuid.test(ownerId)||!uuid.test(projectId)||!envs.has(environment)||!/^[A-Z][A-Z0-9_]{0,47}$/.test(name)||!Number.isSafeInteger(version)||version<1||!/^[a-zA-Z0-9_-]{1,32}$/.test(keyId))throw new Error("Invalid credential context");
 return {aad:encoder.encode(JSON.stringify(["veyrost-vault-v1",ownerId.toLowerCase(),projectId.toLowerCase(),environment,name,version,keyId])),keyId};
}
async function importKey(raw){
 if(!(raw instanceof Uint8Array)||raw.length!==32)throw new Error("Invalid vault key");
 return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
export async function encryptCredential(rawKey,context,value){
 const {aad,keyId}=contextAAD(context);
 if(typeof value!=="string"||!value.length||value.length>8192||!value.isWellFormed())throw new Error("Invalid credential size");
 const clear=encoder.encode(value);
 try{
  if(clear.length>8192)throw new Error("Invalid credential size");
  const iv=crypto.getRandomValues(new Uint8Array(12)),key=await importKey(rawKey);
  const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad,tagLength:128},key,clear);
  return {format:1,keyId,iv:to64(iv),ciphertext:to64(new Uint8Array(encrypted))};
 }finally{clear.fill(0)}
}
export async function decryptCredential(rawKey,context,envelope){
 const {aad,keyId}=contextAAD(context);
 if(!envelope||envelope.format!==1||envelope.keyId!==keyId||typeof envelope.iv!=="string"||!/^[A-Za-z0-9_-]{16}$/.test(envelope.iv)||typeof envelope.ciphertext!=="string"||envelope.ciphertext.length<23||envelope.ciphertext.length>10944||!/^[A-Za-z0-9_-]+$/.test(envelope.ciphertext))throw new Error("Invalid envelope");
 const iv=from64(envelope.iv),ciphertext=from64(envelope.ciphertext);
 if(ciphertext.length<17||ciphertext.length>8208)throw new Error("Invalid envelope");
 const bytes=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad,tagLength:128},await importKey(rawKey),ciphertext));
 try{return decoder.decode(bytes)}finally{bytes.fill(0)}
}
