// Chromium must check the actual native form redirect chain, not a mocked
// navigation or fetch. Every named HTTPS host below maps to one loopback peer.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createServer as httpsServer} from 'node:https';
import {createServer as httpServer} from 'node:http';
import {connect} from 'node:net';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {workspaceOnboardingPage} from '../studio/workspace-onboarding.mjs';
import {studioGateway} from '../studio/account-gateway.mjs';

const origin='https://studio.veyrost.com',issuerOrigin='https://issuer.fixture.invalid',accountOrigin='https://account.veyrost.com',otherOrigin='https://other.fixture.invalid';
const trusted=[origin,issuerOrigin,accountOrigin,otherOrigin].map(x=>new URL(x).hostname);
const clientId='11111111-1111-4111-8111-111111111111';
const root=mkdtempSync('/tmp/studio-workspace-csp-');
let server,proxy,browser,db;
const sockets=new Set();
try{
 execFileSync('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1','-subj','/CN=localhost','-keyout',root+'/key','-out',root+'/cert'],{stdio:'ignore'});
 db=new DatabaseSync(':memory:');
 const storage={sql:{exec(query,...values){const q=db.prepare(query);return q.columns().length?q.all(...values):(q.run(...values),[]);}}};
 const gateway=studioGateway({issuer:issuerOrigin+'/auth/v1',clientId,storage,enroll:async()=>false,
  account:{fetch:async()=>new Response(null,{status:403})},requestIdentity:async()=> 'workspace-csp-fixture',
  rateLimit:{consume:async()=>true}});
 let mode='baseline',stillSigned=false,present=[],postContext=[],events=[],unexpected=[],blockedProxy=[];
 const deny=(res,status)=>res.writeHead(status,{'content-type':'text/plain'}).end('Fixture route unavailable');
 server=httpsServer({key:readFileSync(root+'/key'),cert:readFileSync(root+'/cert')},async(q,s)=>{
  try{
   const [host,port]=q.headers.host.split(':');assert.ok(!port&&trusted.includes(host));
   const url=new URL(q.url,'https://'+host);
   const key=host+url.pathname;
   if(url.pathname==='/favicon.ico')return deny(s,404);
   events.push([q.method,key]);
   if(url.origin===otherOrigin){unexpected.push(key);return deny(s,403);}
   if(url.origin===issuerOrigin&&url.pathname==='/auth/v1/oauth/authorize'){
    assert.equal(q.method,'GET');assert.equal(url.searchParams.get('redirect_uri'),origin+'/auth/callback');
    assert.equal(url.searchParams.get('scope'),'openid');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
    assert.equal(url.searchParams.get('client_id'),clientId);assert.match(url.searchParams.get('state'),/^[A-Za-z0-9_-]{43}$/);
    assert.equal(q.headers.cookie,undefined);assert.equal(q.headers.referer,undefined);
    return s.writeHead(302,{Location:(mode==='unrelated'?otherOrigin:accountOrigin)+'/account?authorization_id=fixture'}).end();
   }
   if(url.origin===accountOrigin&&url.pathname==='/account'){
    assert.equal(q.method,'GET');assert.equal(q.headers.cookie,undefined);assert.equal(q.headers.referer,undefined);
    return s.writeHead(200,{'content-type':'text/html'}).end('<h1>Fixture consent reached</h1><a href="'+origin+'/auth/callback">Return to Studio</a>');
   }
   if(url.origin!==origin)return deny(s,404);
   const request=new Request(url,{method:q.method,headers:q.headers});
   if(url.pathname==='/auth/start'){
    const response=await gateway.auth(request);
    postContext.push([q.method,q.headers.origin,response.status]);
    return s.writeHead(response.status,Object.fromEntries(response.headers)).end();
   }
   if(url.pathname==='/auth/callback'){
    const response=await gateway.auth(request);
    return s.writeHead(response.status,{'content-type':'text/html'}).end('<h1>Fixture callback reached</h1>');
   }
   if(url.pathname==='/api/collaboration'&&mode==='recovered'){
    assert.equal(q.method,'POST');assert.equal(q.headers['x-studio-onboarding'],'e'.repeat(64));assert.equal(stillSigned,true);
    stillSigned=false;return deny(s,403);
   }
   const opts=['original','baseline','issuerOnly'].includes(mode)?{}:{authorizationOrigin:gateway.authorizationOrigin};
   if(mode==='recovered'){opts.teamLocale=true;if(stillSigned)opts.binding='e'.repeat(64);}
   const response=workspaceOnboardingPage(request,opts),out=Object.fromEntries(response.headers);
   if(url.pathname==='/workspace-start'){
    if(mode==='issuerOnly')out['content-security-policy']+=' '+issuerOrigin;
    if(mode==='original')out['referrer-policy']='no-referrer';
    present.push(out['content-security-policy']);
   }
   return s.writeHead(response.status,out).end(await response.text());
  }catch(e){unexpected.push(e.message);return deny(s,500);}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 proxy=httpServer((q,s)=>s.writeHead(403).end());
 proxy.on('connect',(q,src,buffer)=>{
  if(!trusted.map(host=>host+':443').includes(q.url)){blockedProxy.push(q.url);return src.end('HTTP/1.1 403 Forbidden\r\n\r\n');}
  const target=connect({host:'127.0.0.1',port:server.address().port},()=>{
   src.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(buffer.length)target.write(buffer);src.pipe(target).pipe(src);
  });
  sockets.add(src);sockets.add(target);
  src.on('close',()=>{sockets.delete(src);target.destroy();});target.on('close',()=>{sockets.delete(target);src.destroy();});
  src.on('error',()=>target.destroy());target.on('error',()=>src.destroy());
 });
 proxy.listen(0,'127.0.0.1');await once(proxy,'listening');
 const {chromium}=createRequire(import.meta.url)('playwright');
 browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-component-update','--no-first-run'],
  proxy:{server:'http://127.0.0.1:'+proxy.address().port}});
 const broker='issuer.fixture.invalid/auth/v1/oauth/authorize',consent='account.veyrost.com/account',callback='studio.veyrost.com/auth/callback';
 assert.equal(gateway.authorizationOrigin,issuerOrigin);
 for(const candidate of [new Request(origin+'/auth/start'),new Request(origin+'/auth/start',{method:'POST',headers:{Origin:otherOrigin}})]){
  assert.equal((await gateway.auth(candidate)).status,403,'direct GET and cross-origin POST remain rejected');
 }
 for(const [scenario,accept] of [['original',false],['baseline',false],['issuerOnly',false],['candidate',true],['unrelated',false]]){
  mode=scenario;present=[];postContext=[];events=[];
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:320,height:720}}),page=await context.newPage();
  try{
   const status=await page.goto(origin+'/workspace-start');assert.equal(status.status(),401);
   const csp=[];page.on('console',m=>{if(m.text().includes('form-action'))csp.push(m.text());});
   const button=page.getByRole('button',{name:'Sign in with VEYROST Account',exact:true});
   await button.focus();await page.keyboard.press('Enter');
   if(accept){
    await page.getByRole('heading',{name:'Fixture consent reached'}).waitFor({timeout:8000});
    await page.getByRole('link',{name:'Return to Studio'}).click();
    await page.getByRole('heading',{name:'Fixture callback reached'}).waitFor();
    assert.equal(page.url(),origin+'/auth/callback');
    assert.deepEqual(events.filter(row=>[broker,consent,callback].includes(row[1])),[['GET',broker],['GET',consent],['GET',callback]]);
   }else if(scenario==='original'){
    await page.waitForURL(origin+'/auth/start',{timeout:8000});assert.deepEqual(postContext,[['POST','null',403]]);
   }else{
    await page.waitForFunction(()=>document.readyState==='complete').catch(()=>{});
    for(let i=0;i<30&&!csp.length;i++)await new Promise(resolve=>setTimeout(resolve,100));
    assert.ok(csp.length,JSON.stringify({scenario,browserUrl:page.url(),events,postContext,unexpected,present,blockedProxy}));
    assert.equal(events.some(row=>row[1]===consent),false,scenario+' cannot reach first-party consent');
    assert.equal(events.some(row=>row[1]===broker),scenario!=='baseline',scenario+' broker visibility');
   }
   if(scenario!=='original')assert.deepEqual(postContext,[['POST',origin,303]],scenario+' preserves exact Account entry');
   assert.equal(events.some(row=>row[1]==='other.fixture.invalid/account'),false);
   assert.ok(present[0].includes("form-action 'self'"),scenario);
  }finally{await context.close();}
 }
 for(const [width,interaction] of [[360,'keyboard'],[412,'tap']]){
  mode='recovered';stillSigned=true;postContext=[];events=[];
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width,height:740},isMobile:true,hasTouch:true,locale:'en'}),page=await context.newPage();
  try{
   const initial=await page.goto(origin+'/workspace-start#lang=tg');assert.equal(initial.status(),200);
   await page.locator('#switch-workspace').click();await page.getByRole('heading',{name:'Барои идома аз нав ворид шавед'}).waitFor();
   const label='Воридшавӣ бо VEYROST Account',recovery=page.getByRole('link',{name:label,exact:true});
   assert.equal(await page.locator('form[action="/auth/start"]').count(),0);
   assert.equal(await recovery.getAttribute('href'),'/workspace-start#lang=tg');
   const reopened=page.waitForResponse(r=>new URL(r.url()).pathname==='/workspace-start'&&r.request().isNavigationRequest());
   if(interaction==='keyboard'){await recovery.focus();await page.keyboard.press('Enter');}else await recovery.tap();
   assert.equal((await reopened).status(),401);
   const button=page.getByRole('button',{name:label,exact:true});
   await button.waitFor();assert.equal(page.url(),origin+'/workspace-start#lang=tg');
   assert.deepEqual(postContext,[],'entering anonymous sign-in never repeats a write or starts auth automatically');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(interaction==='keyboard'){await button.focus();await page.keyboard.press('Enter');}else await button.tap();
   await page.getByRole('heading',{name:'Fixture consent reached'}).waitFor({timeout:10000});
   assert.deepEqual(postContext,[['POST',origin,303]]);
   assert.deepEqual(events.filter(row=>row[1]==='studio.veyrost.com/api/collaboration'),[['POST','studio.veyrost.com/api/collaboration']]);
  }finally{await context.close();}
 }
 assert.deepEqual(unexpected,[]);assert.deepEqual(blockedProxy,[]);
 console.log('PASS Chromium native Studio POST → pinned TLS issuer → fixed Account consent → Studio callback; issuer-only and unrelated redirects blocked; expired signed tab reopens anonymous sign-in at 360px and 412px');
}finally{
 await browser?.close();for(const socket of sockets)socket.destroy();
 await Promise.all([proxy,server].filter(Boolean).map(s=>new Promise(resolve=>s.close(resolve))));
 db?.close();rmSync(root,{recursive:true,force:true});
}
