import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {initialGitRepository} from '../studio/native-git-process.mjs';
import {createNativeGitApp} from '../studio/native-git-app.mjs';
const origin='https://studio.veyrost.com';
const initial=await initialGitRepository();
const snapshot={...initial,repositoryId:randomUUID(),revision:1,name:'Browser fixture',digest:createHash('sha256').update(initial.bundle).digest('hex')};
let liveSession=true;
const session={ownerId:randomUUID(),sessionId:randomUUID(),aal:'aal2',anonymous:false,revoked:false,mfaAt:Date.now(),expiresAt:Date.now()+240000};
const app=createNativeGitApp({enabled:true,origin:'https://git.example.invalid',store:{async list(){return [snapshot]},create(){},async get(){return snapshot}},broker:{issue(){}},verifyBrowserSession:async()=>liveSession?session:null,admit:async()=>true});
const browser=await chromium.launch();
try{
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  liveSession=true;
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
   const download=async()=>{
    const event=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download private check receipt'}).click();
    const file=await event;
    assert.equal(file.suggestedFilename(),'veyrost-private-check-'+initial.refs['refs/heads/main']+'.json');
    return readFile(await file.path(),'utf8');
   };
   const receipt=await download();
   assert.equal(await download(),receipt);
   const {payload,sha256}=JSON.parse(receipt);
   assert.equal(payload.repositoryId,snapshot.repositoryId);
   assert.equal(payload.oid,initial.refs['refs/heads/main']);
   assert.equal(payload.revision,1);
   assert.equal(sha256,createHash('sha256').update(JSON.stringify(payload)).digest('hex'));
   assert.doesNotMatch(receipt,/Browser fixture|Private VEYROST Studio repository/);
   await page.locator('#ws-history').click();
   await page.getByRole('heading',{name:'Commit history'}).waitFor();
   await page.getByRole('button',{name:'Run static checks',exact:true}).click();
   const receiptButton=page.getByRole('button',{name:'Download private check receipt'});
   await receiptButton.waitFor();
   let rejectedDownloads=0;page.on('download',()=>rejectedDownloads++);
   liveSession=false;
   await receiptButton.click();
   await page.getByText('Sign in and verify MFA in Account.').waitFor();
   assert.equal(await receiptButton.count(),0);
   assert.equal(rejectedDownloads,0);
   assert.deepEqual(errors,[]);
   assert.deepEqual(foreign,[]);
   console.log('PASS branch-tip static checks entry point',viewport)
  }finally{await context.close()}
 }
}finally{await browser.close()}
