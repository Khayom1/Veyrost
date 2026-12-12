export const norm = value => String(value ?? "").normalize("NFKC").toLowerCase().trim();
const fold = value => norm(value).replace(/[ёқғҳҷӯӣ]/g,c=>({"ё":"е","қ":"к","ғ":"г","ҳ":"х","ҷ":"ч","ӯ":"у","ӣ":"и"})[c]);
const words = value => fold(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const containsPhrase=(haystack,needle)=>needle.length>0&&haystack.some((_,i)=>needle.every((term,j)=>haystack[i+j]===term));
// Editorial aliases represent alternate names of the same destination.
const titleGroups=record=>[...String(record.title??"").split(" · "),...(Array.isArray(record.titleAliases)?record.titleAliases:[])].map(words);
// Only immutable, explicitly prepared index records are cached. Never cache queries.
const preparedTokens=new WeakMap();
function tokenizeRecord(record){
 const groups=titleGroups(record);
 return {groups,title:groups.flat(),body:words([record.path,record.keywords].join(" ")),metadata:[words(record.path),words(record.keywords)]};
}
const tokensFor=record=>preparedTokens.get(record)||tokenizeRecord(record);
export function prepareSearchRecords(records){
 return Object.freeze(records.map(record=>{
  const copy=Object.freeze({...record,...(Array.isArray(record.titleAliases)?{titleAliases:Object.freeze([...record.titleAliases])}:{})});
  preparedTokens.set(copy,tokenizeRecord(copy));
  return copy;
 }));
}
// One edit or adjacent transposition, only for sufficiently long terms.
function nearWord(term, word) {
  if (term.length < 4 || word.length < 4 || Math.abs(term.length-word.length)>1) return false;
  if(term.length===word.length){
    const differences=[];
    for(let i=0;i<term.length;i++)if(term[i]!==word[i])differences.push(i);
    if(differences.length===1)return true;
    if(differences.length!==2)return false;
    const [a,b]=differences;
    return b===a+1&&term[a]===word[b]&&term[b]===word[a];
  }
  const [short,long]=term.length<word.length?[term,word]:[word,term];
  let i=0;
  while(i<short.length&&short[i]===long[i])i++;
  return short.slice(i)===long.slice(i+1);
}
// Remove only common question scaffolding after literal matching fails.
// Keep negations and domain terms; never substitute a query with a remote request.
const QUESTION_WORDS=new Set(words("how what where when can could would do does did i my me please a an the to of for in on is are как где что когда можно могу мне мой моя мои пожалуйста в на по для чи чӣ тавр чигуна чӣгуна куҷо кай ман маро метавонам кунам кардан аз ба дар бо"));
export function searchDetailed(records, query) {
  const input = String(query ?? "");
  // Bound programmatic callers as well as the HTML maxlength controls.
  if (input.length > 160) return {results:[],mode:"none"};
  const routeMatch=publishedRouteMatch(records,input);
  if(routeMatch!==null)return {results:routeMatch,mode:routeMatch.length?"route":"none"};
  const terms = [...new Set(words(input))];
  // A blank query opens the command list; punctuation alone is not a query.
  if (!terms.length) return norm(input) ? {results:[],mode:"none"} : {results:[...records],mode:"browse"};
  const rank = (queryTerms,fuzzy) => records.map((record,index)=>{
    const {title,body,groups}=tokensFor(record);
    let score=0,corrections=0;
    for(const term of queryTerms){
      const points=title.includes(term)?8:title.some(word=>word.includes(term))?5:body.includes(term)?3:body.some(word=>word.includes(term))?1:fuzzy&&title.some(word=>nearWord(term,word))?0.5:fuzzy&&body.some(word=>nearWord(term,word))?0.25:0;
      if(!points)return {record,index,score:-1};
      if(points<1&&++corrections>1)return {record,index,score:-1};
      score+=points;
    }
    // Tie-break multi-word queries by a contiguous title phrase, without displacing stronger literal matches.
    if(queryTerms.length>1&&groups.some(tokens=>containsPhrase(tokens,queryTerms)))score+=0.125;
    return {record,index,score};
  }).filter(item=>item.score>=0).sort((a,b)=>b.score-a.score||a.index-b.index).map(item=>item.record);
  const exact=rank(terms,false);
  if(exact.length)return {results:exact,mode:"exact"};
  const reduced=terms.filter(term=>!QUESTION_WORDS.has(term));
  const changed=reduced.length>0&&reduced.length<terms.length;
  if(changed){const normalized=rank(reduced,false);if(normalized.length)return {results:normalized,mode:"normalized"};}
  const intent=matchLocalIntent(records,input);
  if(intent.length)return {results:intent,mode:"intent"};
  const corrected=rank(changed?reduced:terms,true);
  return {results:corrected,mode:corrected.length?"typo":"none"};
}
export function search(records,query){return searchDetailed(records,query).results;}
export const safePath = path => typeof path==="string" && path===path.trim() && (path==="/" || /^\/?(?:[a-z0-9_-]+\/)*[a-z0-9_-]+(?:\.html)?$/i.test(path));
const localized = Object.freeze({"/services":{ru:"/services-ru",tg:"/services-tg"},"/help":{ru:"/help-ru",tg:"/help-tg"},"/status":{ru:"/status-ru",tg:"/status-tg"},"/brief":{ru:"/brief-ru",tg:"/brief-tg"}, "research.html":{ru:"/research-ru",tg:"/research-tg"}, "request-help.html":{ru:"/request-help-ru",tg:"/request-help-tg"}, "person.html":{ru:"/person-ru",tg:"/person-tg"}, "posts/chain-of-contradiction-prompt-technique-en.html":{ru:"/posts/cepochka-protivorechiy-prompt-tehnika-ru",tg:"/posts/chain-of-contradiction-prompt-technique-tg"}, "posts/counterfactual-adversarial-self-critique-prompt-en.html":{ru:"/posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru",tg:"/posts/counterfactual-adversarial-self-critique-prompt-tg"}, "posts/devils-advocate-prompt-ai-self-critique-en.html":{ru:"/posts/prompt-advokat-dyavola-samokritika-ii-ru",tg:"/posts/devils-advocate-prompt-ai-self-critique-tg"}, "posts/three-phase-verification-prompt-en.html":{ru:"/posts/trehfaznaya-verifikaciya-prompt-ru",tg:"/posts/three-phase-verification-prompt-tg"}});
export function localizeSearchPath(path, language){
  if(!safePath(path))return null;
  const locale=language==="tj"?"tg":language;
  return Object.hasOwn(localized,path) && Object.hasOwn(localized[path],locale)?localized[path][locale]:path;
}
export const themeValue = value => ["light","dark","system"].includes(value)?value:"dark";

// Only the exact first-party Studio origin is allowed outside portal-relative routes.
export function searchDestination(path, language, base){
 if(path==="https://studio.veyrost.com/")return path;
 const local=localizeSearchPath(path,language);
 if(!local)return null;
 // Resolve to the canonical browser route; storage aliases otherwise cause a redirect.
 const absolute=local.startsWith("/")?local:"/"+local;
 const route=/\/index\.html$/i.test(absolute)?absolute.slice(0,-10):absolute.replace(/\.html$/i,"").replace(/^\/project-/, "/projects/");
 try{
   const origin=new URL(base);
   if(!["http:","https:"].includes(origin.protocol)||origin.username||origin.password)return null;
   return new URL(route,origin).href;
 }catch{return null;}
}
export function searchTitle(record,language){
 const pieces=String(record.title??"").split(" · ");
 const i=language==="ru"?1:["tg","tj"].includes(language)?2:0;
 return pieces.length===3?pieces[i]:String(record.title??"");
}

export function searchDescription(record,language){
 const parts=typeof record?.description==="string"?record.description.split(" · "):[];
 if(parts.length!==3||parts.some(part=>!part.trim()))return "";
 return parts[language==="ru"?1:["tg","tj"].includes(language)?2:0];
}
// Categories are explicit editorial metadata, not inferred from queries or browsing history.
export const SEARCH_CATEGORIES=Object.freeze(["all","services","projects","account","company","research"]);
export function searchCategoryDetailed(records,query,category="all"){
 if(!SEARCH_CATEGORIES.includes(category))return {results:[],mode:"none"};
 return searchDetailed(category==="all"?records:records.filter(r=>r.category===category),query);
}
export function searchInCategory(records,query,category="all"){return searchCategoryDetailed(records,query,category).results;}
// Suggestions complete a published localized page title; never echo arbitrary input or store it.
export function searchSuggestions(records,query,language,category="all"){
 return suggestionsFromResults(searchInCategory(records,query,category),query,language);
}
function suggestionsFromResults(results,query,language){
 const input=String(query??"");const q=words(input);
 if(input.length>160||fold(input).length<2||!q.length||q.some(w=>w.length>80))return [];
 const suggestions=[];const seen=new Set();
 for(const record of results){
  const title=searchTitle(record,language),tokens=words(title);
  if(fold(title)===fold(input)||seen.has(title))continue;
  const prefix=tokens.some((word,i)=>q.every((term,j)=>j===q.length-1?tokens[i+j]?.startsWith(term):tokens[i+j]===term));
  if(!prefix)continue;
  seen.add(title);suggestions.push(title);if(suggestions.length===4)break;
 }
 return suggestions;
}

// Advanced local search: literal phrases and public-only scope; no query operators, regex or remote API.
export const SEARCH_MODES=Object.freeze(["all-words","phrase"]);
export const SEARCH_SCOPES=Object.freeze(["all","public"]);
export const ACCOUNT_TOOL_PATHS=Object.freeze(["account.html","orders.html","dashboard.html","studio.html"]);
function isAccountTool(path){
 if(path==="https://studio.veyrost.com/")return false;
 return typeof path==="string"&&/^\/?(?:account|orders|dashboard|moderator|studio)(?:\.html)?\/?$/i.test(path);
}
export function advancedSearch(records,query,{category="all",mode="all-words",scope="all"}={}){
 if(!SEARCH_CATEGORIES.includes(category)||!SEARCH_MODES.includes(mode)||!SEARCH_SCOPES.includes(scope))return {results:[],mode:"none"};
 const eligible=records.filter(r=>(category==="all"||r.category===category)&&(scope==="all"||!isAccountTool(r.path)));
 if(mode==="all-words")return searchDetailed(eligible,query);
 const input=String(query??"");
 if(input.length>160)return {results:[],mode:"none"};
 const terms=words(input);
 if(!terms.length)return norm(input)?{results:[],mode:"none"}:{results:eligible,mode:"browse"};
 const matches=eligible.map((record,index)=>{
  const tokenized=tokensFor(record);
  const title=tokenized.groups.some(tokens=>containsPhrase(tokens,terms));
  const metadata=tokenized.metadata.some(tokens=>containsPhrase(tokens,terms));
  return {record,index,score:title?2:metadata?1:0};
 }).filter(r=>r.score).sort((a,b)=>b.score-a.score||a.index-b.index).map(r=>r.record);
 return {results:matches,mode:matches.length?"phrase":"none"};
}
export function correctedTitle(records,query,language,options={}){
 return correctionFromMatch(advancedSearch(records,query,options),query,language);
}
function correctionFromMatch(matched,query,language){
 if(matched.mode!=="typo")return null;
 // Offer a published title only if a unique title or editorial alias is one edit away.
 const q=words(query);
 const nearTitle=t=>q.length===t.length&&q.length>0&&q.filter((word,i)=>word!==t[i]).length===1&&q.every((word,i)=>word===t[i]||nearWord(word,t[i]));
 const titles=[...new Set(matched.results.filter(record=>[searchTitle(record,language),...(Array.isArray(record.titleAliases)?record.titleAliases:[])].map(words).some(nearTitle)).map(record=>searchTitle(record,language)))];
 return titles.length===1?titles[0]:null;
}

// A single ranked result feeds the visible list, completions and correction. No cache of query text.
export function searchPresentation(records,query,language,options={}){
 const match=advancedSearch(records,query,options);
 const correction=correctionFromMatch(match,query,language);
 const suggestions=options.mode==="phrase"?[]:suggestionsFromResults(match.results,query,language);
 if(correction&&!suggestions.includes(correction))suggestions.unshift(correction);
 return {...match,correction,suggestions};
}

// Recognize an exact published portal route. Never fetch pasted URLs, follow query strings,
// accept credentials or use an external website as a search target.
export function publishedRouteMatch(records,input){
 const raw=String(input??"").trim();
 if(!/^(?:\/|https?:\/\/)/i.test(raw))return null;
 try{
  if(raw.startsWith("//")||raw.includes("\\")||/[\x00-\x20%?#]/.test(raw)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(raw)||raw.length>160)return [];
  const target=new URL(raw,"https://veyrost.com/");
  if(target.username||target.password||target.port||target.search||target.hash||target.protocol!=="https:")return [];
  const origin=target.origin==="https://studio.veyrost.com"?target.origin:target.hostname==="veyrost.com"||target.hostname==="www.veyrost.com"?"https://veyrost.com":null;
  if(!origin)return [];
  const route=target.pathname.replace(/\/index\.html$/i,"/").replace(/\.html$/i,"").replace(/^\/project-/,"/projects/");
  // Normalize only the trailing slash of a validated first-party route, not its origin.
  const comparable=value=>value?.replace(/\/$/,"");
  const canonical=comparable(origin+route);
  return records.filter(record=>["en","ru","tg"].some(lang=>comparable(searchDestination(record.path,lang,"https://veyrost.com/"))===canonical));
 }catch{return []}
}
// Curated multilingual intentions only when literal retrieval fails. No embeddings,
// external inference, web crawling or user profiling.
const INTENTS=Object.freeze([
 {path:"/privacy",phrases:["digital footprint","цифровой след","изи рақамӣ"]},
 {path:"/help",phrases:["file a complaint","подать жалобу","арз кардан","can't sign in","не удаётся войти","ворид шуда наметавонам"]},
 {path:"orders.html",phrases:["request progress","ход заявки","пешрафти дархост"]},
 {path:"/brief",phrases:["scope of work","техническое задание","супориши техникӣ"]},
 {path:"/status",phrases:["is the site down","сайт не работает","сомона кор намекунад"]}
]);
export function matchLocalIntent(records,input){
 const phrase=words(input).join(" ");
 const matched=INTENTS.filter(intent=>intent.phrases.some(text=>words(text).join(" ")===phrase));
 if(matched.length!==1)return [];
 return records.filter(record=>record.path===matched[0].path);
}

// Fixed editorial catalog: never infer account state or provider availability.
export const APP_CATEGORIES=Object.freeze(["all","build","account","help"]);
export const APP_CATALOG=Object.freeze({
  "studio": {
    "category": "build",
    "en": "Edit code in your browser.",
    "ru": "Редактируйте код в браузере.",
    "tg": "Кодро дар браузер нависед."
  },
  "services": {
    "category": "build",
    "en": "Explore development services and limits.",
    "ru": "Услуги разработки и ограничения.",
    "tg": "Хизматрасонӣ ва маҳдудиятҳои таҳия."
  },
  "orders": {
    "category": "account",
    "en": "Submit and track requests with an account.",
    "ru": "Подача и отслеживание заявок через аккаунт.",
    "tg": "Ирсол ва пайгирии дархостҳо бо ҳисоб."
  },
  "projects": {
    "category": "build",
    "en": "Explore published project profiles.",
    "ru": "Опубликованные профили проектов.",
    "tg": "Шиносоӣ бо лоиҳаҳои нашршуда."
  },
  "account": {
    "category": "account",
    "en": "Sign in and manage your account.",
    "ru": "Вход и управление аккаунтом.",
    "tg": "Воридшавӣ ва идораи ҳисоб."
  },
  "help": {
    "category": "help",
    "en": "Guides, troubleshooting and feedback drafts.",
    "ru": "Руководства, помощь и черновики отзывов.",
    "tg": "Дастурҳо, ҳалли мушкилот ва пешнависи пешниҳод."
  },
  "research": {
    "category": "help",
    "en": "Read published research articles.",
    "ru": "Опубликованные исследовательские статьи.",
    "tg": "Мақолаҳои таҳқиқотии нашршуда."
  },
  "privacy": {
    "category": "help",
    "en": "Understand data handling and privacy choices.",
    "ru": "Обработка данных и настройки приватности.",
    "tg": "Коркарди маълумот ва интихоби махфият."
  },
  "settings": {
    "category": "account",
    "en": "Open workspace settings.",
    "ru": "Настройки рабочей области.",
    "tg": "Танзимоти муҳити корӣ."
  }
});
export function appCatalogEntry(id,language){
 if(!Object.hasOwn(APP_CATALOG,id))return null;
 const entry=APP_CATALOG[id],key=language==="tj"?"tg":language;
 return {category:entry.category,description:["en","ru","tg"].includes(key)?entry[key]:entry.en};
}
export function appMatchesCategory(id,category){
 return Object.hasOwn(APP_CATALOG,id)&&APP_CATEGORIES.includes(category)&&(category==="all"||APP_CATALOG[id].category===category);
}
