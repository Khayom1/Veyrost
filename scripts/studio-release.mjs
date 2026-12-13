// Build an isolated, allowlisted Studio Worker artifact from an exact Git commit.
// Never deploy, read environment secrets, or package dormant candidate SQL/runtime modules.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir,realpath,writeFile,lstat,open,mkdtemp,rm} from 'node:fs/promises';
import {existsSync,constants} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const modules=Object.freeze(['ide-worker.mjs','accessibility-css.mjs','public-github.mjs','marketplace-webhook.mjs','credential-preflight.mjs','supabase-integration.mjs','integration-http.mjs']);
const limit=2*1024*1024;
const sha256=b=>createHash('sha256').update(b).digest('hex');
const sha=/^[0-9a-f]{40}$/;
export const studioReleaseModules=()=>[...modules];

async function committedRelease(src,commit){
 if(typeof commit!=='string'||!sha.test(commit))throw Error('Exact Git commit SHA required');
 const git=(...args)=>execFileSync('git',args,{cwd:src,maxBuffer:limit,env:{...process.env,GIT_NO_REPLACE_OBJECTS:'1'}});
 git('cat-file','-e',commit+'^{commit}');
 const files=[];let total=0;
 for(const name of modules){
  const path='studio/'+name;
  const entry=git('ls-tree',commit,'--',path).toString('utf8');
  if(!/^100644 blob [0-9a-f]{40}\t/.test(entry))throw Error('Missing or non-regular release module: '+name);
  const bytes=git('cat-file','blob',commit+':'+path);total+=bytes.length;
  if(total>limit)throw Error('Studio release exceeds byte budget');
  files.push({name,bytes,sha256:sha256(bytes)});
 }
 const manifest={format:1,commit,entrypoint:'ide-worker.mjs',modules:files.map(f=>({name:f.name,bytes:f.bytes.length,sha256:f.sha256})),totalBytes:total};
 manifest.artifactSha256=sha256(JSON.stringify(manifest));
 return {files,manifest};
}

export async function buildStudioRelease({root,destination,commit}){
 const src=await realpath(root),out=resolve(destination),parent=await realpath(dirname(out));
 const rel=relative(src,out);
 if(resolve(parent,basename(out))!==out||!rel||(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep))||existsSync(out))throw Error('Use a new real output directory outside the repository');
 const {files,manifest}=await committedRelease(src,commit);
 await mkdir(out);
 for(const f of files)await writeFile(join(out,f.name),f.bytes,{flag:'wx'});
 await writeFile(join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 return manifest;
}

// Read only bounded, regular single-link files; never follow a substituted link.
async function readRegular(path,max){
 const before=await lstat(path);
 if(!before.isFile()||before.nlink!==1)throw Error('not a regular single-link artifact file');
 if(before.size>max)throw Error('artifact file exceeds size limit');
 const fd=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{
  const stat=await fd.stat();
  if(!stat.isFile()||stat.nlink!==1||stat.dev!==before.dev||stat.ino!==before.ino)throw Error('not a regular single-link artifact file');
  if(stat.size>max)throw Error('artifact file exceeds size limit');
  const bytes=Buffer.alloc(max+1);let length=0;
  while(length<bytes.length){const {bytesRead}=await fd.read(bytes,length,bytes.length-length,null);if(!bytesRead)break;length+=bytesRead;}
  if(length>max)throw Error('artifact file exceeds size limit');
  return bytes.subarray(0,length);
 }finally{await fd.close();}
}

export async function verifyStudioRelease(root,expectedCommit,sourceRoot){
 if(typeof sourceRoot!=='string'||!sourceRoot)throw Error('Trusted source repository required');
 const dir=await realpath(root),src=await realpath(sourceRoot);
 if(dir===src)throw Error('Trusted source repository must be separate from artifact');
 const {files,manifest}=await committedRelease(src,expectedCommit);
 const {artifactSha256}=manifest;
 assert.deepEqual((await readdir(dir)).sort(),[...modules,'manifest.json'].sort());
 const actualManifest=await readRegular(join(dir,'manifest.json'),16384);
 assert.ok(actualManifest.equals(Buffer.from(JSON.stringify(manifest,null,2)+'\n')),'Studio release manifest does not match committed source');
 for(const f of files){
  const data=await readRegular(join(dir,f.name),f.bytes.length);
  assert.ok(data.equals(f.bytes),'Studio release module does not match committed source: '+f.name);
 }
 // Smoke executes only trusted commit bytes in a fresh private directory, not
 // mutable artifact paths. This is a smoke test, not an arbitrary-code sandbox.
 const smokeDir=await mkdtemp(join(tmpdir(),'veyrost-studio-verify-'));
 try{
 for(const f of files){await writeFile(join(smokeDir,f.name),f.bytes,{flag:'wx',mode:0o600});execFileSync(process.execPath,['--check',join(smokeDir,f.name)],{stdio:'pipe'});}
 // Isolated executable smoke with no credentials and no external calls.
 const originalFetch=globalThis.fetch;let network=0,checks=0;
 globalThis.fetch=async()=>{network++;throw Error('Unexpected external call during release smoke')};
 try{
  const worker=(await import(pathToFileURL(join(smokeDir,manifest.entrypoint)).href)).default;
  const req=(path,method='GET')=>worker.fetch(new Request('https://studio.veyrost.com'+path,{method}),{});
  for(const path of ['/','/studio.css','/studio.js','/boot.js','/healthz','/studio-policy','/about','/sitemap.xml','/robots.txt']){
   const res=await req(path);assert.equal(res.status,200,path);assert.equal(res.headers.get('cache-control'),'no-store');assert.equal(res.headers.get('x-content-type-options'),'nosniff');assert.ok((await res.text()).length>0,path);checks++;
   const head=await req(path,'HEAD');assert.equal(head.status,200,path);assert.equal(await head.text(),'');checks++;
  }
  const script=await (await req('/studio.js')).text();new Function(script);
  const scanner=await readFile(join(smokeDir,'credential-preflight.mjs'),'utf8');assert.ok(script.startsWith(scanner.replace('export function','function').trim()+'\n'));checks++;
  const capabilities=await req('/api/capabilities');assert.deepEqual(await capabilities.json(),{cloud:true,git:false});checks++;
  for(const path of ['/api/cloud-repository','/api/vault','/mcp','/mcp/review','/oauth/token','/studio/cloud-repository-candidate.sql','/studio/vault-schema.sql','/studio/mcp-storage-candidate.sql']){
   const res=await req(path);assert.equal(res.status,404,path);assert.equal(res.headers.get('cache-control'),'no-store');assert.match(res.headers.get('x-robots-tag'),/noindex/);checks++;
  }
  assert.equal((await req('/api/git/commit','POST')).status,503);checks++;
  assert.equal((await req('/github/marketplace/webhook','POST')).status,503);checks++;
  assert.equal(network,0);
 }finally{globalThis.fetch=originalFetch}
 return {commit:expectedCommit,artifactSha256,modules:modules.length,checks,externalCalls:network,deployed:false};
 }finally{await rm(smokeDir,{recursive:true,force:true});}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const [destination,commit]=process.argv.slice(2);
 if(!destination||!commit)throw Error('Usage: node scripts/studio-release.mjs <new-output-directory> <exact-commit>');
 const manifest=await buildStudioRelease({root:process.cwd(),destination,commit});
 console.log(JSON.stringify({manifest,verification:await verifyStudioRelease(destination,commit,process.cwd())},null,2));
}
