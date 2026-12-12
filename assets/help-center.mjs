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
  ]
};
export function words(value){return String(value??'').normalize('NFKC').toLowerCase().replace(/[ёқғҳҷӯӣ]/g,c=>({'ё':'е','қ':'к','ғ':'г','ҳ':'х','ҷ':'ч','ӯ':'у','ӣ':'и'})[c]).replace(/[\u0300-\u036f]/g,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean);}
const STOP = new Set(["a","an","the","i","my","me","we","you","your","do","does","did","can","could","would","how","what","where","when","is","are","to","of","for","in","on","and","or","not","it","with","я","мне","мой","моя","мои","как","где","что","когда","ли","в","на","по","и","или","не","у","для","это","ман","маро","аз","ба","дар","бо","ва","ё","ки","чи","чӣ","чиро","чигуна","тавр","куҷо","кучо","кай","метавонам","кардам","кунам","шавад"].flatMap(words));
function queryWords(query){const tokens=words(query);const meaningful=tokens.filter(t=>!STOP.has(t));return [...new Set(meaningful.length?meaningful:tokens)];}
export function matchesHelp(text,query){const tokens=words(text);return queryWords(query).every(q=>tokens.some(t=>t===q||(q.length>=3&&t.includes(q))));}
export function rankHelp(guides,query){const tokens=queryWords(query);if(!tokens.length)return [...guides];const phrase=words(query);return guides.map((card,index)=>{const title=card.querySelector?.('h3')?.textContent??'';const keywords=card.dataset?.keywords??'';const alias=(ALIASES[card.id]??[]).join(' ');const fields=[words(title),words(keywords+' '+alias),words(card.textContent)];let score=phrase.length>1&&(' '+words(alias).join(' ')+' ').includes(' '+phrase.join(' ')+' ')?12:0;for(const q of tokens){let best=0;for(let i=0;i<fields.length;i++){const weight=[9,6,2][i];for(const t of fields[i]){if(t===q)best=Math.max(best,weight);else if(q.length>=3&&t.includes(q))best=Math.max(best,weight-1);}}if(!best)return {card,index,score:-1};score+=best;}return {card,index,score};}).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score||a.index-b.index).map(x=>x.card);}
export function mountHelp(root=document){
  const search=root.querySelector('#help-search');if(!search)return;
  const guides=[...root.querySelectorAll('[data-guide]')],links=[...root.querySelectorAll('#help-topics a')];
  const status=root.querySelector('#help-results'),clear=root.querySelector('#help-clear'),empty=root.querySelector('#help-empty');
  let visibleLinks=[];
  const render=()=>{
    const query=search.value??'',ranked=rankHelp(guides,query),active=new Set(ranked.map(card=>card.id));
    for(const card of guides)card.hidden=!active.has(card.id);
    for(const link of links)link.hidden=!active.has(link.hash.slice(1));
    const byId=new Map(links.map(link=>[link.hash.slice(1),link]));
    visibleLinks=ranked.map(card=>byId.get(card.id)).filter(Boolean);
    // Keep visual order and native Tab order identical; restore original order on clear.
    for(const card of ranked)card.parentElement?.append(card);
    for(const link of visibleLinks)link.parentElement?.append(link);
    const searching=words(query).length>0;
    status.textContent=searching?(active.size?status.dataset.count+' '+active.size:status.dataset.empty):'';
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
  search.addEventListener('input',render);
  search.addEventListener('keydown',event=>key(event));
  clear.addEventListener('click',reset);
  root.querySelector('#help-reset')?.addEventListener('click',reset);
  for(const link of links)link.addEventListener('keydown',event=>key(event,visibleLinks.indexOf(link)));
  render();
  const copyStatus=root.querySelector('#copy-status');
  for(const button of root.querySelectorAll('[data-copy]')){
    button.hidden=false;
    button.addEventListener('click',async()=>{
      const source=root.getElementById(button.dataset.copy);if(!source)return;
      try{await navigator.clipboard.writeText(source.value);copyStatus.textContent=copyStatus.dataset.done;}
      catch{source.focus();source.select();copyStatus.textContent=copyStatus.dataset.manual;}
    });
  }
}
if (typeof document!=='undefined') mountHelp();
