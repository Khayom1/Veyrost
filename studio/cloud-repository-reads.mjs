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
