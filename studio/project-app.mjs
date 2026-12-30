import {workspaceScopeHint} from './workspace-scope-hint.mjs';
import {bindTeamLanguage} from './team-language.mjs';
import {createProjectStore,validProjectAction} from './project-store.mjs';
import {collaborationIdentity} from './collaboration-store.mjs';
import {createStudioCollaborationBackend} from './collaboration-app.mjs';
import {readBoundedUtf8Body} from './cloud-repository-admission.mjs';
import {projectClient} from './project-client.mjs';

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
export function createProjectApp({enabled=false,store,verifyBrowserSession,admit,origin='https://studio.veyrost.com'}={}){
 if(enabled&&(typeof store?.run!=='function'||typeof verifyBrowserSession!=='function'||typeof admit!=='function'||
  new URL(origin).origin!==origin||!origin.startsWith('https://')))throw Error('Private collaboration admission required');
 return async req=>{
  if(enabled!==true)return new Response(null,{status:503,headers});
  const url=new URL(req.url);
  if(url.origin!==origin||url.search||req.url.length>2048)return new Response(null,{status:404,headers});
  if(url.pathname==='/api/projects'){
   if(req.method!=='POST'||req.headers.get('origin')!==origin||req.headers.has('authorization')||
    (req.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(req.headers.get('sec-fetch-site'))))return json(403,{error:'ACCESS_DENIED'});
   if(req.headers.has('content-encoding')||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||''))return json(400,{error:'INVALID_ARGUMENTS'});
   try{
    if(await bounded(()=>admit(req))!==true)return json(429,{error:'CAPACITY'});
    const identity=collaborationIdentity(await bounded(()=>verifyBrowserSession(req.headers.get('cookie'))));
    if(!identity)return json(401,{error:'ACCESS_DENIED'});
    const body=await readBoundedUtf8Body(req,{maxBytes:32768,deadlineMs:3000});
    if(!body.ok)return json(body.status,{error:body.code});
    let value;try{value=JSON.parse(body.value)}catch{return json(400,{error:'INVALID_ARGUMENTS'})}
    if(value?.action==='create_issue'&&Object.hasOwn(value,'draftSubject')){
     // A browser's cookie can rotate in another tab. The assertion may
     // only deny; it cannot select the actor. The store still sees the
     // unchanged create_issue contract and verified Account subject.
     if(value.draftSubject!==identity.ownerId)return json(403,{error:'ACCESS_DENIED'});
     delete value.draftSubject;
    }
    if(!validProjectAction(value))return json(400,{error:'INVALID_ARGUMENTS'});
    const expires=Date.now()+8000;let timer;
    try{return await Promise.race([
     store.run(identity,value,()=>!req.signal.aborted&&Date.now()<expires).then(result=>json(200,result)),
     new Promise(resolve=>{timer=setTimeout(()=>resolve(json(503,{error:'UNAVAILABLE'})),8000)})
    ]);}finally{clearTimeout(timer)}
   }catch(error){const code=Object.hasOwn(status,error?.code)?error.code:'UNAVAILABLE';return json(status[code],{error:code})}
  }
  if(req.method!=='GET'||!['/projects','/project.js','/project.css'].includes(url.pathname))return new Response(null,{status:404,headers});
  if(url.pathname==='/project.js')return new Response('('+projectClient.toString()+')('+bindTeamLanguage.toString()+','+workspaceScopeHint.toString()+');',{headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}});
  if(url.pathname==='/project.css')return new Response(css,{headers:{...headers,'Content-Type':'text/css; charset=utf-8'}});
  return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 };
}

// The host mounts this candidate only after separate private-runtime approval.
export function createStudioProjectBackend({enabled=false,pool,gateway,admit,origin}={}){
 if(!enabled)return Object.freeze({fetch:createProjectApp()});
 if(typeof gateway?.verifyLiveSession!=='function'||typeof gateway?.verifyBrowserSession!=='function')throw Error('Account-bound Studio gateway required');
 const store=createProjectStore({pool,verifyLiveSession:gateway.verifyLiveSession});
 const app=createProjectApp({enabled:true,store,verifyBrowserSession:gateway.verifyBrowserSession,admit,origin});
 const collaboration=createStudioCollaborationBackend({enabled:true,pool,gateway,admit,origin});
 return Object.freeze({store,fetch:request=>['/projects','/api/projects','/project.js','/project.css'].includes(new URL(request.url).pathname)?app(request):collaboration.fetch(request)});
}
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Projects · VEYROST Studio</title><link rel="stylesheet" href="/project.css"></head><body>'+
 '<header><a data-team-organization-label href="/organizations">VEYROST Studio · Organizations</a><label><span data-studio-language-label>Language</span> <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></label></header>'+
 '<main><h1 id="heading">Shared projects and issues</h1><p id="description"></p><p id="status" role="status" aria-live="polite"></p><button id="refresh" type="button">Refresh</button>'+
 '<section id="orgs" aria-label="Organization"></section><section id="create-project"></section><section id="projects" aria-label="Projects"></section><section id="project"></section><section id="issue"></section></main><script src="/project.js" defer></script></body></html>';
const css=`:root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:80rem;margin:auto;padding:1rem}
header{display:flex;align-items:center;justify-content:space-between;gap:1rem}h1,h2,h3,h4,p,li{overflow-wrap:anywhere}
section,fieldset,article{min-width:0}fieldset,article{border:1px solid GrayText;border-radius:.5rem;margin:1rem 0;padding:1rem}
label{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:.5rem 0}button,input,select,textarea{font:inherit;box-sizing:border-box;max-width:100%;min-height:2.75rem}
input{min-width:0;flex:1}button{padding:.5rem .8rem;margin:.25rem;cursor:pointer}input,select{padding:.4rem}
button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,a:focus-visible,#project-heading:focus-visible{outline:3px solid Highlight;outline-offset:3px}
.board{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.6rem}.column{border:1px solid GrayText;padding:.5rem;border-radius:.5rem}.column article{padding:.4rem}textarea{width:100%;padding:.5rem}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%}.label{display:inline-block;border:1px solid GrayText;border-radius:.3rem;padding:.1rem .3rem;margin:.2rem}#status{min-height:1.5em}#invitation-code input{width:100%;font-family:monospace}li{margin:.5rem 0}
.project-help{border:1px solid GrayText;border-radius:.6rem;padding:.75rem;margin:1rem 0}.project-help summary{cursor:pointer;font-weight:650;line-height:1.5;padding:.6rem .25rem;min-block-size:2.75rem;box-sizing:border-box}.project-help p{margin:.35rem .25rem}.project-help summary:focus-visible,#issue-heading:focus-visible,#issue-comments-heading:focus-visible{outline:3px solid Highlight;outline-offset:3px}.project-help-badge{font-weight:650}
@media(max-width:60rem){.board{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:40rem){.board{grid-template-columns:1fr}header,main{padding:.7rem}fieldset,article{padding:.65rem}label{display:block}label input,label select{display:block;width:100%}button{margin:.3rem 0;width:100%}}`;
