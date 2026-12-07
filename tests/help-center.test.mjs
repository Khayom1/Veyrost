import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {matchesHelp,mountHelp} from '../assets/help-center.mjs';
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
  search.value='код';search.events.input();assert.deepEqual(cards.map(x=>x.hidden),[false,true]);assert.deepEqual(links.map(x=>x.hidden),[false,true]);assert.equal(status.textContent,'Found: 1');
  search.value='foobar';search.events.input();assert.equal(status.textContent,'No answer');
  clear.events.click();assert.equal(status.textContent,'');assert.ok(search.focused);assert.ok(cards.every(c=>!c.hidden));
});

test('all three public help pages expose ten static answers and three copyable templates',async()=>{
  for (const [suffix,lang] of [['','en'],['-ru','ru'],['-tg','tg']]) {
    const file='help'+suffix+'.html';
    assert.equal(routes.get('/'+file),'/help'+suffix);
    assert.ok(portalAssets.includes(file));
    const html=await readFile(new URL('../'+file,import.meta.url),'utf8');
    assert.ok(html.includes('<html lang="'+lang+'">'));
    assert.equal((html.match(/data-guide data-keywords/g)||[]).length,10);
    assert.equal((html.match(/<textarea readonly/g)||[]).length,3);
    const faq=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(faq.mainEntity.length,10);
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
