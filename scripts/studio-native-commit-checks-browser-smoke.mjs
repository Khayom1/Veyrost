import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import {initialGitRepository} from '../studio/native-git-process.mjs';
import {createNativeGitApp} from '../studio/native-git-app.mjs';
const origin='https://studio.veyrost.com';
const initial=await initialGitRepository();
const snapshot={...initial,repositoryId:randomUUID(),revision:1,name:'Browser fixture',digest:createHash('sha256').update(initial.bundle).digest('hex')};
const session={ownerId:randomUUID(),sessionId:randomUUID(),aal:'aal2',anonymous:false,revoked:false,mfaAt:Date.now(),expiresAt:Date.now()+240000};
const app=createNativeGitApp({enabled:true,origin:'https://git.example.invalid',store:{async list(){return [snapshot]},create(){},async get(){return snapshot}},broker:{issue(){}},verifyBrowserSession:async()=>session,admit:async()=>true});
const browser=await chromium.launch();
try{
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const context=await browser.newContext({viewport,locale:'en-US'});
  try{
   const page=await context.newPage(),operations=[];
   const errors=[],foreign=[];page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',async route=>{
    const r=route.request();
    if(new URL(r.url()).origin!==origin){foreign.push(r.url());return route.abort()}
    if(r.method()==='POST')operations.push(JSON.parse(r.postData()));
    const out=await app(new Request(r.url(),{method:r.method(),body:r.postData()||undefined,headers:r.headers()}));
    return route.fulfill({status:out.status,headers:Object.fromEntries(out.headers),body:Buffer.from(await out.arrayBuffer())})
   });
   await page.goto(origin+'/git-workspace');
   await page.getByRole('button',{name:'Run static checks',exact:true}).click();
   await page.getByRole('heading',{name:'Static checks for this commit'}).waitFor();
   assert.match(await page.locator('#ws-content').textContent(),/No code was executed/);
   assert.match(await page.locator('#ws-content').textContent(),/JSON syntax: Skipped/);
   assert.deepEqual(operations.at(-1),{action:'workspaceRead',repositoryId:snapshot.repositoryId,revision:1,ref:'refs/heads/main',oid:initial.refs['refs/heads/main'],operation:'commitChecks'});
   await page.locator('#ws-history').click();
   await page.getByRole('heading',{name:'Commit history'}).waitFor();
   assert.deepEqual(errors,[]);
   assert.deepEqual(foreign,[]);
   console.log('PASS branch-tip static checks entry point',viewport)
  }finally{await context.close()}
 }
}finally{await browser.close()}
