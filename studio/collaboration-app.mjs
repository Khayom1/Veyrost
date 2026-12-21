import {bindTeamLanguage} from './team-language.mjs';
import {createCollaborationStore,validCollaborationAction,collaborationIdentity} from './collaboration-store.mjs';
import {readBoundedUtf8Body} from './cloud-repository-admission.mjs';
import {collaborationClient} from './collaboration-client.mjs';

const headers=Object.freeze({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
const status={ACCESS_DENIED:403,INVALID_ARGUMENTS:400,CONFLICT:409,CAPACITY:429,UNAVAILABLE:503,INTEGRITY:503};
const json=(code,value)=>{
 const body=JSON.stringify(value);
 if(new TextEncoder().encode(body).length>262144)return new Response(null,{status:503,headers});
 return new Response(body,{status:code,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
};
async function bounded(fn){
 let timer;
 try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Admission unavailable')),3500)})])}
 finally{clearTimeout(timer)}
}
export function createCollaborationApp({enabled=false,store,verifyBrowserSession,admit,origin='https://studio.veyrost.com'}={}){
 if(enabled&&(typeof store?.run!=='function'||typeof verifyBrowserSession!=='function'||typeof admit!=='function'||
  new URL(origin).origin!==origin||!origin.startsWith('https://')))throw Error('Private collaboration admission required');
 return async req=>{
  if(enabled!==true)return new Response(null,{status:503,headers});
  const url=new URL(req.url);
  if(url.origin!==origin||url.search||req.url.length>2048)return new Response(null,{status:404,headers});
  if(url.pathname==='/api/collaboration'){
   if(req.method!=='POST'||req.headers.get('origin')!==origin||req.headers.has('authorization')||
    (req.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(req.headers.get('sec-fetch-site'))))return json(403,{error:'ACCESS_DENIED'});
   if(req.headers.has('content-encoding')||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||''))return json(400,{error:'INVALID_ARGUMENTS'});
   try{
    if(await bounded(()=>admit(req))!==true)return json(429,{error:'CAPACITY'});
    const identity=collaborationIdentity(await bounded(()=>verifyBrowserSession(req.headers.get('cookie'))));
    if(!identity)return json(401,{error:'ACCESS_DENIED'});
    const body=await readBoundedUtf8Body(req,{maxBytes:4096,deadlineMs:3000});
    if(!body.ok)return json(body.status,{error:body.code});
    let value;try{value=JSON.parse(body.value)}catch{return json(400,{error:'INVALID_ARGUMENTS'})}
    if(['invite','revoke_invitation','leave','member_role','remove_member'].includes(value?.action)&&Object.hasOwn(value,'expectedSubject')){
     // A concurrently switched browser Account cannot apply a stale panel's
     // membership action. The assertion can only deny; it never sets actor.
     if(value.expectedSubject!==identity.ownerId)return json(403,{error:'ACCESS_DENIED'});
     delete value.expectedSubject;
    }
    if(!validCollaborationAction(value))return json(400,{error:'INVALID_ARGUMENTS'});
    const result=await store.run(identity,value,()=>!req.signal.aborted);
    // Bind each independent browser read to its verified principal so
    // parallel list/inbox/detail responses cannot paint a mixed Account view.
    return json(200,['list','inbox','get'].includes(value.action)?{...result,subjectId:identity.ownerId}:result);
   }catch(error){const code=Object.hasOwn(status,error?.code)?error.code:'UNAVAILABLE';return json(status[code],{error:code})}
  }
  if(req.method!=='GET'||!['/organizations','/collaboration.js','/collaboration.css'].includes(url.pathname))return new Response(null,{status:404,headers});
  if(url.pathname==='/collaboration.js')return new Response('('+collaborationClient.toString()+')('+bindTeamLanguage.toString()+');',{headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}});
  if(url.pathname==='/collaboration.css')return new Response(css,{headers:{...headers,'Content-Type':'text/css; charset=utf-8'}});
  return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 };
}

// Mount the returned fetch handler alongside the existing gateway only after
// separate release approval. The gateway and enrollment service keep their own
// pools. The serving Workers do not import or enable this candidate.
export function createStudioCollaborationBackend({enabled=false,pool,gateway,admit,origin}={}){
 if(!enabled)return Object.freeze({fetch:createCollaborationApp()});
 if(typeof gateway?.verifyLiveSession!=='function'||typeof gateway?.verifyBrowserSession!=='function')throw Error('Account-bound Studio gateway required');
 const store=createCollaborationStore({pool,verifyLiveSession:gateway.verifyLiveSession});
 return Object.freeze({store,fetch:createCollaborationApp({enabled:true,store,verifyBrowserSession:gateway.verifyBrowserSession,admit,origin})});
}
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<title>Organizations · VEYROST Studio</title><link rel="stylesheet" href="/collaboration.css"></head><body>'+
 '<header><a href="/">VEYROST Studio</a><label><span data-studio-language-label>Language</span> <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></label></header>'+
 '<main><h1 id="heading">Organizations and teams</h1><p id="description"></p><p id="status" role="status" aria-live="polite" tabindex="-1"></p>'+
 '<button id="refresh" type="button">Refresh</button><p id="identity"></p><div class="invite-entry"><section id="inbox"></section><section id="accept-area"></section></div>'+
 '<section id="create-area"></section><section id="organizations" aria-label="Organizations"></section>'+
 '<section id="invitation-code" aria-live="polite"></section><section id="organization"></section></main><script src="/collaboration.js" defer></script></body></html>';
const css=`:root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:68rem;margin:auto;padding:1rem}
header{display:flex;align-items:center;justify-content:space-between;gap:1rem}h1,h2,h3,h4,p,li{overflow-wrap:anywhere}
section,fieldset,article{min-width:0}fieldset,article{border:1px solid GrayText;border-radius:.5rem;margin:1rem 0;padding:1rem}
label{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:.5rem 0}button,input,select,textarea{font:inherit;box-sizing:border-box;max-width:100%;min-height:2.75rem}
input{min-width:0;flex:1}button{padding:.5rem .8rem;margin:.25rem;cursor:pointer}input,select{padding:.4rem}
button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid Highlight;outline-offset:3px}
#status{min-height:1.5em}#invitation-code input{width:100%;font-family:monospace}li{margin:.5rem 0}
.invite-entry:has(form){border-block-end:1px solid GrayText;margin-block-end:1rem}.invite-entry article h3{margin-block:.1rem}.join-next{border:1px solid GrayText;border-radius:.5rem;padding:.8rem}.join-next a{display:inline-block;padding:.65rem .7rem;min-block-size:2.75rem;box-sizing:border-box}.join-next h3{margin-block-start:0}#ownership-recovery{border:1px solid GrayText;border-radius:.5rem;padding:.4rem .8rem;margin:1rem 0}#organization-heading{scroll-margin-block-start:.5rem}#organization-heading:focus-visible,#join-confirmation:focus-visible,#status:focus-visible,#left-organization:focus-visible{outline:3px solid Highlight;outline-offset:3px}
@media(max-width:40rem){header{flex-wrap:wrap}label,button,legend{overflow-wrap:anywhere}legend,.join-next a{max-width:100%;box-sizing:border-box}.join-next a{overflow-wrap:anywhere}header,main{padding:.7rem}fieldset,article{padding:.65rem}label{display:block}label input,label select{display:block;width:100%}button{margin:.3rem 0;width:100%}}`;
