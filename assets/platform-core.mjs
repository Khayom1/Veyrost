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
const localized = Object.freeze(Object.fromEntries(["services","help","brief","research","request-help","person"].map(name=>["/"+name,{ru:"/"+name+"-ru",tg:"/"+name+"-tg"}])));
export const normalizeLocale = language => language==="tj"?"tg":["en","ru","tg"].includes(language)?language:"en";
export function searchDisplayTitle(record,language){
  const parts=String(record.title).split(" · ");
  const locale=normalizeLocale(language);
  return !record.locale&&parts.length===3?parts[["en","ru","tg"].indexOf(locale)]:record.title;
}
export function localizeSearchPath(path, language){
  if(!safePath(path))return null;
  const locale=normalizeLocale(language);
  return Object.hasOwn(localized,path) && Object.hasOwn(localized[path],locale)?localized[path][locale]:path;
}
export const themeValue = value => ["light","dark","system"].includes(value)?value:"dark";
