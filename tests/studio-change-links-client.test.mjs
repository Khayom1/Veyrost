import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {runInNewContext,Script} from 'node:vm';
import {setImmediate as turn} from 'node:timers/promises';
import {createChangeLinksClient} from '../studio/change-links-client.mjs';
import {createProjectApp,createStudioProjectBackend} from '../studio/project-app.mjs';
import {nativeGitWorkspaceRoute} from '../studio/native-git-workspace-app.mjs';
import {nativeGitCollaborationRoute} from '../studio/native-git-collaboration-app.mjs';
import {createNativeGitApp} from '../studio/native-git-app.mjs';

const uid=n=>'00000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const oid=n=>n.toString(16).padStart(40,'0');
const actor=uid(1),otherActor=uid(2),repositoryId=uid(200),pullId=uid(500);
const scope={orgId:uid(10),projectId:uid(20),issueId:uid(30),projectRevision:7,issueRevision:3};
const limits={activePerIssue:16,lifetimePerIssue:32,lifetimePerRepository:256,lifetimeGlobal:1024,page:16,requestBytes:4096,responseBytes:65536};
const when='2026-12-15T20:00:00.000Z',clone=v=>structuredClone(v);
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json; charset=utf-8'}});
const error=(status,code)=>new Response(JSON.stringify({error:code}),{status,headers:{'content-type':'application/json'}});

