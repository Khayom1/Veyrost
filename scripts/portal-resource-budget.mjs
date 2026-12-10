// Engineering budgets, not provider billing guarantees. Limits are reviewed explicitly.
export const RESOURCE_BUDGET=Object.freeze({artifactBytes:4*1024*1024,artifactFiles:200,transferBytes:800*1024,resourceCount:24});
export function auditArtifactBudget(evidence){
 const errors=[];
 for(const [field,limit] of [["bytes",RESOURCE_BUDGET.artifactBytes],["files",RESOURCE_BUDGET.artifactFiles]]){
  const value=evidence?.[field];
  if(!Number.isSafeInteger(value)||value<=0)errors.push({field,reason:"missing-or-invalid"});
  else if(value>limit)errors.push({field,value,limit,reason:"over-budget"});
 }
 return errors;
}
export function auditLabResourceBudget(samples){
 if(!Array.isArray(samples)||!samples.length)return [{reason:"no-samples"}];
 const errors=[],seen=new Set();
 for(const s of samples){
  const key=String(s.path)+"@"+String(s.width);
  if(seen.has(key)){errors.push({key,reason:"duplicate-sample"});continue}
  seen.add(key);
  for(const field of ["transferBytes","resourceCount"]){
   const value=s[field],limit=RESOURCE_BUDGET[field];
   if(!Number.isSafeInteger(value)||value<0||(field==="transferBytes"&&value===0))errors.push({key,field,reason:"missing-or-invalid"});
   else if(value>limit)errors.push({key,field,value,limit,reason:"over-budget"});
  }
 }
 return errors;
}
