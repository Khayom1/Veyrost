import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {prepareHelpSearch,matchesHelp,mountHelp,rankHelp,searchHelp} from '../assets/help-center.mjs';
import {routes} from '../hosting/portal-routes.mjs';
import {portalAssets} from '../hosting/portal-assets.mjs';

test('local search matches equivalent punctuation, multiple words and all supported scripts',()=>{
  assert.ok(matchesHelp('Рамзро фаромӯш кардам ё код наомад OTP','КОД, рамз'));
  assert.ok(matchesHelp('MVP: version one','ＭＶＰ version'));
  assert.ok(matchesHelp('Восстановление аккаунта по почте','аккаунт почт'));
  assert.ok(!matchesHelp('Submit a project request','request password'));
  assert.ok(matchesHelp('What does VEYROST build?',' '));
});

test('search updates the guide cards, topics, empty message and clear action without navigation',()=>{
  const el=(data={})=>({hidden:true,dataset:data,value:'',textContent:'',events:{},addEventListener(k,fn){this.events[k]=fn},focus(){this.focused=true}});
  const search=el(),clear=el(),ui=el(),status=el({count:'Found:',empty:'No answer'}), copyStatus=el();
  const cards=[Object.assign(el({keywords:'reset otp'}),{id:'recovery',textContent:'Код наомад'}),Object.assign(el({keywords:'order'}),{id:'order',textContent:'Фармоиши нав'})];
  const links=cards.map(c=>Object.assign(el(),{hash:'#'+c.id}));
  const one={'#help-search':search,'#help-clear':clear,'#help-search-ui':ui,'#help-results':status,'#copy-status':copyStatus};
  mountHelp({querySelector:s=>one[s],querySelectorAll:s=>s==='[data-guide]'?cards:s==='#help-topics a'?links:[]});
  assert.equal(ui.hidden,false);
  assert.equal(search.disabled,false);assert.equal(clear.disabled,false);
  search.value='код';search.events.input();assert.deepEqual(cards.map(x=>x.hidden),[false,true]);assert.deepEqual(links.map(x=>x.hidden),[false,true]);assert.equal(status.textContent,'Found: 1');
  search.value='foobar';search.events.input();assert.equal(status.textContent,'No answer');
  clear.events.click();assert.equal(status.textContent,'');assert.ok(search.focused);assert.ok(cards.every(c=>!c.hidden));
});

test('all three public help pages expose fourteen static answers and three copyable templates',async()=>{
  for (const [suffix,lang] of [['','en'],['-ru','ru'],['-tg','tg']]) {
    const file='help'+suffix+'.html';
    assert.equal(routes.get('/'+file),'/help'+suffix);
    assert.ok(portalAssets.includes(file));
    const html=await readFile(new URL('../'+file,import.meta.url),'utf8');
    assert.ok(html.includes('<html lang="'+lang+'">'));
    assert.match(html,/id="help-search-ui">/);
    assert.match(html,/id="help-search" disabled/);
    assert.match(html,/id="help-clear" disabled/);
    assert.equal((html.match(/data-guide data-keywords/g)||[]).length,14);
    assert.equal((html.match(/<textarea readonly/g)||[]).length,3);
    const faq=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(faq.mainEntity.length,14);
    assert.ok(html.includes('href="/orders#order-form"'));
    assert.ok(html.includes('href="/account"'));
    assert.doesNotMatch(html,/type="submit"|<form\b|mailto:/);
  }
});

test('copy sends only the template to the clipboard and offers manual selection if unavailable',async()=>{
  const source={value:'Project brief …',focus(){this.focused=true},select(){this.selected=true}};
  const button={hidden:true,dataset:{copy:'format-1'},addEventListener(_event,fn){this.click=fn}};
  const simple=()=>({hidden:true,addEventListener(){}});
  const copyStatus={textContent:'',dataset:{done:'Copied',manual:'Copy manually'}};
  const elements={'#help-search':simple(),'#help-clear':simple(),'#help-search-ui':simple(),'#help-results':simple(),'#copy-status':copyStatus};
  const saved=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  let copied;
  try {
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{async writeText(s){copied=s}}}});
    mountHelp({querySelector:s=>elements[s],querySelectorAll:s=>s==='[data-copy]'?[button]:[],getElementById:id=>id==='format-1'?source:null});
    assert.equal(button.hidden,false);
    await button.click();assert.equal(copied,source.value);assert.equal(copyStatus.textContent,'Copied');
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{}});
    await button.click();assert.ok(source.focused&&source.selected);assert.equal(copyStatus.textContent,'Copy manually');
  } finally {
    if(saved)Object.defineProperty(globalThis,'navigator',saved);else delete globalThis.navigator;
  }
});