function fixture(){
 const state={actor,scope:clone(scope),repositories:Array.from({length:17},(_,i)=>({repositoryId:uid(200+i),name:'Real repository '+(i+1),
  archived:false,revision:3,refs:{'refs/heads/main':oid(30),'refs/heads/work':oid(29)}})),
  commits:Array.from({length:30},(_,i)=>({oid:oid(30-i),subject:'Actual commit '+(30-i)})),
  pulls:Array.from({length:64},(_,i)=>({pullId:uid(500+i),number:64-i,title:'😀'.repeat(120),
   status:['open','approved','closed','merged'][i%4],sourceRef:'refs/heads/work',reviewEpoch:2,
   sourceOid:oid(29),targetOid:oid(30),mergedOid:i%4===3?oid(30):null,stale:i%4===2})),
  links:[],outcomes:new Map(),effects:0};
 state.view=l=>({...clone(l),issue:{...clone(l.issue),projectRevision:state.scope.projectRevision,issueRevision:state.scope.issueRevision},
  target:{...clone(l.target),repositoryRevision:state.repositories.find(r=>r.repositoryId===l.target.repositoryId).revision}});
 state.makeLink=input=>({
  linkId:randomUUID(),revision:1,state:'active',createdAt:when,removedAt:null,
  issue:{...pickScope(input),projectName:'Real project',number:4,title:'Real issue <script>literal</script>',status:'active',projectArchived:false},
  target:{repositoryId:input.repositoryId,repositoryRevision:input.repositoryRevision,repositoryName:'Real repository 1',repositoryArchived:false,
   kind:input.action==='attachCommit'?'commit':'pull',oid:input.action==='attachCommit'?input.oid:null,pullId:input.action==='attachPull'?input.pullId:null,
   number:input.action==='attachPull'?state.pulls.find(p=>p.pullId===input.pullId).number:null,
   title:input.action==='attachPull'?state.pulls.find(p=>p.pullId===input.pullId).title:null,
   status:input.action==='attachPull'?state.pulls.find(p=>p.pullId===input.pullId).status:null},
  canRemove:true
 });
 state.respond=async(input,headers={})=>{
  if(input.action!=='capability'&&headers['X-VEYROST-Subject']!==state.actor)return error(403,'ACCESS_DENIED');
  const base={subjectId:state.actor};
  if(input.action==='capability')return {...base,enabled:true,limits:clone(limits)};
  if(input.action==='issueLinks')return {...base,scope:clone(state.scope),canAttach:true,
   links:state.links.filter(l=>l.state==='active'&&l.issue.issueId===input.issueId).map(state.view).slice(0,16),nextCursor:null};
  if(input.action==='targetLinks')return {...base,scope:{repositoryId:input.repositoryId,repositoryRevision:input.repositoryRevision,kind:input.kind,
   ...(input.kind==='commit'?{oid:input.oid}:{pullId:input.pullId})},links:state.links.filter(l=>l.state==='active'&&l.target.repositoryId===input.repositoryId&&
    (input.kind==='commit'?l.target.oid===input.oid:l.target.pullId===input.pullId)).map(state.view),nextCursor:null};
  if(input.action==='repositories'){
   const start=input.after?state.repositories.findIndex(r=>r.repositoryId===input.after)+1:0;
   const rows=state.repositories.slice(start,start+16);
   return {...base,scope:clone(state.scope),canAttach:true,repositories:clone(rows),nextAfter:state.repositories.length>start+16?rows.at(-1).repositoryId:null};
  }
  if(input.action==='candidates'&&input.kind==='commit')return {...base,scope:clone(state.scope),canAttach:true,
   repository:{repositoryId:input.repositoryId,revision:input.repositoryRevision,ref:input.ref,tipOid:input.tipOid},
   commits:clone(state.commits.slice(input.offset,input.offset+25)),nextOffset:state.commits.length>input.offset+25?input.offset+25:null};
  if(input.action==='candidates'&&input.kind==='pull')return {...base,scope:clone(state.scope),canAttach:true,
   repository:{repositoryId:input.repositoryId,revision:input.repositoryRevision},pulls:clone(state.pulls)};
  if(input.action==='outcome'){
   const found=state.outcomes.get(input.operationId);
   return found?{...base,receipt:clone(found.receipt),link:state.view(state.links.find(l=>l.linkId===found.receipt.linkId))}:{...base,receipt:null,link:null};
  }
  if(input.action==='resolve'){
   const l=state.links.find(l=>l.linkId===input.linkId);if(!l)return error(403,'ACCESS_DENIED');
   const active=l.state==='active';
   return {...base,link:state.view(l),canOpenIssue:active,canOpenTarget:active,
    commit:active&&l.target.kind==='commit'?{oid:l.target.oid,ref:'refs/heads/main',tipOid:state.repositories[0].refs['refs/heads/main']}:null,
    pull:active&&l.target.kind==='pull'?clone(state.pulls.find(p=>p.pullId===l.target.pullId)):null};
  }
  if(['attachCommit','attachPull','remove'].includes(input.action)){
   const previous=state.outcomes.get(input.operationId);
   if(previous){
    if(JSON.stringify(previous.input)!==JSON.stringify(input))return error(409,'CONFLICT');
    return {...base,receipt:clone(previous.receipt),link:state.view(state.links.find(l=>l.linkId===previous.receipt.linkId))};
   }
   let l;
   if(input.action==='remove'){
    l=state.links.find(l=>l.linkId===input.linkId);
    if(!l||l.state!=='active'||l.revision!==input.revision)return error(409,'CONFLICT');
    Object.assign(l,{revision:2,state:'removed',removedAt:when,canRemove:false});
   }else{l=state.makeLink(input);state.links.push(l)}
   const receipt={operationId:input.operationId,action:input.action,linkId:l.linkId,revision:input.action==='remove'?2:1,createdAt:when};
   state.outcomes.set(input.operationId,{receipt:clone(receipt),input:clone(input)});state.effects++;
   return {...base,receipt,link:state.view(l)};
  }
  return error(400,'INVALID_ARGUMENTS');
 };
 return state;
}
function pickScope(value){return Object.fromEntries(Object.keys(scope).map(k=>[k,value[k]]))}

