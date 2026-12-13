// Conservative preflight, not a complete secret scanner. Never return credential values.
const extraCredentialPattern=/GOCSPX-[A-Za-z0-9_-]{25,}|xkeysib-[a-f0-9]{64}-[A-Za-z0-9_-]{12,}|sbp_[a-f0-9]{40}/i;
const tokenPattern=/(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sb_secret_[A-Za-z0-9_-]{20,}|sk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{36,})/;
function containsServiceRoleJwt(value){
 let header,payload;
 for(const part of value.matchAll(/[A-Za-z0-9_-]+/g)){
  if(header&&payload&&header.index+header[0].length+1===payload.index&&payload.index+payload[0].length+1===part.index&&value[payload.index-1]==='.'&&value[part.index-1]==='.'&&payload[0].startsWith('eyJ')&&payload[0].length>=13&&part[0].length>=20){
   const start=header[0].indexOf('eyJ');
   if(start!==-1&&header[0].length-start>=13){
    try{const p=JSON.parse(atob(payload[0].replaceAll('-','+').replaceAll('_','/')));if(p?.role==='service_role')return true}catch{}
   }
  }
  header=payload;payload=part;
 }
 return false;
}
function containsCredential(value){
 return tokenPattern.test(value)||extraCredentialPattern.test(value)||containsServiceRoleJwt(value);
}
export function credentialFindings(files){
 if(!Array.isArray(files)||files.length>512)return ["INVALID_WORKSPACE"];
 const codes=new Set();
 for(const f of files){
  if(!f||typeof f.path!=="string"||typeof f.source!=="string"||f.source.length>1048576){codes.add("INVALID_FILE");continue}
  const parts=f.path.toLowerCase().split("/"),name=parts.at(-1);
  if(!f.path||/[\\\x00-\x1f\x7f]/.test(f.path)||parts.some(p=>!p||p==="."||p==="..")){codes.add("INVALID_FILE");continue}
  if(parts.some(p=>p===".git"||/^git~[1-9]/i.test(p)))codes.add("RESERVED_GIT_PATH");
  if(parts.some((p,i)=>(p===".env"||p.startsWith(".env."))&&(i!==parts.length-1||!/\.(?:example|sample|template)$/.test(p))))codes.add("CREDENTIAL_FILE");
  if(parts.some(p=>[".git-credentials",".netrc","_netrc"].includes(p)))codes.add("CREDENTIAL_FILE");
  if(/\.(p12|pfx|key)$/i.test(name)||["id_rsa","id_ed25519","id_ecdsa","id_dsa"].includes(name))codes.add("PRIVATE_KEY_FILE");
  if(/-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/.test(f.source))codes.add("PRIVATE_KEY_MATERIAL");
  if(containsCredential(f.source)||containsCredential(f.path))codes.add("CREDENTIAL_PATTERN");
  if(name===".npmrc")for(const line of f.source.split(/\r?\n/)){
   const match=line.trim().match(/^(?![#;])(?:[^=]*:)?(?:_authToken|_auth|_password)\s*=\s*(.*?)\s*$/i);
   if(match){const value=match[1].replace(/^(?:"(.*)"|'(.*)')$/,'$1$2');if(value&&!/^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/.test(value))codes.add("CREDENTIAL_PATTERN")}
  }
 }
 return [...codes];
}
