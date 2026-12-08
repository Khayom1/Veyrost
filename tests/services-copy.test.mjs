import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const cases = [
  {
    "p": "services.html",
    "n": "Submitting a request does not guarantee acceptance or start work automatically.",
    "q": "What will I receive?",
    "a": "Depending on the agreed scope, you may receive a preview, a working link, source files or another agreed result. We agree on how to check and hand over the work before starting. Customer subdomains are planned but not currently available. Other delivery and support arrangements are agreed individually.",
    "nc": "A new request uses 20 VRC from your free account credits when you have enough. VRC is not money or the project price. Accepted work is currently free within agreed limits."
  },
  {
    "p": "services-ru.html",
    "n": "Отправка заявки не гарантирует её принятие и не запускает работу автоматически.",
    "q": "Что я получу в результате?",
    "a": "В зависимости от согласованного объёма вы можете получить предварительную версию, рабочую ссылку, исходные файлы или другой согласованный результат. До начала работы согласуем, как проверить и передать результат. Клиентские поддомены пока недоступны. Другие варианты передачи и поддержки согласуются индивидуально.",
    "nc": "На новую заявку расходуется 20 VRC из бесплатных баллов аккаунта, если их достаточно. VRC — не деньги и не стоимость проекта. Принятые задачи сейчас бесплатны в согласованных пределах."
  },
  {
    "p": "services-tg.html",
    "n": "Фиристодани дархост қабули онро кафолат намедиҳад ва корро худкор оғоз намекунад.",
    "q": "Дар натиҷа чӣ мегирам?",
    "a": "Вобаста ба ҳаҷми мувофиқашуда шумо метавонед намунаи пешакӣ, пайванди коркунанда, файлҳои рамзи манбаъ ё натиҷаи дигари мувофиқашударо гиред. Пеш аз оғоз тарзи санҷиш ва супоридани натиҷаро мувофиқа мекунем. Зердоменҳои муштариён ҳоло дастрас нестанд. Тарзи дигари супоридан ва дастгирӣ алоҳида мувофиқа мешавад.",
    "nc": "Барои дархости нав аз холҳои ройгони ҳисоб 20 VRC истифода мешавад, агар холҳо кофӣ бошанд. VRC пул ё нархи лоиҳа нест. Корҳои қабулшуда ҳоло дар доираи мувофиқа ройгонанд."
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
