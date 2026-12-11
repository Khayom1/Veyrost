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
async function boundedBody(response) {
  if (!response.body) throw Error("missing response body");
  const reader = response.body.getReader();
  let length=0;const chunks=[];
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>MAX_BYTES)throw Error("response exceeds byte limit");
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  } finally { await reader.cancel().catch(()=>{});reader.releaseLock(); }
}
export async function verifyPublicSamples({artifactDir,fetcher=fetch}) {
  const results=[];
  for (const [path,file] of sentinelFiles) {
    const expected=await readFile(join(artifactDir,file));
    const item={path,expectedSha256:sha256(expected),state:"UNVERIFIED"};
    try {
      const response=await fetcher(PRIMARY_ORIGIN+path,{
        redirect:"manual",credentials:"omit",cache:"no-store",
        headers:{accept:"*/*"},signal:AbortSignal.timeout(12000)
      });
      item.httpStatus=response.status;
      if(response.status!==200) {
        item.state="HTTP_MISMATCH";
        await response.body?.cancel();
      } else if(response.redirected || (response.url && response.url!==PRIMARY_ORIGIN+path)) {
        item.state="ORIGIN_OR_ROUTE_MISMATCH";
        await response.body?.cancel();
      } else if(response.headers.get("x-robots-tag")?.toLowerCase().includes("noindex")) {
        item.state="INDEXABILITY_MISMATCH";
        await response.body?.cancel();
      } else if(!acceptedMediaType(file,response.headers.get("content-type"))) {
        item.state="MEDIA_TYPE_MISMATCH";
        await response.body?.cancel();
      } else if(response.headers.get("x-content-type-options")?.trim().toLowerCase()!=="nosniff") {
        item.state="SECURITY_HEADER_MISMATCH";
        await response.body?.cancel();
      } else {
        const bytes=await boundedBody(response);
        item.actualSha256=sha256(bytes);
        item.state=item.actualSha256===item.expectedSha256?"MATCH":"CONTENT_MISMATCH";
      }
    } catch {
      // Do not echo provider errors, response content or possible sensitive request metadata.
      item.state="UNVERIFIED";
    }
    results.push(item);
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