function dom(){
 const document={activeElement:null};
 const contains=(root,node)=>root===node||root.children?.some(child=>contains(child,node));
 class Text{constructor(value){this.nodeType=3;this.textContent=String(value);this.parentElement=null}}
 class Element{
  constructor(tag){this.nodeType=1;this.tagName=tag.toUpperCase();this.childNodes=[];this.attributes={};this.value='';this.disabled=false;this.hidden=false;this.parentElement=null;
   this.selectionStart=this.tagName==='INPUT'||this.tagName==='TEXTAREA'?0:null;this.selectionEnd=this.selectionStart;this.selectionDirection='none'}
  get id(){return this.attributes.id||''}set id(value){this.attributes.id=String(value)}
  get children(){return this.childNodes.filter(node=>node.nodeType===1)}
  get textContent(){return this.childNodes.map(n=>n.textContent).join('')}
  set textContent(value){this.replaceChildren(...(value==null||value===''?[]:[new Text(value)]))}
  setAttribute(key,value){this.attributes[key]=String(value)}
  getAttribute(key){return this.attributes[key]??null}
  append(...nodes){for(let node of nodes){if(typeof node==='string')node=new Text(node);node.parentElement=this;this.childNodes.push(node)}}
  replaceChildren(...nodes){if(this.children.some(n=>contains(n,document.activeElement)))document.activeElement=document.body;for(const child of this.childNodes)child.parentElement=null;this.childNodes=[];this.append(...nodes)}
  contains(node){return contains(this,node)}
  focus(){if(!disabled(this))document.activeElement=this}
  setSelectionRange(start,end,direction){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction||'none'}
 }
 const walk=function*(node){yield node;for(const child of node.children||[])yield* walk(child)};
 document.createElement=tag=>new Element(tag);
 document.documentElement=new Element('html');document.body=new Element('body');document.documentElement.append(document.body);document.activeElement=document.body;
 document.getElementById=id=>[...walk(document.documentElement)].find(n=>n.id===id)||null;
 const host=new Element('section'),draft=new Element('textarea');draft.id='host-draft';draft.value='private unsaved issue text';host.append(draft);document.body.append(host);
 const mount=new Element('section');mount.id='change-links';document.body.append(mount);
 return {document,mount,draft,walk:()=>[...walk(document.documentElement)]};
}
function disabled(node){for(let p=node;p;p=p.parentElement)if(p.disabled||p.inert)return true;return false}
async function harness({state=fixture(),route,ignoreAbort=false,parentSignal,locale='en',ready=true}={}){
 const {document,mount,draft,walk}=dom(),calls=[],navigation=[],resolved=[],events=new Map(),timers=new Map(),confirmations=[];
 let timerId=0,denials=0,confirmation=true,language=locale,currentContext={kind:'issue',...clone(state.scope),subjectId:state.actor,generation:0};
 const fetch=async(url,options)=>{
  assert.equal(url,'/api/change-links');assert.equal(options.method,'POST');assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');
  const input=JSON.parse(options.body),headers=clone(options.headers);calls.push({input:clone(input),headers});
  assert.equal(headers['Content-Type'],'application/json');
  if(input.action==='capability')assert.equal(headers['X-VEYROST-Subject'],undefined);
  else assert.match(headers['X-VEYROST-Subject'],/^[0-9a-f-]{36}$/);
  return new Promise((resolve,reject)=>{
   const abort=()=>{if(!ignoreAbort)reject(Object.assign(Error('Aborted'),{name:'AbortError'}))};
   if(options.signal.aborted&&!ignoreAbort){abort();return}
   options.signal.addEventListener('abort',abort,{once:true});
   Promise.resolve().then(()=>route?route(input,headers,state):state.respond(input,headers)).then(value=>{
    options.signal.removeEventListener('abort',abort);resolve(value instanceof Response?value:json(value));
   },e=>{options.signal.removeEventListener('abort',abort);reject(e)});
  });
 };
 const window={location:{hash:'',assign:href=>navigation.push(href)},confirm:message=>{confirmations.push(message);return confirmation},
  addEventListener:(name,fn)=>{if(!events.has(name))events.set(name,new Set());events.get(name).add(fn)},
  removeEventListener:(name,fn)=>events.get(name)?.delete(fn)};
 const opts={enabled:true,mount,getLocale:()=>language,getContext:()=>currentContext,isCurrent:()=>true,signal:parentSignal,
  onIdentityDenied:()=>{denials++;draft.value='';currentContext=null},applyResolved:value=>{resolved.push(clone(value))},beforeNavigate:()=>true};
 const context={opts,document,window,fetch,crypto:{randomUUID},AbortController,TextDecoder,TextEncoder,Uint8Array,
  setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id)};
 for(const name of ['localStorage','sessionStorage','indexedDB'])Object.defineProperty(context,name,{get(){throw Error('Private persistence forbidden')}});
 runInNewContext('globalThis.client=('+createChangeLinksClient.toString()+')(opts);',context);
 const client=context.client;
 const flush=async()=>{for(let i=0;i<20;i++)await turn()};
 const byId=id=>{const node=document.getElementById(id);assert.ok(node,'Missing '+id);return node};
 const click=id=>{const node=typeof id==='string'?byId(id):id;assert.equal(disabled(node),false,'Disabled '+node.id);node.focus();node.onclick()};
 const select=(id,value,{force=false}={})=>{const n=byId(id);if(!force)assert.equal(disabled(n),false,'Disabled '+id);n.value=value;n.focus();n.onchange()};
 const input=(id,value)=>{const n=byId(id);assert.equal(disabled(n),false);n.value=value;n.oninput()};
 client.bind(currentContext);if(ready&&!parentSignal?.aborted)await client.refresh();
 return {client,state,calls,navigation,resolved,document,draft,walk,byId,click,select,input,flush,events,timers,confirmations,
  get denials(){return denials},setConfirm:value=>{confirmation=value},
  locale:value=>{language=value;client.relabel()},
  context:value=>{currentContext=value;client.bind(value)},
  dispatch:(name,value={})=>{for(const fn of [...events.get(name)||[]])fn(value)},
  timeout:()=>{const entry=[...timers].find(([,t])=>t.ms===60000);assert.ok(entry);timers.delete(entry[0]);entry[1].fn()}};
}
async function choose(h){h.select('cl-repository',repositoryId);await h.flush()}
async function attach(h,commit=oid(30)){await choose(h);h.select('cl-commit',commit);h.click('cl-attach');await h.flush()}