test('three-language conversational queries rank the corresponding guide first',async()=>{
  const cases={"help.html":[["how much does it cost","pricing"],["I forgot my password","recovery"],["where is my order","tracking"],["how to create account","signin"],["prototype","scope"],["place order","order"],["opensource","open-source"],["personal data","privacy"],["hosting","delivery"],["mobile application","services"]],"help-ru.html":[["сколько стоит","pricing"],["не пришел код","recovery"],["где мой заказ","tracking"],["как зарегистрироваться","signin"],["прототип","scope"],["оформить заказ","order"],["опенсорс","open-source"],["персональные данные","privacy"],["хостинг","delivery"],["создать сайт","services"]],"help-tg.html":[["чанд пул","pricing"],["код наомад","recovery"],["фармоиши ман куҷост","tracking"],["сабти ном","signin"],["прототип","scope"],["фармоиш додан","order"],["опенсорс","open-source"],["маълумоти шахси","privacy"],["хостинг","delivery"],["сохтан сомона","services"]]};
  for(const [file,queries] of Object.entries(cases)){
    const html=await readFile(new URL('../'+file,import.meta.url),'utf8');
    const strip=s=>s.replace(/<[^>]+>/g,' ');
    const cards=[...html.matchAll(/<article id="([^"]+)"[^>]*data-keywords="([^"]*)"[^>]*>([\s\S]*?)<\/article>/g)].map(m=>({id:m[1],dataset:{keywords:m[2]},textContent:strip(m[3]),querySelector:()=>({textContent:strip(m[3].match(/<h3>(.*?)<\/h3>/s)[1])})}));
    assert.equal(cards.length,14);
    for(const [query,id] of queries)assert.equal(rankHelp(cards,query)[0]?.id,id,file+': '+query);
    assert.equal(rankHelp(cards,'zzzxqxy123').length,0);
    assert.deepEqual(rankHelp(cards,'').map(x=>x.id),cards.map(x=>x.id));
    assert.match(html,/id="help-empty" hidden/);
    assert.match(html,/aria-describedby="help-search-hint"/);
  }
});
test('keyboard moves between visible topics and escape restores every guide',()=>{
  const el=(data={})=>({hidden:true,dataset:data,value:'',textContent:'',events:{},addEventListener(k,fn){this.events[k]=fn},focus(){focused=this}});
  let focused;
  const search=el(),clear=el(),ui=el(),status=el({count:'Found:',empty:'No answer'}),empty=el(),reset=el();
  const cards=[Object.assign(el({keywords:'reset'}),{id:'recovery',textContent:'password'}),Object.assign(el({keywords:'order'}),{id:'order',textContent:'order'})];
  const links=cards.map(c=>Object.assign(el(),{hash:'#'+c.id}));
  const one={'#help-search':search,'#help-clear':clear,'#help-search-ui':ui,'#help-results':status,'#help-empty':empty,'#help-reset':reset};
  mountHelp({querySelector:s=>one[s],querySelectorAll:s=>s==='[data-guide]'?cards:s==='#help-topics a'?links:[]});
  const press=(el,key)=>el.events.keydown({key,preventDefault(){}});
  search.value='password';search.events.input();press(search,'ArrowDown');assert.equal(focused,links[0]);
  press(links[0],'Escape');assert.equal(focused,search);assert.ok(cards.every(c=>!c.hidden));
  press(search,'ArrowUp');assert.equal(focused,links[1]);press(links[1],'Home');assert.equal(focused,links[0]);press(links[0],'ArrowUp');assert.equal(focused,search);
  search.value='xyzzy';search.events.input();assert.equal(empty.hidden,false);reset.events.click();assert.equal(empty.hidden,true);
});

