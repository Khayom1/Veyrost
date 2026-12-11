// These checks measure a browser's access to five selected public pages only.
export const publicStatusPaths=Object.freeze({
 en:Object.freeze(["/","/services","/help","/brief","/projects"]),
 ru:Object.freeze(["/","/services-ru","/help-ru","/brief-ru","/projects"]),
 tg:Object.freeze(["/","/services-tg","/help-tg","/brief-tg","/projects"])
});
export async function checkPublicRoutes(language,fetcher=fetch,{signal,timeoutMs=5000}={}){
 if(!Object.hasOwn(publicStatusPaths,language))throw Error("Unsupported status language");
 return Promise.all(publicStatusPaths[language].map(async path=>{
  const unknown={path,state:"unverified",httpStatus:null};
  if(signal?.aborted)return unknown;
  const controller=new AbortController();
  let timer,settle;
  const aborted=new Promise(resolve=>{settle=resolve});
  const stop=()=>{controller.abort();settle(unknown)};
  signal?.addEventListener("abort",stop,{once:true});
  try{
   timer=setTimeout(stop,Number.isFinite(timeoutMs)?Math.max(0,Math.min(timeoutMs,5000)):5000);
   const request=Promise.resolve(fetcher(path,{method:"HEAD",credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:controller.signal})).then(r=>{
    const httpStatus=Number.isInteger(r?.status)&&r.status>=100&&r.status<=599?r.status:null;
    return {path,state:httpStatus===200?"reachable":httpStatus?"http-response":"unverified",httpStatus};
   }).catch(()=>unknown);
   return await Promise.race([request,aborted]);
  }catch{return unknown}
  finally{clearTimeout(timer);signal?.removeEventListener("abort",stop)}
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
 const cancel=root.querySelector("#cancel-public"),button=root.querySelector("#check-public"),summary=root.querySelector("#status-summary"),list=root.querySelector("#public-checks");
 if(!button||!summary||!list||!cancel)return;
 const rows=[...list.querySelectorAll("[data-check]")];
 if(rows.length!==publicStatusPaths[lang].length||rows.some((row,i)=>row.dataset.check!==publicStatusPaths[lang][i]||!row.querySelector(".check-result")))return;
 const c=copy[lang];let busy=false,controller=null,generation=0;
 const stopped={en:"Checks cancelled. No availability claim is made.",ru:"Проверка отменена. Доступность не подтверждена.",tg:"Санҷиш қатъ шуд. Дастрасӣ тасдиқ нашуд."}[lang];
 function finish(){busy=false;controller=null;button.disabled=false;cancel.disabled=true;list.setAttribute("aria-busy","false")}
 function stop(announce){if(!busy)return;generation++;controller?.abort();for(const row of rows){const result=row.querySelector(".check-result");result.dataset.state="unverified";result.textContent=c.unverified}summary.textContent=announce?stopped:"";finish()}
 button.disabled=false;cancel.addEventListener("click",()=>{stop(true);button.focus()});root.defaultView?.addEventListener("pagehide",()=>stop(false));
 button.addEventListener("click",async()=>{
  if(busy)return;
  busy=true;controller=new AbortController();const current=++generation;button.disabled=true;cancel.disabled=false;summary.textContent=c.checking;list.setAttribute("aria-busy","true");
  for(const row of rows){const result=row.querySelector(".check-result");result.dataset.state="checking";result.textContent=c.checking}
  try{
   const results=await checkPublicRoutes(lang,fetch,{signal:controller.signal});if(current!==generation)return;
   for(let i=0;i<rows.length;i++){
    const result=rows[i].querySelector(".check-result"),state=results[i];result.dataset.state=state.state;
    result.textContent=state.state==="reachable"?c.reachable:state.state==="http-response"?c.http(state.httpStatus):c.unverified;
   }
   const checkedAt=new Date();const locale=lang==="tg"?"tg-TJ":lang==="ru"?"ru-RU":"en";
   let time;try{time=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"medium"}).format(checkedAt)}catch{time=checkedAt.toISOString()}
   summary.textContent=c.summary(results.filter(r=>r.state==="reachable").length,results.length,time);
  }catch{
   if(current!==generation)return;
   for(const row of rows){const result=row.querySelector(".check-result");result.dataset.state="unverified";result.textContent=c.unverified}
   summary.textContent=c.failed;
  }finally{if(current===generation){const restoreFocus=root.activeElement===cancel;finish();if(restoreFocus)button.focus()}}
 });
}
if(typeof document!=="undefined")mountStatus();
