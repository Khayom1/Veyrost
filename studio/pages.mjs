// The namespace is deployment configuration, never a customer domain.
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const asset = /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(html|css|js)$/;
const types = {html:'text/html', css:'text/css', js:'text/javascript'};
export function pagesZone(config) {
 const zone = config?.zone;
 if (config?.isolationVerified !== true || config.zeroCostVerified !== true ||
     typeof zone !== 'string' || zone.length > 210 ||
     !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(zone) ||
     /(^|\.)veyrost\.com$/.test(zone)) throw Error('Dedicated Pages namespace required');
 return zone;
}

// The edge pool must use a separate login with only studio_pages_edge access.
// No service binding to Account, Studio, project storage or a build runner.
export function createPagesEdge({config, pool, admit}) {
 const zone = pagesZone(config);
 if (typeof pool?.query !== 'function' || typeof admit !== 'function') throw Error('Pages edge configuration required');
 return async request => {
  const url = new URL(request.url);
  const id = url.hostname.split('.')[0];
  const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const headers = {
   'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
   'Referrer-Policy':'no-referrer', 'Cross-Origin-Opener-Policy':'same-origin',
   'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
   'Content-Security-Policy':"sandbox allow-scripts; default-src 'none'; script-src "+url.origin+
    "; style-src "+url.origin+"; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'"
  };
  const empty = status => new Response(request.method==='HEAD'?null:'Unavailable',{status,headers:{...headers,'Content-Type':'text/plain'}});
  if (!uuid.test(id) || url.origin !== 'https://'+id+'.'+zone || !asset.test(path) || path.length>100) return empty(404);
  if (!['GET','HEAD'].includes(request.method)) return empty(405);
  try {
   if (await admit(request,id) !== true) return empty(429);
   const {rows} = await pool.query('select studio_repo_private.page_file($1,$2) as body',[id,path]);
   const body = rows[0]?.body;
   if (typeof body !== 'string') return empty(404);
   headers['Content-Type'] = types[path.split('.').at(-1)]+'; charset=utf-8';
   return new Response(request.method==='HEAD'?null:body,{headers});
  } catch { return empty(503); }
 };
}

export const pageActions = new Set(['pages','publish','unpublish','rollback']);
export function validPageAction(a) {
 const shape = (...keys) => Object.keys(a).length===keys.length+2 && keys.every(k=>Object.hasOwn(a,k));
 if (a.action==='pages') return shape();
 const version = ['expectedRevision','generation'];
 if (!Number.isSafeInteger(a.expectedRevision) || a.expectedRevision<1 ||
     !Number.isInteger(a.generation) || a.generation<0 || a.generation>64) return false;
 if (a.action==='unpublish') return shape(...version);
 if (a.publicConsent!==true || typeof a.pin!=='string' || !uuid.test(a.pin)) return false;
 if (a.action==='rollback') return shape(...version,'pin','publicConsent');
 return a.action==='publish' && shape(...version,'pin','publicConsent','branch','directory','paths') &&
  typeof a.directory==='string' && a.directory.length<=80 && /^(?:[a-zA-Z0-9_-]+\/)*$/.test(a.directory) &&
  Array.isArray(a.paths) && a.paths.length<=30 && a.paths.includes('index.html') &&
  a.paths.every(path=>typeof path==='string' && path.length<=100 && asset.test(path));
}

export async function pageOperation(q,zone,owner,a) {
 const id = a.repositoryId;
 if (a.action!=='pages') {
  await q('select studio_repo_private.change_site($1,$2,$3,$4,$5,$6,$7,$8)',
   [id,a.expectedRevision,a.generation,a.action,a.pin??null,a.branch??null,a.directory??null,a.publicConsent===true]);
 }
 const site = (await q(`select s.site_id,s.generation,s.active from studio_repo_private.repositories r
  left join studio_repo_private.sites s using(owner_id,repository_id)
  where r.owner_id=$1 and r.repository_id=$2`,[owner,id])).rows[0];
 if (!site) throw Object.assign(Error(),{code:'42501'});
 // Hash stored release bytes, not the current branch or browser editor. Only
 // the existing authenticated, tenant-scoped history read includes receipts.
 const integrity = a.action==='pages' ? `, (
   select jsonb_agg(jsonb_build_object(
    'path', entry.key,
    'bytes', octet_length(convert_to(entry.value,'UTF8')),
    'sha256', encode(sha256(convert_to(entry.value,'UTF8')),'hex')
   ) order by entry.key collate "C")
   from jsonb_each_text(files) as entry
  ) as integrity` : '';
 const {rows} = await q(`select deployment_id,commit_id,branch,directory,created_at,
  array(select jsonb_object_keys(files)) as paths${integrity} from studio_repo_private.deployments
  where owner_id=$1 and repository_id=$2 order by created_at desc limit 8`,[owner,id]);
 if (a.action==='publish') {
  const actual = rows.find(row=>row.deployment_id===site.active)?.paths;
  // Refuse to commit any difference between the consent list and SQL projection.
  if (!actual || JSON.stringify(actual.sort())!==JSON.stringify([...a.paths].sort()))
   throw Object.assign(Error(),{code:'22023'});
 }
 return {generation:site.generation??0,active:site.active,deployments:rows,
  url:site.active?'https://'+site.site_id+'.'+zone+'/':null};
}
