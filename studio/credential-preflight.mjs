// Conservative preflight, not a complete secret scanner. Never return credential values.
export function credentialFindings(files){
 if(!Array.isArray(files)||files.length>512)return ["INVALID_WORKSPACE"];
 const codes=new Set();
 for(const f of files){
  if(!f||typeof f.path!=="string"||typeof f.source!=="string"||f.source.length>1048576){codes.add("INVALID_FILE");continue}
  const parts=f.path.toLowerCase().split("/"),name=parts.at(-1);
  if(parts.includes(".git"))codes.add("RESERVED_GIT_PATH");
  if((name===".env"||name.startsWith(".env."))&&!name.endsWith(".example")&&!name.endsWith(".sample")&&!name.endsWith(".template"))codes.add("CREDENTIAL_FILE");
  if(/\.(p12|pfx|key)$/i.test(name)||name==="id_rsa"||name==="id_ed25519")codes.add("PRIVATE_KEY_FILE");
  if(/-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/.test(f.source))codes.add("PRIVATE_KEY_MATERIAL");
  if(/(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sb_secret_[A-Za-z0-9_-]{20,})/.test(f.source))codes.add("CREDENTIAL_PATTERN");
 }
 return [...codes];
}
