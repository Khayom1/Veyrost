import {execFileSync} from "node:child_process";
import {readFile,mkdtemp,mkdir,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const endpoint="https://api.osv.dev/v1/querybatch";
const npmName=String.raw`(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+`;
const version=String.raw`\d+(?:\.\d+){1,3}(?:-[0-9A-Za-z.-]+)?`;
const npmPin=new RegExp("^("+npmName+")@("+version+")$");
const pythonPin=/^([A-Za-z0-9_.-]+)==(\d+(?:\.\d+){1,3})\s+--hash=sha256:[a-f0-9]{64}$/;
const cdn=/https:\/\/(?:cdn\.jsdelivr\.net\/npm\/|unpkg\.com\/|esm\.sh\/)([^\s"'\\<>?#)]+)/g;

export function collectInventory(sources,lock){
  const found=new Map(),issues=[];
  const add=(ecosystem,name,version,path)=>{
    const key=ecosystem+":"+name+"@"+version;
    if(!found.has(key))found.set(key,{ecosystem,name,version,sources:new Set()});
    found.get(key).sources.add(path);
  };
  for(const [path,source] of sources){
    if(typeof source!=="string")throw Error("invalid source");
    if(path.startsWith(".github/workflows/")){
      for(const line of source.split("\n")){
        if(!/\bnpm\s+install\s/.test(line))continue;
        const args=line.slice(line.search(/\bnpm\s+install\s/)).trim().split(/\s+/).slice(2);
        for(const token of args){
          if(token.startsWith("--"))continue;
          const match=token.match(npmPin);
          if(!match){issues.push({path,reason:"non-exact npm install argument"});continue;}
          add("npm",match[1],match[2],path);
        }
      }
      continue;
    }
    for(const match of source.matchAll(cdn)){
      const parts=match[1].split("/");
      const head=parts[0]?.startsWith("@")?parts.slice(0,2).join("/"):parts[0];
      const pinned=head.match(npmPin);
      if(!pinned){issues.push({path,reason:"unversioned or unsupported CDN package reference"});continue;}
      add("npm",pinned[1],pinned[2],path);
    }
  }
  for(const line of lock.split("\n")){
    const value=line.trim();if(!value||value.startsWith("#"))continue;
    const match=value.match(pythonPin);
    if(!match){issues.push({path:"requirements-generator.lock",reason:"invalid exact Python wheel pin"});continue;}
    add("PyPI",match[1].toLowerCase().replace(/[-_.]+/g,"-"),match[2],"requirements-generator.lock");
  }
  const packages=[...found.values()].map(row=>({...row,sources:[...row.sources].sort()})).sort((a,b)=>(a.ecosystem+":"+a.name+"@"+a.version).localeCompare(b.ecosystem+":"+b.name+"@"+b.version));
  if(!packages.some(x=>x.ecosystem==="npm")||!packages.some(x=>x.ecosystem==="PyPI"))issues.push({path:"inventory",reason:"one or more expected ecosystems absent"});
  return {packages,issues};
}
function inScope(path){
  if(/^\.github\/workflows\/[^/]+\.ya?ml$/.test(path))return true;
  if(/^(?:tests|scripts|docs|\.github)\//.test(path)||/(?:_test|\.test)\.[a-z]+$/.test(path))return false;
  return /\.(?:html|mjs|cjs|js|ts|css)$/.test(path);
}
export async function readInventory(root){
  const tracked=execFileSync("git",["ls-files","-z"],{cwd:root,maxBuffer:4*1024*1024}).toString("utf8").split("\0").filter(Boolean);
  const paths=tracked.filter(inScope);
  const sources=[];
  for(const path of paths){
    const source=await readFile(resolve(root,path),"utf8");
    if(Buffer.byteLength(source)>4*1024*1024)throw Error("source exceeds inventory limit");
    sources.push([path,source]);
  }
  return collectInventory(sources,await readFile(resolve(root,"requirements-generator.lock"),"utf8"));
}
async function boundedJson(response){
  if(!response.ok||!response.body){try{void response.body?.cancel().catch(()=>{});}catch{}throw Error("advisory request failed");}
  const reader=response.body.getReader();let size=0,finished=false;const chunks=[];
  try{
    for(;;){
      const {done,value}=await reader.read();if(done){finished=true;break;}
      size+=value.byteLength;if(size>1024*1024)throw Error("advisory response exceeds limit");
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks,size).toString("utf8"));
  }finally{
    if(!finished)try{void reader.cancel().catch(()=>{});}catch{}
    try{reader.releaseLock();}catch{}
  }
}
export async function checkAdvisories(inventory,{fetcher=fetch}={}){
  if(inventory.issues.length||!inventory.packages.length||inventory.packages.length>200)return {status:"INVENTORY_INCOMPLETE",checked:0,findings:[],issues:inventory.issues};
  const queries=inventory.packages.map(({ecosystem,name,version})=>({package:{ecosystem,name},version}));
  const controller=new AbortController();let timer;
  try{
    const expired=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error("advisory deadline"));},20_000);});
    const work=(async()=>{
      const response=await fetcher(endpoint,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",headers:{"content-type":"application/json"},body:JSON.stringify({queries}),signal:controller.signal});
      return boundedJson(response);
    })();
    const data=await Promise.race([work,expired]);
    if(!Array.isArray(data?.results)||data.results.length!==queries.length)throw Error("invalid advisory result count");
    const findings=[];
    for(const [i,result] of data.results.entries()){
      if(!result||typeof result!=="object"||Array.isArray(result)||result.next_page_token)throw Error("incomplete advisory result");
      const vulns=result.vulns??[];
      if(!Array.isArray(vulns)||vulns.some(v=>typeof v?.id!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(v.id)))throw Error("invalid advisory record");
      const ids=[...new Set(vulns.map(v=>v.id))].sort();
      if(ids.length)findings.push({...queries[i].package,version:queries[i].version,ids});
    }
    return {status:findings.length?"ADVISORIES_FOUND":"NO_MATCHING_ADVISORIES",checked:queries.length,findings,issues:[]};
  }catch{return {status:"UNVERIFIED",checked:0,findings:[],issues:[]};}
  finally{clearTimeout(timer);controller.abort();}
}

