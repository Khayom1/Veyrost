import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inspectGitPack,inspectGitBundle,packetLine,receiveCommand} from '../studio/native-git-pack.mjs';

const dir=mkdtempSync(join(tmpdir(),'veyrost-pack-framing-'));
const env={PATH:process.env.PATH,HOME:dir,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'file',GIT_AUTHOR_DATE:'2026-01-01T00:00:00Z',GIT_COMMITTER_DATE:'2026-01-01T00:00:00Z'};
const git=(...args)=>execFileSync('git',['-C',dir,...args],{env,stdio:['ignore','pipe','pipe'],timeout:5000,maxBuffer:1024*1024});
let bundle,pack,refs,command,frame;
try{
 git('init','--initial-branch=main','--object-format=sha1');
 git('config','user.name','Synthetic');git('config','user.email','fixture@example.invalid');
 writeFileSync(join(dir,'fixture.bin'),Buffer.from([0,1,127,128,255]));
 git('add','fixture.bin');git('commit','-m','synthetic main');
 git('switch','-c','topic');writeFileSync(join(dir,'fixture.txt'),'synthetic topic\n');
 git('add','fixture.txt');git('commit','-m','synthetic topic');git('switch','main');
 const main=git('rev-parse','main').toString().trim(),topic=git('rev-parse','topic').toString().trim();
 refs={'refs/heads/main':main,'refs/heads/topic':topic};
 git('bundle','create','--version=2','fixture.bundle','--all');git('bundle','verify','fixture.bundle');
 bundle=readFileSync(join(dir,'fixture.bundle'));pack=bundle.subarray(bundle.indexOf('\n\n')+2);
 command={old:main,next:topic,ref:'refs/heads/topic'};
 frame=packetLine(`${main} ${topic} refs/heads/topic\0report-status ofs-delta\n`);
}finally{rmSync(dir,{recursive:true,force:true});}
const flush=Buffer.from('0000');
const highBit=(source,index)=>{const result=Buffer.from(source);result[index]|=128;return result;};
const rehash=source=>{const result=Buffer.from(source);createHash('sha1').update(result.subarray(0,-20)).digest().copy(result,result.length-20);return result;};

test('native Git generated pack and full bundle pass unchanged',()=>{
 const result=inspectGitPack(pack);assert.ok(result.count>0);assert.deepEqual(inspectGitBundle(bundle,refs),result);
});
test('canonical command and real pack pass without rewriting bytes',()=>{
 assert.deepEqual(receiveCommand(Buffer.concat([frame,flush,pack])),command);
});
test('canonical command without pack remains valid for existing objects',()=>{
 assert.deepEqual(receiveCommand(Buffer.concat([frame,flush])),command);
});
test('corrupted pack checksum remains rejected',()=>{
 const corrupted=Buffer.from(pack);corrupted[corrupted.length-1]^=1;
 assert.throws(()=>inspectGitPack(corrupted));
});
for(let index=0;index<4;index++){
 test(`reject non-ASCII pack signature byte ${index+1}`,()=>{
  assert.throws(()=>inspectGitPack(rehash(highBit(pack,index))));
 });
 test(`reject non-ASCII command length byte ${index+1}`,()=>{
  assert.throws(()=>receiveCommand(Buffer.concat([highBit(frame,index),flush,pack])));
 });
 test(`reject non-ASCII flush byte ${index+1}`,()=>{
  assert.throws(()=>receiveCommand(Buffer.concat([frame,highBit(flush,index),pack])));
 });
}
test('reject malformed signature inside a bundle',()=>{
 const end=bundle.indexOf('\n\n')+2;
 assert.throws(()=>inspectGitBundle(Buffer.concat([bundle.subarray(0,end),rehash(highBit(pack,0))]),refs));
});

