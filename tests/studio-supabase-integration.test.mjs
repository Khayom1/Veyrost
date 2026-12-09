import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedGrant,configured,supabaseIntegration} from '../studio/supabase-integration.mjs';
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
