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

test('activity shortcut is an explicit host capability, never advertised by the slim runtime by default',async()=>{
 const base={binding:'f'.repeat(64)};
 for(const [option,expected] of [[{},false],[{activityInbox:true},true],[{activityInbox:'true'},false],[{nativeGit:false,personalProjects:true},false]]){
  assert.ok((await workspaceOnboardingPage(getPath(),{...base,...option}).text()).includes('data-activity-inbox="'+expected+'"'));
 }
});

test('native sign-in can redirect only to canonical registered issuer and fixed first-party Account',()=>{
 const r=authorizationOrigin=>workspaceOnboardingPage(getPath(),{authorizationOrigin}),csp=x=>r(x).headers.get('content-security-policy');
 const base=csp(null);
 assert.equal(r(null).headers.get('referrer-policy'),'same-origin');
 assert.equal(csp('https://example.identity.invalid:8443'),base+' https://example.identity.invalid:8443 https://account.veyrost.com');
 for(const value of ['https:','https://*.identity.invalid','http://localhost','https://name@example.com','https://example.com;',
  'https://example.com/path','https://example.com?next=x','https://example.com#fragment','https://example.com\n','https://EXAMPLE.com','https://example.com:443']){
  assert.equal(csp(value),base,value);
 }
 for(const p of ['/workspace-start.js','/workspace-start.css']){
  const asset=workspaceOnboardingPage(getPath(p),{authorizationOrigin:'https://example.identity.invalid'});
  assert.equal(asset.headers.get('content-security-policy'),base);
  assert.equal(asset.headers.get('referrer-policy'),'no-referrer');
 }
 const signed=workspaceOnboardingPage(getPath(),{binding:'a'.repeat(64),authorizationOrigin:'https://example.identity.invalid'});
 assert.equal(signed.status,200);
 assert.equal(signed.headers.get('content-security-policy'),base);
 assert.equal(signed.headers.get('referrer-policy'),'no-referrer');
 const unsafe=workspaceOnboardingPage(getPath('/workspace-start?authorizationOrigin=https%3A%2F%2Fother.invalid'));
 assert.equal(unsafe.status,404);assert.equal(unsafe.headers.get('content-security-policy'),base);
});
