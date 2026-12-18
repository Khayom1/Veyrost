// Studio release-audit policy; diagnostic only, never grants provider/private access.
export const studioPublicPaths=Object.freeze(['/','/studio.css','/studio.js','/boot.js','/healthz','/studio-policy','/about','/sitemap.xml','/robots.txt']);
export const studioPrivatePaths=Object.freeze([
 '/profile','/api/profile','/inbox','/api/inbox','/developers','/api/developers',
 '/api/cloud-repository','/api/vault','/mcp','/mcp/review','/oauth/token',
 '/studio/product-backend.mjs','/studio/cloud-repository-candidate.sql',
 '/studio/vault-schema.sql','/studio/mcp-storage-candidate.sql'
]);

export const studioOperationalSurfaces=Object.freeze([
 ...studioPublicPaths.flatMap(path=>[['GET',path,200,'public'],['HEAD',path,200,'public']]),
 ...['/github','/supabase','/github/client.js','/supabase/client.js','/api/capabilities','/github/api/status','/supabase/api/status']
  .map(path=>['GET',path,200,'public']),
 ...studioPrivatePaths.map(path=>['GET',path,404,'privateBoundary'])
].map(item=>Object.freeze(item)));

export function studioOperationalGate({mode,samples,outboundAttempts}){
 if(!['synthetic-local','live-read-only'].includes(mode)||!Array.isArray(samples))
  throw Error('Unknown Studio audit observation');
 const groups={
  public:{expected:0,passed:0,failed:0,missing:0},
  privateBoundary:{expected:0,passed:0,failed:0,missing:0}
 };
 const durations=[];
 const byRoute=new Map(studioOperationalSurfaces.map(([method,path])=>[method+' '+path,[]]));
 let unexpected=0;
 for(const sample of samples){
  const observations=byRoute.get(sample?.method+' '+sample?.path);
  if(observations)observations.push(sample);
  else unexpected++;
 }
 for(const [method,path,status,group] of studioOperationalSurfaces){
  const observations=byRoute.get(method+' '+path),counts=groups[group];
  counts.expected++;
  if(!observations.length){counts.missing++;continue;}
  if(observations.length!==1){counts.failed++;continue;}
  const sample=observations[0];
  if(sample.ok!==true||sample.status!==status){counts.failed++;continue;}
  if(mode==='live-read-only'&&group==='public'&&(!Number.isInteger(sample.elapsedMs)||sample.elapsedMs<0||sample.elapsedMs>10000)){
   counts.failed++;continue;
  }
  counts.passed++;
  if(mode==='live-read-only'&&group==='public')durations.push(sample.elapsedMs);
 }
 const actions=[];
 if(groups.privateBoundary.failed)actions.push('HOLD_RELEASE_REVIEW_PRIVATE_BOUNDARY');
 if(groups.public.failed)actions.push('HOLD_RELEASE_COMPARE_PUBLIC_ARTIFACT_ORIGIN');
 if(groups.privateBoundary.missing||groups.public.missing||unexpected)actions.push('HOLD_RELEASE_REPEAT_INCOMPLETE_AUDIT');
 if(outboundAttempts!==0)actions.push('HOLD_RELEASE_REVIEW_REFERENCE_EGRESS');
 const passed=actions.length===0;
 durations.sort((a,b)=>a-b);
 const percentile=p=>durations.length?durations[Math.ceil(durations.length*p)-1]:null;
 return {
  format:'studio-operational-gate-v1',mode,passed,groups,actions,
  // A passing anonymous boundary check is NOT private product availability.
  privateAvailability:'not-assessed',
  latency:mode==='live-read-only'?{scope:'successful-public-samples-single-observer',sampleCount:durations.length,p50Ms:percentile(.5),p95Ms:percentile(.95)}:null
 };
}
