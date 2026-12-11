export const norm = value => String(value ?? "").normalize("NFKC").toLowerCase().trim();
const fold = value => norm(value).replace(/[ёқғҳҷӯӣ]/g,c=>({"ё":"е","қ":"к","ғ":"г","ҳ":"х","ҷ":"ч","ӯ":"у","ӣ":"и"})[c]);
const words = value => fold(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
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
export function search(records, query) {
  const input = String(query ?? "");
  // Bound programmatic callers as well as the HTML maxlength controls.
  if (input.length > 160) return [];
  const terms = [...new Set(words(input))];
  // A blank query opens the command list; punctuation alone is not a query.
  if (!terms.length) return norm(input) ? [] : [...records];
  const rank = fuzzy => records.map((record,index)=>{
    const title=words(record.title), body=words([record.path,record.keywords].join(" "));
    let score=0;
    for(const term of terms){
      const points=title.includes(term)?8:title.some(word=>word.includes(term))?5:body.includes(term)?3:body.some(word=>word.includes(term))?1:fuzzy&&title.some(word=>nearWord(term,word))?0.5:fuzzy&&body.some(word=>nearWord(term,word))?0.25:0;
      if(!points)return {record,index,score:-1};
      score+=points;
    }
    return {record,index,score};
  }).filter(item=>item.score>=0).sort((a,b)=>b.score-a.score||a.index-b.index).map(item=>item.record);
  const exact=rank(false);
  return exact.length?exact:rank(true);
}
export const safePath = path => typeof path==="string" && path===path.trim() && (path==="/" || /^\/?(?:[a-z0-9_-]+\/)*[a-z0-9_-]+(?:\.html)?$/i.test(path));
const localized = Object.freeze({"/services":{ru:"/services-ru",tg:"/services-tg"},"/help":{ru:"/help-ru",tg:"/help-tg"},"/brief":{ru:"/brief-ru",tg:"/brief-tg"}, "research.html":{ru:"/research-ru",tg:"/research-tg"}, "request-help.html":{ru:"/request-help-ru",tg:"/request-help-tg"}, "person.html":{ru:"/person-ru",tg:"/person-tg"}, "posts/chain-of-contradiction-prompt-technique-en.html":{ru:"/posts/cepochka-protivorechiy-prompt-tehnika-ru",tg:"/posts/chain-of-contradiction-prompt-technique-tg"}, "posts/counterfactual-adversarial-self-critique-prompt-en.html":{ru:"/posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru",tg:"/posts/counterfactual-adversarial-self-critique-prompt-tg"}, "posts/devils-advocate-prompt-ai-self-critique-en.html":{ru:"/posts/prompt-advokat-dyavola-samokritika-ii-ru",tg:"/posts/devils-advocate-prompt-ai-self-critique-tg"}, "posts/three-phase-verification-prompt-en.html":{ru:"/posts/trehfaznaya-verifikaciya-prompt-ru",tg:"/posts/three-phase-verification-prompt-tg"}});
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
 const route=absolute==="/index.html"?"/":absolute.replace(/\.html$/i,"").replace(/^\/project-/, "/projects/");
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
