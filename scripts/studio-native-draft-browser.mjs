import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function draftBrowserAcceptance({app,users,active,repositoryId,browserRepositoryId,draftId,api,native}){
 const root=await mkdtemp('/tmp/native-draft-browser-');await mkdir(root+'/config');await mkdir(root+'/cache');
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',
  env:{...process.env,XDG_CONFIG_HOME:root+'/config',XDG_CACHE_HOME:root+'/cache'},args:['--no-sandbox','--disable-dev-shm-usage']});
 const contexts=[],pages={},errors=[];let external=0,delayNext=false,releaseDelay,announceDelay,delay;
 let holdStage=false,releaseStage,announceStage,stageDelay;
 const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
 try{
  for(const who of ['a','b','c']){
   const context=await browser.newContext({viewport:{width:360,height:840},locale:'en-US'});contexts.push(context);
   await context.addInitScript({content:axe});
   await context.addCookies([{name:'fixture',value:who,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const req=route.request();if(new URL(req.url()).origin!=='https://studio.veyrost.com'){external++;return route.abort();}
    const raw=req.postDataBuffer(),response=await app.fetch(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),...(raw?{body:raw}:{})}));
    const body=Buffer.from(await response.arrayBuffer());
    if(who==='a'&&holdStage&&raw&&JSON.parse(raw).action==='stage'){holdStage=false;announceStage();await stageDelay;}
    if(who==='b'&&delayNext&&raw&&JSON.parse(raw).action==='get'){delayNext=false;announceDelay?.();await delay;}
    try{await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});}catch{}
   });
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));pages[who]=page;
   await page.goto('https://studio.veyrost.com/git-editor');
  }
  const {a,b,c}=pages;
  const idle=page=>page.waitForFunction(()=>document.querySelector('#status')?.textContent.startsWith('Saved to your private draft.'));
  await Promise.all([idle(a),idle(b),idle(c)]);
  const browserApi=(page,value)=>page.evaluate(async data=>{
   const r=await fetch('/api/native-draft',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   return {status:r.status,value:await r.json()};
  },value);
  assert.equal((await browserApi(a,{action:'get',draftId})).status,403);
  assert.equal((await browserApi(c,{action:'get',draftId})).status,403);
  assert.equal(await c.locator('#repository option').count(),0);
  await a.getByLabel('Repository',{exact:true}).selectOption(browserRepositoryId);
  assert.equal(await a.getByRole('button',{name:'Open private draft',exact:true}).isDisabled(),true);
  const initialMain=(await native.get(users.a,browserRepositoryId)).refs['refs/heads/main'];
  const branchForm=a.getByRole('group',{name:'Create branch',exact:true});
  await branchForm.getByLabel('New branch name',{exact:true}).fill('browser-work');
  await branchForm.getByRole('button',{name:'Create branch',exact:true}).click();await idle(a);
  assert.equal((await native.get(users.a,browserRepositoryId)).refs['refs/heads/browser-work'],initialMain);
  await a.getByRole('button',{name:'Open private draft',exact:true}).click();await idle(a);
  const ownA=(await api('a',{action:'list'})).drafts.find(d=>d.repositoryId===browserRepositoryId).draftId;
  await a.getByRole('button',{name:'README.md',exact:true}).click();await idle(a);
  const createdText='# From main-only repository through browser branch creation\n';
  await a.getByLabel('File content',{exact:true}).fill(createdText);await idle(a);
  stageDelay=new Promise(resolve=>{releaseStage=resolve;});
  const stageEntered=new Promise(resolve=>{announceStage=resolve;});holdStage=true;
  await a.locator('article.change').getByRole('button',{name:'Stage change',exact:true}).click();await stageEntered;
  const heldEditor=a.getByLabel('File content',{exact:true});
  assert.equal(await heldEditor.evaluate(element=>element.readOnly),true);
  await heldEditor.focus();await a.keyboard.press('End');await a.keyboard.type('MUST NOT ENTER A HELD MUTATION');
  assert.equal(await heldEditor.inputValue(),createdText);
  assert.equal((await api('a',{action:'get',draftId:ownA})).draft.changes[0].content,createdText);
  releaseStage();await idle(a);
  assert.equal(await heldEditor.evaluate(element=>element.readOnly),false);
  assert.equal(await heldEditor.inputValue(),createdText);
  await a.getByLabel('Commit message',{exact:true}).fill('First browser branch commit');
  await a.getByRole('button',{name:'Commit staged changes',exact:true}).click();await idle(a);
  const createdSnapshot=await native.get(users.a,browserRepositoryId),createdOid=createdSnapshot.refs['refs/heads/browser-work'];
  assert.notEqual(createdOid,initialMain);assert.equal(createdSnapshot.refs['refs/heads/main'],initialMain);
  // This receipt describes this draft's canonical commit, not the whole editor.
  await a.setViewportSize({width:320,height:760});
  assert.ok((await a.locator('#status').textContent()).includes(createdOid));
  await a.getByRole('button',{name:'Refresh repositories and drafts',exact:true}).click();await idle(a);
  assert.ok((await a.locator('#status').textContent()).includes(createdOid),'refresh of the same draft retains its receipt');
  await a.getByLabel('Repository',{exact:true}).selectOption(repositoryId);
  await a.getByLabel('Branch',{exact:true}).selectOption('refs/heads/work');
  const ownDrafts=async()=>(await api('a',{action:'list'})).drafts;
  const ids=rows=>rows.map(d=>d.draftId).sort();
  const priorIds=ids(await ownDrafts());
  const priorCanonical=(await native.get(users.a,repositoryId)).refs['refs/heads/work'];
  await a.getByRole('button',{name:'Open private draft',exact:true}).click();await idle(a);
  await a.getByRole('heading',{name:'Canonical editor fixture — work',exact:true}).waitFor();
  assert.doesNotMatch(await a.locator('#status').textContent(),/Canonical commit created/,'opening another draft does not claim a canonical commit there');
  assert.ok(!(await a.locator('#status').textContent()).includes(createdOid));
  assert.equal((await native.get(users.a,repositoryId)).refs['refs/heads/work'],priorCanonical);
  const added=(await ownDrafts()).filter(d=>!priorIds.includes(d.draftId));
  assert.equal(added.length,1);assert.equal(added[0].repositoryId,repositoryId);assert.equal(added[0].ref,'refs/heads/work');
  assert.deepEqual((await api('a',{action:'get',draftId:added[0].draftId})).draft.changes,[]);
  await api('a',{action:'discard',draftId:added[0].draftId,revision:added[0].revision});
  assert.deepEqual(ids(await ownDrafts()),priorIds);
  console.log('PASS 320px canonical commit receipt stays with its draft after refresh and never follows a switch to another repository');
  assert.equal((await browserApi(b,{action:'get',draftId:ownA})).status,403);
  await b.getByRole('button',{name:'Canonical editor fixture — work',exact:true}).click();await idle(b);
  await b.getByRole('button',{name:'README.md',exact:true}).click();await idle(b);
  const autosaved='# Autosaved from the browser\n<img src=x onerror="window.draftXss=true">\n';
  await b.getByLabel('File content',{exact:true}).fill(autosaved);await idle(b);
  assert.equal((await api('b',{action:'get',draftId})).draft.changes[0].content,autosaved);
  await b.reload();await idle(b);await b.getByRole('button',{name:'Canonical editor fixture — work',exact:true}).click();await idle(b);
  await b.locator('article.change').filter({has:b.getByRole('heading',{name:'Edit: README.md',exact:true})}).getByRole('button',{name:'View draft file',exact:true}).click();
  assert.equal(await b.getByLabel('File content',{exact:true}).inputValue(),autosaved);
  assert.equal(await b.evaluate(()=>Boolean(window.draftXss)),false);assert.equal(await b.locator('img').count(),0);
  const second=await contexts[1].newPage();second.on('pageerror',e=>errors.push(e.message));
  await second.goto('https://studio.veyrost.com/git-editor');await idle(second);
  await second.getByRole('button',{name:'Canonical editor fixture — work',exact:true}).click();await idle(second);
  await second.getByRole('button',{name:'README.md',exact:true}).click();await idle(second);
  const winning='# Winning first tab\n',losing='# Preserve this conflicting second tab\n';
  await b.getByLabel('File content',{exact:true}).fill(winning);await idle(b);
  await second.getByLabel('File content',{exact:true}).fill(losing);
  await second.getByText('The draft or branch changed. Your unsaved text is preserved on this page. Copy it before explicitly reloading.',{exact:true}).waitFor();
  assert.equal(await second.getByLabel('File content',{exact:true}).inputValue(),losing);
  assert.equal((await api('b',{action:'get',draftId})).draft.changes[0].content,winning);
  await second.getByLabel('Discard unsaved edits when reloading',{exact:true}).check();
  await second.getByRole('button',{name:'Reload saved draft',exact:true}).click();await idle(second);
  await second.close();

  const create=b.getByRole('group',{name:'Create file',exact:true});
  await create.getByLabel('New file path',{exact:true}).fill('browser-new.txt');
  await create.getByRole('button',{name:'Create file',exact:true}).click();await idle(b);
  const browserText='Canonical browser content\n<script>window.draftXss=true</script>\n';
  await b.getByLabel('File content',{exact:true}).fill(browserText);await idle(b);
  const rename=b.getByRole('group',{name:'Rename file',exact:true});
  await rename.getByLabel('New path',{exact:true}).fill('browser-renamed.txt');
  await rename.getByRole('button',{name:'Rename file',exact:true}).click();await idle(b);
  assert.equal((await api('b',{action:'get',draftId})).draft.changes.some(v=>v.path==='browser-renamed.txt'),true);
  await b.getByRole('button',{name:'keep.txt',exact:true}).click();await idle(b);
  await b.getByRole('button',{name:'Remove file from draft',exact:true}).click();await idle(b);
  for(const heading of ['Edit: README.md','Create: browser-renamed.txt','Remove: keep.txt']){
   const article=b.locator('article.change').filter({has:b.getByRole('heading',{name:heading,exact:true})});
   await article.getByRole('button',{name:'Stage change',exact:true}).click();await idle(b);
  }
  await b.getByRole('button',{name:'Preview staged changes',exact:true}).click();await idle(b);
  assert.match(await b.locator('#diff').textContent(),/browser-renamed\.txt/);
  assert.equal(await b.evaluate(()=>Boolean(window.draftXss)),false);
  const before=(await native.get(users.b,repositoryId)).refs['refs/heads/work'];
  await b.getByLabel('Commit message',{exact:true}).fill('Browser acceptance canonical commit');
  await b.getByRole('button',{name:'Commit staged changes',exact:true}).click();await idle(b);
  const after=(await native.get(users.b,repositoryId)).refs['refs/heads/work'];
  assert.notEqual(after,before);assert.equal((await api('b',{action:'get',draftId})).draft.changes.length,0);
  assert.match(await b.locator('#status').textContent(),new RegExp(after));
  for(const [language,label,title]of [['tg','Забон','Муҳаррири Git-и аслӣ'],['ru','Язык','Редактор канонического Git'],['en','Language','Canonical Git editor']]){
   const languageControl=b.locator('#language');
   await languageControl.selectOption(language);await b.getByRole('heading',{level:1,name:title,exact:true}).waitFor();
   assert.equal(await languageControl.inputValue(),language);
   assert.equal(await b.locator('html').getAttribute('lang'),language);
   assert.equal(await b.getByRole('combobox',{name:label,exact:true}).getAttribute('id'),'language');
   assert.equal(await languageControl.evaluate(element=>element.parentElement.firstChild.textContent.trim()),label);
   for(const width of [360,768,1280]){
    await b.setViewportSize({width,height:840});assert.equal(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
   }
   const violations=await b.evaluate(async()=>{const out=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}});
    return out.violations.map(v=>({id:v.id,impact:v.impact}));});
   assert.deepEqual(violations,[]);
  }
  await b.getByRole('button',{name:'README.md',exact:true}).focus();await b.keyboard.press('Enter');await idle(b);
  assert.equal(await b.getByLabel('File content',{exact:true}).inputValue(),winning);
  assert.equal(await b.evaluate(()=>localStorage.length+sessionStorage.length),0);
  delay=new Promise(resolve=>{releaseDelay=resolve;});
  const delayed=new Promise(resolve=>{announceDelay=resolve;});delayNext=true;
  await b.getByRole('button',{name:'Reload saved draft',exact:true}).click();await delayed;
  await b.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await b.locator('#editor').count(),0);
  await b.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await idle(b);releaseDelay();await b.waitForTimeout(50);
  assert.equal(await b.locator('#editor').count(),0);
  await b.getByRole('button',{name:'Canonical editor fixture — work',exact:true}).click();await idle(b);
  active.delete(users.b.sessionId);
  await b.getByRole('button',{name:'Refresh repositories and drafts',exact:true}).click();
  await b.getByText('The live session or write permission is unavailable. Sign in again and refresh.',{exact:true}).waitFor();
  assert.equal(await b.locator('#editor').count(),0);assert.equal(await b.locator('article.change').count(),0);
  active.add(users.b.sessionId);
  assert.equal(external,0);assert.deepEqual(errors,[]);
  console.log('PASS actual Chromium/private PostgreSQL autosave persistence, two-tab CAS and readonly editor during held mutations; create/rename/remove/staging/diff/canonical commit; three identities, XSS literals, TG/RU/EN/axe/mobile/keyboard, page restoration and session revocation');
  return {oid:after,readme:winning,text:browserText,createdOid,createdText};
 }finally{releaseDelay?.();releaseStage?.();for(const context of contexts)await context.close();await browser.close();await rm(root,{recursive:true,force:true});}
}
