const formatter=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Dushanbe",year:"numeric",month:"2-digit",day:"2-digit"});
export function getDushanbeDate(now=new Date()){
 const parts=Object.fromEntries(formatter.formatToParts(now).map(({type,value})=>[type,value]));
 return parts.year+"-"+parts.month+"-"+parts.day;
}
export function syncOrderDeadline(input,now=new Date()){
 const minimum=getDushanbeDate(now);
 if(input&&input.min!==minimum)input.min=minimum;
 return minimum;
}
