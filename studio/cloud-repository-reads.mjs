// Pure, bounded read operations for already validated, owner-authorized snapshots.
// No storage writes, provider calls, execution or untrusted regular expressions.
const bytes=s=>new TextEncoder().encode(s).length;
const lines=s=>s===''?[]:s.split('\n');
const source=(w,p)=>w.files.find(f=>f.path===p)?.source??null;
export function cloudTree(w){
 const nodes=new Map();
 for(const f of w.files){
  const parts=f.path.split('/');
  for(let i=1;i<parts.length;i++){const path=parts.slice(0,i).join('/');nodes.set(path,{path,kind:'directory'})}
  nodes.set(f.path,{path:f.path,kind:'file',bytes:bytes(f.source)});
 }
 return [...nodes.values()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export function cloudFile(w,path,startLine,endLine){
 const value=source(w,path);if(value===null)return null;
 const all=lines(value);
 return {path,lineCount:all.length,bytes:bytes(value),startLine,endLine:Math.min(endLine,all.length),lines:all.slice(startLine-1,endLine).map((text,i)=>({number:startLine+i,text})),outOfRange:startLine>all.length};
}
export function cloudSearch(w,query){
 if(typeof query!=='string'||query.length<1||query.length>120||/[\r\n]/.test(query))throw Error('Invalid query');
 const matches=[];
 const files=[...w.files].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 for(const f of files){
  const all=lines(f.source);
  for(let i=0;i<all.length;i++){
   for(let at=all[i].indexOf(query);at!==-1;at=all[i].indexOf(query,at+query.length)){
    if(matches.length===100)return {matches,truncated:true};
    matches.push({path:f.path,line:i+1,column:at+1,length:query.length});
   }
  }
 }
 return {matches,truncated:false};
}
export function cloudFileDiff(base,head,path){
 const before=source(base,path),after=source(head,path);
 if(before===null&&after===null)return null;
 const a=lines(before??''),b=lines(after??'');
 const meta={path,baseExists:before!==null,headExists:after!==null,baseLineCount:a.length,headLineCount:b.length};
 if(a.length>240||b.length>240)return {...meta,complete:false,reason:'LINE_LIMIT',operations:[]};
 const dp=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)dp[i][j]=a[i]===b[j]?1+dp[i+1][j+1]:Math.max(dp[i+1][j],dp[i][j+1]);
 let i=0,j=0;const operations=[];let additions=0,deletions=0;
 while(i<a.length||j<b.length){
  if(i<a.length&&j<b.length&&a[i]===b[j]){operations.push({kind:'context',oldLine:i+1,newLine:j+1,text:a[i]});i++;j++}
  else if(i<a.length&&(j===b.length||dp[i+1][j]>=dp[i][j+1])){operations.push({kind:'delete',oldLine:i+1,newLine:null,text:a[i++]});deletions++}
  else{operations.push({kind:'add',oldLine:null,newLine:j+1,text:b[j++]});additions++}
 }
 return {...meta,complete:true,additions,deletions,operations};
}
// Rows ordered from head to root, with a nullable file body. Return metadata only.
// Any incomplete, duplicate or discontinuous ancestry is rejected.
export function cloudFileHistory(rows,head){
 if(!Array.isArray(rows)||!rows.length||rows.length>32||rows[0].commit_id!==head)return null;
 const seen=new Set(),changes=[];
 for(let i=0;i<rows.length;i++){
  const row=rows[i],parent=rows[i+1];
  if(typeof row.commit_id!=='string'||seen.has(row.commit_id)||row.parent_id!==(parent?.commit_id??null)||!(row.source===null||typeof row.source==='string'))return null;
  seen.add(row.commit_id);
  const old=parent?.source??null,next=row.source;
  if(old!==next)changes.push({commitId:row.commit_id,parentId:row.parent_id,status:old===null?'added':next===null?'deleted':'modified',baseBytes:old===null?null:bytes(old),headBytes:next===null?null:bytes(next)});
 }
 return changes;
}

// Return the unique nearest shared ancestor in the bounded single-parent cloud graph.
// Reject disconnected, cyclic or incomplete ancestry; never guess a merge base.
export function cloudMergeBase(rows,sourceId,targetId){
 if(!Array.isArray(rows)||!rows.length||rows.length>32||sourceId===targetId)return null;
 const parents=new Map();
 for(const x of rows){
  if(typeof x?.commit_id!=='string'||parents.has(x.commit_id)||!(x.parent_id===null||typeof x.parent_id==='string'))return null;
  parents.set(x.commit_id,x.parent_id);
 }
 function chain(id){
  const seen=new Set(),order=[];
  while(id!==null){if(seen.has(id)||!parents.has(id))return null;seen.add(id);order.push(id);id=parents.get(id)}
  return order;
 }
 const a=chain(sourceId),b=chain(targetId);
 if(!a||!b||a.at(-1)!==b.at(-1))return null;
 const targets=new Set(b);return a.find(id=>targets.has(id))??null;
}
// Metadata-only, conservative three-way review. No automatic merge or writes.
export function cloudThreeWayReview(base,source,target){
 const maps=[base,source,target].map(w=>new Map(w.files.map(f=>[f.path,f.source])));
 const [a,b,c]=maps;
 const paths=[...new Set(maps.flatMap(m=>[...m.keys()]))].sort();
 const counts={unchanged:0,sourceOnly:0,targetOnly:0,identical:0,conflict:0};
 const proposed=[],files=[];
 const classify=(old,left,right)=>left===old&&right===old?'unchanged':left===right?'identical':right===old?'sourceOnly':left===old?'targetOnly':'conflict';
 for(const path of paths){
  const old=a.get(path),left=b.get(path),right=c.get(path),status=classify(old,left,right);
  counts[status]++;
  const size=s=>s===undefined?null:bytes(s);
  files.push({path,status,baseBytes:size(old),sourceBytes:size(left),targetBytes:size(right)});
  if(status!=='conflict'&&(status==='targetOnly'?right:left)!==undefined)proposed.push(path);
 }
 const pathConflicts=[];
 for(let i=0;i<proposed.length;i++)for(let j=i+1;j<proposed.length;j++){
  const x=proposed[i].toLowerCase(),y=proposed[j].toLowerCase();
  if(x===y||x.startsWith(y+'/')||y.startsWith(x+'/'))pathConflicts.push([proposed[i],proposed[j]]);
 }
 const nameStatus=classify(base.name,source.name,target.name);
 return {files,counts,pathConflicts,nameStatus,hasConflicts:counts.conflict>0||pathConflicts.length>0||nameStatus==='conflict'};
}

// Restore exactly one previously saved text file without altering any other file,
// project name or current active file (unless restoring into an empty workspace).
export function cloudRecoverFile(current,historical,path){
 const old=historical.files.find(f=>f.path===path);
 if(!old)return {ok:false,code:'NOT_FOUND'};
 const existing=current.files.find(f=>f.path===path);
 if(existing?.source===old.source)return {ok:false,code:'CONFLICT'};
 const files=current.files.map(f=>f.path===path?{path,source:old.source}:{path:f.path,source:f.source});
 if(!existing)files.push({path,source:old.source});
 return {ok:true,workspace:{name:current.name,files,active:current.active??path}};
}

// Bounded deterministic ZIP (STORE, UTF-8 filenames, regular text files only).
// No archive extraction, network, executable processing or dependencies.
export function cloudReleaseZip(workspace){
 const encoder=new TextEncoder(),parts=[],central=[];let offset=0,centralSize=0;
 const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
 const crc=buf=>{let c=0xffffffff;for(const b of buf)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0};
 const header=(n,items)=>{const a=new Uint8Array(n),v=new DataView(a.buffer);for(const [at,size,value] of items){if(size===2)v.setUint16(at,value,true);else v.setUint32(at,value,true)}return a};
 const files=[...workspace.files].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 if(files.length>30)return null;
 const seen=[];
 for(const f of files){
  if(typeof f.path!=='string'||f.path.length>100||!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(f.path)||f.path.split('/').some(x=>['.','..','.git','.env'].includes(x.toLowerCase())||x.toLowerCase().startsWith('.env.')||x.endsWith('.')||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x)||/^git~[1-9]/i.test(x))||typeof f.source!=='string'||!f.source.isWellFormed()||f.source.includes('\0'))return null;
  const key=f.path.toLowerCase();if(seen.some(x=>x===key||x.startsWith(key+'/')||key.startsWith(x+'/')))return null;seen.push(key);
  const name=encoder.encode(f.path),data=encoder.encode(f.source),sum=crc(data);
  if(data.length>65536)return null;
  const local=header(30,[[0,4,0x04034b50],[4,2,20],[6,2,0x800],[12,2,0x21],[14,4,sum],[18,4,data.length],[22,4,data.length],[26,2,name.length]]);
  const entry=header(46,[[0,4,0x02014b50],[4,2,20],[6,2,20],[8,2,0x800],[14,2,0x21],[16,4,sum],[20,4,data.length],[24,4,data.length],[28,2,name.length],[42,4,offset]]);
  parts.push(local,name,data);central.push(entry,name);offset+=local.length+name.length+data.length;centralSize+=entry.length+name.length;
  if(offset+centralSize+22>524288)return null;
 }
 const end=header(22,[[0,4,0x06054b50],[8,2,files.length],[10,2,files.length],[12,4,centralSize],[16,4,offset]]);
 const result=new Uint8Array(offset+centralSize+end.length);let at=0;
 for(const p of [...parts,...central,end]){result.set(p,at);at+=p.length}
 return result;
}
export async function cloudReleasePackage(workspace){
 const zip=cloudReleaseZip(workspace);if(!zip)return null;
 const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 const files=[];
 for(const f of [...workspace.files].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)){
  const data=new TextEncoder().encode(f.source);files.push({path:f.path,bytes:data.length,sha256:await digest(data)});
 }
 let binary='';for(let i=0;i<zip.length;i+=8192)binary+=String.fromCharCode(...zip.subarray(i,i+8192));
 return {format:'studio-tagged-source-zip-v1',archive:{bytes:zip.length,sha256:await digest(zip),base64:btoa(binary)},files};
}
// Conservative explicit conflict resolution preview. A choice must cover each
// conflict exactly once. Other changes are merged without silently losing data.
// This produces a proposed workspace only; no commit, merge or ref mutation.
export function cloudResolvePreview(base,source,target,choices,nameChoice){
 const maps=[base,source,target].map(w=>new Map(w.files.map(f=>[f.path,f.source])));
 const [a,b,c]=maps,paths=[...new Set(maps.flatMap(m=>[...m.keys()]))].sort(),files=[];
 const conflicts=paths.filter(p=>b.get(p)!==c.get(p)&&b.get(p)!==a.get(p)&&c.get(p)!==a.get(p));
 if(!Array.isArray(choices)||choices.length!==conflicts.length||new Set(choices.map(x=>x.path)).size!==choices.length||choices.some(x=>!conflicts.includes(x.path)))return {ok:false,code:'CONFLICT'};
 const byPath=new Map(choices.map(x=>[x.path,x]));
 for(const p of paths){
  const old=a.get(p),left=b.get(p),right=c.get(p);
  let value;
  if(left===right||right===old)value=left;
  else if(left===old)value=right;
  else{
   const x=byPath.get(p);
   if(x.choice==='source')value=left;
   else if(x.choice==='target')value=right;
   else if(x.choice==='delete')value=undefined;
   else if(x.choice==='custom'&&typeof x.text==='string')value=x.text;
   else return {ok:false,code:'INVALID_ARGUMENTS'};
  }
  if(value!==undefined)files.push({path:p,source:value});
 }
 let name;
 if(source.name===target.name||target.name===base.name){if(nameChoice!==null)return {ok:false,code:'INVALID_ARGUMENTS'};name=source.name}
 else if(source.name===base.name){if(nameChoice!==null)return {ok:false,code:'INVALID_ARGUMENTS'};name=target.name}
 else if(nameChoice==='source')name=source.name;
 else if(nameChoice==='target')name=target.name;
 else return {ok:false,code:'CONFLICT'};
 const seen=[];
 for(const f of files){const p=f.path.toLowerCase();if(seen.some(x=>x===p||x.startsWith(p+'/')||p.startsWith(x+'/')))return {ok:false,code:'CONFLICT'};seen.push(p)}
 const active=files.some(f=>f.path===target.active)?target.active:files[0]?.path??null;
 return {ok:true,workspace:{name,files,active}};
}

