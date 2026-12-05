export const ARTICLE_LANGUAGE_STORAGE_KEY="veyrost-language";
export const ARTICLE_LANGUAGE_GROUPS=Object.freeze([
Object.freeze({en:"/posts/counterfactual-adversarial-self-critique-prompt-en.html",ru:"/posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html",tj:"/posts/counterfactual-adversarial-self-critique-prompt-tg.html"}),
Object.freeze({en:"/posts/three-phase-verification-prompt-en.html",ru:"/posts/trehfaznaya-verifikaciya-prompt-ru.html",tj:"/posts/three-phase-verification-prompt-tg.html"}),
Object.freeze({en:"/posts/chain-of-contradiction-prompt-technique-en.html",ru:"/posts/cepochka-protivorechiy-prompt-tehnika-ru.html",tj:"/posts/chain-of-contradiction-prompt-technique-tg.html"}),
Object.freeze({en:"/posts/devils-advocate-prompt-ai-self-critique-en.html",ru:"/posts/prompt-advokat-dyavola-samokritika-ii-ru.html",tj:"/posts/devils-advocate-prompt-ai-self-critique-tg.html"})]);
const SUPPORTED=new Set(["en","ru","tj"]);
export function normalizeArticleLocale(value){const v=String(value||"").trim().toLowerCase();if(v==="tg")return"tj";return SUPPORTED.has(v)?v:"en";}
function safeStorage(){try{return globalThis.localStorage||null;}catch{return null;}}
export function bindArticleLanguage({documentRef=typeof document==="undefined"?null:document,storage=safeStorage(),windowRef=typeof window==="undefined"?null:window}={}){
if(!documentRef)return{locale:"en",persist:()=>"en",redirected:false};
const current=normalizeArticleLocale(documentRef.documentElement?.lang),path=windowRef?.location?.pathname||"",group=ARTICLE_LANGUAGE_GROUPS.find(g=>Object.values(g).includes(path));
const read=()=>{try{return storage?.getItem?.(ARTICLE_LANGUAGE_STORAGE_KEY)||"";}catch{return"";}};
const persist=value=>{const locale=normalizeArticleLocale(value);try{storage?.setItem?.(ARTICLE_LANGUAGE_STORAGE_KEY,locale);}catch{}return locale;};
const saved=read(),selected=saved?normalizeArticleLocale(saved):current;if(!saved)persist(current);
if(group&&saved&&selected!==current){const target=group[selected];if(target&&windowRef?.location?.replace){windowRef.location.replace(target);return{locale:selected,persist,redirected:true};}}
for(const link of Array.from(documentRef.querySelectorAll?.("[data-article-locale]")||[])){const locale=normalizeArticleLocale(link?.dataset?.articleLocale);if(!SUPPORTED.has(locale))continue;if(locale===selected)link.setAttribute?.("aria-current","page");else link.removeAttribute?.("aria-current");link.addEventListener?.("click",()=>persist(locale));}
return{locale:selected,persist,redirected:false};}
if(typeof document!=="undefined")bindArticleLanguage({documentRef:document});
