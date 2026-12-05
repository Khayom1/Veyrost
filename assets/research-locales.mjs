const ROUTES=Object.freeze({en:"research.html",ru:"research-ru.html",tj:"research-tg.html"});
const normalize=value=>{const v=String(value||"").trim().toLowerCase();return v==="tg"?"tj":Object.hasOwn(ROUTES,v)?v:"en";};
const root=document.documentElement;
const routeLocale=normalize(root.lang);
let preference="";
try{preference=localStorage.getItem("veyrost-language")||"";}catch{}
const selected=preference?normalize(preference):routeLocale;
document.documentElement.lang=selected==="tj"?"tg":selected;
if(!preference){try{localStorage.setItem("veyrost-language",selected);}catch{}}
if(preference&&selected!==routeLocale){location.replace(ROUTES[selected]);}
document.addEventListener("click",event=>{
 const link=event.target?.closest?.(".research-language-switch a[hreflang]");
 if(!link)return;
 const next=normalize(link.getAttribute("hreflang"));
 try{localStorage.setItem("veyrost-language",next);}catch{}
});
