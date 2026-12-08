const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function eventKeys(rows){const count=new Map();return rows.map(row=>{const key=JSON.stringify([row.order_id,row.created_at,row.event_type,row.status_to??null]);const n=(count.get(key)||0)+1;count.set(key,n);return {...row,key:JSON.stringify([key,n])}})}
export function readKeys(raw){try{const x=JSON.parse(raw||"[]");return new Set(Array.isArray(x)?x.filter(v=>typeof v==="string"):[])}catch{return new Set()}}
export function mergeRead(raw,rows){return JSON.stringify([...new Set([...readKeys(raw),...rows.map(r=>r.key)])].slice(-500))}
export function orderHref(id){return uuid.test(id)?"/orders#order-"+id:"/orders#my-orders"}
export function normalizeLocale(v){return v==="tj"||v==="tg"?"tg":v==="ru"?"ru":"en"}
