import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const z=js.slice(js.indexOf('function zipProject('),js.indexOf('function exportZip('));
const check=w=>structuredClone(w);
const M=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+z+';return {nativeInit,nativeApply,nativeReleaseArtifact,nativeReleaseManifest,nativeReleaseMatches,nativeSha256,zipProject}')(check,()=>[],s=>Buffer.byteLength(s));
const encode=s=>new TextEncoder().encode(s);
const w=(source)=>({name:'Local repository',active:'a.txt',files:[{path:'a.txt',source},{path:'dir/empty.txt',source:''}]});
function fixture(){
 const original=w('Салом 🌱\n');let r=M.nativeInit(original,1000,'Initial');
 r=M.nativeApply(r,{kind:'createTag',name:'v1.0',commit:1,expectedHead:1},original,2000).repo;
 r=M.nativeApply(r,{kind:'commit',message:'Later'},w('unreleased'),3000).repo;
 return {r,original};
}
test('manifest contains deterministic SHA-256 of the exact existing tagged archive and UTF-8 files',async()=>{
 const {r,original}=fixture(),before=JSON.stringify(r);
 const run=()=>M.nativeReleaseManifest(r,'v1.0',check,M.zipProject,M.nativeSha256,encode);
 const m=await run(),expected=M.zipProject(original.files);
 const hash=x=>createHash('sha256').update(x).digest('hex');
 assert.equal(m.format,'veyrost-local-release-v1');assert.equal(m.commit,1);assert.equal(m.tag,'v1.0');assert.equal(m.tagCreatedAtMs,2000);
 assert.deepEqual(m.archive,{name:'v1.0.zip',bytes:expected.size,sha256:hash(Buffer.from(await expected.arrayBuffer()))});
 assert.deepEqual(m.files,original.files.map(f=>({path:f.path,bytes:Buffer.byteLength(f.source),sha256:hash(f.source)})));
 assert.deepEqual(await run(),m);assert.equal(JSON.stringify(r),before);
 assert.equal(JSON.stringify(m).includes('unreleased'),false);assert.equal(JSON.stringify(m).includes('Салом'),false);
});
test('verification compares exact pinned ZIP bytes without parsing or executing archive content',async()=>{
 const {r,original}=fixture(),archive=M.zipProject(original.files);
 assert.equal(await M.nativeReleaseMatches(r,'v1.0',archive,check,M.zipProject,M.nativeSha256),true);
 const altered=new Uint8Array(await archive.arrayBuffer());altered[0]^=1;
 assert.equal(await M.nativeReleaseMatches(r,'v1.0',new Blob([altered]),check,M.zipProject,M.nativeSha256),false);
 assert.equal(await M.nativeReleaseMatches(r,'v1.0',M.zipProject(w('unreleased').files),check,M.zipProject,M.nativeSha256),false);
});
test('missing tag, invalid snapshot and oversized untrusted ZIP fail closed before reading',async()=>{
 const {r}=fixture();
 await assert.rejects(()=>M.nativeReleaseManifest(r,'missing',check,M.zipProject,M.nativeSha256,encode),/nativeInvalid/);
 await assert.rejects(()=>M.nativeReleaseManifest(r,'v1.0',()=>null,M.zipProject,M.nativeSha256,encode),/nativeInvalid/);
 let read=false;const oversize={size:21*1024*1024,arrayBuffer:()=>{read=true;throw Error('must not read')}};
 await assert.rejects(()=>M.nativeReleaseMatches(r,'v1.0',oversize,check,M.zipProject,M.nativeSha256),/nativeInvalid/);assert.equal(read,false);
});
test('malformed UTF-16 is rejected rather than silently replaced by encoder',async()=>{
 const original=w('\ud800');let r=M.nativeInit(original,1000,'Initial');r=M.nativeApply(r,{kind:'createTag',name:'v1',commit:1,expectedHead:1},original,2000).repo;
 await assert.rejects(()=>M.nativeReleaseManifest(r,'v1',check,M.zipProject,M.nativeSha256,encode),/nativeInvalid/);
});
test('release verification is local with stale context and explicit export confirmation',()=>{
 const source=js.slice(js.indexOf('function clearNativeRelease('),js.indexOf('function exportNativeTag('));
 for(const term of ['authEpoch===context.epoch','deviceGeneration===context.generation','deviceRevision===context.revision','nativeReleaseRequest===context.request','confirm(tr("nativeReleaseConfirm"))','nativeReleaseMatches('])assert.ok(source.includes(term),term);
 assert.equal(source.includes('fetch('),false);
});
