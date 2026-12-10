// These checks measure a browser's access to five selected public pages only.
export const publicStatusPaths=Object.freeze({
 en:Object.freeze(["/","/services","/help","/brief","/projects"]),
 ru:Object.freeze(["/","/services-ru","/help-ru","/brief-ru","/projects"]),
 tg:Object.freeze(["/","/services-tg","/help-tg","/brief-tg","/projects"])
});
export async function checkPublicRoutes(language,fetcher=fetch){
 if(!Object.hasOwn(publicStatusPaths,language))throw Error("Unsupported status language");
 return Promise.all(publicStatusPaths[language].map(async path=>{
  try{
   const r=await fetcher(path,{method:"HEAD",credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(5000)});
   const httpStatus=Number.isInteger(r.status)&&r.status>=100&&r.status<=599?r.status:null;
   return {path,state:httpStatus===200?"reachable":httpStatus?"http-response":"unverified",httpStatus};
  }catch{return {path,state:"unverified",httpStatus:null}}
 }));
}
const copy={
 en:{checking:"Checking selected public pages…",reachable:"Responded (HTTP 200)",http:n=>"HTTP response "+n+" — not verified",unverified:"Not verified from this browser",summary:(n,total,time)=>n+" of "+total+" pages returned HTTP 200. Checked: "+time+".",failed:"Checks could not finish. No availability claim is made."},
 ru:{checking:"Проверяем выбранные публичные страницы…",reachable:"Ответ получен (HTTP 200)",http:n=>"Ответ HTTP "+n+" — не подтверждено",unverified:"Не подтверждено из этого браузера",summary:(n,total,time)=>n+" из "+total+" страниц ответили HTTP 200. Проверено: "+time+".",failed:"Не удалось завершить проверку. Доступность не подтверждена."},
 tg:{checking:"Саҳифаҳои интихобшуда санҷида мешаванд…",reachable:"Ҷавоб гирифтем (HTTP 200)",http:n=>"Ҷавоби HTTP "+n+" — тасдиқ нашуд",unverified:"Аз ин браузер тасдиқ нашуд",summary:(n,total,time)=>n+" аз "+total+" саҳифа HTTP 200 баргардонд. Вақти санҷиш: "+time+".",failed:"Санҷиш анҷом наёфт. Дастрасӣ тасдиқ нашуд."}
};
export function mountStatus(root=document){
 const lang=root.documentElement.lang;
 if(!Object.hasOwn(copy,lang))return;
 const button=root.querySelector("#check-public"),summary=root.querySelector("#status-summary"),list=root.querySelector("#public-checks");
 if(!button||!summary||!list)return;
 const rows=[...list.querySelectorAll("[data-check]")];
 if(rows.length!==publicStatusPaths[lang].length||rows.some((row,i)=>row.dataset.check!==publicStatusPaths[lang][i]||!row.querySelector(".check-result")))return;
 const c=copy[lang];let busy=false;
 button.disabled=false;
 button.addEventListener("click",async()=>{
  if(busy)return;
  busy=true;button.disabled=true;summary.textContent=c.checking;list.setAttribute("aria-busy","true");
  for(const row of rows){const result=row.querySelector(".check-result");result.dataset.state="checking";result.textContent=c.checking}
  try{
   const results=await checkPublicRoutes(lang);
   for(let i=0;i<rows.length;i++){
    const result=rows[i].querySelector(".check-result"),state=results[i];result.dataset.state=state.state;
    result.textContent=state.state==="reachable"?c.reachable:state.state==="http-response"?c.http(state.httpStatus):c.unverified;
   }
   const checkedAt=new Date();const locale=lang==="tg"?"tg-TJ":lang==="ru"?"ru-RU":"en";
   let time;try{time=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"medium"}).format(checkedAt)}catch{time=checkedAt.toISOString()}
   summary.textContent=c.summary(results.filter(r=>r.state==="reachable").length,results.length,time);
  }catch{
   for(const row of rows){const result=row.querySelector(".check-result");result.dataset.state="unverified";result.textContent=c.unverified}
   summary.textContent=c.failed;
  }finally{list.setAttribute("aria-busy","false");busy=false;button.disabled=false}
 });
}
if(typeof document!=="undefined")mountStatus();
