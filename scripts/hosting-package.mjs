import {readFile,mkdir,writeFile,realpath,lstat} from "node:fs/promises";
import {resolve,join,relative,isAbsolute} from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";

export const profiles=Object.freeze({"add-cars-demo":Object.freeze({entry:"add-cars/demo.html",kind:"offline-demo"})});
export const MAX_BYTES=5*1024*1024;
const sha256=data=>createHash("sha256").update(data).digest("hex");
export async function buildHostingPackage({root,out,profile,commit}){
 if(!Object.hasOwn(profiles,profile)||!(/^[a-f0-9]{40}$/).test(commit))throw Error("invalid profile or commit");
 root=await realpath(root);
 out=resolve(out);
 const rel=relative(root,out);
 if(!rel||(!rel.startsWith("..")&&!isAbsolute(rel)))throw Error("output must be outside source repository");
 const plan=profiles[profile],sources=[[plan.entry,"index.html"],["assets/veyrost-emblem.png","assets/veyrost-emblem.png"],["assets/veyrost-emblem.svg","assets/veyrost-emblem.svg"]];
 const files=new Map();
 let bytes=0;
 for(const [src,dest] of sources){
  const path=join(root,src),st=await lstat(path);
  if(!st.isFile()||await realpath(path)!==path)throw Error("not a regular approved asset");
  let data=await readFile(path);
  if(dest==="index.html"){
   const html=data.toString("utf8").replaceAll("../assets/","./assets/");
   if(!html.includes("connect-src 'none'")||!html.includes("form-action 'none'")||/supabase|service_role|sb_secret_|<script\b[^>]*\bsrc=|<iframe\b|<object\b/i.test(html))throw Error("demo is not offline-only");
   data=Buffer.from(html);
  }
  bytes+=data.length;if(bytes>MAX_BYTES)throw Error("package quota exceeded");
  files.set(dest,data);
 }
 files.set("_headers",Buffer.from("/*\n  Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; worker-src 'none'\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()\n  X-Robots-Tag: noindex, nofollow\n"));
 const manifest={schema:1,profile,kind:plan.kind,source_commit:commit,files:[...files].map(([path,data])=>({path,bytes:data.length,sha256:sha256(data)}))};
 manifest.artifact_sha256=sha256(JSON.stringify(manifest));
 files.set("release.json",Buffer.from(JSON.stringify(manifest,null,2)+"\n"));
 await mkdir(out,{recursive:false});
 await mkdir(join(out,"assets"));
 for(const [path,data] of files)await writeFile(join(out,path),data,{flag:"wx"});
 return manifest;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [profile,out,commit]=process.argv.slice(2);
 if(!profile||!out||!commit)throw Error("usage: node scripts/hosting-package.mjs <profile> <new-output-dir> <commit>");
 const result=await buildHostingPackage({root:process.cwd(),out,profile,commit});
 console.log(JSON.stringify(result,null,2));
}
