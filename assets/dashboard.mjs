import {supabase} from "./veyrost-auth-client.mjs";
import {fetchCustomerDashboard,readSeen,markSeen,countUnread} from "./dashboard-core.mjs";
import {orderHref} from "./order-navigation.mjs";
const $=id=>document.getElementById(id);
const view=Object.fromEntries(["heading","orders-title","events-title","refresh","read","private-content","orders","events","unread","status","dashboard-home","dashboard-account","dashboard-orders","dashboard-limit","dashboard-read-note","dashboard-open-orders"].map(id=>[id,$(id)]));
const copy={
 en:{heading:"Customer dashboard",orders:"Recent orders",events:"Recent order activity",refresh:"Refresh",read:"Mark updates read on this device",emptyOrders:"No orders yet.",emptyEvents:"No recent activity.",unread:"Unread updates",auth:"Sign in and complete account verification to access your dashboard.",error:"Could not load your dashboard. Retry.",ready:"Dashboard updated.",loading:"Checking session and loading updates…",home:"Home",account:"Account",orderLink:"Orders",limit:"Showing up to 100 recent orders and 100 recent updates.",readNote:"Read markers stay on this device and are not synced to your account.",open:"Open My Orders",saveError:"Could not save read markers on this device.",saved:"Read markers saved on this device.",unknown:"Update",statuses:["Submitted","Reviewing","Accepted","In progress","Waiting for your reply","Completed","Rejected","Cancelled"],types:["Request received","Status updated","Message received"]},
 ru:{heading:"Личный кабинет",orders:"Недавние заказы",events:"Последние обновления",refresh:"Обновить",read:"Отметить прочитанными на этом устройстве",emptyOrders:"Пока нет заказов.",emptyEvents:"Пока нет обновлений.",unread:"Непрочитанные обновления",auth:"Войдите и завершите проверку аккаунта.",error:"Не удалось загрузить кабинет. Повторите попытку.",ready:"Кабинет обновлён.",loading:"Проверяем сеанс и загружаем обновления…",home:"Главная",account:"Аккаунт",orderLink:"Заказы",limit:"Показано до 100 недавних заказов и 100 обновлений.",readNote:"Отметки о прочтении хранятся на этом устройстве, а не синхронизируются с аккаунтом.",open:"Открыть «Мои заказы»",saveError:"Не удалось сохранить отметки на этом устройстве.",saved:"Отметки сохранены на этом устройстве.",unknown:"Обновление",statuses:["Отправлен","На рассмотрении","Принят","В работе","Ожидает вашего ответа","Завершён","Отклонён","Отменён"],types:["Заявка получена","Статус обновлён","Получено сообщение"]},
 tg:{heading:"Кабинети муштарӣ",orders:"Фармоишҳои охирин",events:"Навсозиҳои охирини фармоиш",refresh:"Навсозӣ",read:"Дар ин дастгоҳ хондашуда қайд кунед",emptyOrders:"Ҳоло фармоиш нест.",emptyEvents:"Ҳоло навсозӣ нест.",unread:"Навсозиҳои хонданашуда",auth:"Ба ҳисоб ворид шуда, тасдиқи онро анҷом диҳед.",error:"Кабинет бор нашуд. Дубора кӯшиш кунед.",ready:"Кабинет нав шуд.",loading:"Сессия ва навсозиҳо санҷида мешаванд…",home:"Саҳифаи асосӣ",account:"Ҳисоб",orderLink:"Фармоишҳо",limit:"То 100 фармоиш ва 100 навсозии охирин намоиш дода мешавад.",readNote:"Қайдҳои хондашуда танҳо дар ҳамин дастгоҳ мемонанд ва бо ҳисоб ҳамоҳанг намешаванд.",open:"Кушодани «Фармоишҳои ман»",saveError:"Қайдҳо дар ин дастгоҳ захира нашуданд.",saved:"Қайдҳо дар ин дастгоҳ захира шуданд.",unknown:"Навсозӣ",statuses:["Фиристода шуд","Дар баррасӣ","Қабул шуд","Дар иҷро","Интизори ҷавоби шумо","Анҷом ёфт","Рад шуд","Бекор шуд"],types:["Дархост қабул шуд","Ҳолат нав шуд","Паём расид"]}
};
let locale="en";try{locale=localStorage.getItem("veyrost-language")||"en"}catch{}
locale=locale==="tj"?"tg":locale;if(!Object.hasOwn(copy,locale))locale="en";
const t=copy[locale];document.documentElement.lang=locale;
for(const [id,key] of Object.entries({"heading":"heading","orders-title":"orders","events-title":"events","refresh":"refresh","read":"read","dashboard-home":"home","dashboard-account":"account","dashboard-orders":"orderLink","dashboard-limit":"limit","dashboard-read-note":"readNote","dashboard-open-orders":"open"}))view[id].textContent=t[key];
const statuses=["submitted","reviewing","accepted","in_progress","awaiting_customer","completed","rejected","cancelled"];
const types=["submitted","status_changed","message"];
const statusLabel=value=>t.statuses[statuses.indexOf(value)]||t.unknown;
const typeLabel=value=>t.types[types.indexOf(value)]||t.unknown;
const dateLabel=value=>{const date=new Date(value);return Number.isFinite(date.getTime())?date.toLocaleString(locale):"";};
let visibleOwner=null,observedOwner,generation=0,events=[];
function clearPrivate(){
  visibleOwner=null;events=[];view["private-content"].hidden=true;
  view.orders.replaceChildren();view.events.replaceChildren();view.unread.textContent="";
  view.read.disabled=true;
}
function list(id,items,empty){
  view[id].replaceChildren();
  for(const item of items.length?items:[{text:empty}]){
    const li=document.createElement("li");li.textContent=item.text;
    if(item.id){const a=document.createElement("a");a.href=orderHref(item.id);a.textContent=t.open;li.append(document.createTextNode(" · "),a);}
    view[id].append(li);
  }
}
function unread(){
  let seen=new Set();try{seen=readSeen(localStorage,visibleOwner)}catch{}
  view.unread.textContent=t.unread+": "+countUnread(events,seen);
}
async function load(){
  const epoch=++generation,expectedOwner=observedOwner,current=()=>epoch===generation&&view["private-content"].isConnected;
  clearPrivate();view.refresh.disabled=true;view.status.textContent=t.loading;
  view["private-content"].setAttribute("aria-busy","true");
  try{
    const result=await fetchCustomerDashboard(supabase,current,expectedOwner);
    if(!current())return;
    if(result.kind!=="ready"){view.status.textContent=t.auth;return;}
    visibleOwner=result.owner;events=result.events;
    const titles=new Map(result.orders.map(order=>[order.id,order.project_title]));
    list("orders",result.orders.map(order=>({id:order.id,text:[order.project_title,statusLabel(order.status)].filter(Boolean).join(" · ")})),t.emptyOrders);
    list("events",events.map(event=>({id:event.order_id,text:[dateLabel(event.created_at),titles.get(event.order_id),typeLabel(event.event_type),event.status_to?statusLabel(event.status_to):""].filter(Boolean).join(" · ")})),t.emptyEvents);
    unread();view.read.disabled=events.length===0;view.status.textContent=t.ready;
    view["private-content"].hidden=false;
  }catch{if(current())view.status.textContent=t.error;}
  finally{if(current()){view.refresh.disabled=false;view["private-content"].removeAttribute("aria-busy");}}
}
view.refresh.addEventListener("click",load);
view.read.addEventListener("click",()=>{
  if(!visibleOwner||view["private-content"].hidden)return;
  let saved=false;try{saved=markSeen(localStorage,visibleOwner,events)}catch{}
  if(saved){unread();view.status.textContent=t.saved;}else view.status.textContent=t.saveError;
});
window.addEventListener("storage",event=>{if(visibleOwner&&!view["private-content"].hidden&&event.key==="veyrost-dashboard-seen:v2:"+visibleOwner)unread();});
supabase.auth.onAuthStateChange((event,session)=>{
  const next=session?.user?.id||null;
  if(observedOwner===next&&event!=="SIGNED_OUT"&&event!=="USER_UPDATED"&&event!=="MFA_CHALLENGE_VERIFIED")return;
  observedOwner=next;const ticket=++generation;clearPrivate();view.refresh.disabled=false;
  view["private-content"].removeAttribute("aria-busy");
  view.status.textContent=next?t.loading:t.auth;
  if(next)setTimeout(()=>{if(ticket===generation)void load();},0);
});
void load();
