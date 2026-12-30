// Private workspace presentation only. Requests are intercepted; no live host or real session.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {productNavigation} from '../studio/product-navigation.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://studio.invalid', langs=['en','ru','tg'];
const labels=['Language','Язык','Забон'];
const signed=['Signed out of Studio.','Вы вышли из Studio.','Шумо аз Studio баромадед.'];
const retry=['Sign-out could not be confirmed. Retry.','Выход не подтверждён. Повторите.','Баромадан тасдиқ нашуд. Такрор кунед.'];
const issues=[], errors=[];
const browser=await chromium.launch({headless:true,
 executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 for(const enabled of [true,false]){
  const context=await browser.newContext({locale:'en-US',viewport:{width:320,height:640},serviceWorkers:'block'});
  const calls=[], outcomes=[204,503,401,'offline'];
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());calls.push([url.href,req.method()]);
   if(url.origin!==origin||url.search||!['/workspace','/product-navigation.js','/product-navigation.css','/auth/logout'].includes(url.pathname))throw Error('Unexpected fixture request');
   if(url.pathname==='/auth/logout'){
    assert.equal(req.method(),'POST');const result=outcomes.shift();
    if(result==='offline')return route.abort('failed');
    assert.ok(result);return route.fulfill({status:result});
   }
   assert.equal(req.method(),'GET');
   const res=productNavigation(new Request(url),{workspaceOnboarding:enabled});
   await route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/workspace');
  const select=page.locator('#language'),status=page.getByRole('status');
  async function switchTo(lang,expected){
   const before=calls.length;await select.selectOption(lang);const i=langs.indexOf(lang);
   assert.equal(await page.locator('html').getAttribute('lang'),lang);
   if(await page.getByRole('combobox',{name:labels[i],exact:true}).count()!==1)issues.push('accessible label: '+lang);
   const visible=await select.evaluate(el=>{const copy=el.labels[0].cloneNode(true);copy.querySelector('select')?.remove();return copy.textContent.trim();});
   if(visible!==labels[i])issues.push('visible label: '+lang);
   if(await status.textContent()!==(expected?.[i]??''))issues.push('status: '+lang+' '+(expected===signed?'confirmed':expected===retry?'retry':'initial'));
   assert.equal(calls.length,before,'language switch must not make any request');
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('studio.locale')),enabled?lang:null);
  }
  await switchTo('tg',null);
  for(const expected of [signed,retry,signed,retry]){
   await page.locator('#logout').click();
   await page.waitForFunction(()=>!document.querySelector('#logout').disabled);
   for(const lang of langs)await switchTo(lang,expected);
  }
  assert.equal(outcomes.length,0);assert.equal(calls.filter(([,method])=>method==='POST').length,4);
  await page.reload();
  assert.equal(await select.inputValue(),enabled?'tg':'en');
  assert.equal(await status.textContent(),'');
  await context.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual([...new Set(issues)],[]);
 console.log('PASS workspace language control and sign-out status: EN/RU/TG, 204/401/failure/offline, 320px Chromium, no switch requests, enabled-only persistence.');
}finally{await browser.close();}
