// Local-only search. No network, storage, telemetry or query URL parameters.
const ALIASES = {
  "services": [
    "website web site mobile application app android telegram bot automation software development build create",
    "сайт вебсайт приложение разработка создать бот автоматизация программа",
    "сомона сайт вебсайт барнома барномасозӣ сохтан бот телеграм автоматизатсия"
  ],
  "scope": [
    "mvp prototype first version minimum viable product demo scope features brief",
    "мвп прототип первая версия минимальный продукт объем функционал бриф",
    "мвп прототип намуна версияи аввал ҳаҷми кор функсия бриф"
  ],
  "pricing": [
    "how much cost quote pricing price payment budget deadline timeline duration vrc credits",
    "сколько стоит стоимость расценки оплата платеж бюджет срок длительность врс баллы",
    "чанд пул чанд сомонӣ арзиш қимат нарх нархнома пардохт буҷа муҳлат мӯҳлат вақт врс хол"
  ],
  "order": [
    "place order submit request start project application form new order brief",
    "оформить заказать заказ заявка подать создать проект форма бриф",
    "фармоиш додан фармоиш кардан дархост фиристодан супориш заявка заказ варақа форма бриф"
  ],
  "tracking": [
    "where is my order order status track progress pending moderator response reply questionnaire",
    "где мой заказ статус отслеживание проверка заявки модератор ответ анкета",
    "фармоиши ман куҷост ҳолати фармоиш пайгирӣ статус модератор ҷавоб анкета заказ"
  ],
  "signin": [
    "log in login sign in signup register registration create account google oauth gmail email cannot log in",
    "вход войти авторизация логин регистрация зарегистрироваться создать аккаунт гугл почта не могу войти",
    "воридшавӣ даромадан дохил шудан сабти ном регистрация аккаунт ҳисоб гугл почта вход логин"
  ],
  "recovery": [
    "forgot password reset password verification code otp code not received missing email resend recover access",
    "забыл пароль восстановить сбросить пароль код подтверждения не пришел код письмо спам повторно otp",
    "парол пароль рамз фаромӯш барқарор кардан барқароркунии рамз код наомад код намеояд почта спам тасдиқ otp"
  ],
  "delivery": [
    "handover deliver delivery hosting domain support maintenance source files after completion",
    "сдача передача результата исходники файлы хостинг домен поддержка обслуживание после завершения",
    "супоридан натиҷа баъди анҷом дастгирӣ нигоҳдорӣ файлҳо хостинг домен"
  ],
  "privacy": [
    "privacy personal data confidential secret api key card password verification code safe share",
    "конфиденциальность персональные данные секрет ключ карты безопасность приватность",
    "махфият маълумоти шахсӣ сирр калид корт амният маълумоти махфӣ"
  ],
  "open-source": [
    "open source opensource free public request community noncommercial",
    "открытый исходный код опенсорс бесплатно публичная заявка сообщество",
    "кушода ройгон дархости оммавӣ манбаи кушода опенсорс ҷомеа"
  ],
  "data-export": [
    "export account data download personal information copy json portability download my information",
    "выгрузка экспорт скачать данные аккаунта копия персональные сведения переносимость",
    "содирот боргирӣ маълумоти ҳисоб нусха маълумоти шахсӣ зеркашӣ"
  ],
  "data-deletion": [
    "delete account close account erase account remove account request deletion erasure",
    "удалить аккаунт закрыть аккаунт запрос удаление учётная запись стереть",
    "ҳазфи ҳисоб нест кардани ҳисоб бастани ҳисоб дархост ҳазф"
  ],
  "account-security": [
    "mfa 2fa authenticator two factor security sessions devices revoke sign out",
    "двухфакторная аутентификация аутентификатор безопасность сессия сеанс устройства завершить",
    "тасдиқи дуомила амният ҳисоб сессия дастгоҳ қатъи сессия"
  ],
  "studio-workspace": [
    "studio code editor workspace repository import export zip json IDE source files",
    "студия редактор кода рабочая среда репозиторий импорт экспорт исходники",
    "студия муҳити корӣ муҳаррир код файлҳои манбаъ воридот содирот"
  ]
};
export function words(value){return String(value??'').normalize('NFKC').toLowerCase().replace(/[ёқғҳҷӯӣ]/g,c=>({'ё':'е','қ':'к','ғ':'г','ҳ':'х','ҷ':'ч','ӯ':'у','ӣ':'и'})[c]).replace(/[\u0300-\u036f]/g,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean);}
const STOP = new Set(["a","an","the","i","my","me","we","you","your","do","does","did","can","could","would","how","what","where","when","is","are","to","of","for","in","on","and","or","not","it","with","я","мне","мой","моя","мои","как","где","что","когда","ли","в","на","по","и","или","не","у","для","это","ман","маро","аз","ба","дар","бо","ва","ё","ки","чи","чӣ","чиро","чигуна","тавр","куҷо","кучо","кай","метавонам","кардам","кунам","шавад"].flatMap(words));
function queryWords(query){const tokens=words(query);const meaningful=tokens.filter(t=>!STOP.has(t));return [...new Set(meaningful.length?meaningful:tokens)];}
// Only bounded one-edit corrections, and only after exact/prefix search fails.
const MAX_QUERY=100;
function nearWord(a,b){
  if(a.length<4||b.length<4||Math.abs(a.length-b.length)>1)return false;
  if(a.length===b.length){
    const diff=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i])diff.push(i);
    return diff.length===1||(diff.length===2&&diff[1]===diff[0]+1&&a[diff[0]]===b[diff[1]]&&a[diff[1]]===b[diff[0]]);
  }
  const [short,long]=a.length<b.length?[a,b]:[b,a];
  let i=0;while(i<short.length&&short[i]===long[i])i++;
  return short.slice(i)===long.slice(i+1);
}
function queryState(query){
  const input=String(query??"");
  return {input,tokens:input.length>MAX_QUERY?[]:queryWords(input),valid:input.length<=MAX_QUERY};
}
export function matchesHelp(text,query){
  const state=queryState(query);if(!state.valid)return false;
  if(!state.tokens.length)return !state.input.trim();
  const tokens=words(text);
  return state.tokens.every(q=>tokens.some(t=>t===q||(q.length>=3&&t.includes(q))));
}
function indexHelp(guides){
 return guides.map((card,index)=>{
  const title=card.querySelector?.("h3")?.textContent??"";
  const keywords=card.dataset?.keywords??"";
  const alias=(Object.hasOwn(ALIASES,card.id)?ALIASES[card.id]:[]).join(" ");
  return {card,index,fields:[words(title),words(keywords+" "+alias),words(card.textContent)]};
 });
}
export function prepareHelpSearch(guides){const cards=[...guides],entries=indexHelp(cards);return query=>searchHelp(cards,query,entries)}
export function searchHelp(guides,query,prepared){
  const {input,tokens,valid}=queryState(query);
  if(!valid)return {cards:[],corrected:false};
  if(!tokens.length)return {cards:input.trim()?[]:[...guides],corrected:false};
  const entries=prepared||indexHelp(guides);
  const rank=fuzzy=>entries.map(({card,index,fields})=>{
    let score=0, corrections=0;
    for(const q of tokens){
      let best=0, correction=false;
      for(let i=0;i<fields.length;i++){
        const weight=[9,6,2][i];
        for(const t of fields[i]){
          const points=t===q?weight:q.length>=3&&t.includes(q)?weight-1:fuzzy&&nearWord(q,t)?0.5/(i+1):0;
          if(points>best){best=points;correction=points<1;}
        }
      }
      if(!best)return {card,index,score:-1};
      if(correction)corrections++;
      if(corrections>1)return {card,index,score:-1};
      score+=best;
    }
    return {card,index,score};
  }).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score||a.index-b.index).map(x=>x.card);
  const exact=rank(false);if(exact.length)return {cards:exact,corrected:false};
  const approximate=rank(true);
  return {cards:approximate,corrected:approximate.length>0};
}
export function rankHelp(guides,query){return searchHelp(guides,query).cards;}
export function mountHelp(root=document){
  const search=root.querySelector('#help-search');if(!search)return;
  const guides=[...root.querySelectorAll('[data-guide]')],links=[...root.querySelectorAll('#help-topics a')];
  const status=root.querySelector('#help-results'),clear=root.querySelector('#help-clear'),empty=root.querySelector('#help-empty');
  if(!status||!clear||!root.querySelector("#help-search-ui"))return;
  const localSearch=prepareHelpSearch(guides);
  const byId=new Map(links.map(link=>[link.hash.slice(1),link]));
  let visibleLinks=[];
  const render=()=>{
    const query=search.value??'',result=localSearch(query),ranked=result.cards,active=new Set(ranked.map(card=>card.id));
    for(const card of guides)card.hidden=!active.has(card.id);
    for(const link of links)link.hidden=!active.has(link.hash.slice(1));
    visibleLinks=ranked.map(card=>byId.get(card.id)).filter(Boolean);
    // Keep visual order and native Tab order identical; restore original order on clear.
    for(const card of ranked)card.parentElement?.append(card);
    for(const link of visibleLinks)link.parentElement?.append(link);
    const searching=String(query).trim().length>0;
    status.textContent=searching?(active.size?status.dataset.count+' '+active.size+(result.corrected&&status.dataset.approximate?' · '+status.dataset.approximate:''):status.dataset.empty):'';
    if(empty)empty.hidden=!searching||active.size>0;
  };
  const reset=()=>{search.value='';render();search.focus();};
  const key=(event,index=-1)=>{
    if(event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    if(event.key==='Escape'){event.preventDefault();reset();return;}
    if(!visibleLinks.length)return;
    let next;
    if(index===-1){if(event.key==='ArrowDown'||event.key==='Enter')next=0;else if(event.key==='ArrowUp')next=visibleLinks.length-1;}
    else if(event.key==='ArrowDown')next=Math.min(index+1,visibleLinks.length-1);
    else if(event.key==='ArrowUp'){if(index===0){event.preventDefault();search.focus();return;}next=index-1;}
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=visibleLinks.length-1;
    if(next!==undefined){event.preventDefault();visibleLinks[next].focus();}
  };
  root.querySelector('#help-search-ui').hidden=false;
  search.addEventListener('input',event=>{if(!event?.isComposing)render();});
  search.addEventListener('compositionend',render);
  search.addEventListener('keydown',event=>key(event));
  clear.addEventListener('click',reset);
  root.querySelector('#help-reset')?.addEventListener('click',reset);
  for(const link of links)link.addEventListener('keydown',event=>key(event,visibleLinks.indexOf(link)));
  // A fragment names a public guide, never a query. Reveal a hidden target on history navigation.
  const revealFragment=()=>{
    const hash=root.defaultView?.location?.hash;
    if(!hash)return;
    const card=guides.find(item=>'#'+item.id===hash);
    if(card?.hidden){search.value='';render();card.scrollIntoView?.({block:'start'});}
  };
  root.defaultView?.addEventListener('hashchange',revealFragment);
  root.defaultView?.addEventListener('pagehide',()=>{search.value='';render();});
  render();
  // Controls are present in the first layout but enabled only after initialization.
  search.disabled=false;
  clear.disabled=false;
  const copyStatus=root.querySelector('#copy-status');
  for(const button of root.querySelectorAll('[data-copy]')){
    button.hidden=false;
    button.addEventListener('click',async()=>{
      const id=button.dataset.copy;if(!/^format-[123]$/.test(id))return;
      const source=root.getElementById(id);if(!source||!copyStatus)return;
      try{await navigator.clipboard.writeText(source.value);copyStatus.textContent=copyStatus.dataset.done;}
      catch{source.focus();source.select();copyStatus.textContent=copyStatus.dataset.manual;}
    });
  }
}
if (typeof document!=='undefined') mountHelp();
