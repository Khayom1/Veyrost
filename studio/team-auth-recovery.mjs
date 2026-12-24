// A representation for existing failed browser callbacks, not an auth decision.
// Keep the status, credentials/cookie handling, and admission entirely upstream.
export const authRecoveryScript='/workspace-auth-recovery.js';
export const authRecoveryPage='/auth/callback';
const headers=Object.freeze({
 'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
 'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
});
const words={
 en:['Sign-in didn’t finish','Return to Studio and try again. If you still can’t open Studio, make sure your VEYROST Account has access.','Return to Studio'],
 tg:['Воридшавӣ анҷом наёфт','Ба Studio баргардед ва аз нав кӯшиш кунед. Агар боз нашавад, боварӣ ҳосил кунед, ки ҳисоби VEYROST-и шумо ба Studio дастрасӣ дорад.','Бозгашт ба Studio'],
 ru:['Не удалось завершить вход','Вернитесь в Studio и попробуйте ещё раз. Если снова не получится, убедитесь, что у вашей учётной записи VEYROST есть доступ к Studio.','Вернуться в Studio'],
};
function recoveryClient(copy){
 'use strict';
 const locale=x=>Object.hasOwn(copy,x)?x:null;
 let language=locale(navigator.language.slice(0,2))||'en';
 try{language=locale(sessionStorage.getItem('studio.locale'))||language}catch{}
 const [title,detail,action]=copy[language];
 document.documentElement.lang=language;
 document.title=title+' · VEYROST Studio';
 document.getElementById('recovery-title').textContent=title;
 document.getElementById('recovery-description').textContent=detail;
 const link=document.getElementById('studio-retry');
 link.textContent=action;
 link.href='/workspace-start#lang='+language;
}
export function authRecoveryAsset(req){
 return new Response(req.method==='HEAD'?null:'('+recoveryClient.toString()+')('+JSON.stringify(words)+');',{
  headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}
 });
}
export function presentAuthRecovery(response){
 if(![401,403].includes(response.status)||response.body||['location','content-encoding','www-authenticate'].some(k=>response.headers.has(k)))
  return response;
 const output=new Headers(response.headers);
 for(const [key,value] of Object.entries(headers))output.set(key,value);
 for(const key of ['content-length','etag','digest','content-digest','content-md5','repr-digest'])output.delete(key);
 output.set('Content-Type','text/html; charset=utf-8');
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<title>'+words.en[0]+' · VEYROST Studio</title><link rel="stylesheet" href="/workspace-start.css"></head>'+
  '<body><header><strong>VEYROST STUDIO</strong></header><main><section><h1 id="recovery-title">'+words.en[0]+'</h1>'+
  '<p id="recovery-description">'+words.en[1]+'</p><a id="studio-retry" class="shortcut" href="/workspace-start">'+words.en[2]+'</a>'+
  '</section></main><script defer src="'+authRecoveryScript+'"></script></body></html>',{status:response.status,statusText:response.statusText,headers:output});
}
