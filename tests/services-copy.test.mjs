import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const cases = [
  {
    "p": "services.html",
    "n": "Submitting a request does not guarantee acceptance or start work automatically.",
    "q": "What will I receive?",
    "a": "Depending on the agreed scope, you may receive a preview, a working link, source files or another agreed result. We agree on how to check and hand over the work before starting. A domain, hosting, maintenance and ongoing support are included only if agreed.",
    "nc": "A new request uses 20 VRC from your free account credits when you have enough. VRC is not money or a payment for development. Accepted development work is free within agreed limits."
  },
  {
    "p": "services-ru.html",
    "n": "Отправка заявки не гарантирует её принятие и не запускает работу автоматически.",
    "q": "Что я получу в результате?",
    "a": "В зависимости от согласованного объёма вы можете получить предварительную версию, рабочую ссылку, исходные файлы или другой согласованный результат. До начала работы согласуем, как проверить и передать результат. Домен, хостинг, сопровождение и дальнейшая поддержка включаются только по договорённости.",
    "nc": "На новую заявку расходуется 20 VRC из бесплатных баллов аккаунта, если их достаточно. VRC — не деньги и не оплата разработки. Разработка по принятым заявкам бесплатна в согласованных пределах."
  },
  {
    "p": "services-tg.html",
    "n": "Фиристодани дархост қабули онро кафолат намедиҳад ва корро худкор оғоз намекунад.",
    "q": "Дар натиҷа чӣ мегирам?",
    "a": "Вобаста ба ҳаҷми мувофиқашуда шумо метавонед намунаи пешакӣ, пайванди коркунанда, файлҳои рамзи манбаъ ё натиҷаи дигари мувофиқашударо гиред. Пеш аз оғоз тарзи санҷиш ва супоридани натиҷаро мувофиқа мекунем. Домен, хостинг, нигоҳдорӣ ва дастгирии минбаъда танҳо бо мувофиқа дохил мешаванд.",
    "nc": "Барои дархости нав аз холҳои ройгони ҳисоб 20 VRC истифода мешавад, агар холҳо кофӣ бошанд. VRC пул ё пардохти таҳияи лоиҳа нест. Таҳияи лоиҳаҳои қабулшуда дар доираи мувофиқашуда ройгон аст."
  }
];
for (const {p,n,q,a,nc} of cases) {
  test('service copy and FAQ parity: '+p, () => {
    const html=readFileSync(new URL('../'+p,import.meta.url),'utf8');
    const schemas=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
    const faq=schemas.find(x=>x['@type']==='FAQPage');
    assert.ok(faq);
    for (const item of faq.mainEntity) assert.ok(html.includes('<h3>'+item.name+'</h3><p>'+item.acceptedAnswer.text+'</p>'));
    assert.ok(faq.mainEntity.some(x=>x.name===q&&x.acceptedAnswer.text===a));
    assert.ok(faq.mainEntity.some(x=>x.acceptedAnswer.text.includes(n)));
    assert.ok(html.includes('<p>'+nc+'</p>'));
  });
}
