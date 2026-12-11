import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildPortalRelease, PRIMARY_ORIGIN } from "./portal-release.mjs";

// A bounded, credential-free sample. No mutations, account actions, or arbitrary hosts.
// Matching samples are evidence of those public bytes, not proof of the entire deployment.
export const sentinelFiles = Object.freeze([
  ["/", "index.html"], ["/services", "services.html"],
  ["/help", "help.html"], ["/help-tg", "help-tg.html"],
  ["/brief-tg", "brief-tg.html"], ["/privacy", "privacy.html"],
  ["/terms", "terms.html"], ["/projects/skillguard", "project-skillguard.html"],
  ["/robots.txt", "robots.txt"], ["/sitemap.xml", "sitemap.xml"],
  ["/assets/platform-ui.mjs", "assets/platform-ui.mjs"],
  ["/assets/help-center.mjs", "assets/help-center.mjs"]
].map(pair=>Object.freeze(pair)));
const MAX_BYTES = 2 * 1024 * 1024;
function acceptedMediaType(file, header) {
  const type=(header??"").split(";",1)[0].trim().toLowerCase();
  if(file.endsWith(".html"))return type==="text/html";
  if(file.endsWith(".mjs"))return type==="text/javascript"||type==="application/javascript";
  if(file.endsWith(".xml"))return type==="application/xml"||type==="text/xml";
  if(file.endsWith(".txt"))return type==="text/plain";
  return false;
}
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
function discard(body){
  try{void body?.cancel().catch(()=>{});}catch{/* cleanup is best effort */}
}
async function boundedBody(response,signal,expires){
  if(!response.body)throw Error("missing response body");
  const reader=response.body.getReader();
  let length=0,done=false;const chunks=[];
  const active=()=>!signal.aborted&&performance.now()<expires;
  const cancel=()=>{try{void reader.cancel().catch(()=>{});}catch{/* best effort */}};
  signal.addEventListener("abort",cancel,{once:true});
  try{
    for(;;){
      if(!active())throw Error("sample deadline");
      const result=await reader.read();
      if(!active())throw Error("sample deadline");
      if(result.done){done=true;break;}
      const value=result.value;
      if(!(value instanceof Uint8Array))throw Error("invalid sample bytes");
      length+=value.byteLength;
      if(length>MAX_BYTES)throw Error("response exceeds byte limit");
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks,length);
  }finally{
    signal.removeEventListener("abort",cancel);
    if(!done)cancel();
    try{reader.releaseLock();}catch{/* cancellation may already release the reader */}
  }
}
async function inspectSample(path,file,expectedSha256,fetcher,timeoutMs){
  const item={path,expectedSha256,state:"UNVERIFIED"};
  const controller=new AbortController(),expires=performance.now()+timeoutMs;
  let timer;
  const active=()=>!controller.signal.aborted&&performance.now()<expires;
  const expired=new Promise((_,reject)=>{
    timer=setTimeout(()=>{controller.abort();reject(Error("sample deadline"));},timeoutMs);
  });
  const work=(async()=>{
    const response=await fetcher(PRIMARY_ORIGIN+path,{
      redirect:"manual",credentials:"omit",cache:"no-store",
      headers:{accept:"*/*"},signal:controller.signal
    });
    if(!active()){discard(response.body);throw Error("sample deadline");}
    const result={...item,httpStatus:response.status};
    const mismatch=state=>{discard(response.body);return {...result,state};};
    if(response.status!==200)return mismatch("HTTP_MISMATCH");
    if(response.redirected||(response.url&&response.url!==PRIMARY_ORIGIN+path))return mismatch("ORIGIN_OR_ROUTE_MISMATCH");
    if(/(?:^|[\s,:])(?:noindex|none)(?:$|[\s,])/i.test(response.headers.get("x-robots-tag")||""))return mismatch("INDEXABILITY_MISMATCH");
    if(!acceptedMediaType(file,response.headers.get("content-type")))return mismatch("MEDIA_TYPE_MISMATCH");
    if(response.headers.get("x-content-type-options")?.trim().toLowerCase()!=="nosniff")return mismatch("SECURITY_HEADER_MISMATCH");
    const bytes=await boundedBody(response,controller.signal,expires);
    const actualSha256=sha256(bytes);
    if(!active())throw Error("sample deadline");
    return {...result,actualSha256,state:actualSha256===expectedSha256?"MATCH":"CONTENT_MISMATCH"};
  })();
  try{return await Promise.race([work,expired]);}
  catch{return item;}
  finally{clearTimeout(timer);controller.abort();}
}
export async function verifyPublicSamples({artifactDir,fetcher=fetch,timeoutMs=12000}) {
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>12000)throw Error("Invalid sample deadline");
  const results=[];
  for(const [path,file] of sentinelFiles){
    const expected=await readFile(join(artifactDir,file));
    results.push(await inspectSample(path,file,sha256(expected),fetcher,timeoutMs));
  }
  return {scope:"public-sample-only",checked:results.length,matched:results.filter(x=>x.state==="MATCH").length,results,
    status:results.every(x=>x.state==="MATCH")?"SAMPLES_MATCH":"NOT_VERIFIED"};
}
export async function productionEvidence(commit){
  if(!/^[a-f0-9]{40}$/.test(commit))throw Error("Use an exact commit SHA");
  const temporary=await mkdtemp(join(tmpdir(),"veyrost-evidence-"));
  try{
    const destination=join(temporary,"artifact");
    const build=await buildPortalRelease({root:process.cwd(),destination,commit});
    const evidence=await verifyPublicSamples({artifactDir:destination});
    return {generatedAt:new Date().toISOString(),commit,artifactSha256:build.artifactSha256,...evidence,
      limitations:"Public sample only. Does not establish Worker version, Studio version, authenticated behavior, all artifact files, deployment authority or rollback readiness."};
  }finally{await rm(temporary,{recursive:true,force:true});}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const report=await productionEvidence(process.argv[2]??"");
  console.log(JSON.stringify(report,null,2));
  if(report.status!=="SAMPLES_MATCH")process.exitCode=1;
}
