import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await (await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const source=js.slice(js.indexOf('async function readStudioZip('),js.indexOf('function importPath('));
const {readStudioZip,inflateStudioZip,zipPathsConflict}=new Function(source+';return {readStudioZip,inflateStudioZip,zipPathsConflict}')();
const zipSource=js.slice(js.indexOf('function zipProject(files)'),js.indexOf('function exportZip()'));
const zip=new Function(zipSource+';return zipProject')();
const limits={archive:100000,total:10000,file:1000,files:10};
const make=async(files=[{path:'src/a.txt',source:'Салом'}])=>new Uint8Array(await zip(files).arrayBuffer());
const read=async(files)=>readStudioZip(await make(files),limits,inflateStudioZip);
test('round trip real Studio ZIP exporter, multiple files and Unicode',async()=>{const files=[{path:'src/a.txt',source:'Салом'},{path:'README.md',source:'hello'}];assert.deepEqual(await read(files),files);});
test('reject traversal, absolute, reserved, duplicate and binary paths',async()=>{for(const path of ['../x','a/.git/config','.env','a/.ENV.local','/absolute','a\\b'])await assert.rejects(read([{path,source:'x'}]));await assert.rejects(read([{path:'x',source:'a\0b'}]));await assert.rejects(read([{path:'a',source:''},{path:'A',source:''}]));await assert.rejects(read([{path:'a',source:''},{path:'a/b',source:''}]));});
test('reject CRC corruption, truncated archives and size limits',async()=>{const bad=await make();bad[39]^=1;await assert.rejects(readStudioZip(bad,limits,inflateStudioZip));await assert.rejects(readStudioZip((await make()).slice(0,-1),limits,inflateStudioZip));await assert.rejects(readStudioZip(await make(),{...limits,file:2},inflateStudioZip));});
test('reject encryption, unsupported methods and symlinks',async()=>{for(const mutate of [v=>v.setUint16(6,1,true),v=>v.setUint16(8,99,true),v=>v.setUint32(v.getUint32(v.byteLength-6,true)+38,0xa0000000,true)]){const a=await make();mutate(new DataView(a.buffer));await assert.rejects(readStudioZip(a,limits,inflateStudioZip));}});
test('detect existing case-insensitive and ancestor conflicts',()=>{assert.equal(zipPathsConflict([{path:'src/a'}],[{path:'SRC/A'}]),true);assert.equal(zipPathsConflict([{path:'src'}],[{path:'src/a'}]),true);assert.equal(zipPathsConflict([{path:'src/a'}],[{path:'src'}]),true);assert.equal(zipPathsConflict([{path:'src/a'}],[{path:'src/b'}]),false);});
test('UI import has three inputs, two modes and guarded commit',async()=>{const html=await (await worker.fetch(new Request('https://studio.veyrost.com/'),{})).text();for(const id of ['import-zip','import-folder','import-files','import-mode','import-cancel','import-progress'])assert.ok(html.includes('id="'+id+'"'));assert.ok(js.includes('credentialFindings(added).length'));assert.ok(js.includes('epoch!==authEpoch||version!==editVersion'));assert.ok(js.includes('generation!==importGeneration'));assert.ok(js.includes('if(mode==="new"){replaceWorkspace(plan.workspace)}'));});

test('DEFLATE entry validates CRC and uncompressed length',async()=>{
 const {deflateRawSync,inflateRawSync}=await import('node:zlib');
 const raw=await make([{path:'a.txt',source:'hello hello hello hello'}]);
 const v=new DataView(raw.buffer),oldCentral=v.getUint32(raw.length-6,true),dataStart=30+v.getUint16(26,true),compressed=deflateRawSync(raw.subarray(dataStart,oldCentral));
 const newCentral=dataStart+compressed.length,packed=new Uint8Array(newCentral+raw.length-oldCentral);
 packed.set(raw.subarray(0,dataStart));packed.set(compressed,dataStart);packed.set(raw.subarray(oldCentral),newCentral);
 const w=new DataView(packed.buffer);w.setUint16(8,8,true);w.setUint32(18,compressed.length,true);w.setUint16(newCentral+10,8,true);w.setUint32(newCentral+20,compressed.length,true);w.setUint32(packed.length-6,newCentral,true);
 const inflate=async(data,expected)=>new Uint8Array(inflateRawSync(data,{maxOutputLength:expected}));
 assert.deepEqual(await readStudioZip(packed,limits,inflate),[{path:'a.txt',source:'hello hello hello hello'}]);
 await assert.rejects(readStudioZip(packed,limits,async()=>new Uint8Array(1)));
 const corrupt=packed.slice();corrupt[dataStart]^=255;await assert.rejects(readStudioZip(corrupt,limits,inflate));
});

const planningSource=js.slice(js.indexOf('function importPath('),js.indexOf('let archiveBusy=false'));
const {planProjectImport,selectedImportPaths,readProjectFiles}=new Function('validPath','localFileFits','credentialFindings','zipPathsConflict','validate','LOCAL_FILES','LOCAL_FILE_BYTES','LOCAL_PROJECT_BYTES',planningSource+';return {planProjectImport,selectedImportPaths,readProjectFiles}')(
 p=>typeof p==='string'&&/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(p)&&!p.split('/').some(x=>x==='.'||x==='..'),
 s=>typeof s==='string'&&s.length<=1000, files=>files.some(f=>f.source==='secret')?['secret']:[],zipPathsConflict,w=>w.files.length<=10?w:null,10,1000,10000);
const current={name:'Existing',active:'index.html',files:[{path:'index.html',source:'old'}]};
test('append does not overwrite and new project mode is detached and named',()=>{const files=[{path:'index.html',source:'new'}];assert.equal(planProjectImport(current,files,'append','x').error,'zipConflict');assert.deepEqual(planProjectImport(current,files,'new','site.zip').workspace,{name:'site',files,active:'index.html'});assert.equal(current.files[0].source,'old');});
test('append keeps old files, validates credentials and invalid modes',()=>{const files=[{path:'src/a.js',source:'ok'}];assert.equal(planProjectImport(current,files,'append','ignored').workspace.files.length,2);assert.equal(planProjectImport(current,[{path:'a',source:'secret'}],'new','x').error,'zipInvalid');assert.equal(planProjectImport(current,files,'unknown','x').error,'zipInvalid');});
test('folder strips a common root but preserves nested paths',()=>{assert.deepEqual(selectedImportPaths([{webkitRelativePath:'my/src/a.js'},{webkitRelativePath:'my/README.md'}],true),{name:'my',paths:['src/a.js','README.md']});assert.throws(()=>selectedImportPaths([{webkitRelativePath:'my/a'},{webkitRelativePath:'other/b'}],true));});
test('file reads are UTF-8, bounded and cancellable between reads',async()=>{const bytes=new TextEncoder().encode('Салом');const file={name:'hello.txt',size:bytes.length,arrayBuffer:async()=>bytes.buffer};const result=await readProjectFiles([file],false,()=>{},()=>{});assert.deepEqual(result.added,[{path:'hello.txt',source:'Салом'}]);await assert.rejects(readProjectFiles([file],false,()=>{throw Error('cancelled')},()=>{}));await assert.rejects(readProjectFiles([{...file,name:'.env'}],false,()=>{},()=>{}));});

test('empty environment templates are portable; nonempty credential values are rejected',()=>{assert.equal(planProjectImport(current,[{path:'.env.example',source:'# Names only\nDATABASE_URL=\n'}],'new','x').workspace.files.length,1);assert.equal(planProjectImport(current,[{path:'.env.example',source:'DATABASE_URL=nonempty'}],'new','x').error,'zipInvalid');});
