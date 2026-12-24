// Disposable route fixture; never reads production or browser profiles. The CLI never exposes this origin.
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {browserProbes,canonicalOrigin,verify} from './studio-operator-e2e.mjs';
const two=(n)=>n.repeat(8)+'-'+n.repeat(4)+'-4'+n.repeat(3)+'-8'+n.repeat(3)+'-'+n.repeat(12);
const title=(k)=>'Studio release 007aa907bb08 '+k,body='/* local-only synthetic asset */';
const p={schema:1,origin:canonicalOrigin,commit:'a'.repeat(40),guestBootSha256:createHash('sha256').update(body).digest('hex'),approvedAt:new Date().toISOString(),run:'007aa907bb08',approval:'release-0000000000000000',
 scope:{attestedDedicatedAccounts:true,attestedTestFixturesOnly:true,interactiveLoginApproved:true,testOnlyRevocationApproved:true,testOnlyLogoutApproved:true},
 fixtures:{A:{orgId:two('1'),projectId:two('2')},B:{orgId:two('3'),projectId:two('4')}}};
const cookie={A:'syntheticA',B:'syntheticB'},ids=new Set(Object.values(cookie));
let cached=false,badDenial=false,wrongTitle=false,guestDrift=false,borrow=false,received=0;
const server=createServer(async (q,r)=>{
 if(q.url==='/workspace-start'){r.writeHead(q.headers.cookie?200:401,{'content-type':'text/html','cache-control':'private, no-store'});r.end('<title>Local verification fixture</title>');return;}
 if(q.url==='/'){r.writeHead(200,{'content-type':'text/html'}).end('<title>Studio local guest</title>');return;}
 if(q.url==='/boot.js'){r.writeHead(200,{'content-type':'text/javascript'}).end(guestDrift?'other':body);return;}
 if(q.url!=='/api/projects'||q.method!=='POST'||q.headers.origin!==origin){r.writeHead(404).end();return;}
 received++;
 const chunks=[];for await(const part of q)chunks.push(part);const requested=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 assert.equal(requested.action,'board');
 assert.deepEqual(Object.keys(requested).sort(),['action','after','orgId','projectId','query','status']);
 const person=/^session=(synthetic[A-B])$/.exec(q.headers.cookie??'')?.[1];const key=borrow?'A':Object.keys(cookie).find(k=>cookie[k]===person);
 const headers={'content-type':'application/json','cache-control':'private, no-store',...(cached?{'cf-cache-status':'HIT'}:{})};
 if(!person||!ids.has(person)){r.writeHead(401,headers).end('{"error":"ACCESS_DENIED"}');return;}
 const target=p.fixtures[key];if(target.orgId!==requested.orgId||target.projectId!==requested.projectId){
  r.writeHead(403,headers).end(badDenial?'{"other":"opaque invalid response"}':'{"error":"ACCESS_DENIED"}');return;
 }
 r.writeHead(200,headers).end(JSON.stringify({role:'owner',project:{id:target.projectId,orgId:target.orgId,name:wrongTitle?'Not a dedicated fixture':title(key)}}));
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
const {chromium}=createRequire(import.meta.url)('playwright');let browser;
let cases=0;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 const pages={},contexts={};
 for(const id of ['guest','A','B']){
  contexts[id]=await browser.newContext({serviceWorkers:'block',acceptDownloads:false});
  await contexts[id].route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  pages[id]=await contexts[id].newPage();
 }
 const transport=browserProbes({origin,pages,allowDisposableLoopback:true});
 const tests=async({cache=false,wrongName=false,denial=false,brokenGuest=false,doNotRevoke=false,doNotLogout=false,wrongIdentity=false}={})=>{
  cached=cache;wrongTitle=wrongName;badDenial=denial;guestDrift=brokenGuest;borrow=wrongIdentity;
  ids.add(cookie.A);ids.add(cookie.B);await contexts.A.clearCookies();await contexts.B.clearCookies();
  const approve=async stage=>{
   if(stage==='a_signed_in'||stage==='b_signed_in'){const k=stage[0].toUpperCase();await contexts[k].addCookies([{name:'session',value:cookie[k],url:origin}]);}
   if(stage==='a_revoked_outside_harness'&&!doNotRevoke)ids.delete(cookie.A);
   if(stage==='b_logged_out_manually'&&!doNotLogout)ids.delete(cookie.B);
   return true;
  };return verify(p,{...transport,approve});
 };
 const good=await tests();assert.equal(good.state,'OPERATOR_OBSERVATIONS_COMPLETE_NOT_RELEASE_AUTHORIZATION');assert.equal(Object.values(good.checks).filter(v=>v==='PASS').length,8);cases+=8;
 for(const [opts,key] of [[{cache:true},'two_owners'],[{wrongName:true},'two_owners'],[{denial:true},'bidirectional_denial'],
  [{brokenGuest:true},'guest_before'],[{doNotRevoke:true},'a_denied_after_revocation'],[{doNotLogout:true},'b_denied_after_logout'],[{wrongIdentity:true},'two_owners']]){
  let r=await tests(opts);assert.equal(r.state,'HOLD');assert.equal(r.checks[key],'UNEXPECTED_RESPONSE');cases++;
 }
 assert(received>20);console.log('Studio operator witness disposable Chromium, exact localhost routes:',cases,'passed');
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
