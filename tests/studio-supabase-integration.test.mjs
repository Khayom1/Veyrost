import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedGrant,configured,supabaseIntegration,readProjectSelection} from '../studio/supabase-integration.mjs';
const a='abcdefghijklmnopqrst',b='tsrqponmlkjihgfedcba',base='https://studio.veyrost.com';
test('accept only one selected project with project metadata read permission',()=>{
 assert.equal(allowedGrant({scope:'projects:read',project_refs:[a]},[]),a);
 for(const d of [{scope:'projects:read',project_refs:null},{scope:'projects:read',project_refs:[a,b]},{scope:'projects:read database:write',project_refs:[a]},{scope:'secrets:read',project_refs:[a]},{scope:'projects:read'},{scope:'projects:read',project_refs:[]}]){
  assert.equal(allowedGrant(d,[]),null);
 }
 assert.equal(allowedGrant({scope:'projects:read',project_refs:[a]},[a]),null);
 assert.equal(allowedGrant({scope:'projects:read',project_refs:[a]},[],b),null);
});
test('unconfigured integration is closed and only serves truthful public status',async()=>{
 assert.equal(configured({}),false);
 const status=await supabaseIntegration(new Request(base+'/supabase/api/status'),{});
 assert.deepEqual(await status.json(),{configured:false,connected:false});
 assert.equal((await supabaseIntegration(new Request(base+'/supabase/auth/start',{method:'POST'}),{})).status,503);
 const html=await(await supabaseIntegration(new Request(base+'/supabase'),{})).text();
 assert.match(html,/No database rows, SQL, API keys/);
 assert.doesNotMatch(html,/STUDIO_SB_OAUTH_CLIENT_SECRET/);
 assert.equal((await supabaseIntegration(new Request('https://example.com/supabase'),{})).status,403);
});


const env={STUDIO_SB_SCOPED_ACCESS:'enabled',STUDIO_SB_OAUTH_CLIENT_ID:'client-test',STUDIO_SB_OAUTH_CLIENT_SECRET:'synthetic-placeholder-secret',STUDIO_SB_SESSION_KEY:Buffer.alloc(32,7).toString('base64url')};
const form=(body,headers={})=>new Request(base+'/supabase/auth/start',{method:'POST',body,headers:{origin:base,'content-type':'application/x-www-form-urlencoded',...headers}});
test('selected project form is bounded, unambiguous and fails closed',async()=>{
 assert.deepEqual(await readProjectSelection(form('project='+a)),{status:200,requested:a});
 assert.deepEqual(await readProjectSelection(form('project=')),{status:200,requested:null});
 for(const body of ['project='+a+'&project='+b,'project=bad','project='+a+'&unexpected=1'])assert.equal((await readProjectSelection(form(body))).status,400);
 assert.equal((await readProjectSelection(form('project='+a,{ 'content-type':'text/plain'}))).status,415);
 assert.equal((await readProjectSelection(form('x'.repeat(1025)))).status,413);
 const streamed=new Request(base+'/supabase/auth/start',{method:'POST',duplex:'half',headers:{'content-type':'application/x-www-form-urlencoded'},body:new ReadableStream({start(c){c.enqueue(new Uint8Array(600));c.enqueue(new Uint8Array(600));c.close()}})});
 assert.equal((await readProjectSelection(streamed)).status,413);
});
test('OAuth authorization preselects a validated project and preserves scope gates',async()=>{
 const res=await supabaseIntegration(form('project='+a),env);
 assert.equal(res.status,303);
 const target=new URL(res.headers.get('location'));
 assert.equal(target.origin,'https://api.supabase.com');
 assert.equal(target.searchParams.get('project_ref'),a);
 assert.equal(target.searchParams.get('code_challenge_method'),'S256');
 assert.match(res.headers.get('set-cookie'),/HttpOnly/);
 const unspecified=await supabaseIntegration(form('project='),env);
 assert.equal(new URL(unspecified.headers.get('location')).searchParams.has('project_ref'),false);
 const denied=await supabaseIntegration(form('project='+a),env,[a]);
 assert.equal(denied.headers.get('location'),'/supabase?error=project');
 assert.equal((await supabaseIntegration(form('project='+a+'&project='+b),env)).status,400);
 assert.equal((await supabaseIntegration(form('project='+a,{origin:'https://example.com'}),env)).status,403);
});

test('project selection terminates stalled and inconsistent synthetic requests',async()=>{
 let cancelled=false;
 const request=new Request(base+'/supabase/auth/start',{method:'POST',duplex:'half',headers:{'content-type':'application/x-www-form-urlencoded'},body:new ReadableStream({cancel(){cancelled=true;return new Promise(()=>{});}})});
 assert.equal((await readProjectSelection(request,{deadlineMs:20})).status,408);
 assert.equal(cancelled,true);
 for(const length of ['bad','1','100'])assert.equal((await readProjectSelection(form('project='+a,{'content-length':length}))).status,400);
 assert.equal((await readProjectSelection(form('project='+a,{'content-encoding':'gzip'}))).status,415);
});

test('integration POST routes reject contradictory Fetch Metadata before any OAuth or session operation',async()=>{
 for(const site of ['same-site','cross-site','none','']){
  const start=await supabaseIntegration(form('project='+a,{'sec-fetch-site':site}),env);
  assert.equal(start.status,403);assert.equal(start.headers.get('set-cookie'),null);
  const disconnect=await supabaseIntegration(new Request(base+'/supabase/disconnect',{method:'POST',headers:{origin:base,'sec-fetch-site':site}}),env);
  assert.equal(disconnect.status,403);assert.equal(disconnect.headers.get('set-cookie'),null);
 }
 assert.equal((await readProjectSelection(form('project='+a,{'content-encoding':''}))).status,415);
 const allowed=await supabaseIntegration(form('project='+a,{'sec-fetch-site':'same-origin'}),env);
 assert.equal(allowed.status,303);
});
