import test from 'node:test';
import assert from 'node:assert/strict';
import {integrationCookie,readIntegrationCookie} from '../studio/integration-http.mjs';
const name='__Host-studio-gh-state',value='synthetic.fixture';
test('integration cookie attributes and lifetime are explicit and host-only',()=>{
 assert.equal(integrationCookie(name,value,600),name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600');
 assert.equal(integrationCookie(name,'',0),name+'=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
 for(const args of [[name,value,1801],[name,value,-1],[name,value,0],[name,'',600],['wrong',value,600],[name,'a'.repeat(3501)+'.b',600],[name,'a; b',600]])assert.throws(()=>integrationCookie(...args));
});
test('ambiguous and malformed cookies are not used as a session',()=>{
 const read=header=>readIntegrationCookie(new Request('https://studio.veyrost.com',{headers:{cookie:header}}),name);
 assert.equal(read('other=fixture; '+name+'='+value),value);
 for(const header of [name+'='+value+'; '+name+'='+value,name+'=invalid',name+'=a'.repeat(4000),name+'=', 'other=fixture'])assert.equal(read(header),'');
});
