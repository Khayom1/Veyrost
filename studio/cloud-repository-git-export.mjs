// Single-history, text-only Git interoperability. No subprocess on the server.
// The stream imports into a new local Git repository; original snapshot UUIDs are not Git object IDs.
const bytes=s=>new TextEncoder().encode(s).length;
const MAX_BYTES=6*1024*1024;
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const safePath=p=>typeof p==='string'&&p.length<=100&&/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(p)&&!p.toLowerCase().split('/').some(s=>['.','..','.git','.env'].includes(s)||s.startsWith('.env.'));
const portablePath=p=>safePath(p)&&!p.split('/').some(s=>s.endsWith('.')||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)||/^git~[1-9]/i.test(s));
const sortedFiles=files=>[...files].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
export function cloudGitExport(rows,head){
 if(!Array.isArray(rows)||!rows.length||rows.length>32||rows[0]?.commit_id!==head)return null;
 const seen=new Set();
 for(let i=0;i<rows.length;i++){
  const row=rows[i];
  if(!UUID.test(row?.commit_id??'')||seen.has(row.commit_id)||row.parent_id!==(rows[i+1]?.commit_id??null)||typeof row.message!=='string'||!row.message.isWellFormed()||!row.message.trim()||row.message.length>120||/[\x00-\x1f\x7f]/.test(row.message)||!Array.isArray(row.workspace?.files)||row.workspace.files.length>30)return null;
  seen.add(row.commit_id);
  const paths=[];
  for(const f of row.workspace.files){
   if(!portablePath(f?.path)||typeof f.source!=='string'||!f.source.isWellFormed()||f.source.includes('\0')||f.source.length>65536||bytes(f.source)>65536)return null;
   const path=f.path.toLowerCase();if(paths.some(p=>p===path||p.startsWith(path+'/')||path.startsWith(p+'/')))return null;paths.push(path);
  }
 }
 const out=[];let size=0;
 const emit=s=>{size+=bytes(s);if(size>MAX_BYTES)throw Error('Export limit');out.push(s)};
 const data=s=>{emit('data '+bytes(s)+'\n');emit(s);emit('\n')};
 try{
  emit('feature done\n');
  for(const [i,row] of [...rows].reverse().entries()){
   const mark=i+1;
   // A synthetic identity and fixed date avoid claiming an author/time not present in the export contract.
   emit('commit refs/heads/studio-export\nmark :'+mark+'\ncommitter VEYROST Studio Export <export@studio.veyrost.invalid> 0 +0000\n');
   data(row.message);
   if(i)emit('from :'+i+'\n');
   emit('deleteall\n');
   for(const f of sortedFiles(row.workspace.files)){emit('M 100644 inline '+f.path+'\n');data(f.source)}
   emit('\n');
  }
  emit('done\n');
 }catch{return null}
 return {format:'git-fast-import-v1',ref:'refs/heads/studio-export',snapshotCount:rows.length,byteLength:size,stream:out.join('')};
}

// Complete bounded single-parent graph export; refs and tags are preserved.
// Synthetic timestamps distinguish otherwise identical sibling commits.
// No server execution, provider access or claim of original Git object identity.
export function cloudGitRepositoryExport(rows,refs,tags){
 const validName=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9._/-]{0,47}$/.test(s)&&s!=='head'&&!s.includes('..')&&!s.includes('//')&&!/[/.]$/.test(s)&&!s.split('/').some(p=>p.startsWith('.')||p.endsWith('.lock'));
 if(!Array.isArray(rows)||!rows.length||rows.length>32||!Array.isArray(refs)||!refs.length||refs.length>16||!Array.isArray(tags)||tags.length>64)return null;
 const graph=new Map();
 for(const row of rows){
  if(!UUID.test(row?.commit_id??'')||graph.has(row.commit_id)||(row.parent_id!==null&&!UUID.test(row.parent_id??''))||typeof row.message!=='string'||!row.message.isWellFormed()||!row.message.trim()||row.message.length>120||/[\x00-\x1f\x7f]/.test(row.message)||!Array.isArray(row.workspace?.files)||row.workspace.files.length>30)return null;
  const paths=[];
  for(const f of row.workspace.files){
   if(!portablePath(f?.path)||typeof f.source!=='string'||!f.source.isWellFormed()||f.source.includes('\0')||f.source.length>65536||bytes(f.source)>65536)return null;
   const p=f.path.toLowerCase();if(paths.some(x=>x===p||x.startsWith(p+'/')||p.startsWith(x+'/')))return null;paths.push(p);
  }
  graph.set(row.commit_id,row);
 }
 if(rows.filter(x=>x.parent_id===null).length!==1)return null;
 const pins=[];
 for(const [entries,prefix,key] of [[refs,'refs/heads/','head'],[tags,'refs/tags/','commit_id']]){
  const names=[];
  for(const entry of entries){
   const n=entry?.name,id=entry?.[key];
   if(!validName(n)||!graph.has(id)||names.some(x=>x===n||x.startsWith(n+'/')||n.startsWith(x+'/')))return null;
   names.push(n);pins.push({ref:prefix+n,id});
  }
 }
 if(!pins.some(p=>p.ref==='refs/heads/main'))return null;
 const marks=new Map(),visiting=new Set(),ordered=[];
 function visit(id){
  if(marks.has(id))return true;
  if(visiting.has(id)||!graph.has(id))return false;
  visiting.add(id);const row=graph.get(id);
  if(row.parent_id!==null&&!visit(row.parent_id))return false;
  visiting.delete(id);ordered.push(row);marks.set(id,ordered.length);return true;
 }
 pins.sort((a,b)=>a.ref<b.ref?-1:a.ref>b.ref?1:0);
 for(const p of pins)if(!visit(p.id))return null;
 if(marks.size!==rows.length)return null;
 // Use an unused temporary ref; remove it before finishing.
 let scratch='refs/heads/studio-export-tmp';
 while(pins.some(p=>p.ref===scratch||p.ref.startsWith(scratch+'/')||scratch.startsWith(p.ref+'/')))scratch+='-x';
 const out=[];let size=0;
 const emit=s=>{size+=bytes(s);if(size>MAX_BYTES)throw Error('Export limit');out.push(s)};
 const data=s=>{emit('data '+bytes(s)+'\n');emit(s);emit('\n')};
 try{
  emit('feature done\n');
  for(const row of ordered){
   const mark=marks.get(row.commit_id);
   emit('commit '+scratch+'\nmark :'+mark+'\ncommitter VEYROST Studio Export <export@studio.veyrost.invalid> '+mark+' +0000\n');
   data(row.message);
   if(row.parent_id!==null)emit('from :'+marks.get(row.parent_id)+'\n');
   emit('deleteall\n');
   for(const f of sortedFiles(row.workspace.files)){emit('M 100644 inline '+f.path+'\n');data(f.source)}
   emit('\n');
  }
  for(const p of pins)emit('reset '+p.ref+'\nfrom :'+marks.get(p.id)+'\n\n');
  emit('reset '+scratch+'\n\n');emit('done\n');
 }catch{return null}
 return {format:'git-fast-import-repository-v1',snapshotCount:rows.length,branchCount:refs.length,tagCount:tags.length,byteLength:size,stream:out.join('')};
}
