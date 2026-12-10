export const norm = value => String(value ?? "").normalize("NFKC").toLowerCase().trim();
const fold = value => norm(value).replace(/[ёқғҳҷӯӣ]/g,c=>({"ё":"е","қ":"к","ғ":"г","ҳ":"х","ҷ":"ч","ӯ":"у","ӣ":"и"})[c]);
const words = value => fold(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export function search(records, query) {
  const terms = [...new Set(words(query))];
  if (!terms.length) return [...records];
  return records.map((record,index)=>{
    const title=words(record.title), body=words([record.path,record.keywords].join(" "));
    let score=0;
    for(const term of terms){
      const points=title.includes(term)?8:title.some(word=>word.includes(term))?5:body.includes(term)?3:body.some(word=>word.includes(term))?1:0;
      if(!points)return {record,index,score:-1};
      score+=points;
    }
    return {record,index,score};
  }).filter(item=>item.score>=0).sort((a,b)=>b.score-a.score||a.index-b.index).map(item=>item.record);
}
export const safePath = path => typeof path==="string" && (path==="/" || /^\/?(?:[a-z0-9_-]+\/)*[a-z0-9_-]+(?:\.html)?$/i.test(path));
const localized = Object.freeze({"/services":{ru:"/services-ru",tg:"/services-tg"},"/help":{ru:"/help-ru",tg:"/help-tg"},"/brief":{ru:"/brief-ru",tg:"/brief-tg"}});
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
 return local?new URL(local,base).href:null;
}
export function searchTitle(record,language){
 const pieces=String(record.title??"").split(" · ");
 const i=language==="ru"?1:["tg","tj"].includes(language)?2:0;
 return pieces.length===3?pieces[i]:String(record.title??"");
}
