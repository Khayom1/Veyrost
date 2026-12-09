import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from '../studio/ide-worker.mjs';
const base='https://studio.veyrost.com';
const js=await(await worker.fetch(new Request(base+'/studio.js'),{})).text();
const server=readFileSync(new URL('../studio/ide-worker.mjs',import.meta.url),'utf8');
test('old slot identity cannot address a replacement project',()=>{
 assert.match(js,/\.eq\("slot",row.slot\)\.eq\("project_id",row.project_id\)/);
 assert.match(js,/\.eq\("slot",s\)\.eq\("project_id",baseProjectId\)\.eq\("revision",baseRevision\)/);
 assert.match(server,/project_id=eq\."\+input.projectId/);
 assert.match(server,/rows\[0\]\.project_id!==input.projectId/);
 assert.match(server,/const branch="studio\/"\+user.id\+"\/"\+input.projectId/);
});
test('project UUID syntax rejects slot numbers and invalid identifiers',()=>{
 const src=js.match(/const validProjectId=id=>[^\n]+/)[0];
 const check=new Function(src+';return validProjectId')();
 assert.equal(check('22222222-2222-4222-8222-222222222222'),true);
 for(const v of [null,1,'1','../../main','22222222-2222-1222-8222-222222222222'])assert.equal(check(v),false);
});
