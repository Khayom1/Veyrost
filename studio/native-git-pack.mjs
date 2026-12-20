// Admission before native Git sees an untrusted pack. Git remains the object
// format/connectivity authority; these checks bound decompression and deltas.
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';

export const gitLimits=Object.freeze({bundle:4*1024*1024,input:4*1024*1024+8192,
 object:1024*1024,expanded:16*1024*1024,objects:2048,refs:16,revisions:128});
export const gitOid=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value);
export const gitBranch=value=>typeof value==='string'&&/^refs\/heads\/[a-z0-9][a-z0-9._/-]{0,47}$/.test(value)&&
 !value.includes('..')&&!value.includes('//')&&!/[/.]$/.test(value)&&
 !value.split('/').some(p=>p.startsWith('.')||p.endsWith('.lock'));
export const gitRefs=value=>value&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).length>0&&Object.keys(value).length<=gitLimits.refs&&gitOid(value['refs/heads/main'])&&
 Object.entries(value).every(([name,id],_,entries)=>gitBranch(name)&&gitOid(id)&&
 !entries.some(([other])=>other!==name&&(other.startsWith(name+'/')||name.startsWith(other+'/'))));
const invalid=()=>Error('Invalid or over-limit Git input');
const sha1=bytes=>createHash('sha1').update(bytes).digest();

function variable(bytes,start){
 let size=0,multiplier=1,index=start;
 for(let count=0;count<5;count++){
  if(index>=bytes.length)throw invalid();
  const byte=bytes[index++];size+=(byte&127)*multiplier;
  if(size>gitLimits.object)throw invalid();
  if(!(byte&128))return {size,index};
  multiplier*=128;
 }
 throw invalid();
}
export function inspectGitPack(pack){
 if(!Buffer.isBuffer(pack)||pack.length<32||pack.length>gitLimits.bundle||
    pack.toString('latin1',0,4)!=='PACK'||![2,3].includes(pack.readUInt32BE(4))||
    !sha1(pack.subarray(0,-20)).equals(pack.subarray(-20)))throw invalid();
 const count=pack.readUInt32BE(8);
 if(count>gitLimits.objects)throw invalid();
 let offset=12,expanded=0,inflated=0;
 const starts=new Set();
 for(let i=0;i<count;i++){
  const start=offset;starts.add(start);
  if(offset>=pack.length-20)throw invalid();
  let c=pack[offset++],size=c&15,multiplier=16;
  const type=(c>>4)&7;
  if(![1,2,3,4,6,7].includes(type))throw invalid();
  for(let n=0;c&128;n++){
   if(n>=4||offset>=pack.length-20)throw invalid();
   c=pack[offset++];size+=(c&127)*multiplier;multiplier*=128;
  }
  if(size>gitLimits.object||inflated+size>gitLimits.expanded)throw invalid();
  if(type===6){
   if(offset>=pack.length-20)throw invalid();
   c=pack[offset++];let distance=c&127;
   for(let n=0;c&128;n++){
    if(n>=4||offset>=pack.length-20)throw invalid();
    c=pack[offset++];distance=(distance+1)*128+(c&127);
   }
   if(distance<1||!starts.has(start-distance))throw invalid();
  }else if(type===7){offset+=20;if(offset>=pack.length-20)throw invalid()}
  let result;
  try{result=inflateSync(pack.subarray(offset,-20),{maxOutputLength:gitLimits.object,info:true})}
  catch{throw invalid()}
  if(result.buffer.length!==size||!Number.isSafeInteger(result.engine.bytesWritten)||result.engine.bytesWritten<1)throw invalid();
  inflated+=size;
  offset+=result.engine.bytesWritten;
  let reconstructed=size;
  if(type===6||type===7){
   const base=variable(result.buffer,0),target=variable(result.buffer,base.index);
   reconstructed=target.size;
  }
  expanded+=reconstructed;
  if(expanded>gitLimits.expanded)throw invalid();
 }
 if(offset!==pack.length-20)throw invalid();
 return {count,expanded,inflated};
}

// Only full SHA-1 v2 bundles produced by this service. No prerequisite objects,
// symbolic ref names, tags, extensions or fetch locations can enter restore.
export function inspectGitBundle(bundle,refs){
 if(!Buffer.isBuffer(bundle)||bundle.length>gitLimits.bundle||!gitRefs(refs))throw invalid();
 const end=bundle.indexOf('\n\n');
 if(end<0||end>4096)throw invalid();
 const lines=bundle.subarray(0,end).toString('utf8').split('\n');
 if(lines.shift()!=='# v2 git bundle')throw invalid();
 const found={};
 for(const line of lines){
  const match=/^([0-9a-f]{40}) (HEAD|refs\/heads\/[a-z0-9._/-]+)$/.exec(line);
  if(!match||Object.hasOwn(found,match[2]))throw invalid();
  found[match[2]]=match[1];
 }
 if(found.HEAD!==undefined&&found.HEAD!==refs['refs/heads/main'])throw invalid();
 delete found.HEAD;
 if(Object.keys(found).length!==Object.keys(refs).length||Object.entries(refs).some(([name,id])=>found[name]!==id))throw invalid();
 return inspectGitPack(bundle.subarray(end+2));
}

export function packetLine(value){
 const data=Buffer.from(value),length=data.length+4;
 if(length>65520)throw invalid();
 return Buffer.concat([Buffer.from(length.toString(16).padStart(4,'0')),data]);
}
export function receiveCommand(input){
 if(!Buffer.isBuffer(input)||input.length>gitLimits.input||input.length<8)throw invalid();
 // ASCII decoding masks the high bit; latin1 preserves every input byte.
 const prefix=input.toString('latin1',0,4);
 if(!/^[0-9a-f]{4}$/.test(prefix))throw invalid();
 const length=parseInt(prefix,16);
 if(length<4||length>2048||length+4>input.length||input.toString('latin1',length,length+4)!=='0000')throw invalid();
 const command=input.subarray(4,length).toString('utf8');
 const match=/^([0-9a-f]{40}) ([0-9a-f]{40}) (refs\/heads\/[a-z0-9._/-]+)\0([^\n]*)\n?$/.exec(command);
 if(!match||!gitBranch(match[3])||match[3]==='refs/heads/main'||match[2]==='0'.repeat(40)||match[1]===match[2])throw invalid();
 // No push options, signed-push side channel or multiple commands. Signatures
 // inside a commit remain exact Git bytes and do not require this capability.
 // Capability separators are ASCII SP, not JavaScript Unicode whitespace.
 const capabilities=match[4].split(' ').filter(Boolean);
 if(!capabilities.includes('report-status')&&!capabilities.includes('report-status-v2'))throw invalid();
 if(capabilities.some(x=>!['report-status','report-status-v2','side-band-64k','ofs-delta','atomic','quiet'].includes(x)&&
    !/^agent=[A-Za-z0-9./_-]{1,100}$/.test(x)&&x!=='object-format=sha1'))throw invalid();
 const pack=input.subarray(length+4);
 if(pack.length)inspectGitPack(pack);
 return {old:match[1],next:match[2],ref:match[3]};
}
