// High-confidence credential patterns. Never print matched contents.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const rules=[
 ["GitHub token",/\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/],
 ["Supabase secret key",/\bsb_secret_[A-Za-z0-9_-]{25,}\b/],
 ["Google OAuth client secret",/\bGOCSPX-[A-Za-z0-9_-]{25,}\b/],
 ["Brevo API key",/\bxkeysib-[a-f0-9]{64}-[A-Za-z0-9_-]{12,}\b/i],
 ["private key PEM",/-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
 ["Supabase service role JWT",/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}/g]
];
const files=execFileSync("git",["ls-files","-z"]).toString().split("\0").filter(Boolean);
const findings=[];let checked=0;
for(const path of files){
 const b=readFileSync(path);if(b.includes(0)||b.length>8*1024*1024)continue;
 const s=b.toString("utf8");checked++;
 for(const [label,re] of rules){
  re.lastIndex=0;
  if(label==="Supabase service role JWT"){
   for(const m of s.matchAll(re)){try{const p=JSON.parse(Buffer.from(m[0].split(".")[1],"base64url").toString());if(p.role==="service_role")findings.push({path,label});}catch{}}
  }else if(re.test(s)&&path!=="scripts/credential-audit.mjs")findings.push({path,label});
 }
}
if(findings.length){for(const f of findings)console.error("Potential credential: "+f.label+" in "+f.path);process.exitCode=1;}else console.log("PASS high-confidence tracked-source credential audit: "+checked+" text files");
