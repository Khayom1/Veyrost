// Optional shell layer for a reviewed Studio host that already has the exact
// private runtime or authenticated ingress deployed. Not a deployment entrypoint.
const origin='https://studio.veyrost.com';
const workspace='/workspace-start';
const sheet='/workspace-entry.css',script='/workspace-entry.js';
const copy={
 tg:['Гузаштан ба фазои хусусӣ','Фазои хусусии Studio','Лоиҳаҳои шахсӣ ва кори дастаҷамъӣ барои ҳисобҳои дорои иҷозати Studio. Файлҳои меҳмонӣ дар ҳамин дастгоҳ мемонанд.','Гузаштан ба Studio-и хусусӣ'],
 ru:['Перейти к закрытому пространству','Закрытое пространство Studio','Личные проекты и командная работа для аккаунтов с доступом к Studio. Гостевые файлы остаются на этом устройстве.','Перейти в закрытую Studio'],
 en:['Skip to private workspace','Private Studio workspace','Personal projects and teamwork for accounts with Studio access. Guest files stay on this device.','Continue to private Studio']
};
const region='studio-private-entry';
const styles=`
#studio-entry-skip{position:fixed;inset-block-start:.45rem;inset-inline-start:.55rem;z-index:1000;background:var(--surface);color:var(--text);
 padding:.65rem .8rem;border:2px solid var(--accent);border-radius:.4rem;clip-path:inset(50%);overflow-wrap:anywhere;max-inline-size:calc(100% - 1.1rem)}
#studio-entry-skip:focus{clip-path:none}
#studio-private-entry{display:flex;align-items:center;justify-content:space-between;gap:.6rem 1rem;flex-wrap:wrap;
 margin:0 0 1rem;padding:clamp(.75rem,3vw,1.15rem);border:1px solid currentColor;border-radius:.75rem;background:var(--panel);
 scroll-margin-block-start:4.5rem;overflow-wrap:anywhere}
#studio-private-entry h2{font-size:1.1rem;line-height:1.25;margin:0 0 .2rem}
#studio-private-entry p{margin:0;color:var(--muted);max-inline-size:43rem}
#studio-private-open{display:inline-flex;align-items:center;justify-content:center;min-block-size:44px;min-inline-size:44px;max-inline-size:100%;
 padding:.5rem .75rem;border:1px solid var(--accent);border-radius:.45rem;background:var(--surface);color:var(--text);font-weight:700;text-align:center}
#studio-private-entry:focus-visible,#studio-private-open:focus-visible,#studio-entry-skip:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media (max-width:33rem){#studio-private-open{inline-size:100%}}
@media (forced-colors:active){#studio-private-entry,#studio-private-open,#studio-entry-skip{border-color:CanvasText}}
`;
function syncLocale(labels){
 const root=document.documentElement,ids=['studio-entry-skip','studio-private-title','studio-private-description','studio-private-open'];
 const nodes=ids.map(id=>document.getElementById(id));
 if(nodes.some(node=>!node))return;
 function translate(){
  const lang=Object.hasOwn(labels,root.lang)?root.lang:'tg';
  nodes.forEach((node,index)=>{node.textContent=labels[lang][index];});
  nodes[3].href='/workspace-start#lang='+lang;
 }
 translate();
 new MutationObserver(translate).observe(root,{attributes:true,attributeFilter:['lang']});
}
const client='('+syncLocale.toString()+')('+JSON.stringify(copy)+');';
const skip='<a id="studio-entry-skip" href="#'+region+'">'+copy.tg[0]+'</a>';
const card='<section id="'+region+'" aria-labelledby="studio-private-title" tabindex="-1"><div><h2 id="studio-private-title">'+copy.tg[1]+
 '</h2><p id="studio-private-description">'+copy.tg[2]+'</p></div><a id="studio-private-open" href="'+workspace+'#lang=tg">'+copy.tg[3]+'</a></section>';
const includesOnce=(s,p)=>s.indexOf(p)>=0&&s.indexOf(p)===s.lastIndexOf(p);
const assetHeaders=Object.freeze({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
 'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin'});
async function reveal(response){
 if(response.status!==200||response.redirected||!/^text\/html(?:;|$)/i.test(response.headers.get('content-type')||'')||
  response.headers.has('content-encoding')||response.headers.has('set-cookie'))return response;
 const html=await response.clone().text();
 const handoff='<details id="new-project-options"';
 if(!['</head>','<body>',handoff].every(p=>includesOnce(html,p))||html.includes('id="'+region+'"'))return response;
 const result=html.replace('</head>','<link rel="stylesheet" href="'+sheet+'"><script defer src="'+script+'"></script></head>')
  .replace('<body>','<body>'+skip).replace(handoff,card+handoff);
 const headers=new Headers(response.headers);
 for(const key of ['Content-Length','ETag','Content-MD5','Content-Digest','Digest','Repr-Digest'])headers.delete(key);
 headers.set('Cache-Control','private, no-store');
 return new Response(result,{status:200,headers});
}
export function createStudioGuestEntry({enabled=false,guest,team,ownsTeamPath}={}){
 if(typeof guest?.fetch!=='function'||typeof enabled!=='boolean')throw Error('Existing guest runtime and exact feature switch required');
 // Do not clone/wrap responses or touch a binding when the feature is off.
 if(!enabled)return guest;
 if(typeof team?.fetch!=='function'||typeof ownsTeamPath!=='function'||ownsTeamPath(workspace)!==true||
  ['/',sheet,script,'/studio.css','/studio.js','/boot.js','/about','/robots.txt'].some(p=>ownsTeamPath(p)===true))
  throw Error('Exact private Studio route binding required');
 return Object.freeze({async fetch(request,...rest){
  const u=new URL(request.url),method=request.method,path=u.pathname;
  if(u.origin!==origin||u.hash||u.username||u.password)return guest.fetch(request,...rest);
  if((path===sheet||path===script)&&!u.search&&['HEAD','GET'].includes(method)){
   const css=path===sheet;
   return new Response(method==='HEAD'?null:css?styles:client,{headers:{...assetHeaders,
    'Content-Type':css?'text/css; charset=utf-8':'text/javascript; charset=utf-8'}});
  }
  if(ownsTeamPath(path)===true)return team.fetch(request,...rest);
  const response=await guest.fetch(request,...rest);
  if(method!=='GET'||path!=='/'||u.search)return response;
  try{return await reveal(response);}catch{return response;}
 }});
}