test('default-off factory needs no browser; wrappers reject nonboolean activation and serialize one self-contained widget',async()=>{
 assert.equal(createChangeLinksClient().hasPending(),false);
 for(const enabled of ['true',1,null])assert.throws(()=>createChangeLinksClient({enabled}),/boolean/);
 const origin='https://studio.veyrost.com';
 for(const flag of [undefined,false,true]){
  const project=createProjectApp({enabled:true,changeLinks:flag,store:{run:async()=>({})},verifyBrowserSession:async()=>null,admit:async()=>true});
  const routes=[
   {html:await project(new Request(origin+'/projects')),js:await project(new Request(origin+'/project.js'))},
   {html:nativeGitWorkspaceRoute(new Request(origin+'/git-workspace'),{changeLinks:flag}),js:nativeGitWorkspaceRoute(new Request(origin+'/native-git-workspace.js'),{changeLinks:flag})},
   {html:nativeGitCollaborationRoute(new Request(origin+'/git-collaboration'),{enabled:true,changeLinks:flag,store:{collaborate(){}}}),
    js:nativeGitCollaborationRoute(new Request(origin+'/git-collaboration.js'),{enabled:true,changeLinks:flag,store:{collaborate(){}}})}
  ];
  for(const pair of routes){
   const html=await pair.html.text(),script=await pair.js.text();
   assert.equal(html.includes('id="change-links"'),flag===true);
   assert.equal(script.includes('X-VEYROST-Subject'),flag===true);
   assert.doesNotThrow(()=>new Script(script));
   assert.match(pair.js.headers.get('content-security-policy'),/script-src 'self'/);
  }
 }
 for(const flag of ['true',1,null]){
  assert.throws(()=>createProjectApp({changeLinks:flag}),/boolean/);
  assert.throws(()=>createStudioProjectBackend({changeLinks:flag}),/boolean/);
  assert.throws(()=>createNativeGitApp({changeLinks:flag}),/boolean/);
  assert.throws(()=>nativeGitWorkspaceRoute(new Request(origin+'/git-workspace'),{changeLinks:flag}),/boolean/);
  assert.throws(()=>nativeGitCollaborationRoute(new Request(origin+'/git-collaboration'),{changeLinks:flag}),/boolean/);
 }
});

