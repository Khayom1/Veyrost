import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {draftClient} from '../studio/native-git-draft-client.mjs';

// Focused controller tests use an inert DOM and explicit response fixtures.
// Actual rendering, native Git, SQL authority and browser behavior are covered
// independently by the composed branch acceptance workflow.
const ID='11111111-1111-4111-8111-111111111111';
const DRAFT='22222222-2222-4222-8222-222222222222';
const A='a'.repeat(40),B='b'.repeat(40),R='refs/heads/';
const limits={refs:16,revisions:128,journalEvents:512,journalBytes:1048576};
const clone=value=>structuredClone(value);
function fixture(){
 const state={repository:{repositoryId:ID,name:'Private <img onerror=bad> repository',archived:false,revision:3,
  refs:{[R+'main']:B,[R+'work']:A,[R+'spare']:A},protectedRefs:[R+'main'],permissions:['read','write'],
  shared:false,authority:'private',requiredApprovals:0,accessRevision:0,orgId:null},
  receipts:[],outcomes:new Map(),draft:null};
 const error=code=>new Response(JSON.stringify({error:code}),{status:code==='ACCESS_DENIED'?403:409});
 state.respond=async input=>{
  const repo=state.repository;
  if(input.action==='repositories')return {repositories:[clone(repo)],branchLifecycle:{enabled:true,limits}};
  if(input.action==='list')return {drafts:state.draft?[clone(state.draft)]:[]};
  if(input.action==='branchState')return {repository:clone(repo),receipts:clone(state.receipts),limits};
  if(input.action==='branchOutcome')return {repository:clone(repo),outcome:clone(state.outcomes.get(input.operationId)||null)};
  if(input.action==='open'){
   state.draft={draftId:DRAFT,repositoryId:ID,ref:input.ref,baseOid:repo.refs[input.ref],revision:1,stale:false,changes:[],audit:[]};
   return {repository:clone(repo),draft:clone(state.draft)};
  }
  if(input.action==='tree')return {entries:[{name:'note.txt',path:'note.txt',kind:'file',mode:'100644',oid:A,size:8}],nextOffset:null};
  if(input.action==='file')return {entry:{mode:'100644',oid:A},text:'original',editable:true};
  if(input.action==='save'){
   state.draft={...state.draft,revision:state.draft.revision+1,changes:input.changes};
   return {repository:clone(repo),draft:clone(state.draft)};
  }
  const kind={renameBranch:'rename',deleteBranch:'delete',restoreBranch:'restore'}[input.action];
  if(!kind)return error('UNAVAILABLE');
  if(state.outcomes.has(input.operationId)||input.revision!==repo.revision)return error('CONFLICT');
  const receipt=kind==='restore'?state.receipts.find(r=>r.receiptId===input.receiptId):null;
  const ref=receipt?.ref||input.ref,oid=receipt?.oid||input.oid;
  if(kind==='restore'){
   if(!receipt||receipt.invalidated||Object.hasOwn(repo.refs,ref))return error('BRANCH_RECEIPT_INVALID');
   assert.equal(input.confirmation,ref.slice(11));repo.refs[ref]=oid;
  }else{
   assert.equal(repo.refs[ref],oid);
   if(kind==='delete')assert.equal(input.confirmation,ref.slice(11));
   delete repo.refs[ref];if(kind==='rename')repo.refs[input.newRef]=oid;
  }
  repo.revision++;
  const date='2026-12-15T18:30:00.000Z';
  const outcome={operationId:input.operationId,kind,ref,oid,newRef:kind==='rename'?input.newRef:null,
   receiptId:kind==='rename'?null:kind==='delete'?input.operationId:receipt.receiptId,revision:repo.revision,createdAt:date};
  let changedReceipt=null;
  if(kind==='delete'){
   changedReceipt={receiptId:input.operationId,ref,oid,deletedRevision:repo.revision,deletedAt:date,restoredRevision:null,restoredAt:null,invalidated:false};
   state.receipts.push(changedReceipt);
  }
  if(kind==='restore'){receipt.restoredRevision=repo.revision;receipt.restoredAt=date;receipt.invalidated=true;changedReceipt=receipt;}
  state.outcomes.set(input.operationId,clone(outcome));
  return {repository:clone(repo),outcome:clone(outcome),receipt:clone(changedReceipt)};
 };
 return state;
}
function dom(){
 const document={activeElement:null,title:''};
 const contains=(root,child)=>root===child||root.children?.some(n=>contains(n,child));
 class Text{
  constructor(value){this.textContent=String(value);this.nodeType=3;this.parentElement=null;}
 }
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.nodeType=1;this.children=[];this.attributes={};this.parentElement=null;
   this.value='';this.checked=false;this.disabled=false;this.hidden=false;this.readOnly=false;this.selectionStart=0;this.selectionEnd=0;}
  get id(){return this.attributes.id||'';}set id(value){this.attributes.id=String(value);}
  get firstChild(){return this.children[0]||null;}
  get textContent(){return this.children.map(n=>n.textContent).join('');}
  set textContent(value){this.replaceChildren(new Text(value));}
  setAttribute(key,value){this.attributes[key]=String(value);if(key==='value')this.value=String(value);}
  getAttribute(key){return this.attributes[key]??null;}
  append(...values){for(let value of values){if(typeof value==='string')value=new Text(value);value.parentElement=this;this.children.push(value);}}
  replaceChildren(...values){
   if(this.children.some(child=>contains(child,document.activeElement)))document.activeElement=document.body;
   for(const child of this.children)child.parentElement=null;this.children=[];this.append(...values);
  }
  focus(){if(!this.disabled)document.activeElement=this;}
  setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
 }
 const walk=function*(node){yield node;for(const child of node.children||[])yield* walk(child);};
 document.createElement=tag=>new Element(tag);
 document.documentElement=new Element('html');document.body=new Element('body');document.documentElement.append(document.body);document.activeElement=document.body;
 document.getElementById=id=>[...walk(document.documentElement)].find(n=>n.id===id)||null;
 const language=document.createElement('select');language.id='language';language.value='en';
 const label=document.createElement('label');label.append('Language ',language);document.body.append(label);
 for(const id of ['title','intro','status','choices','work']){const n=document.createElement(id==='title'?'h1':'section');n.id=id;document.body.append(n);}
 return {document,walk:()=>[...walk(document.documentElement)]};
}
async function harness(state=fixture(),route=input=>state.respond(input)){
 const {document,walk}=dom(),events=new Map(),timers=new Map(),calls=[];let timerId=0;
 const fetch=async(url,options)=>{
  assert.equal(url,'/api/native-draft');assert.equal(options.method,'POST');assert.equal(options.credentials,'same-origin');assert.equal(options.redirect,'error');
  const input=JSON.parse(options.body);calls.push(clone(input));
  return new Promise((resolve,reject)=>{
   const abort=()=>reject(Object.assign(Error('Aborted'),{name:'AbortError'}));
   if(options.signal.aborted){abort();return;}
   options.signal.addEventListener('abort',abort,{once:true});
   Promise.resolve().then(()=>route(input)).then(value=>{
    options.signal.removeEventListener('abort',abort);
    resolve(value instanceof Response?value:new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}}));
   },error=>{options.signal.removeEventListener('abort',abort);reject(error);});
  });
 };
 const window={addEventListener:(name,fn)=>{if(!events.has(name))events.set(name,[]);events.get(name).push(fn);}};
 const context={document,window,navigator:{language:'en'},fetch,crypto:{randomUUID},structuredClone,AbortController,TextDecoder,Uint8Array,
  setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)};
 for(const name of ['localStorage','sessionStorage','indexedDB'])Object.defineProperty(context,name,{get(){throw Error('Private browser persistence forbidden');}});
 runInNewContext('('+draftClient.toString()+')();',context);
 const flush=async()=>{for(let i=0;i<12;i++)await nextTurn();};
 const byId=id=>{const n=document.getElementById(id);assert.ok(n,'Missing control '+id);return n;};
 const click=id=>{const n=typeof id==='string'?byId(id):id;assert.equal(n.disabled,false,'Disabled control '+n.id);n.focus();n.onclick();};
 const input=(id,value)=>{const n=byId(id);n.value=value;n.oninput();};
 const check=(id,value=true)=>{const n=byId(id);n.checked=value;n.onchange();};
 const select=(id,value)=>{const n=byId(id);n.value=value;n.onchange();};
 const dispatch=(name,value={})=>{for(const fn of events.get(name)||[])fn(value);};
 const timeout=()=>{const pair=[...timers].find(([,t])=>t.ms===45000);assert.ok(pair,'Expected actual client request deadline');timers.delete(pair[0]);pair[1].fn();};
 await flush();
 return {document,walk,state,calls,flush,byId,click,input,check,select,dispatch,timeout};
}
async function load(h){h.click('branch-state-refresh');await h.flush();}
async function rename(h,name='renamed'){
 h.select('branch-manage-ref',R+'work');h.input('branch-rename-name',name);h.click('branch-rename-review');
 h.check('branch-confirm-ack');h.click('branch-confirm-submit');await h.flush();
}
test('branch controls fail closed without an explicitly verified capability',async()=>{
 for(const capability of [undefined,{enabled:false},{enabled:'true',limits},{enabled:true,limits:{refs:16}}]){
  const state=fixture(),h=await harness(state,async input=>{
   const value=await state.respond(input);if(input.action==='repositories')value.branchLifecycle=capability;return value;
  });
  assert.equal(h.document.getElementById('branch-management'),null);
  assert.deepEqual(h.calls.map(c=>c.action).sort(),['list','repositories']);
 }
});
test('the real client emits confirmed pinned rename/delete/restore requests in all three locales',async()=>{
 for(const locale of ['en','tg','ru']){
  const h=await harness();h.select('language',locale);await load(h);
  assert.equal(h.document.documentElement.lang,locale);
  assert.equal(h.walk().some(n=>n.tagName==='IMG'),false);
  h.select('branch-manage-ref',R+'main');assert.equal(h.byId('branch-delete-review').disabled,true);
  await rename(h);
  const first=h.calls.find(c=>c.action==='renameBranch');
  assert.deepEqual(Object.keys(first).sort(),['action','newRef','oid','operationId','ref','repositoryId','revision'].sort());
  assert.equal(first.oid,A);assert.equal(first.newRef,R+'renamed');
  assert.equal(h.document.activeElement.id,'branch-status');
  h.click('branch-delete-review');h.input('branch-confirm-name','wrong');
  assert.equal(h.byId('branch-confirm-submit').disabled,true);
  assert.equal(h.calls.filter(c=>c.action==='deleteBranch').length,0);
  h.input('branch-confirm-name','renamed');h.click('branch-confirm-submit');await h.flush();
  const receipt=h.state.receipts[0];assert.ok(receipt);
  h.state.repository.refs[R+'main']='c'.repeat(40);h.state.repository.revision++;
  await load(h);
  h.click('branch-restore-'+receipt.receiptId);h.input('branch-confirm-name','renamed');h.click('branch-confirm-submit');await h.flush();
  const restore=h.calls.find(c=>c.action==='restoreBranch');
  assert.deepEqual(Object.keys(restore).sort(),['action','confirmation','operationId','receiptId','repositoryId','revision'].sort());
  assert.equal(restore.receiptId,receipt.receiptId);assert.equal(h.state.repository.refs[R+'renamed'],A);
  assert.equal(h.byId('branch-restore-'+receipt.receiptId).disabled,true);
  assert.match(h.byId('branch-status').textContent,new RegExp(A));
 }
});
test('an ambiguous response permits only explicit identical retry and resolves duplicate rejection through the original outcome',async()=>{
 const state=fixture();let lose=true;
 const h=await harness(state,async input=>{
  const result=await state.respond(input);
  if(input.action==='renameBranch'&&lose){lose=false;throw Error('Synthetic response loss after commit');}
  return result;
 });
 await load(h);await rename(h);
 assert.ok(h.document.getElementById('branch-outcome-refresh'));
 assert.equal(h.byId('branch-delete-review').disabled,true);
 assert.equal(h.byId('branch-retry-original').disabled,true);
 h.check('branch-retry-confirm');h.click('branch-retry-original');await h.flush();
 const mutations=h.calls.filter(c=>c.action==='renameBranch');
 assert.equal(mutations.length,2);assert.deepEqual(mutations[1],mutations[0]);
 assert.equal(h.calls.filter(c=>c.action==='branchOutcome').length,1);
 assert.equal(h.document.getElementById('branch-outcome-refresh'),null);
 assert.equal(state.repository.revision,4);
});
test('same-revision missing outcome remains unknown; only a newer atomic revision proves supersession',async()=>{
 const state=fixture(),h=await harness(state,input=>{
  if(input.action==='renameBranch')throw Error('Synthetic request loss');
  return state.respond(input);
 });
 await load(h);await rename(h);h.click('branch-outcome-refresh');await h.flush();
 assert.equal(h.byId('branch-delete-review').disabled,true);
 assert.equal(h.document.getElementById('branch-outcome-refresh')!==null,true);
 assert.equal(h.calls.filter(c=>c.action==='renameBranch').length,1);
 state.repository.revision++;h.click('branch-outcome-refresh');await h.flush();
 assert.equal(h.document.getElementById('branch-outcome-refresh'),null);
 assert.match(h.byId('branch-status').textContent,/not a success confirmation/);
 assert.equal(h.calls.filter(c=>c.action==='renameBranch').length,1);
});
test('same-identity unsaved text survives branch refresh and stale state; identity denial clears private state',async()=>{
 const state=fixture();let denied=false;
 const h=await harness(state,input=>denied&&input.action==='branchState'?
  new Response('{"error":"ACCESS_DENIED"}',{status:403}):state.respond(input));
 h.select('branch',R+'spare');
 const open=h.walk().find(n=>n.tagName==='BUTTON'&&n.textContent==='Open private draft');h.click(open);await h.flush();
 const file=h.walk().find(n=>n.tagName==='BUTTON'&&n.textContent==='note.txt');h.click(file);await h.flush();
 h.input('editor','unsaved private text — Тоҷикӣ');await load(h);
 assert.equal(h.byId('editor').value,'unsaved private text — Тоҷикӣ');
 assert.equal(h.byId('branch-delete-review').disabled,true);
 state.repository.revision++;await load(h);
 assert.equal(h.byId('editor').value,'unsaved private text — Тоҷикӣ');
 assert.equal(h.byId('editor').readOnly,true);
 let prompted=false;h.dispatch('beforeunload',{preventDefault(){prompted=true;}});assert.equal(prompted,true);
 denied=true;await load(h);
 assert.equal(h.document.getElementById('editor'),null);assert.equal(h.byId('work').hidden,true);
 assert.equal(h.document.getElementById('branch-management'),null);
 assert.doesNotMatch(h.document.body.textContent,/unsaved private text/);
});
test('a lost committed response resolves through lookup and its late delivery cannot repaint after pagehide',async()=>{
 const state=fixture();let deliver;
 const h=await harness(state,async input=>{
  const result=await state.respond(input);
  if(input.action==='renameBranch')return new Promise(resolve=>{deliver=()=>resolve(result);});
  return result;
 });
 await load(h);await rename(h);h.timeout();await h.flush();
 h.click('branch-outcome-refresh');await h.flush();
 assert.equal(h.document.getElementById('branch-outcome-refresh'),null);
 assert.equal(h.calls.filter(c=>c.action==='renameBranch').length,1);
 h.dispatch('pagehide');deliver();await h.flush();
 assert.equal(h.byId('choices').textContent,'');assert.equal(h.byId('work').hidden,true);
 assert.equal(h.document.getElementById('branch-management'),null);
});

