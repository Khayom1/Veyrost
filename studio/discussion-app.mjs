import {bindTeamLanguage} from './team-language.mjs';
import {createDiscussionStore,validDiscussionAction} from './discussion-store.mjs';
import {createCollaborationStore,collaborationIdentity,validCollaborationAction} from './collaboration-store.mjs';
import {readBoundedUtf8Body} from './cloud-repository-admission.mjs';
import {discussionClient} from './discussion-client.mjs';

const headers=Object.freeze({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
const codes={ACCESS_DENIED:403,INVALID_ARGUMENTS:400,CONFLICT:409,CAPACITY:429,UNAVAILABLE:503,INTEGRITY:503};
const json=(status,data)=>{
 const body=JSON.stringify(data);
 return new TextEncoder().encode(body).length>131072?new Response(null,{status:503,headers}):
  new Response(body,{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
};
async function bounded(work){
 let timer;
 try{return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Unavailable')),3500)})])}
 finally{clearTimeout(timer)}
}
export function createDiscussionApp({enabled=false,store,organizations,verifyBrowserSession,admit}={}){
 if(enabled&&(typeof store?.run!=='function'||typeof organizations?.run!=='function'||typeof verifyBrowserSession!=='function'||typeof admit!=='function'))
  throw Error('Private discussion admission required');
 return async req=>{
  if(enabled!==true)return new Response(null,{status:503,headers});
  const url=new URL(req.url);
  if(url.origin!=='https://studio.veyrost.com'||url.search||req.url.length>2048)return new Response(null,{status:404,headers});
  if(url.pathname==='/api/discussions'){
   if(req.method!=='POST'||req.headers.get('origin')!==url.origin||req.headers.has('authorization')||
    (req.headers.has('sec-fetch-site')&&!['same-origin','none'].includes(req.headers.get('sec-fetch-site'))))return json(403,{error:'ACCESS_DENIED'});
   if(req.headers.has('content-encoding')||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||''))return json(400,{error:'INVALID_ARGUMENTS'});
   try{
    if(await bounded(()=>admit(req))!==true)return json(429,{error:'CAPACITY'});
    const identity=collaborationIdentity(await bounded(()=>verifyBrowserSession(req.headers.get('cookie'),{reportWorkspaceQuota:true})));
    if(!identity)return json(401,{error:'ACCESS_DENIED'});
    const body=await readBoundedUtf8Body(req,{maxBytes:6144,deadlineMs:3000});
    if(!body.ok)return json(body.status,{error:body.code});
    let v;try{v=JSON.parse(body.value)}catch{return json(400,{error:'INVALID_ARGUMENTS'})}
    const live=()=>!req.signal.aborted;
    if(v&&Object.keys(v).length===1&&v.action==='organizations'){
     return json(200,await organizations.run(identity,{action:'list'},live));
    }
    if(v&&Object.keys(v).length===2&&v.action==='organization'&&validCollaborationAction({action:'get',orgId:v.orgId})){
     const detail=await organizations.run(identity,{action:'get',orgId:v.orgId},live);
     return json(200,{subjectId:identity.ownerId,organization:detail.organization,members:detail.members,
      teams:detail.teams.map(t=>({id:t.id,name:t.name,manage:t.manage}))});
    }
    if(!validDiscussionAction(v))return json(400,{error:'INVALID_ARGUMENTS'});
    return json(200,await store.run(identity,v,live));
   }catch(error){const code=Object.hasOwn(codes,error?.code)?error.code:'UNAVAILABLE';return json(codes[code],{error:code})}
  }
  if(req.method!=='GET'||!['/discussions','/discussion.js','/discussion.css'].includes(url.pathname))return new Response(null,{status:404,headers});
  if(url.pathname==='/discussion.js')return new Response('('+discussionClient.toString()+')('+bindTeamLanguage.toString()+');',{headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}});
  if(url.pathname==='/discussion.css')return new Response(css,{headers:{...headers,'Content-Type':'text/css; charset=utf-8'}});
  return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 };
}
export function createStudioDiscussionBackend({enabled=false,pool,gateway,admit}={}){
 if(!enabled)return Object.freeze({fetch:createDiscussionApp()});
 if(typeof gateway?.verifyLiveSession!=='function'||typeof gateway?.verifyBrowserSession!=='function')throw Error('Account-bound Studio gateway required');
 const options={pool,verifyLiveSession:gateway.verifyLiveSession};
 const store=createDiscussionStore(options),organizations=createCollaborationStore(options);
 return Object.freeze({store,fetch:createDiscussionApp({enabled:true,store,organizations,admit,verifyBrowserSession:gateway.verifyBrowserSession})});
}
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<title>Discussions · VEYROST Studio</title><link rel="stylesheet" href="/discussion.css"></head><body><header><a href="/organizations">VEYROST Studio</a>'+
 '<label><span data-studio-language-label>Language</span> <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></label></header>'+
 '<main><h1 id="heading">Private discussions</h1><p id="scope"></p><p id="status" role="status" aria-live="polite"></p><button id="refresh" type="button">Refresh</button><button id="follow" type="button" aria-pressed="true" hidden>Automatic chat updates</button><span id="live-status" role="status" aria-live="polite"></span>'+
 '<section id="discussion-recovery" aria-labelledby="discussion-recovery-heading" hidden></section><p id="identity"></p><section id="organizations"></section><section id="channels"></section><section id="channel-create"></section>'+
 '<section id="channel-settings"></section><section id="search"></section><section id="messages" aria-label="Messages"></section>'+
 '<div id="discussion-post-announcement" role="status" aria-live="polite" aria-atomic="true" class="visually-hidden"></div><section id="composer"></section>'+
 '<section id="reports"></section><section id="blocks"></section><section id="audit"></section></main><script src="/discussion.js" defer></script></body></html>';
const css=':root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:64rem;margin:auto;padding:1rem}'+
 'header{display:flex;justify-content:space-between;align-items:center;gap:1rem}h1,h2,h3,p,li,pre{overflow-wrap:anywhere}'+
 '#discussion-channels-title:focus-visible,#discussion-channel-title:focus-visible{outline:3px solid Highlight;outline-offset:3px}'+
 'fieldset,article{min-width:0;border:1px solid GrayText;border-radius:.5rem;margin:1rem 0;padding:1rem}label{display:block;margin:.5rem 0}'+
 'button,input,select,textarea{font:inherit;box-sizing:border-box;max-width:100%;min-height:2.75rem}input,textarea{width:100%;padding:.5rem}textarea{min-height:6rem}'+
 'button{padding:.5rem .8rem;margin:.25rem;cursor:pointer}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,a:focus-visible{outline:3px solid Highlight;outline-offset:3px}'+
 'pre{white-space:pre-wrap;font:inherit}#status{min-height:1.5em}small{display:block}'+
 '.visually-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}'+
 '#discussion-recovery:not([hidden]){border:1px solid GrayText;border-radius:.65rem;padding:.8rem;margin:.8rem 0}'+
 '#discussion-recovery h2{margin-block-start:0}#discussion-recovery a{display:inline-flex;align-items:center;min-height:2.75rem;margin:.25rem .55rem}'+
 '#discussion-recovery-heading:focus-visible,#discussion-list-heading:focus-visible,#discussion-post-status:focus-visible{outline:3px solid Highlight;outline-offset:3px}'+
 '@media(max-width:40rem){header,main{padding:.7rem}article,fieldset{padding:.6rem}button{width:100%;margin:.3rem 0}}';