/** Inspect registry resolution only; never install or execute dependency code. */
export function inventoryFromNpmLock(lock,root){
 const entries=lock?.packages;
 if(lock?.lockfileVersion!==3||!entries||typeof entries!=="object"||Array.isArray(entries)||!entries[""])throw Error("invalid npm lock");
 if(entries[""].dependencies?.[root.name]!==root.version)throw Error("root dependency mismatch");
 if(entries["node_modules/"+root.name]?.version!==root.version)throw Error("root version mismatch");
 const result=[];
 for(const [path,entry] of Object.entries(entries)){
  if(path==="")continue;
  const name=path.split("node_modules/").at(-1);
  if(!path.startsWith("node_modules/")||!npmPin.test(name+"@"+entry?.version)||entry.link||entry.inBundle)throw Error("unsupported npm lock entry");
  if(typeof entry.integrity!=="string"||!/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(entry.integrity))throw Error("missing registry integrity");
  const url=new URL(entry.resolved);
  if(url.origin!=="https://registry.npmjs.org"||url.username||url.password||url.search||url.hash||!url.pathname.endsWith(".tgz"))throw Error("unexpected package registry");
  result.push({ecosystem:"npm",name,version:entry.version,sources:["registry resolution of "+root.name+"@"+root.version]});
 }
 if(!result.length||result.length>200)throw Error("invalid graph size");
 return result;
}
export async function resolveRegistryGraph(inventory,{resolver=resolveOneNpm}={}){
 if(inventory.issues.length)return inventory;
 const merged=new Map();
 const add=entry=>{
  const key=entry.ecosystem+":"+entry.name+"@"+entry.version;
  const previous=merged.get(key);
  merged.set(key,{...entry,sources:[...new Set([...(previous?.sources||[]),...entry.sources])].sort()});
 };
 for(const row of inventory.packages)add(row);
 const issues=[];
 for(const root of inventory.packages.filter(p=>p.ecosystem==="npm")){
  try{for(const item of inventoryFromNpmLock(await resolver(root),root))add(item);}
  catch{issues.push({path:root.name+"@"+root.version,reason:"registry graph could not be verified"});}
 }
 const packages=[...merged.values()].sort((a,b)=>(a.ecosystem+":"+a.name+"@"+a.version).localeCompare(b.ecosystem+":"+b.name+"@"+b.version));
 if(packages.length>200)issues.push({path:"registry graph",reason:"advisory batch limit exceeded"});
 return {packages,issues};
}
export async function resolveOneNpm(root,{offline=false}={}){
 if(root!==null&&!npmPin.test(root.name+"@"+root.version))throw Error("invalid registry root");
 if(root===null&&!offline)throw Error("empty fixture must be offline");
 const directory=await mkdtemp(resolve(tmpdir(),"veyrost-registry-audit-"));
 try{
  await mkdir(resolve(directory,"home"));await mkdir(resolve(directory,"cache"));
  await writeFile(resolve(directory,"package.json"),JSON.stringify({name:"veyrost-audit-fixture",version:"1.0.0",private:true,dependencies:root===null?{}:{[root.name]:root.version}}));
  const userConfig=resolve(directory,"user.npmrc"),globalConfig=resolve(directory,"global.npmrc");
  await writeFile(userConfig,"");await writeFile(globalConfig,"");
  execFileSync("npm",["install","--package-lock-only","--ignore-scripts","--no-audit","--no-fund","--registry=https://registry.npmjs.org","--lockfile-version=3","--fetch-retries=0","--fetch-timeout=20000",...(offline?["--offline"]:[])],{
   cwd:directory,timeout:45000,maxBuffer:1024*1024,stdio:"pipe",
   env:{PATH:process.env.PATH||"/usr/bin:/bin",HOME:resolve(directory,"home"),CI:"true",npm_config_userconfig:userConfig,npm_config_globalconfig:globalConfig,npm_config_cache:resolve(directory,"cache")}
  });
  const raw=await readFile(resolve(directory,"package-lock.json"),"utf8");
  if(Buffer.byteLength(raw)>2*1024*1024)throw Error("registry lock too large");
  return JSON.parse(raw);
 }finally{await rm(directory,{recursive:true,force:true});}
}
export async function run(root=process.cwd(),{resolveNpm=false}={}){
  const direct=await readInventory(root);
  const inventory=resolveNpm?await resolveRegistryGraph(direct):direct;
  const result=await checkAdvisories(inventory);
  return {scope:resolveNpm?"exact direct versions plus current isolated npm registry resolutions and hash-locked Python dependencies":"exact direct versions and hash-locked Python dependencies",limitations:"Registry resolution is not evidence of the exact CDN bundle or historical deployed graph. Vendored binaries, other providers, operating system and GitHub Action runtime dependencies remain excluded.",inventory,...result};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    if(process.argv.slice(2).some(x=>x!=="--resolve-npm"))throw Error("Unknown argument");
    const result=await run(process.cwd(),{resolveNpm:process.argv.includes("--resolve-npm")});console.log(JSON.stringify(result,null,2));
    if(result.status!=="NO_MATCHING_ADVISORIES")process.exitCode=result.status==="ADVISORIES_FOUND"?1:2;
  }catch{console.error("Dependency advisory inventory could not be verified");process.exitCode=2;}
}