test('an archived pending repository omitted by ordinary refresh still resolves its authorized original outcome',async()=>{
 const state=fixture();let lost=true;
 const h=await harness(state,async input=>{
  if(input.action==='repositories'){
   const value=await state.respond(input);if(state.repository.archived)value.repositories=[];return value;
  }
  const value=await state.respond(input);
  if(input.action==='renameBranch'&&lost){lost=false;throw Error('Synthetic committed response loss');}
  return value;
 });
 await load(h);await rename(h);
 state.repository.archived=true;state.repository.revision++;
 const refresh=h.walk().find(n=>n.tagName==='BUTTON'&&n.textContent==='Refresh repositories and drafts');
 h.click(refresh);await h.flush();
 assert.equal(h.byId('repository').value,ID);
 assert.equal(h.document.getElementById('branch-outcome-refresh')!==null,true);
 const create=h.walk().find(n=>n.tagName==='BUTTON'&&n.textContent==='Create branch');
 assert.equal(create.disabled,true);
 h.click('branch-outcome-refresh');await h.flush();
 assert.equal(h.document.getElementById('branch-outcome-refresh'),null);
 assert.match(h.byId('branch-status').textContent,/Branch rename is recorded/);
 assert.equal(h.byId('branch-delete-review').disabled,true);
 assert.equal(h.byId('branch-state-refresh').disabled,false);
 assert.equal(h.walk().find(n=>n.tagName==='BUTTON'&&n.textContent==='Create branch').disabled,true);
 assert.equal(h.walk().find(n=>n.tagName==='BUTTON'&&n.textContent==='Open private draft').disabled,true);
 assert.equal(h.calls.filter(c=>c.action==='renameBranch').length,1);
});
test('capability loss keeps the unknown outcome visible without enabling mutation, and capability refresh restores lookup',async()=>{
 const state=fixture();let enabled=true,lost=true;
 const h=await harness(state,async input=>{
  const value=await state.respond(input);
  if(input.action==='repositories')value.branchLifecycle=enabled?{enabled:true,limits}:{enabled:false};
  if(input.action==='renameBranch'&&lost){lost=false;throw Error('Synthetic committed response loss');}
  return value;
 });
 await load(h);await rename(h);enabled=false;
 const refresh=h.walk().find(n=>n.tagName==='BUTTON'&&n.textContent==='Refresh repositories and drafts');
 h.click(refresh);await h.flush();
 assert.match(h.byId('branch-status').textContent,/still unconfirmed/);
 assert.equal(h.document.getElementById('branch-retry-original'),null);
 assert.equal(h.document.getElementById('branch-confirm-submit'),null);
 const creates=h.walk().filter(n=>n.tagName==='BUTTON'&&n.textContent==='Create branch');
 assert.equal(creates.length,1);assert.equal(creates[0].disabled,true);
 enabled=true;h.click('branch-feature-refresh');await h.flush();
 h.click('branch-outcome-refresh');await h.flush();
 assert.match(h.byId('branch-status').textContent,/Branch rename is recorded/);
 assert.equal(h.calls.filter(c=>c.action==='renameBranch').length,1);
});
