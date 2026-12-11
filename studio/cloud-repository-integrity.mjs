// Bounded, metadata-only integrity diagnostic for the private snapshot repository.
// Hash booleans are recomputed in PostgreSQL using its existing JSONB hash contract.
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const ref=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9._/-]{0,47}$/.test(x)&&x!=='head'&&!x.includes('..')&&!x.includes('//')&&!/[/.]$/.test(x)&&!x.split('/').some(p=>p.startsWith('.')||p.endsWith('.lock'));
export function cloudRepositoryIntegrity({commits,refs,tags,pulls}={}){
 const groups=[commits,refs,tags,pulls],limits=[32,16,64,64];
 if(groups.some((rows,i)=>!Array.isArray(rows)||rows.length>limits[i]))return {complete:false,healthy:false,issues:['INVENTORY_LIMIT_OR_SHAPE'],counts:null};
 const counts={commits:commits.length,branches:refs.length,tags:tags.length,pulls:pulls.length};
 const issues=new Set(),graph=new Map();
 for(const row of commits){
  if(!uuid(row?.commit_id)||row.parent_id!==null&&!uuid(row.parent_id)||graph.has(row.commit_id)){issues.add('INVALID_COMMIT');continue}
  graph.set(row.commit_id,row.parent_id);
  if(row.hash_valid!==true)issues.add('HASH_MISMATCH');
 }
 if([...graph.values()].filter(x=>x===null).length!==1)issues.add('ROOT_COUNT');
 function lineage(id){
  const seen=new Set();
  while(id!==null){
   if(!graph.has(id)||seen.has(id))return null;
   seen.add(id);id=graph.get(id);
  }
  return seen;
 }
 for(const id of graph.keys())if(!lineage(id))issues.add('BROKEN_ANCESTRY');
 const reachable=new Set(),branches=new Set(),tagNames=new Set();
 function pin(id){
  if(!uuid(id)||!graph.has(id)){issues.add('DANGLING_PIN');return}
  const path=lineage(id);if(path)for(const item of path)reachable.add(item);
 }
 function name(names,n){
  if(!ref(n)||[...names].some(x=>x===n||x.startsWith(n+'/')||n.startsWith(x+'/'))){issues.add('INVALID_REF_NAMESPACE');return false}
  names.add(n);return true;
 }
 for(const row of refs){
  name(branches,row?.name);
  if(typeof row?.protected!=='boolean')issues.add('INVALID_BRANCH_POLICY');
  pin(row?.head);
 }
 if(refs.filter(x=>x?.name==='main'&&x.protected===true).length!==1)issues.add('MAIN_NOT_PROTECTED');
 for(const row of tags){name(tagNames,row?.name);pin(row?.commit_id)}
 if([...graph.keys()].some(id=>!reachable.has(id)))issues.add('UNREACHABLE_COMMIT');
 const pullIds=new Set(),openPairs=new Set();
 for(const row of pulls){
  if(!uuid(row?.pull_id)||pullIds.has(row.pull_id)||!branches.has(row.source_ref)||!branches.has(row.target_ref)||row.source_ref===row.target_ref||!graph.has(row.source_head)||!graph.has(row.target_head)||row.source_head===row.target_head||!['open','closed','merged'].includes(row.state)){issues.add('INVALID_PULL');continue}
  pullIds.add(row.pull_id);
  if(row.state==='open'){
   const pair=row.source_ref+'\0'+row.target_ref;
   if(openPairs.has(pair))issues.add('DUPLICATE_OPEN_PULL');
   openPairs.add(pair);
  }
 }
 return {complete:true,healthy:issues.size===0,issues:[...issues].sort(),counts};
}
