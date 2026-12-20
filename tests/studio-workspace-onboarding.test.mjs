import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspaceOnboardingPage} from '../studio/workspace-onboarding.mjs';
import {productNavigation} from '../studio/product-navigation.mjs';
import guest from '../studio/ide-worker.mjs';
const origin='https://studio.veyrost.com';
const getPath=(p='/workspace-start',method='GET')=>new Request(origin+p,{method});
test('sign-in screen directs only to existing same-origin Studio Account route',async()=>{
 const r=workspaceOnboardingPage(getPath()),txt=await r.text();
 assert.equal(r.status,401);assert.match(txt,/action="\/auth\/start" method="post"/);
 assert.doesNotMatch(txt,/type="(password|email)"|\/api\//);
 assert.match(r.headers.get('cache-control'),/no-store/);
});
test('authorized screen is free of identity and uses restricted first-party assets',async()=>{
 const r=workspaceOnboardingPage(getPath(),{binding:'c'.repeat(64)}),txt=await r.text();
 assert.equal(r.status,200);assert.match(txt,/workspace-start\.css/);
 assert.match(r.headers.get('content-security-policy'),/connect-src 'self'.*frame-ancestors 'none'/);
 assert.doesNotMatch(txt,/https?:\/\//);assert.equal(await workspaceOnboardingPage(getPath('/workspace-start','HEAD'),{binding:'c'.repeat(64)}).text(),'');
 for(const p of ['/workspace-start?name=example','/other','/api/workspace-start'])assert.equal(workspaceOnboardingPage(getPath(p)).status,404);
 assert.equal(workspaceOnboardingPage(getPath('/workspace-start','POST')).status,404);
});
test('uses canonical profile, collaboration and project services; no local content persistence or hidden organization',async()=>{
 const t=await workspaceOnboardingPage(getPath('/workspace-start.js')).text();
 for(const p of ['/api/collaboration','/api/profile','/api/projects','/git-repositories'])assert.ok(t.includes(p));
 assert.doesNotMatch(t,/localStorage|indexedDB|sendBeacon|action:\s*['"]publish/);
 assert.ok(t.includes('credentials:'));
});
test('only private navigation opts into onboarding; public guest output is unaffected',async()=>{
 const s=await productNavigation(getPath('/')).text();assert.ok(!s.includes('/workspace-start'));
 assert.doesNotMatch(s,/data-use-studio-locale/);
 const enabled=await productNavigation(getPath('/'),{workspaceOnboarding:true}).text();
 assert.match(enabled,/href="\/workspace-start"/);assert.match(enabled,/data-use-studio-locale="true"/);
 assert.equal((await guest.fetch(getPath(),{})).status,404);
 assert.doesNotMatch(await (await guest.fetch(getPath('/'),{})).text(),/workspace-start/);
});

test('slim workspace capability is explicit and per served document, not caller-selected',async()=>{
 const base={binding:'f'.repeat(64)};
 for(const [opts,expected] of [[base,'true'],[{...base,nativeGit:false},'false'],[{...base,nativeGit:'true'},'false']]){
  const html=await workspaceOnboardingPage(getPath(),opts).text();
  assert.ok(html.includes('data-native-git="'+expected+'"'));
 }
 assert.equal(workspaceOnboardingPage(getPath('/workspace-start?nativeGit=true'),{...base,nativeGit:false}).status,404);
});
