import test from "node:test";
import assert from "node:assert/strict";
import {search,searchDestination} from "../assets/platform-core.mjs";
import records from "../assets/platform-index.mjs";

// Synthetic, manually selected navigation-intent corpus. Not production user telemetry.
// Each row contains the expected record and EN/RU/TG intent phrases.
const corpus = [
  [
    "index.html",
    "homepage",
    "главная страница",
    "саҳифаи асосӣ"
  ],
  [
    "https://studio.veyrost.com/",
    "write code",
    "писать код",
    "навиштани код"
  ],
  [
    "/services",
    "create website",
    "заказать сайт",
    "сохтани сомона"
  ],
  [
    "/brief",
    "submit brief",
    "оформить заказ",
    "дархости нав"
  ],
  [
    "/help",
    "troubleshoot",
    "справочный центр",
    "маркази кӯмак"
  ],
  [
    "contact.html",
    "contact support",
    "обратная связь",
    "тамос гирифтан"
  ],
  [
    "studio.html",
    "text size",
    "размер текста",
    "андозаи матн"
  ],
  [
    "orders.html",
    "track order",
    "статус заказа",
    "ҳолати фармоиш"
  ],
  [
    "account.html",
    "reset password",
    "сброс пароля",
    "барқарор парол"
  ],
  [
    "dashboard.html",
    "notifications",
    "уведомления",
    "огоҳинома"
  ],
  [
    "/privacy",
    "download personal data",
    "экспорт данных",
    "содироти маълумот"
  ],
  [
    "/terms",
    "terms of service",
    "условия обслуживания",
    "шартҳои хизматрасонӣ"
  ],
  [
    "/portfolio",
    "examples of work",
    "примеры работ",
    "намунаҳои кор"
  ],
  [
    "/press",
    "press kit",
    "пресс-центр",
    "маркази матбуот"
  ],
  [
    "/reports",
    "delivery result",
    "выполненные заказы",
    "фармоишҳои анҷомёфта"
  ],
  [
    "person.html",
    "founder",
    "основатель",
    "муассис"
  ],
  [
    "company.html",
    "company",
    "компания",
    "ширкат"
  ],
  [
    "research.html",
    "science articles",
    "наука статьи",
    "илм мақола"
  ],
  [
    "request-help.html",
    "open-source help",
    "запросить помощь",
    "дархости кӯмак"
  ],
  [
    "/projects/shahrvand",
    "daily habits",
    "личное развитие",
    "шаҳрванд"
  ],
  [
    "/projects/bozorcha",
    "marketplace",
    "маркетплейс",
    "бозори онлайн"
  ],
  [
    "/projects/aura",
    "hand tracking",
    "компьютерное зрение",
    "ҳаракат даст"
  ],
  [
    "/projects/skillguard",
    "skillguard",
    "статический анализ навыков",
    "таҳлили статикӣ"
  ],
  [
    "/projects/veyrost-devkit",
    "repository health",
    "качество репозиторий",
    "сифат репозиторий"
  ]
];

test("72 multilingual navigation intents maintain top-one relevance and canonical routes",()=>{
  const languages=["en","ru","tg"];
  let total=0, topOne=0, topThree=0;
  for(const [expected,...queries] of corpus){
    const record=records.find(row=>row.path===expected);
    assert.ok(record,expected);
    for(const [i,query] of queries.entries()){
      total++;
      const results=search(records,query);
      const rank=results.findIndex(row=>row.path===expected);
      if(rank===0)topOne++;
      if(rank>=0&&rank<3)topThree++;
      assert.equal(rank,0,languages[i]+": "+query+" expected "+expected);
      const url=searchDestination(results[0].path,languages[i],new URL("https://veyrost.com/"));
      assert.ok(url,query);
      assert.ok(["https://veyrost.com","https://studio.veyrost.com"].includes(new URL(url).origin),url);
    }
  }
  assert.equal(total,72);
  assert.equal(topOne,total);
  assert.equal(topThree,total);
});

test("singular and misspelled order intent ranks Orders first; new request ranks Brief first",()=>{
  for(const [query,expected] of [["order","orders.html"],["ordr","orders.html"],["заказ","orders.html"],["закащ","orders.html"],["фармоиш","orders.html"],["фармош","orders.html"],["new order","/brief"],["новый заказ","/brief"],["фармоиши нав","/brief"]]){
    assert.equal(search(records,query)[0]?.path,expected,query);
  }
});
