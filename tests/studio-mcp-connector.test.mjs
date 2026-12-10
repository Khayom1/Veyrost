import test from 'node:test';
import assert from 'node:assert/strict';
import {MCP_RESOURCE,validGrant,listMcpTools,callMcpTool,createStudioMcp} from '../studio/mcp-connector.mjs';
const issuer='https://auth.example.test',ownerId='11111111-1111-4111-8111-111111111111',projectId='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333';
const grant=()=>({issuer,audience:MCP_RESOURCE,ownerId,projectId,aal:'aal2',anonymous:false,revoked:false,expiresAt:Date.now()+60000,scopes:['studio:project:read','studio:project:propose']});
const project=()=>({ownerId,projectId,revision:4,name:'Synthetic project',files:[{path:'src/a.js',source:'const x = 1;\nconst y = x;'},{path:'README.md',source:'Example'}]});
const broker={verifyAccessToken:async()=>grant(),readProject:async()=>project()};
const call=(name,args,g=grant(),b=broker)=>callMcpTool(name,args,g,b,{issuer});
test('grants must be scoped, current, MFA verified and intended for this resource',()=>{
 for(const patch of [{audience:'other'},{issuer:'https://wrong.test'},{aal:'aal1'},{anonymous:true},{revoked:true},{expiresAt:0},{expiresAt:Date.now()+3600000},{scopes:['admin']},{ownerId:'invalid'}])assert.equal(validGrant({...grant(),...patch},Date.now(),issuer),false);
 assert.equal(validGrant(grant(),Date.now(),issuer),true);
});
test('tool listing and project operations never expose another tenant',async()=>{
 assert.equal(listMcpTools().length,6);
 assert.ok(listMcpTools().every(t=>t.annotations.readOnlyHint&&t.inputSchema.additionalProperties===false));
 assert.equal((await call('get_project',{})).revision,4);
 assert.equal((await call('list_files',{})).files.length,2);
 assert.equal((await call('get_project',{projectId:other})).code,'INVALID_ARGUMENTS');
 assert.equal((await call('get_project',{},grant(),{readProject:async()=>({...project(),ownerId:other})})).code,'PROJECT_UNAVAILABLE');
 assert.equal((await call('get_project',{},grant(),{readProject:async()=>({...project(),projectId:other})})).code,'PROJECT_UNAVAILABLE');
 assert.equal((await call('read_file',{path:'src/a.js',start_line:2,end_line:2})).source,'const y = x;');
 assert.equal((await call('read_file',{path:'../a.js',start_line:1,end_line:1})).code,'INVALID_ARGUMENTS');
 assert.equal((await call('read_file',{path:'missing.js',start_line:1,end_line:1})).code,'FILE_UNAVAILABLE');
 assert.equal((await call('search_code',{query:'x'})).matches.length,3);
});
test('preview validates optimistic revision and scope, never mutates data',async()=>{
 const p=project(),b={readProject:async()=>p};
 const args={path:'src/a.js',expected_revision:4,source:'const x = 2;'};
 const result=await call('preview_file_change',args,grant(),b);
 assert.equal(result.saved,false);assert.equal(result.requiresUserReview,true);
 assert.equal(p.files[0].source,'const x = 1;\nconst y = x;');
 assert.equal((await call('preview_file_change',{...args,expected_revision:3})).code,'REVISION_CONFLICT');
 assert.equal((await call('preview_file_change',args,{...grant(),scopes:['studio:project:read']})).code,'ACCESS_DENIED');
 assert.equal((await call('preview_file_change',{...args,source:'gh'+'p_'+'x'.repeat(36)})).code,'CHANGE_REJECTED');
 assert.equal((await call('get_project',{},grant(),{readProject:async()=>({...project(),files:[{path:'.env',source:'X='}]})})).code,'PROJECT_UNAVAILABLE');
});
test('HTTP candidate fails closed and advertises protected resource metadata only when configured',async()=>{
 const request=(body,headers={})=>new Request(MCP_RESOURCE,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
 const rpc={jsonrpc:'2.0',id:1,method:'tools/list'};
 assert.equal((await createStudioMcp()(request(rpc))).status,503);
 const server=createStudioMcp({enabled:true,issuer,broker});
 const publicList=await server(request(rpc));assert.equal(publicList.status,200);assert.equal((await publicList.json()).result.tools.length,6);
 const unauth=await server(request({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'get_project',arguments:{}}}));
 const denied=(await unauth.json()).result;assert.equal(denied.isError,true);assert.match(denied._meta['mcp/www_authenticate'][0],/resource_metadata=.*error_description=/);
 assert.equal((await server(request(rpc,{origin:'https://untrusted.test'}))).status,403);
 const metadata=await server(new Request('https://studio.veyrost.com/.well-known/oauth-protected-resource/mcp'));
 assert.equal((await metadata.json()).resource,MCP_RESOURCE);
 const ok=await server(request(rpc,{authorization:'Bearer synthetic'}));
 assert.equal((await ok.json()).result.tools.length,6);
 const result=await server(request({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'get_project',arguments:{}}},{authorization:'Bearer synthetic'}));
 assert.equal((await result.json()).result.structuredContent.revision,4);
 assert.equal((await server(request(rpc,{authorization:'Bearer synthetic','content-type':'text/plain'}))).status,415);
});

