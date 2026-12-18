import test from 'node:test';
import assert from 'node:assert/strict';
import {createContext,runInContext} from 'node:vm';
import {crc32} from 'node:zlib';
import worker from '../studio/ide-worker.mjs';

const js=await (await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
function slice(from,to) {
 const a=js.indexOf(from),b=js.indexOf(to,a+1);assert.ok(a>=0&&b>a,from);return js.slice(a,b);
}
function line(start){const result=js.split('\n').find(x=>x.startsWith(start));assert.ok(result,start);return result}
const source=[
 slice('const extraCredentialPattern','const RESOURCE_PATH'),
 ...['const LOCAL_FILES','const byteSize=','const localFileFits=','const fileByteCache=','function serializedFileSize(','const localProjectFits=','const validPath=','function validate(w)','function zipPathsConflict(','function importPath(','function deviceSnapshotWorkspace(','function zipProject('].map(line),
 slice('function deviceSourceFilename(','function versionLabel('),
].join('\n');
const here={id:'source-id',revision:2};
const makeWork=(name,files)=>({name,active:files[0]?.path??null,files});
const old=makeWork('../Салом 🌎', [{path:'src/greeting.txt',source:'\uFEFFСалом 🌎!\r\nΚαλημέρα\r\n'},{path:'empty.txt',source:''}]);
const saved=makeWork('Нав', [{path:'src/greeting.txt',source:'Newer source\n'}]);
const dirty=makeWork('Other open editor',[{path:'unsaved.txt',source:'Not a saved version'}]);
function fixture(){
 const downloads=[],messages=[];let fetches=0;
 const record={id:here.id,revision:2,workspace:structuredClone(saved),snapshots:[{revision:1,workspace:structuredClone(old)}],notes:'must never export'};
 const c=createContext({
  TextEncoder,Blob,atob,page:'projects',user:null,busy:false,deviceBusy:false,authBusy:false,
  authEpoch:7,deviceGeneration:2,editVersion:11,deviceListRequest:3,deviceVersionsContext:null,
  state:structuredClone(dirty),deviceDirty:true,deviceId:'different-open-project',
  deviceRecord:async id=>{fetches++;assert.equal(id,here.id);return record},
  status:()=>{},$:()=>({open:true}),tr:s=>s,deviceMessage:s=>messages.push(s),
  closeDeviceVersions:()=>{c.deviceVersionsContext=null},renderDevice:async()=>{},
  download:(blob,name,type)=>downloads.push({blob,name,type}),
 });
 runInContext(source,c);
 return {c,record,downloads,messages,fetches:()=>fetches};
}
// Independently read the ZIP central directory and verify the CRC and each local header.
// No Studio importer or private backup serializer is used to interpret the resulting file.
async function zipFiles(blob){
 const bytes=Buffer.from(await blob.arrayBuffer()),end=bytes.length-22;
 assert.equal(bytes.readUInt32LE(end),0x06054b50);
 const count=bytes.readUInt16LE(end+10),start=bytes.readUInt32LE(end+16),files=new Map();
 let p=start;
 for(let i=0;i<count;i++){
  assert.equal(bytes.readUInt32LE(p),0x02014b50);
  assert.equal(bytes.readUInt16LE(p+8),0x800);assert.equal(bytes.readUInt16LE(p+10),0);
  const expectedCrc=bytes.readUInt32LE(p+16),size=bytes.readUInt32LE(p+24),n=bytes.readUInt16LE(p+28),offset=bytes.readUInt32LE(p+42);
  const name=bytes.toString('utf8',p+46,p+46+n);
  assert.equal(bytes.readUInt32LE(offset),0x04034b50);assert.equal(bytes.readUInt16LE(offset+26),n);
  assert.equal(bytes.toString('utf8',offset+30,offset+30+n),name);
  const data=bytes.subarray(offset+30+n,offset+30+n+size);
  assert.equal(crc32(data),expectedCrc);assert.equal(files.has(name),false);files.set(name,data);
  p+=46+n+bytes.readUInt16LE(p+30)+bytes.readUInt16LE(p+32);
 }
 assert.equal(p,end);assert.equal(p-start,bytes.readUInt32LE(end+12));return files;
}
test('library downloads only the selected saved text, never the dirty editor or retained history',async()=>{
 const f=fixture();await f.c.exportDeviceSource(here,2,null,3);
 assert.equal(f.fetches(),1);assert.equal(f.downloads.length,1);const [{name,type,blob}]=f.downloads;
 assert.equal(name,'studio-Нав-v2.zip');assert.equal(type,'application/zip');
 assert.deepEqual(await zipFiles(blob),new Map(saved.files.map(x=>[x.path,Buffer.from(x.source)])));
 assert.deepEqual(f.c.state,dirty);assert.equal(f.c.deviceDirty,true);assert.equal(f.c.deviceId,'different-open-project');
 assert.equal(f.c.deviceBusy,false);
});
test('an older selected version keeps exactly its nested paths, BOM, emoji, line endings and empty files',async()=>{
 const f=fixture(),ctx={...here};f.c.deviceVersionsContext=ctx;
 await f.c.exportDeviceSource(here,1,ctx);assert.equal(f.downloads.length,1);
 const [{name,blob}]=f.downloads;assert.equal(name,'studio-Салом-v1.zip');
 assert.deepEqual(await zipFiles(blob),new Map(old.files.map(x=>[x.path,Buffer.from(x.source)])));
 assert.deepEqual(f.c.state,dirty);assert.deepEqual(f.record.workspace,saved);assert.equal(f.c.deviceVersionsContext,ctx);
});
test('account and UI guards prevent stale or out-of-scope requests from reading device records',async()=>{
 for(const modify of [c=>{c.user={id:'a'}},c=>{c.page='editor'},c=>{c.deviceListRequest++},c=>{c.busy=true},c=>{c.deviceBusy=true},c=>{c.authBusy=true},c=>{c.deviceVersionsContext={...here}}]){
  const f=fixture();modify(f.c);await f.c.exportDeviceSource(here,2,null,3);assert.equal(f.fetches(),0);assert.equal(f.downloads.length,0);
 }
 const f=fixture();await f.c.exportDeviceSource(here,1,null,3);await f.c.exportDeviceSource(here,-1,null,3);assert.equal(f.fetches(),0);
});
test('late IndexedDB reads cannot download after a revision, account, navigation, editor, dialog or list change',async()=>{
 for(const modify of [c=>{c.deviceListRequest++},c=>{c.authEpoch++},c=>{c.user={id:'b'}},c=>{c.authBusy=true},c=>{c.editVersion++},c=>{c.page='editor'},c=>{c.deviceGeneration++}]){
  const f=fixture();let release;f.c.deviceRecord=()=>new Promise(resolve=>{release=resolve});
  const pending=f.c.exportDeviceSource(here,2,null,3);modify(f.c);release(f.record);await pending;assert.equal(f.downloads.length,0);assert.equal(f.c.deviceBusy,false);
 }
 const f=fixture(),ctx={...here};f.c.deviceVersionsContext=ctx;
 let release;f.c.deviceRecord=()=>new Promise(resolve=>{release=resolve});
 const pending=f.c.exportDeviceSource(here,1,ctx);f.c.deviceVersionsContext={...ctx};release(f.record);await pending;
 assert.equal(f.downloads.length,0);
 f.c.deviceVersionsContext=null;f.c.deviceRecord=async()=>({...f.record,revision:3});await f.c.exportDeviceSource(here,2,null,3);
 assert.deepEqual(f.messages,['deviceConflict']);assert.equal(f.downloads.length,0);
});
test('invalid, missing, binary-like, non-UTF-8, empty or disallowed snapshots fail without a partial ZIP',async()=>{
 for(const files of [null,[],[{path:'good.txt',source:'good'},{path:'.env',source:'TEST='}],[{path:'bad.txt',source:'abc\0xyz'}],[{path:'bad.txt',source:'\uD800'}],[{path:'a',source:'one'},{path:'A',source:'two'}]]){
  const f=fixture(),ctx={...here};f.c.deviceVersionsContext=ctx;
  f.record.snapshots=files?[{revision:1,workspace:makeWork('test',files)}]:[];
  await f.c.exportDeviceSource(here,1,ctx);
  assert.equal(f.downloads.length,0);assert.deepEqual(f.messages,['deviceSourceFailed']);assert.equal(f.c.deviceBusy,false);
 }
});
test('download names keep multilingual project names and avoid paths or bare reserved device names',()=>{
 const {c}=fixture();assert.equal(c.deviceSourceFilename('  ...  ',1),'studio-project-v1.zip');
 assert.equal(c.deviceSourceFilename('Cafe\u0301 / 東京',4),'studio-Café-東京-v4.zip');
 assert.equal(c.deviceSourceFilename('CON',8),'studio-CON-v8.zip');
});
