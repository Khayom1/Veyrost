const ROUTES=Object.freeze({en:"research.html",ru:"research-ru.html",tj:"research-tg.html"});
const normalize=value=>{const v=String(value||"").trim().toLowerCase();return v==="tg"?"tj":Object.hasOwn(ROUTES,v)?v:"en";};
const root=document.documentElement;
const routeLocale=normalize(root.lang);
let preference="";
try{preference=localStorage.getItem("veyrost-language")||"";}catch{}
// The explicit language route is authoritative, even when a different preference exists.
document.documentElement.lang=routeLocale==="tj"?"tg":routeLocale;
if(!preference){try{localStorage.setItem("veyrost-language",routeLocale);}catch{}}
document.addEventListener("click",event=>{
 const link=event.target?.closest?.(".research-language-switch a[hreflang]");
 if(!link)return;
 const next=normalize(link.getAttribute("hreflang"));
 try{localStorage.setItem("veyrost-language",next);}catch{}
});
