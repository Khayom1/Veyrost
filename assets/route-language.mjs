const ROUTES=Object.freeze({person:{en:"person.html",ru:"person-ru.html",tj:"person-tg.html"}});
const normalize=value=>{const v=String(value||"").trim().toLowerCase();return v==="tg"?"tj":Object.hasOwn({en:1,ru:1,tj:1},v)?v:"en";};
const root=document.documentElement;
const group=root.dataset.localeGroup||"";
const routes=ROUTES[group];
if(routes){
 const current=normalize(root.dataset.pageLocale||root.lang);
 let saved="";try{saved=localStorage.getItem("veyrost-language")||"";}catch{}
 // The requested locale is a stable public document, not a preference redirect.
 if(!saved){try{localStorage.setItem("veyrost-language",current);}catch{}}
 document.addEventListener("click",event=>{
  const link=event.target?.closest?.(".language-menu a[hreflang]");
  if(!link)return;
  const next=normalize(link.getAttribute("hreflang"));
  try{localStorage.setItem("veyrost-language",next);}catch{}
 });
}
