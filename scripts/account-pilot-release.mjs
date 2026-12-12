import {execFileSync} from "node:child_process";
import {mkdir,realpath,writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import {resolve,dirname,join,relative,isAbsolute,sep} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
const files=Object.freeze({"hosting/account-center-pilot.html":"account.html","hosting/account-center-pilot.mjs":"assets/account-pilot.mjs","hosting/account-center-pilot.css":"assets/account-pilot.css","assets/veyrost-emblem.svg":"assets/veyrost-emblem.svg","assets/veyrost-emblem.png":"assets/veyrost-emblem.png"});
export async function buildAccountPilot({root,destination,commit}){
 const src=await realpath(root),out=resolve(destination),parent=await realpath(dirname(out));
 if(parent!==dirname(out)||existsSync(out))throw Error("Use a new real output directory");
 const rel=relative(src,out);if(!rel||(!rel.startsWith(".."+sep)&&rel!==".."&&!isAbsolute(rel)))throw Error("Output must be outside the repository");
 if(!/^[a-f0-9]{40}$/.test(commit))throw Error("Use an exact commit SHA");
 const git=(...args)=>execFileSync("git",args,{cwd:src,maxBuffer:2*1024*1024});
 git("cat-file","-e",commit+"^{commit}");
 const entries=Object.entries(files).map(([path,target])=>{if(!/^100644 blob [a-f0-9]{40}\t/.test(git("ls-tree",commit,"--",path).toString()))throw Error("Missing release source: "+path);return {target,bytes:git("cat-file","blob",commit+":"+path)};});
 await mkdir(out);
 for(const {target,bytes} of entries){await mkdir(dirname(join(out,target)),{recursive:true});await writeFile(join(out,target),bytes,{flag:"wx"});}
 return {commit,files:entries.map(({target,bytes})=>({path:target,sha256:createHash("sha256").update(bytes).digest("hex")}))};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){if(!process.argv[2]||!process.argv[3])throw Error("Usage: node scripts/account-pilot-release.mjs <new-output-dir> <commit-sha>");console.log(JSON.stringify(await buildAccountPilot({root:process.cwd(),destination:process.argv[2],commit:process.argv[3]}),null,2));}