test('expanded Help topics are consistent in static navigation, answer text and JSON-LD',async()=>{
  for(const suffix of ['', '-ru','-tg']){
    const html=await readFile(new URL('../help'+suffix+'.html',import.meta.url),'utf8');
    const faq=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const cards=[...html.matchAll(/<article id="([^"]+)"[^>]*data-guide[^>]*>[\s\S]*?<h3>(.*?)<\/h3><p>(.*?)<\/p>/g)];
    assert.equal(cards.length,14);
    assert.equal(new Set(cards.map(c=>c[1])).size,14);
    const decode=s=>s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
    for(const [,id,title,answer] of cards){
      assert.ok(html.includes('href="#'+id+'"'),id);
      const entry=faq.mainEntity.find(x=>x.name===decode(title));
      assert.ok(entry,id);assert.equal(entry.acceptedAnswer.text,decode(answer),id);
    }
    for(const id of ['data-export','data-deletion','account-security','studio-workspace'])assert.ok(cards.some(c=>c[1]===id),id);
    assert.match(html,/aria-controls="help-topics answers"/);
    assert.match(html,/data-approximate=/);
  }
});
test('bounded fuzzy recovery never displaces exact matches or treats punctuation as browse-all',()=>{
  const card=(id,title)=>({id,textContent:title,dataset:{keywords:''},querySelector:()=>({textContent:title})});
  const cards=[card('a','password'),card('b','marketplace'),card('c','барномасозӣ')];
  assert.deepEqual(searchHelp(cards,'passwrod'),{cards:[cards[0]],corrected:true});
  assert.deepEqual(searchHelp(cards,'marketplace'),{cards:[cards[1]],corrected:false});
  assert.deepEqual(searchHelp(cards,'барномасози'),{cards:[cards[2]],corrected:false});
  for(const q of ['?!','z'.repeat(101),'xqz','passwrod marketpalce'])assert.deepEqual(searchHelp(cards,q),{cards:[],corrected:false},q);
  assert.deepEqual(rankHelp(cards,' '),cards);
});
test('new account and Studio questions are discoverable in all three languages',async()=>{
  for(const [suffix,queries] of [
    ['', [['download account data','data-export'],['request account deletion','data-deletion'],['authenticator','account-security'],['VEYROST Studio','studio-workspace']]],
    ['-ru',[['скачать данные аккаунта','data-export'],['удаление аккаунта','data-deletion'],['аутентификатор','account-security'],['редактор кода','studio-workspace']]],
    ['-tg',[['боргирии маълумот','data-export'],['ҳазфи ҳисоб','data-deletion'],['сессияҳо','account-security'],['муҳити корӣ','studio-workspace']]]]){
    const html=await readFile(new URL('../help'+suffix+'.html',import.meta.url),'utf8');
    const cards=[...html.matchAll(/<article id="([^"]+)"[^>]*data-keywords="([^"]*)"[^>]*>([\s\S]*?)<\/article>/g)].map(m=>({id:m[1],dataset:{keywords:m[2]},textContent:m[3].replace(/<[^>]+>/g,' '),querySelector:()=>({textContent:m[3].match(/<h3>(.*?)<\/h3>/s)[1]})}));
    for(const [q,id] of queries)assert.ok(rankHelp(cards,q).slice(0,3).some(c=>c.id===id),suffix+': '+q);
  }
});

test("prepared guide index preserves results and does not retain query state",()=>{
 const cards=[{id:"recovery",textContent:"Reset password",dataset:{keywords:"password otp"}},{id:"order",textContent:"New order",dataset:{keywords:"order"}}];
 const search=prepareHelpSearch(cards);for(const q of ["","passwrod","order","reset","unknown","?!","x".repeat(101)])assert.deepEqual(search(q),searchHelp(cards,q));
 assert.deepEqual(search("").cards,cards);
});
test("help query is cleared on pagehide without changing location or stealing focus",()=>{
 const element=()=>({value:"",dataset:{count:"Found",empty:"None"},events:{},addEventListener(k,fn){this.events[k]=fn},focus(){throw Error("unexpected focus")}});
 const search=element(),clear=element(),status=element(),ui=element(),win=element();
 const card={id:"recovery",textContent:"password",dataset:{keywords:"password"}};
 const map={"#help-search":search,"#help-clear":clear,"#help-search-ui":ui,"#help-results":status};
 mountHelp({defaultView:win,querySelector:s=>map[s],querySelectorAll:s=>s==="[data-guide]"?[card]:[]});
 search.value="private fixture";search.events.input();assert.equal(card.hidden,true);
 win.events.pagehide();assert.equal(search.value,"");assert.equal(card.hidden,false);assert.equal(status.textContent,"");
});
