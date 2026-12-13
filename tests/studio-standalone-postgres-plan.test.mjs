import test from 'node:test';
import assert from 'node:assert/strict';
import {buildStandalonePlan} from '../scripts/studio-standalone-postgres-plan.mjs';
test('pinned standalone plan is a single transaction with an empty target gate and private identity FK',()=>{
 const sql=buildStandalonePlan('studio_dev');
 assert.equal((sql.match(/^begin;$/gm)||[]).length,1);
 assert.equal((sql.match(/^commit;$/gm)||[]).length,1);
 assert.ok(sql.includes("current_database()<>'studio_dev'"));
 assert.equal(sql.split('references studio_identity_private.subjects(id)').length-1,2);
 assert.ok(!sql.includes('references auth.users(id)'));
 assert.ok(sql.includes("errcode='ZX001'"));
 assert.ok(sql.includes('revoke create on schema studio_repo_private'));
});
test('invalid database names fail closed',()=>{
 for(const value of [undefined,null,'','bad; select 1','a-b','x'.repeat(64)])assert.throws(()=>buildStandalonePlan(value),/Invalid dedicated database name/);
});