test('the actual serialized widget selects real names, 25+5 history, full OIDs and all64 bounded PR candidates in each locale',async()=>{
 for(const locale of ['en','tg','ru']){
  const h=await harness({locale});
  assert.equal(h.byId('cl-repository').children.length,17);
  h.click('cl-more-repositories');await h.flush();
  assert.equal(h.byId('cl-repository').children.length,18);
  await choose(h);assert.equal(h.byId('cl-commit').children.length,26);
  h.click('cl-more-commits');await h.flush();assert.equal(h.byId('cl-commit').children.length,6);
  assert.deepEqual(h.calls.filter(c=>c.input.action==='candidates').map(c=>c.input.offset),[0,25]);
  h.select('cl-commit',oid(1));h.click('cl-attach');await h.flush();
  const first=h.calls.find(c=>c.input.action==='attachCommit');
  assert.equal(first.input.oid,oid(1));assert.equal(first.input.ref,'refs/heads/main');assert.equal(first.headers['X-VEYROST-Subject'],actor);
  assert.deepEqual(Object.keys(first.input).sort(),['action',...Object.keys(scope),'repositoryId','repositoryRevision','ref','oid','operationId'].sort());
  h.input('cl-exact-oid',oid(17));h.click('cl-attach');await h.flush();
  assert.equal(h.calls.filter(c=>c.input.action==='attachCommit').at(-1).input.oid,oid(17));
  h.select('cl-kind','pull');await h.flush();assert.equal(h.byId('cl-pull').children.length,65);
  h.select('cl-pull',uid(502));h.click('cl-attach');await h.flush();
  const linked=h.calls.find(c=>c.input.action==='attachPull').input;
  assert.equal(linked.pullId,uid(502));assert.equal(linked.reviewEpoch,2);
  assert.equal(linked.sourceOid,oid(29));assert.equal(linked.targetOid,oid(30));
  assert.equal(h.walk().some(n=>n.tagName==='SCRIPT'||n.tagName==='IMG'),false);
  assert.equal(h.calls.some(c=>c.input.action==='pullCompare'),false);
  h.client.dispose();
 }
});

test('unknown request plus null outcome keeps the original UUID, subject, versions and selection frozen',async()=>{
 const state=fixture();let failFirst=true;
 const h=await harness({state,route:(input,headers)=>{
  if(input.action==='attachCommit'&&failFirst){failFirst=false;throw Error('Synthetic request loss before response')}
  return state.respond(input,headers);
 }});
 await attach(h);assert.equal(h.client.hasPending(),true);
 const original=clone(h.calls.find(c=>c.input.action==='attachCommit'));
 h.click('cl-outcome');await h.flush();
 assert.equal(h.client.hasPending(),true);assert.match(h.byId('cl-status').textContent,/missing receipt does not mean cancellation/);
 assert.equal(h.client.canLeave(),false);assert.equal(disabled(h.byId('cl-attach')),true);
 // The original effect can commit after a null lookup; subsequent source changes
 // must not alter the request used to recover its committed receipt.
 await state.respond(original.input,original.headers);state.scope.projectRevision++;state.scope.issueRevision++;state.repositories[0].revision++;
 h.click('cl-retry');await h.flush();
 const attempts=h.calls.filter(c=>c.input.action==='attachCommit');
 assert.equal(attempts.length,2);assert.deepEqual(attempts[1],original);
 assert.equal(state.effects,1);assert.equal(h.client.hasPending(),false);
 assert.equal(h.calls.filter(c=>c.input.action==='outcome').length,1);
});

test('recovery displays original receipt with current removed state and never resurrects an old attachment',async()=>{
 const state=fixture();let lose=true;
 const h=await harness({state,route:async(input,headers)=>{
  const value=await state.respond(input,headers);
  if(input.action==='attachCommit'&&lose){lose=false;throw Error('Synthetic committed response loss')}
  return value;
 }});
 await attach(h);assert.equal(state.effects,1);assert.equal(h.client.hasPending(),true);
 const old=state.links[0];old.state='removed';old.revision=2;old.removedAt=when;old.canRemove=false;
 h.click('cl-outcome');await h.flush();
 assert.equal(h.client.hasPending(),false);assert.equal(old.state,'removed');
 assert.match(h.byId('cl-status').textContent,/now removed/);
 assert.equal(h.byId('cl-links').textContent,'No visible links.');
 assert.equal(h.calls.filter(c=>c.input.action==='attachCommit').length,1);
});

test('expected subject prevents an equally authorized replacement account from committing the prepared action',async()=>{
 const state=fixture(),h=await harness({state});await choose(h);h.select('cl-commit',oid(30));
 state.actor=otherActor;h.click('cl-attach');await h.flush();
 assert.equal(state.effects,0);
 assert.equal(h.calls.find(c=>c.input.action==='attachCommit').headers['X-VEYROST-Subject'],actor);
 assert.equal(h.denials,1);assert.equal(h.draft.value,'');
 assert.equal(h.document.getElementById('cl-repository'),null);assert.equal(h.client.hasPending(),false);
});

