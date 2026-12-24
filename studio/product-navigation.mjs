const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
 'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
export function productNavigation(request,{publicProfiles=false,publicGit=false,gitImport=false,workspaceOnboarding=false}={}){
 const path=new URL(request.url).pathname;
 if(path==='/product-navigation.js')return new Response('('+navigation.toString()+')();',{headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}});
 if(path==='/product-navigation.css')return new Response(css,{headers:{...headers,'Content-Type':'text/css; charset=utf-8'}});
 const links=[
  ...(workspaceOnboarding===true?[['/workspace-start','onboarding','Get started in Studio']]:[]),
  ['/git-repositories','repositories','Repositories'],['/git-workspace','workspace','Git workspace'],
  ...(gitImport===true?[['/git-import','gitImport','Import a private Git bundle']]:[]),
  ['/git-editor','editor','Canonical Git editor'],['/git-collaboration','review','Code review and access'],['/organizations','organizations','Organizations and teams'],
  ['/inbox','inbox','Private activity inbox'],['/projects','projects','Projects and issues'],['/discussions','discussions','Discussions'],['/profile','profile','Developer profile'],
  ['/git-publication','publication','Git publication controls'],
  ...(publicGit?[['/public-repositories','publicGit','Public Git snapshots']]:[]),
  ...(publicProfiles?[['/developers','developers','Public developer directory']]:[])
 ];
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<title>VEYROST Studio</title><link rel="stylesheet" href="/product-navigation.css"></head><body><header><a href="/">VEYROST Studio</a>'+
  '<label><span id="languageLabel">Language</span> <select id="language" aria-labelledby="languageLabel"'+(workspaceOnboarding===true?' data-use-studio-locale="true"':'')+'><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></label></header>'+
  '<main><h1 id="heading">Developer workspace</h1><p id="intro">Manage repositories and work with your organization.</p>'+
  '<nav aria-label="Workspace" id="navigation"><ul>'+links.map(([url,id,label])=>'<li><a id="'+id+'" href="'+url+'">'+label+'</a></li>').join('')+'</ul></nav>'+
  '<form action="/auth/start" method="post"><button id="login" type="submit">Sign in with Account</button></form>'+
  '<button id="logout" type="button">Sign out of Studio</button><p id="status" role="status" aria-live="polite"></p></main>'+
  '<script src="/product-navigation.js" defer></script></body></html>',{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}
const css=':root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:64rem;margin:auto;padding:1rem}'+
 'header{display:flex;justify-content:space-between;align-items:center;gap:1rem}h1,p,a,li{overflow-wrap:anywhere}nav ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}'+
 'nav a{display:block;border:1px solid GrayText;border-radius:.5rem;padding:1rem;min-height:2.75rem}button,select{font:inherit;max-width:100%;min-height:2.75rem;padding:.5rem}button{margin:.5rem 0}'+
 'button:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid Highlight;outline-offset:3px}#status{min-height:1.5em}@media(max-width:40rem){header{flex-wrap:wrap}nav ul{grid-template-columns:1fr}button{width:100%}}';
function navigation(){
 const $=id=>document.getElementById(id),language=$('language');
 const words={
  languageLabel:['Language','Язык','Забон'],
  heading:['Developer workspace','Среда разработчика','Муҳити таҳиягар'],
  intro:['Manage repositories and work with your organization.','Управляйте репозиториями и работайте с организацией.','Репозиторийҳоро идора кунед ва бо ташкилот ҳамкорӣ намоед.'],
  onboarding:['Get started in Studio','Начало работы в Studio','Оғози кор дар Studio'],
  repositories:['Repositories','Репозитории','Репозиторийҳо'],workspace:['Git workspace','Рабочая область Git','Муҳити Git'],
  editor:['Canonical Git editor','Редактор канонического Git','Муҳаррири Git-и аслӣ'],
  gitImport:['Import a private Git bundle','Импорт приватного пакета Git','Ворид кардани бастаи хусусии Git'],
  inbox:['Private activity inbox','Личная лента активности','Паёмдони хусусии фаъолият'],
  publication:['Git publication controls','Управление публикацией Git','Идоракунии нашри Git'],
  publicGit:['Public Git snapshots','Публичные снимки Git','Нусхаҳои оммавии Git'],
  review:['Code review and access','Рецензирование кода и доступ','Баррасии код ва дастрасӣ'],
  organizations:['Organizations and teams','Организации и команды','Ташкилотҳо ва дастаҳо'],
  projects:['Projects and issues','Проекты и задачи','Лоиҳаҳо ва масъалаҳо'],discussions:['Discussions','Обсуждения','Муҳокимаҳо'],
  profile:['Developer profile','Профиль разработчика','Профили таҳиягар'],
  developers:['Public developer directory','Открытый каталог разработчиков','Феҳристи оммавии таҳиягарон'],
  login:['Sign in with Account','Войти через Account','Воридшавӣ тавассути Account'],logout:['Sign out of Studio','Выйти из Studio','Баромадан аз Studio']
 };
 const feedback={
  signedOut:['Signed out of Studio.','Вы вышли из Studio.','Шумо аз Studio баромадед.'],
  unconfirmed:['Sign-out could not be confirmed. Retry.','Выход не подтверждён. Повторите.','Баромадан тасдиқ нашуд. Такрор кунед.']
 };
 let epoch=0,pending=null,statusKey=null;
 const index=()=>Math.max(0,['en','ru','tg'].indexOf(language.value));
 function showStatus(key){statusKey=key;$('status').textContent=feedback[key]?.[index()]??'';}
 function translate(){document.documentElement.lang=language.value;for(const [id,labels]of Object.entries(words))if($(id))$(id).textContent=labels[index()];
  $('navigation').ariaLabel=words.heading[index()];showStatus(statusKey);}
 language.value=['ru','tg'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 const shareLocale=language.dataset.useStudioLocale==='true';
 if(shareLocale){try{const saved=sessionStorage.getItem('studio.locale');if(['en','ru','tg'].includes(saved))language.value=saved}catch{}}
 language.onchange=()=>{if(shareLocale){try{sessionStorage.setItem('studio.locale',language.value)}catch{}}translate()};
 $('logout').onclick=async()=>{
  if(pending)return;
  const controller=new AbortController(),generation=epoch;pending=controller;$('logout').disabled=true;
  const timer=setTimeout(()=>controller.abort(),8000);
  try{
   const response=await fetch('/auth/logout',{method:'POST',credentials:'same-origin',redirect:'error',signal:controller.signal});
   if(generation!==epoch)return;
   showStatus([204,401].includes(response.status)?'signedOut':'unconfirmed');
  }catch{if(generation===epoch)showStatus('unconfirmed');}
  finally{clearTimeout(timer);if(pending===controller){pending=null;$('logout').disabled=false;}}
 };
 window.addEventListener('pagehide',()=>{epoch++;pending?.abort();pending=null;$('logout').disabled=false;showStatus(null);});
 translate();
}
