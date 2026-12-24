import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {bindTeamLanguage} from '../studio/team-language.mjs';
function fixture(hash){
 const location={hash,pathname:'/organizations'},replaced=[],caption={textContent:'Language'};
 const links=['/','/organizations','/projects#lang=ru','https://other.invalid/','//other.invalid','/projects?ref=other','/workspace#project=private'].map(href=>({
  href,getAttribute(){return this.href},setAttribute(_key,v){this.href=v},hasAttribute(){return false}
 }));
 const listeners={},select={value:'en',setAttribute(k,v){this[k]=v},parentElement:{querySelector:()=>caption},addEventListener(k,fn){listeners[k]=fn}};
 const global={window:{location},document:{querySelectorAll:()=>links},history:{replaceState(_s,_t,path){replaced.push(path)}}};
 runInNewContext('('+bindTeamLanguage.toString()+')',global)(select);
 return {select,links,caption,listeners,replaced};
}
test('only explicit exact supported locale transfers through fixed private paths',()=>{
 const r=fixture('#lang=tg');assert.equal(r.select.value,'tg');assert.equal(r.caption.textContent,'Забон');
 assert.deepEqual(r.links.map(l=>l.href),['/workspace#lang=tg','/organizations#lang=tg','/projects#lang=tg','https://other.invalid/','//other.invalid','/projects?ref=other','/workspace#project=private']);
 r.select.value='ru';r.listeners.change();assert.equal(r.caption.textContent,'Язык');assert.equal(r.replaced.at(-1),'/organizations#lang=ru');
 r.select.value='not-a-locale';r.listeners.change();assert.equal(r.replaced.length,1);
});
test('plain and malformed handoff leaves the legacy page untouched; no web storage is provided',()=>{
 for(const fragment of ['', '#ru','#lang=TG','#lang=tg&x=private','#lang=fr','#lang=%74g','#lang=tg/']){
  const r=fixture(fragment);assert.equal(r.select.value,'en');assert.equal(r.links[0].href,'/');assert.deepEqual(r.listeners,{});assert.deepEqual(r.replaced,[]);
 }
});