// Exercise the real receive-pack subprocess and durable refs in a disposable
// repository. This is not a network/server or database integration test.
function receiverFixture(run){
 const root=mkdtempSync(join(tmpdir(),'veyrost-pack-receiver-'));
 const source=join(root,'source'),target=join(root,'target.git');
 const env={PATH:process.env.PATH,HOME:root,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'file',GIT_AUTHOR_DATE:'2026-01-01T00:00:00Z',GIT_COMMITTER_DATE:'2026-01-01T00:00:00Z'};
 const git=(args,input)=>execFileSync('git',args,{env,input,stdio:['pipe','pipe','pipe'],timeout:5000,maxBuffer:1024*1024});
 const src=(...args)=>git(['-C',source,...args]);
 const dst=(...args)=>git(['--git-dir',target,...args]);
 try{
  git(['init','--initial-branch=main','--object-format=sha1',source]);
  src('config','user.name','Synthetic');src('config','user.email','fixture@example.invalid');
  writeFileSync(join(source,'seed.txt'),'synthetic seed\n');src('add','seed.txt');src('commit','-m','seed');
  const old=src('rev-parse','HEAD').toString().trim();src('branch','topic');
  git(['clone','--bare','--no-hardlinks',source,target]);
  src('switch','topic');const bytes=Buffer.from([0,1,127,128,255,0,42]);
  writeFileSync(join(source,'binary.dat'),bytes);src('add','binary.dat');src('commit','-m','binary');
  const next=src('rev-parse','HEAD').toString().trim();
  const pack=git(['-C',source,'pack-objects','--stdout','--revs'],Buffer.from(`${next}\n^${old}\n`));
  const frame=packetLine(`${old} ${next} refs/heads/topic\0report-status\n`);
  const current=()=>dst('rev-parse','refs/heads/topic').toString().trim();
  let receiverCalls=0;
  const deliver=input=>{
   const parsed=receiveCommand(input);receiverCalls++;
   const reply=git(['-c','receive.fsckObjects=true','receive-pack','--stateless-rpc',target],input).toString('utf8');
   assert.match(reply,/unpack ok\n/);assert.match(reply,/ok refs\/heads\/topic\n/);
   return parsed;
  };
  run({old,next,pack,frame,bytes,dst,current,deliver,calls:()=>receiverCalls});
 }finally{rmSync(root,{recursive:true,force:true});}
}

test('admitted canonical pack advances real Git ref, preserves main and binary bytes',()=>receiverFixture(f=>{
 assert.equal(f.current(),f.old);
 assert.deepEqual(f.deliver(Buffer.concat([f.frame,flush,f.pack])),{old:f.old,next:f.next,ref:'refs/heads/topic'});
 assert.equal(f.current(),f.next);
 assert.equal(f.dst('rev-parse','refs/heads/main').toString().trim(),f.old);
 assert.deepEqual(f.dst('show','refs/heads/topic:binary.dat'),f.bytes);
 assert.equal(f.dst('fsck','--strict','--no-reflogs').length,0);
 assert.equal(f.calls(),1);
}));

test('malformed framing is rejected before the receiver and leaves refs unchanged',()=>receiverFixture(f=>{
 for(const input of [Buffer.concat([highBit(f.frame,0),flush,f.pack]),Buffer.concat([f.frame,highBit(flush,0),f.pack]),Buffer.concat([f.frame,flush,rehash(highBit(f.pack,0))])]){
  assert.throws(()=>f.deliver(input),/Invalid or over-limit Git input/);
  assert.equal(f.calls(),0);assert.equal(f.current(),f.old);
  assert.equal(f.dst('rev-parse','refs/heads/main').toString().trim(),f.old);
 }
 assert.equal(f.dst('fsck','--strict','--no-reflogs').length,0);
 // A valid request still works after rejected requests; no poisoned state.
 f.deliver(Buffer.concat([f.frame,flush,f.pack]));assert.equal(f.current(),f.next);
 assert.equal(f.calls(),1);
}));

// Capability tokens use literal ASCII space separators. Unicode trim must
// not turn a different wire token into the required report-status capability.
test('reject non-space capability whitespace before native ref mutation',()=>receiverFixture(f=>{
 for(const caps of ['report-status\u00a0','\ufeffreport-status','report-status\t','report-status\r','report-status\u2003','report-status-v2\u00a0']){
  const bad=Buffer.concat([packetLine(`${f.old} ${f.next} refs/heads/topic\0${caps}\n`),flush,f.pack]);
  assert.throws(()=>f.deliver(bad),/Invalid or over-limit Git input/);
  assert.equal(f.calls(),0);assert.equal(f.current(),f.old);
  assert.equal(f.dst('rev-parse','refs/heads/main').toString().trim(),f.old);
 }
 f.deliver(Buffer.concat([f.frame,flush,f.pack]));assert.equal(f.current(),f.next);
 assert.equal(f.calls(),1);assert.equal(f.dst('fsck','--strict','--no-reflogs').length,0);
}));
test('preserve ASCII spaces and recognized report-status capabilities',()=>{
 for(const caps of ['report-status ',' report-status','report-status  ofs-delta','report-status-v2 agent=git/2.47.3 object-format=sha1']){
  assert.deepEqual(receiveCommand(Buffer.concat([packetLine(`${command.old} ${command.next} ${command.ref}\0${caps}\n`),flush,pack])),command);
 }
});