// Pinned commit history independent of timestamp ordering and the current ref.
// Every path to root must be complete; never silently omit a missing parent.
export function cloudCommitHistory(rows,head){
 if(!Array.isArray(rows)||rows.length<1||rows.length>32)return null;
 const map=new Map();
 for(const row of rows){if(typeof row?.commit_id!=='string'||map.has(row.commit_id)||!(row.parent_id===null||typeof row.parent_id==='string'))return null;map.set(row.commit_id,row)}
 const order=[],seen=new Set();let id=head;
 while(id!==null){
  if(seen.has(id)||!map.has(id))return null;
  seen.add(id);const row=map.get(id);order.push(row);id=row.parent_id;
 }
 return order.length?order:null;
}
export function cloudBranchRelation(rows,sourceId,targetId){
 const source=cloudCommitHistory(rows,sourceId),target=cloudCommitHistory(rows,targetId);
 if(!source||!target||source.at(-1).commit_id!==target.at(-1).commit_id)return null;
 const ids=new Set(target.map(c=>c.commit_id));
 const base=source.find(c=>ids.has(c.commit_id))?.commit_id;
 if(!base)return null;
 const ahead=source.findIndex(c=>c.commit_id===base),behind=target.findIndex(c=>c.commit_id===base);
 return {baseCommit:base,ahead,behind,relation:ahead===0&&behind===0?'identical':behind===0?'ahead':ahead===0?'behind':'diverged'};
}
