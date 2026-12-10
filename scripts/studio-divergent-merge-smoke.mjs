import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
export async function runStudioMergeSmoke(browser,worker,origin){
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const context=await browser.newContext({viewport});
  try{
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin!==origin||req.method()!=='GET')return route.abort();
    const response=await worker.fetch(new Request(url.href),{});return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   });
   await page.goto(origin+'/');await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');await page.locator('#language').selectOption('en');
   const w=(a,b)=>({name:'Merge fixture',active:'a.txt',files:[{path:'a.txt',source:a},{path:'b.txt',source:b}]});
   const target=w('target','target-only'),source=w('source','old'),base=w('old','old');
   const repository={version:1,current:'main',next:5,branches:[{name:'main',head:3},{name:'feature',head:2}],commits:[{id:1,parent:null,updated:1000,message:'Initial',workspace:base},{id:2,parent:1,updated:2000,message:'Source',workspace:source},{id:3,parent:1,updated:2000,message:'Target',workspace:target}],pulls:[{id:4,title:'Divergent review',source:'feature',target:'main',sourceHead:2,targetHead:3,state:'open'}],issues:[]};
   await page.locator('#backup-options summary').click();page.once('dialog',d=>d.accept());await page.locator('#native-restore').setInputFiles({name:'merge.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'veyrost-native-repository-v1',workspace:target,repository}))});
   const row=page.locator('#device-list .project-row').filter({hasText:'Merge fixture'});await row.waitFor();page.on('dialog',d=>d.accept());await row.getByRole('button',{name:'Open',exact:true}).click();
   await page.locator('[data-repo-view=pulls]').click();await page.locator('#native-pull-list').getByRole('button',{name:'Compare',exact:true}).click();
   const panel=page.locator('#native-resolve-panel');await panel.waitFor();const apply=page.locator('#native-resolve-merge');
   assert.equal(await apply.isDisabled(),true);
   await panel.locator('select').selectOption('manual');assert.equal(await apply.isDisabled(),true);
   await panel.locator('textarea').fill('combined manual result');await panel.getByRole('checkbox',{name:'I reviewed the manual result'}).check();assert.equal(await apply.isEnabled(),true);
   await panel.locator('textarea').fill('changed after review');assert.equal(await apply.isDisabled(),true);
   await panel.locator('select').selectOption('source');assert.equal(await apply.isEnabled(),true);
   await apply.click();await page.waitForFunction(()=>document.getElementById('native-pull-list').textContent.includes('Merged'));
   await page.locator('[data-repo-view=edit]').click();assert.equal(await page.locator('#source').inputValue(),'source');
   await page.locator('[data-repo-view=branches]').click();await page.locator('#native-export').waitFor();
   const event=page.waitForEvent('download');await page.locator('#native-export').click();const file=await event;
   const out=JSON.parse(await readFile(await file.path(),'utf8'));assert.equal(out.format,'veyrost-native-repository-v3');
   assert.deepEqual(out.repository.commits.at(-1).workspace.files,[{path:'a.txt',source:'source'},{path:'b.txt',source:'target-only'}]);
   assert.equal(out.repository.commits.at(-1).parent,3);assert.equal(out.repository.commits.at(-1).mergeParent,2);
   assert.equal(out.repository.pulls[0].state,'merged');
   await page.locator('#native-tags summary').click();await page.locator('#native-tag-name').fill('release-1');await page.locator('#native-tag-commit').selectOption(String(out.repository.commits.at(-1).id));await page.locator('#native-tag-create').click();
   const tag=page.locator('#native-tag-list .repo-entry').filter({hasText:'release-1'});await tag.waitFor();
   const manifestEvent=page.waitForEvent('download');await tag.getByRole('button',{name:'Release manifest',exact:true}).click();const manifestFile=await manifestEvent;
   const manifest=JSON.parse(await readFile(await manifestFile.path(),'utf8'));assert.equal(manifestFile.suggestedFilename(),'release-1.release.json');assert.equal(manifest.commit,out.repository.commits.at(-1).id);
   const zipEvent=page.waitForEvent('download');await tag.getByRole('button',{name:'Download tagged ZIP',exact:true}).click();const zipFile=await zipEvent;
   const zip=await readFile(await zipFile.path());assert.equal(manifest.archive.sha256,createHash('sha256').update(zip).digest('hex'));
   const chooserEvent=page.waitForEvent('filechooser');await tag.getByRole('button',{name:'Verify ZIP',exact:true}).click();await (await chooserEvent).setFiles({name:'release-1.zip',mimeType:'application/zip',buffer:zip});
   await page.waitForFunction(()=>document.getElementById('native-release-status').textContent.includes('matches the selected tag exactly'));
   const tampered=Buffer.from(zip);tampered[0]^=1;
   const chooserBad=page.waitForEvent('filechooser');await tag.getByRole('button',{name:'Verify ZIP',exact:true}).click();await (await chooserBad).setFiles({name:'modified.zip',mimeType:'application/zip',buffer:tampered});
   await page.waitForFunction(()=>document.getElementById('native-release-status').textContent.includes('does not match'));
   const main=page.locator('#native-branch-list .repo-entry').filter({hasText:'main'});
   await main.getByRole('button',{name:'Protect branch',exact:true}).click();
   await main.getByRole('button',{name:'Unprotect branch',exact:true}).waitFor();
   await page.locator('[data-repo-view=edit]').click();await page.locator('#source').fill('protected branch change');
   await page.locator('[data-repo-view=branches]').click();await page.locator('#native-branches').waitFor();
   assert.equal(await page.locator('#native-commit').isDisabled(),true);
   await page.locator('#native-branch-name').fill('review-work');await page.getByRole('button',{name:'Branch with changes',exact:true}).click();
   await page.waitForFunction(()=>document.getElementById('native-branch-label').textContent==='review-work');
   await page.locator('[data-repo-view=edit]').click();assert.equal(await page.locator('#source').inputValue(),'protected branch change');
   await page.locator('[data-repo-view=branches]').click();await page.locator('#native-branch-name').waitFor();
   await page.locator('#native-commit-message').fill('Review change');await page.locator('#native-commit').click();await page.waitForFunction(()=>document.getElementById('native-commit-list').textContent.includes('Review change'));
   await page.locator('[data-repo-view=pulls]').click();await page.locator('#native-source').selectOption('review-work');await page.locator('#native-target').selectOption('main');await page.locator('#native-pull-title').fill('Protected review');await page.locator('#native-create-pull').click();
   const review=page.locator('#native-pull-list .repo-entry').filter({hasText:'Protected review'});await review.waitFor();
   await page.locator('[data-repo-view=branches]').click();await main.getByRole('button',{name:'Switch',exact:true}).click();await page.waitForFunction(()=>document.getElementById('native-branch-label').textContent==='main');
   await page.locator('[data-repo-view=pulls]').click();await review.getByRole('button',{name:'Merge',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('#native-pull-list .repo-entry')].some(e=>e.textContent.includes('Protected review')&&e.textContent.includes('Merged')));
   await page.locator('[data-repo-view=edit]').click();assert.equal(await page.locator('#source').inputValue(),'protected branch change');
   await page.locator('[data-repo-view=branches]').click();await main.getByRole('button',{name:'Unprotect branch',exact:true}).waitFor();
   await page.locator('#native-branch-name').fill('old-snapshot');await page.locator('#native-branch-start').selectOption('1');await page.locator('#native-create-branch').click();
   const oldBranch=page.locator('#native-branch-list .repo-entry').filter({hasText:'old-snapshot'});await oldBranch.waitFor();
   await page.locator('#native-branch-compare summary').click();await page.locator('#native-compare-head').selectOption('old-snapshot');await page.locator('#native-compare-base').selectOption('main');
   assert.match(await page.locator('#native-compare-status').textContent(),/Ahead: 0 · Behind: [1-9]/);
   await page.locator('#native-branch-name').fill('renamed-snapshot');await oldBranch.getByRole('button',{name:'Rename branch',exact:true}).click();
   const renamed=page.locator('#native-branch-list .repo-entry').filter({hasText:'renamed-snapshot'});await renamed.waitFor();await renamed.getByRole('button',{name:'Delete branch',exact:true}).click();await renamed.waitFor({state:'detached'});
   assert.deepEqual(errors,[]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   console.log('PASS Studio divergent merge and v3 backup',viewport);
  }finally{await context.close()}
 }
}
