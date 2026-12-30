// The only handoff is an exact client-side language fragment. No API request,
// cookie, browser storage, private identifiers or caller-controlled destination.
export function bindTeamLanguage(select){
 const parse=hash=>/^#lang=(en|ru|tg)$/.exec(hash)?.[1]||null;
 const initial=parse(window.location.hash);if(!initial)return;
 const allowed=new Set(['/','/workspace','/workspace-start','/organizations','/projects','/discussions']);
 function set(locale,replace){
  if(!['en','ru','tg'].includes(locale))return;
  select.value=locale;
  const label={en:'Language',ru:'Язык',tg:'Забон'}[locale];
  select.setAttribute('aria-label',label);
  const caption=select.parentElement?.querySelector('[data-studio-language-label]');if(caption)caption.textContent=label;
  for(const link of document.querySelectorAll('header a[href]')){
   const raw=link.getAttribute('href'),index=raw.indexOf('#'),path=index<0?raw:raw.slice(0,index);
   if(!allowed.has(path)||(index>=0&&!parse(raw.slice(index))))continue;
   link.setAttribute('href',(path==='/'?'/workspace':path)+'#lang='+locale);
   if(link.hasAttribute('data-team-organization-label'))link.textContent='VEYROST Studio · '+{en:'Organizations',ru:'Организации',tg:'Ташкилотҳо'}[locale];
  }
  if(replace)try{history.replaceState(null,'',window.location.pathname+'#lang='+locale)}catch{}
 }
 set(initial,false);select.addEventListener('change',()=>set(select.value,true));
}
