// Client validation is a usability layer. RLS, triggers and constraints remain authoritative.
const services = new Set(["website","web_app","mobile_app","telegram_bot","automation_ai","design","audit","other"]);
const currencies = new Set(["TJS","USD"]);
const MAX_CENTS = 999999999999;
function budget(value) {
  if (value === "") return {ok:true,cents:null};
  if (typeof value !== "string" || !/^(?:\d{1,10}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return {ok:false};
  const [whole,fraction=""] = value.split(".");
  const cents = Number(whole||"0")*100+Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(cents)&&cents<=MAX_CENTS?{ok:true,cents}:{ok:false};
}
function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
export function validateOrderFields(fields,today) {
  if (!fields||!services.has(fields.service)||!currencies.has(fields.currency)) return {ok:false,reason:"service"};
  const lo=budget(fields.min),hi=budget(fields.max);
  if (!lo.ok||!hi.ok||(lo.cents!==null&&hi.cents!==null&&hi.cents<lo.cents)) return {ok:false,reason:"budget"};
  const contact=typeof fields.contact==="string"?fields.contact.trim():"";
  const method=fields.method;
  const valid=method==="email"?/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact):method==="telegram"?/^@?[A-Za-z0-9_]{5,32}$/.test(contact):method==="phone"&&/^\+?[\d\s().-]{7,25}$/.test(contact)&&contact.replace(/\D/g,"").length>=7&&contact.replace(/\D/g,"").length<=15;
  if (!valid||contact.length>180) return {ok:false,reason:"contact"};
  const title=typeof fields.title==="string"?fields.title.trim():"";
  const details=typeof fields.details==="string"?fields.details.trim():"";
  if (title.length<3||title.length>140||details.length<30||details.length>5000) return {ok:false,reason:"project"};
  if (fields.deadline!==""&&(!validDate(fields.deadline)||!validDate(today)||fields.deadline<today)) return {ok:false,reason:"date"};
  return {ok:true,payload:{preferred_contact:method,contact_value:contact,service_type:fields.service,project_title:title,description:details,budget_min:lo.cents===null?null:lo.cents/100,budget_max:hi.cents===null?null:hi.cents/100,budget_currency:fields.currency,deadline:fields.deadline||null}};
}
// Invalidates stale promises even when a user switches A → B → A.
export function createCustomerSessionGate() {
  let owner=null,generation=0,active=null;
  const current=token=>!!token&&!!owner&&token.owner===owner&&token.generation===generation;
  const snapshot=()=>({owner,generation});
  return {
    changeOwner(next){next=next||null;if(owner===next)return false;owner=next;generation++;active=null;return true;},
    snapshot,current,
    beginOrder(){if(!owner||active)return null;active=snapshot();return active;},
    pending(){return active!==null;},
    finishOrder(token){if(!current(token)||active!==token)return false;active=null;return true;}
  };
}
