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
