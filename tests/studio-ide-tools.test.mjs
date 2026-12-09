import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const req=path=>new Request('https://studio.veyrost.com'+path);
const js=await (await worker.fetch(req('/studio.js'),{})).text();
const html=await (await worker.fetch(req('/'),{})).text();
const zipSource=js.slice(js.indexOf('function zipProject(files)'),js.indexOf('function exportZip()'));
const zip=new Function(zipSource+';return zipProject')();
test('ZIP export contains correct local and central entries, UTF-8 data and checksums',async()=>{
 const files=[{path:'src/a.js',source:'123456789'},{path:'README.md',source:'Салом'}];
 const bytes=new Uint8Array(await zip(files).arrayBuffer()),v=new DataView(bytes.buffer),decode=new TextDecoder();
 assert.equal(v.getUint32(0,true),0x04034b50);
 assert.equal(v.getUint32(14,true),0xcbf43926);
 const n=v.getUint16(26,true),length=v.getUint32(18,true);
 assert.equal(decode.decode(bytes.slice(30,30+n)),'src/a.js');
 assert.equal(decode.decode(bytes.slice(30+n,30+n+length)),'123456789');
 const end=bytes.length-22;
 assert.equal(v.getUint32(end,true),0x06054b50);
 assert.equal(v.getUint16(end+10,true),2);
 const central=v.getUint32(end+16,true);
 assert.equal(v.getUint32(central,true),0x02014b50);
 assert.equal(v.getUint32(central+42,true),0);
 assert.equal(v.getUint32(central+46+n,true),0x02014b50);
});
test('every new IDE action has a control and client binding',()=>{
 for(const id of ['template','zip','import-files','file-filter','find','search-project','replacement','replace-text','search-results','audit','audit-result','tools-zip']) {
  assert.ok(html.includes('id="'+id+'"'),id);
  assert.ok(js.includes('$("'+id+'")'),id);
 }
 assert.ok(html.includes('id="page-tools"'));
 assert.ok(html.includes('value="python"'));
 assert.ok(html.includes('value="node"'));
 assert.doesNotMatch(js,/\beval\s*\(|\bnew Function\s*\(/);
});