test('late candidate delivery cannot repaint a new ref or unlock its outstanding request',async()=>{
 const state=fixture();let oldDelivery,newDelivery;
 const h=await harness({state,ignoreAbort:true,route:async(input,headers)=>{
  const result=await state.respond(input,headers);
  if(input.action==='candidates'&&input.kind==='commit')return new Promise(resolve=>{
   if(input.ref==='refs/heads/main')oldDelivery=()=>resolve(result);else newDelivery=()=>resolve(result);
  });
  return result;
 }});
 h.select('cl-repository',repositoryId);await h.flush();assert.ok(oldDelivery);
 h.select('cl-ref','refs/heads/work',{force:true});await h.flush();assert.ok(newDelivery);
 oldDelivery();await h.flush();
 assert.equal(h.byId('cl-ref').value,'refs/heads/work');assert.equal(disabled(h.byId('cl-attach')),true);
 assert.equal(h.byId('cl-commit').children.length,1);
 newDelivery();await h.flush();
 assert.equal(h.byId('cl-ref').value,'refs/heads/work');assert.equal(h.byId('cl-commit').children.length,26);
 assert.equal(disabled(h.byId('cl-ref')),false);
});

test('old aborted mutation finalizer cannot unlock or paint after clear and a newer bound read',async()=>{
 const state=fixture();let oldDelivery,newRead;let holdRead=false;
 const h=await harness({state,ignoreAbort:true,route:async(input,headers)=>{
  const value=await state.respond(input,headers);
  if(input.action==='attachCommit')return new Promise(resolve=>{oldDelivery=()=>resolve(value)});
  if(input.action==='issueLinks'&&holdRead)return new Promise(resolve=>{newRead=()=>resolve(value)});
  return value;
 }});
 await attach(h);assert.ok(oldDelivery);
 h.client.clear();state.scope.issueId=uid(31);holdRead=true;
 h.context({kind:'issue',...clone(state.scope),subjectId:actor,generation:1});
 const loading=h.client.refresh();await h.flush();assert.ok(newRead);
 oldDelivery();await h.flush();
 assert.equal(disabled(h.byId('cl-refresh')),true);assert.doesNotMatch(h.byId('cl-status').textContent,/request is recorded/);
 newRead();await loading;await h.flush();
 assert.equal(disabled(h.byId('cl-refresh')),false);assert.equal(h.byId('cl-links').textContent,'No visible links.');
});

test('link-only work preserves dirty host value, selection and focus; remove requires a real confirmation',async()=>{
 const state=fixture();let deliver;
 const h=await harness({state,route:async(input,headers)=>{
  const value=await state.respond(input,headers);
  if(input.action==='attachCommit')return new Promise(resolve=>{deliver=()=>resolve(value)});
  return value;
 }});
 await attach(h);h.draft.value='unsaved Тоҷикӣ / русский';h.draft.focus();h.draft.setSelectionRange(3,11,'forward');
 deliver();await h.flush();
 assert.equal(h.document.activeElement,h.draft);assert.equal(h.draft.value,'unsaved Тоҷикӣ / русский');
 assert.equal(h.draft.selectionStart,3);assert.equal(h.draft.selectionEnd,11);
 const id=state.links[0].linkId;h.setConfirm(false);h.click('cl-remove-'+id);await h.flush();assert.equal(state.effects,1);
 h.setConfirm(true);h.click('cl-remove-'+id);await h.flush();assert.equal(state.effects,2);
 assert.equal(state.links[0].state,'removed');assert.equal(h.draft.value,'unsaved Тоҷикӣ / русский');
 assert.equal(h.confirmations.length,2);assert.equal(h.document.activeElement.id,'cl-status');
});

