// Shared conservative file-path portability policy for owner-authorized snapshots.
// Existing stored snapshots remain readable; never rename or delete a path implicitly.
export function portableCloudPath(p){
 return typeof p==='string'&&p.length<=100&&/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(p)&&!p.split('/').some(s=>['.','..','.git','.env'].includes(s.toLowerCase())||s.toLowerCase().startsWith('.env.')||s.endsWith('.')||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)||/^git~[1-9]/i.test(s));
}
// Equal file paths, file/directory collisions, and differently cased directory
// aliases are ambiguous on case-insensitive filesystems, even if leaves differ.
export function cloudPathsConflict(a,b){
 const x=a.split('/'),y=b.split('/'),n=Math.min(x.length,y.length);
 for(let i=0;i<n;i++){
  if(x[i].toLowerCase()!==y[i].toLowerCase())return false;
  if(x[i]!==y[i])return true;
 }
 return true;
}
export function cloudPathConflicts(paths){
 const ordered=[...paths].sort(),pairs=[];
 for(let i=0;i<ordered.length;i++)for(let j=i+1;j<ordered.length;j++){
  if(cloudPathsConflict(ordered[i],ordered[j]))pairs.push([ordered[i],ordered[j]]);
 }
 return pairs;
}
export function cloudPortabilityReport(workspace){
 const paths=workspace.files.map(f=>f.path).sort();
 const invalidPaths=paths.filter(p=>!portableCloudPath(p));
 const conflicts=cloudPathConflicts(paths);
 return {portable:invalidPaths.length===0&&conflicts.length===0,invalidPaths,conflicts};
}
