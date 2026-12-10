// Single-history, text-only Git interoperability. No subprocess on the server.
// The stream imports into a new local Git repository; original snapshot UUIDs are not Git object IDs.
const bytes=s=>new TextEncoder().encode(s).length;
const MAX_BYTES=6*1024*1024;
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const safePath=p=>typeof p==='string'&&p.length<=100&&/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(p)&&!p.toLowerCase().split('/').some(s=>['.','..','.git','.env'].includes(s)||s.startsWith('.env.'));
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
   if(!safePath(f?.path)||typeof f.source!=='string'||!f.source.isWellFormed()||f.source.includes('\0')||f.source.length>65536||bytes(f.source)>65536)return null;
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
