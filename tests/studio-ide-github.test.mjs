import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const req=path=>new Request('https://studio.veyrost.com'+path);
const response=await worker.fetch(req('/'),{});
const html=await response.text();
const js=await (await worker.fetch(req('/studio.js'),{})).text();
const css=await (await worker.fetch(req('/studio.css'),{})).text();
test('mobile menu is a left slide-out drawer with an accessible close control',()=>{
 assert.match(html,/aria-controls="nav"/);
 assert.match(html,/id="nav-backdrop"/);
 assert.match(html,/id="close-menu"/);
 assert.match(css,/translateX\(-105%\)/);
 assert.match(css,/nav#nav\.open\{display:flex;transform:translateX\(0\)/);
 assert.match(js,/e\.key==="Escape"/);
});
test('public GitHub repository input is constrained to owner and repository',()=>{
 const source=js.slice(js.indexOf('function parsePublicRepo('),js.indexOf('async function githubPublic('));
 const parse=new Function(source+';return parsePublicRepo')();
 for(const input of ['Khayom1/Veyrost','https://github.com/Khayom1/Veyrost/','https://github.com/Khayom1/Veyrost.git'])assert.equal(parse(input),'Khayom1/Veyrost');
 for(const input of ['https://example.com/a/b','a/b/c','a/..','../a','a/b?x=1','a/b#main','a/%2F','a/b\\c','https://github.com/a/b/issues'])assert.equal(parse(input),null);
});
test('GitHub read uses public requests without credentials; writes remain disabled absent configuration',async()=>{
 assert.match(response.headers.get('content-security-policy'),/connect-src[^;]+https:\/\/api\.github\.com/);
 assert.match(js,/credentials:"omit"/);
 assert.match(js,/data\.private!==false/);
 assert.match(js,/version!==editVersion/);
 assert.match(html,/id="git-import"[^>]*disabled/);
 assert.equal((await(await worker.fetch(req('/api/capabilities'),{})).json()).git,false);
});
