import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const cases=[{"p":"services.html","description":"VEYROST focuses on its own digital products. Custom software development is planned; new orders are not accepted.","question":"Can I place a new order?","answer":"No. New custom software development orders are paused.","local":"Local project brief"},{"p":"services-ru.html","description":"VEYROST развивает собственные цифровые продукты. Заказная разработка запланирована; новые заказы не принимаются.","question":"Можно ли оформить новый заказ?","answer":"Нет. Приём новых заказов на разработку приостановлен.","local":"Локальное описание проекта"},{"p":"services-tg.html","description":"VEYROST маҳсулоти рақамии худро таҳия мекунад. Таҳияи фармоишӣ дар нақша аст; фармоиши нав қабул намешавад.","question":"Оё фармоиши нав фиристодан мумкин аст?","answer":"Не. Қабули фармоишҳои нави таҳияи нармафзор муваққатан қатъ аст.","local":"Тавсифи маҳаллии лоиҳа"}];
for(const {p,description,question,answer,local} of cases)test('future services and FAQ parity: '+p,()=>{
 const html=readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const schemas=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
 const faq=schemas.find(x=>x['@type']==='FAQPage');assert.ok(faq);
 for(const item of faq.mainEntity)assert.ok(html.includes('<h3>'+item.name+'</h3><p>'+item.acceptedAnswer.text+'</p>'));
 assert.ok(faq.mainEntity.some(x=>x.name===question&&x.acceptedAnswer.text===answer));
 assert.ok(html.includes(description));assert.ok(html.includes(local));assert.match(html,/href="\/orders#my-orders"/);
 assert.doesNotMatch(html,/href="(?:orders\.html|\/orders)(?:#order-form)?"/);
});
