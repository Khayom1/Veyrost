import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {chmod,link,mkdtemp,mkdir,rename,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorkspacePilotEligibility} from '../studio/workspace-eligibility-policy.mjs';

const issuer='https://identity.example.invalid/auth/v1';
const clientId=randomUUID(),a=randomUUID(),b=randomUUID();
const context=(subject,options={})=>({issuer,clientId,subject,...options});
const pin=bytes=>createHash('sha256').update(bytes).digest('hex');
const now=Date.now()-5000;
const review=(revision,subjects,options={})=>({version:1,mode:'reviewed-workspace-pilot',issuer,clientId,
 reviewedAt:now,expiresAt:now+600000,revision,subjects,...options});

async function setup(t){
 const root=await mkdtemp(join(tmpdir(),'studio-pilot-policy-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const dir=join(root,'roster');await mkdir(dir,{mode:0o700});
 const manifestPath=join(dir,'workspace-pilot-review.json');
 const options={enabled:true,issuer,clientId,manifestPath,cap:2};
 async function write(value,mode=0o600){
  const tmp=join(dir,randomUUID());
  await writeFile(tmp,typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value),{flag:'wx',mode});
  await rename(tmp,manifestPath);
 }
 return {root,dir,manifestPath,options,write};
}

test('no config, disabled option, missing file or unrelated account deny by default',async t=>{
 const {options,write}=await setup(t);
 const unconfigured=createWorkspacePilotEligibility();
 const disabled=createWorkspacePilotEligibility({...options,enabled:false});
 assert.equal((await unconfigured.receipt()).reason,'disabled');
 assert.equal(await disabled.workspaceEligibility(context(a)),false);
 const policy=createWorkspacePilotEligibility(options);
 assert.equal((await policy.receipt()).reason,'unavailable');
 await write(review(1,[a]));
 assert.equal(await policy.workspaceEligibility(context(a)),true);
 assert.equal(await policy.workspaceEligibility(context(b)),false);
 assert.equal(await policy.workspaceEligibility(context(a,{issuer:'https://different.example.invalid/auth/v1'})),false);
 assert.equal(await policy.workspaceEligibility(context(a,{clientId:randomUUID()})),false);
 assert.equal(await policy.workspaceEligibility(context(a.toUpperCase())),false);
 assert.equal(await policy.workspaceEligibility(context(a),{signal:AbortSignal.abort()}),false);
});

test('trusted config requires exact HTTPS issuer, named absolute manifest and bounded operator cap',async t=>{
 const {options,write}=await setup(t);await write(review(1,[a]));
 for(const edit of [{cap:33},{cap:0},{cap:1.2},{minimumRevision:0},{minimumRevision:1.1},{minimumReviewSha256:'bad'},
  {issuer:'http://identity.example.invalid/auth/v1'},{issuer:'https://attest@identity.example.invalid/auth/v1'},
  {issuer:'https://IDENTITY.example.invalid/auth/v1'},{issuer:issuer+'/'},{manifestPath:'workspace-pilot-review.json'},
  {clientId:clientId.toUpperCase()}]){
  const policy=createWorkspacePilotEligibility({...options,...edit});
  assert.equal((await policy.receipt()).reason,'invalid_configuration');
  assert.equal(await policy.workspaceEligibility(context(a)),false);
 }
});

test('controlled review accepts canonical compact/two-space UTF-8 only',async t=>{
 const {options,write}=await setup(t);
 const policy=createWorkspacePilotEligibility(options);
 const body=review(1,[a]);
 for(const junk of [JSON.stringify(body).replace('"version":1','"version":1,"version":1'),' '+JSON.stringify(body),
  '\ufeff'+JSON.stringify(body),Buffer.from([0xc0,0x80]),JSON.stringify(body)+'\n\n',JSON.stringify(body)+' trailing','x'.repeat(4097)]){
  await write(junk);
  assert.equal(await policy.workspaceEligibility(context(a)),false);
 }
 await write(JSON.stringify(body,null,2)+'\n');
 assert.equal(await policy.workspaceEligibility(context(a)),true);
});

test('binding, shape, time windows, revision syntax and capacity all fail closed',async t=>{
 const {options,write}=await setup(t);
 const policy=createWorkspacePilotEligibility(options);
 const old=Date.now()-10000;
 const future=Date.now()+60000;
 for(const r of [
  review(0,[a]),review(1.25,[a]),review(1,[a,a]),review(1,[a,b,randomUUID()]),review(1,[a,'email@example.invalid']),
  review(1,[a],{subject:b}),review(1,[a],{permission:'repository'}),review(1,[a],{version:2}),
  review(1,[a],{mode:'public'}),review(1,[a],{issuer:'https://different.example.invalid/auth/v1'}),
  review(1,[a],{clientId:randomUUID()}),review(1,[a],{reviewedAt:old-1,expiresAt:old}),
  review(1,[a],{reviewedAt:future,expiresAt:future+1000}),review(1,[a],{expiresAt:now+7*86400000+1})
 ]){
  await write(r);
  assert.equal(await policy.workspaceEligibility(context(a)),false);
 }
 await write(review(1,[a,b]));
 const receipt=await policy.receipt();
 assert.deepEqual(receipt,{reason:'ready',approvedCount:2,cap:2,revision:1,expiresAt:now+600000,exactReviewPinned:false});
 assert.ok(Object.isFrozen(receipt));
 assert.ok(!JSON.stringify(receipt).includes(a)&&!JSON.stringify(receipt).includes(b)&&!JSON.stringify(receipt).includes(issuer));
});

test('file custody rejects world access, directory symlink, file symlink and hard link',async t=>{
 const {root,dir,options,manifestPath,write}=await setup(t);
 const policy=createWorkspacePilotEligibility(options);
 await write(review(1,[a]),0o644);
 assert.equal(await policy.workspaceEligibility(context(a)),false);
 await chmod(manifestPath,0o600);await chmod(dir,0o750);
 assert.equal(await policy.workspaceEligibility(context(a)),false);
 await chmod(dir,0o700);assert.equal(await policy.workspaceEligibility(context(a)),true);
 const alternate=join(root,'link.json');
 await link(manifestPath,alternate);
 assert.equal(await policy.workspaceEligibility(context(a)),false);await rm(alternate);
 await rename(manifestPath,alternate);await symlink(alternate,manifestPath);
 assert.equal(await policy.workspaceEligibility(context(a)),false);await rm(manifestPath);
 await rename(alternate,manifestPath);
 const alias=join(root,'alias');await symlink(dir,alias,'dir');
 const aliasPolicy=createWorkspacePilotEligibility({...options,manifestPath:join(alias,'workspace-pilot-review.json')});
 assert.equal(await aliasPolicy.workspaceEligibility(context(a)),false);
});

test('an unanchored cold start cannot accept a newer review; exact activation or deliberate promotion is required',async t=>{
 const {options,write}=await setup(t);
 const first=JSON.stringify(review(4,[a])),next=JSON.stringify(review(5,[b]));
 const policy=createWorkspacePilotEligibility({...options,minimumRevision:4,minimumReviewSha256:pin(first)});
 await write(review(3,[a]));
 assert.equal((await policy.receipt()).reason,'rollback');
 await write(review(4,[b]));
 assert.equal((await policy.receipt()).reason,'equivocation');
 await write(next);
 assert.equal((await policy.receipt()).reason,'unanchored');
 assert.equal(await policy.workspaceEligibility(context(b)),false);
 await write(first);
 assert.equal((await policy.receipt()).exactReviewPinned,true);
 assert.equal(await policy.workspaceEligibility(context(a)),true);
 await write(next);
 assert.equal((await policy.receipt()).exactReviewPinned,false);
 assert.equal(await policy.workspaceEligibility(context(b)),true);
 assert.equal(await policy.workspaceEligibility(context(a)),false);
 const cold=createWorkspacePilotEligibility({...options,minimumRevision:5,minimumReviewSha256:pin(next)});
 assert.equal((await cold.receipt()).exactReviewPinned,true);
 assert.equal(await cold.workspaceEligibility(context(b)),true);
});

test('live roster takes atomic withdrawal immediately and refuses older or equivocal restoration',async t=>{
 const {options,write,manifestPath}=await setup(t);
 const active=createWorkspacePilotEligibility(options);
 await write(review(1,[a]));
 assert.equal(await active.workspaceEligibility(context(a)),true);
 await write(review(2,[]));
 assert.equal(await active.workspaceEligibility(context(a)),false);
 assert.equal((await active.receipt()).approvedCount,0);
 await write(review(1,[a]));
 assert.equal((await active.receipt()).reason,'rollback');
 await write(review(2,[a]));
 assert.equal((await active.receipt()).reason,'equivocation');
 await rm(manifestPath);
 assert.equal(await active.workspaceEligibility(context(a)),false);
 await write(review(3,[b]));
 const decisions=await Promise.all([active.workspaceEligibility(context(a)),active.workspaceEligibility(context(b))]);
 assert.deepEqual(decisions,[false,true]);
});
