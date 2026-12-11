// Conservative preflight, not a complete secret scanner. Never return credential values.
export function credentialFindings(files){
 if(!Array.isArray(files)||files.length>512)return ["INVALID_WORKSPACE"];
 const codes=new Set();
 for(const f of files){
  if(!f||typeof f.path!=="string"||typeof f.source!=="string"||f.source.length>1048576){codes.add("INVALID_FILE");continue}
  const parts=f.path.toLowerCase().split("/"),name=parts.at(-1);
  if(!f.path||/[\\\x00-\x1f\x7f]/.test(f.path)||parts.some(p=>!p||p==="."||p==="..")){codes.add("INVALID_FILE");continue}
  if(parts.includes(".git"))codes.add("RESERVED_GIT_PATH");
  if((name===".env"||name.startsWith(".env."))&&!name.endsWith(".example")&&!name.endsWith(".sample")&&!name.endsWith(".template"))codes.add("CREDENTIAL_FILE");
  if([".git-credentials",".netrc","_netrc"].includes(name))codes.add("CREDENTIAL_FILE");
  if(/\.(p12|pfx|key)$/i.test(name)||["id_rsa","id_ed25519","id_ecdsa","id_dsa"].includes(name))codes.add("PRIVATE_KEY_FILE");
  if(/-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/.test(f.source))codes.add("PRIVATE_KEY_MATERIAL");
  if(/(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sb_secret_[A-Za-z0-9_-]{20,}|sk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{36,})/.test(f.source))codes.add("CREDENTIAL_PATTERN");
  if(name===".npmrc")for(const line of f.source.split(/\r?\n/)){
   const match=line.trim().match(/^(?![#;])(?:[^=]*:)?(?:_authToken|_auth|_password)\s*=\s*(.*?)\s*$/i);
   if(match){const value=match[1].replace(/^(?:"(.*)"|'(.*)')$/,'$1$2');if(value&&!/^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/.test(value))codes.add("CREDENTIAL_PATTERN")}
  }
 }
 return [...codes];
}