test('resolve accepts only complete fragments, validates the requested link ID and constructs fixed destinations',async()=>{
 const state=fixture(),h=await harness({state});await attach(h);
 const id=state.links[0].linkId,count=h.calls.length;
 assert.equal(await h.client.resolveFragment('#'+repositoryId,'commit'),false);
 for(const fragment of ['#change-link='+id+'&other=1','#CHANGE-LINK='+id,'#change%2Dlink='+id])assert.equal(await h.client.resolveFragment(fragment,'commit'),true);
 assert.equal(h.calls.length,count);assert.equal(h.resolved.length,0);
 await h.client.resolveFragment('#change-link='+id,'commit');assert.equal(h.resolved.length,1);assert.equal(h.resolved[0].commit.oid,oid(30));
 h.click('cl-open-'+id);await h.flush();
 assert.deepEqual(h.navigation,['/git-workspace#change-link='+id]);
 const wrong=fixture();let alter=false;
 const bad=await harness({state:wrong,route:async(input,headers)=>{
  const value=await wrong.respond(input,headers);
  if(alter&&input.action==='resolve')value.link.linkId=uid(999);
  return value;
 }});
 await attach(bad);alter=true;bad.click('cl-open-'+wrong.links[0].linkId);await bad.flush();assert.deepEqual(bad.navigation,[]);
});

test('malformed receipt or oversized private response cannot claim success or expose candidate fields',async()=>{
 const state=fixture();
 const h=await harness({state,route:async(input,headers)=>{
  const value=await state.respond(input,headers);
  if(input.action==='attachCommit')value.receipt.revision=2;
  return value;
 }});
 await attach(h);assert.equal(h.client.hasPending(),true);assert.doesNotMatch(h.byId('cl-status').textContent,/request is recorded/);
 const huge=await harness({route:async(input,headers,s)=>{
  const value=await s.respond(input,headers);
  if(input.action==='candidates')return new Response(' '.repeat(65537),{headers:{'content-type':'application/json'}});
  return value;
 }});
 await choose(huge);assert.equal(huge.byId('cl-commit').children.length,1);assert.equal(huge.state.effects,0);
});

test('already-aborted host, pagehide, and dispose fence requests and remove every registered lifecycle listener',async()=>{
 const parent=new AbortController();parent.abort();
 const stopped=await harness({parentSignal:parent.signal});await stopped.client.refresh();assert.equal(stopped.calls.length,0);
 const state=fixture();let delivery;
 const h=await harness({state,ignoreAbort:true,route:async(input,headers)=>{
  const value=await state.respond(input,headers);
  if(input.action==='attachCommit')return new Promise(resolve=>{delivery=()=>resolve(value)});
  return value;
 }});
 await attach(h);h.dispatch('pagehide');delivery();await h.flush();
 assert.equal(h.document.getElementById('cl-links'),null);assert.equal(h.document.getElementById('change-links').textContent,'');
 h.client.dispose();
 for(const name of ['pagehide','pageshow','beforeunload'])assert.equal(h.events.get(name)?.size||0,0);
});

test('a real client deadline leaves the operation unknown until its actor-private receipt is recovered',async()=>{
 const state=fixture();let delivery;
 const h=await harness({state,route:async(input,headers)=>{
  const value=await state.respond(input,headers);
  if(input.action==='attachCommit')return new Promise(resolve=>{delivery=()=>resolve(value)});
  return value;
 }});
 await attach(h);assert.equal(state.effects,1);h.timeout();await h.flush();
 assert.equal(h.client.hasPending(),true);assert.match(h.byId('cl-status').textContent,/still unconfirmed/);
 h.click('cl-outcome');await h.flush();assert.equal(h.client.hasPending(),false);
 delivery();await h.flush();assert.equal(state.effects,1);
 assert.equal(h.calls.filter(c=>c.input.action==='attachCommit').length,1);
});

test('bootstrap identity reads retain raw host generation without a resource scope and never reuse an old flight',async()=>{
 const state=fixture();let first,second,number=0;
 const h=await harness({state,ready:false,ignoreAbort:true,route:async(input,headers)=>{
  const value=await state.respond(input,headers);
  if(input.action==='capability')return new Promise(resolve=>{if(++number===1)first=()=>resolve(value);else second=()=>resolve(value)});
  return value;
 }});
 h.context({subjectId:actor,generation:1});
 const old=h.client.identify().then(value=>({value}),error=>({error}));
 await h.flush();assert.ok(first);
 h.context({subjectId:actor,generation:2});
 const fresh=h.client.identify();await h.flush();assert.ok(second);
 first();await h.flush();const oldResult=await old;assert.equal(oldResult.error.code,'STALE');
 const shared=h.client.identify();await h.flush();assert.equal(number,2);
 second();assert.equal(await fresh,actor);assert.equal(await shared,actor);
});
