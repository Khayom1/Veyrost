export const norm=x=>String(x??"").normalize("NFKC").toLowerCase().trim();
export function search(records,q){const terms=norm(q).split(/\s+/).filter(Boolean);return records.map(r=>({r,t:norm(r.title),s:norm([r.path,r.keywords,r.title].join(" "))})).filter(x=>terms.every(t=>x.s.includes(t))).sort((a,b)=>terms.reduce((n,t)=>n+Number(b.t.includes(t))-Number(a.t.includes(t)),0)).map(x=>x.r);}
export const safePath=p=>typeof p==="string"&&(p==="/"||/^\/?(?:[a-z0-9_-]+\/)*[a-z0-9_-]+(?:\.html)?$/i.test(p));
export const themeValue=v=>["light","dark","system"].includes(v)?v:"dark";