test('atomic multi-file proposal validates revision, paths, capacity and scope without mutation',async()=>{
 const p=project(),b={readProject:async()=>p};
 const changes=[{path:'src/a.js',operation:'replace',source:'const x = 2;'},{path:'src/b.js',operation:'create',source:'export const b = 1;'}];
 const args={expected_revision:4,changes};
 const result=await call('preview_project_changes',args,grant(),b);
 assert.equal(result.ok,true);assert.equal(result.saved,false);assert.equal(result.changes.length,2);
 assert.deepEqual(p,project());
 assert.equal((await call('preview_project_changes',{...args,expected_revision:3})).code,'REVISION_CONFLICT');
 assert.equal((await call('preview_project_changes',{...args,changes:[...changes,{path:'SRC/B.JS',operation:'create',source:''}]})).code,'INVALID_ARGUMENTS');
 assert.equal((await call('preview_project_changes',{...args,changes:[{path:'src/a.js',operation:'create',source:''}]})).code,'FILE_CONFLICT');
 assert.equal((await call('preview_project_changes',{...args,changes:[{path:'src/a.js/child',operation:'create',source:''}]})).code,'CHANGE_REJECTED');
 assert.equal((await call('preview_project_changes',{...args,changes:[{path:'src/a.js',operation:'delete',source:''}]})).code,'INVALID_ARGUMENTS');
 assert.equal((await call('preview_project_changes',args,{...grant(),scopes:['studio:project:read']})).code,'ACCESS_DENIED');
});
test('anonymous discovery never consults data or token broker; unauthenticated calls cannot read data',async()=>{
 let reads=0,verifications=0;
 const server=createStudioMcp({enabled:true,issuer,broker:{readProject:async()=>{reads++;return project()},verifyAccessToken:async()=>{verifications++;return null}}});
 const send=async(method,params,auth)=>server(new Request(MCP_RESOURCE,{method:'POST',headers:{'content-type':'application/json',...(auth?{authorization:auth}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}));
 for(const method of ['initialize','tools/list','ping'])assert.equal((await send(method,{})).status,200);
 assert.equal(reads,0);assert.equal(verifications,0);
 const denied=await (await send('tools/call',{name:'list_files',arguments:{}})).json();
 assert.equal(denied.result.isError,true);assert.equal(reads,0);
 const expired=await (await send('tools/call',{name:'list_files',arguments:{}},'Bearer synthetic')).json();
 assert.equal(expired.result.isError,true);assert.equal(reads,0);assert.equal(verifications,1);
});

test('stateless Streamable HTTP version, media type, notifications and URI token boundaries',async()=>{
 let reads=0;const server=createStudioMcp({enabled:true,issuer,broker:{...broker,readProject:async()=>{reads++;return project()}}});
 const send=(body,headers={},url=MCP_RESOURCE)=>server(new Request(url,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)}));
 const rpc={jsonrpc:'2.0',id:1,method:'tools/list'};
 assert.equal((await send(rpc,{'mcp-protocol-version':'invalid'})).status,400);
 assert.equal((await send(rpc,{'mcp-protocol-version':'2025-11-25',accept:'application/json, text/event-stream'})).status,200);
 assert.equal((await send(rpc,{accept:'text/event-stream'})).status,406);
 assert.equal((await send(rpc,{accept:'application/json;q=0'})).status,406);
 assert.equal((await send(rpc,{},MCP_RESOURCE+'?access_token=synthetic')).status,400);
 assert.equal((await server(new Request(MCP_RESOURCE))).status,405);
 assert.equal((await send({jsonrpc:'2.0',method:'notifications/initialized'})).status,202);
 assert.equal((await send({jsonrpc:'2.0',method:'notifications/unknown'})).status,400);
 for(const malformed of [[],{...rpc,id:null},{...rpc,params:[]},{...rpc,result:{}},{...rpc,method:''}])assert.equal((await send(malformed)).status,400);
 assert.equal(reads,0);
});
