import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {nativeGitMerge} from '../studio/native-git-process.mjs';
import {nativeGitLifecycleSmoke} from './studio-native-git-lifecycle-smoke.mjs';

// Called only with disposable PostgreSQL fixtures and real loopback TLS Git.
export async function nativeGitReviewSmoke({store,a,b,active,id,client,git,grant,remote,control,controlResponse,report}){
 const action=(name,fields={},status=200,who='a')=>control(who,{action:name,repositoryId:id,...fields},status);
 const current=()=>store.get(a,id);
 const pulls=()=>action('pulls');
 const approve=p=>action('pullApprove',{pullId:p.pullId,sourceOid:p.sourceOid,targetOid:p.targetOid});
 const merge=(p,revision,status=200)=>action('pullMerge',{pullId:p.pullId,revision,sourceOid:p.sourceOid,targetOid:p.targetOid},status);
 async function open(ref,title){
  const repo=await current(),created=await action('pullOpen',{revision:repo.revision,sourceRef:'refs/heads/'+ref,title});
  return (await pulls()).pulls.find(p=>p.pullId===created.pullId);
 }
 async function start(ref,base){await git(client,['checkout','-B',ref,base])}
 async function push(ref,file,text){
  await writeFile(join(client,file),text);await git(client,['add',file]);await git(client,['commit','-m','Fixture '+ref]);
  const permission=await grant('a',id,'write','refs/heads/'+ref);
  await git(client,['push',remote,'HEAD:refs/heads/'+ref],permission.secret);
  return (await git(client,['rev-parse','HEAD'])).toString().trim();
 }
 async function fetchMain(){
  const permission=await grant('a',id,'read');await git(client,['fetch',remote,'refs/heads/main'],permission.secret);
  return (await git(client,['rev-parse','FETCH_HEAD'])).toString().trim();
 }
 let repo=await current();
 await start('work',repo.refs['refs/heads/work']);
 await action('pulls',{},403,'b');
 await action('pullOpen',{revision:repo.revision-1,sourceRef:'refs/heads/work',title:'Stale'},409);
 const first=await open('work','Review original binary and merge history');
 await action('pullOpen',{revision:repo.revision,sourceRef:'refs/heads/work',title:'Duplicate'},409);
 const comparison=await action('pullCompare',{pullId:first.pullId});
 assert.ok(comparison.comparison.commits>=3);assert.match(comparison.comparison.diff,/binary.dat/);
 await merge(first,repo.revision,403);
 await action('pullApprove',{pullId:first.pullId,sourceOid:'f'.repeat(40),targetOid:first.targetOid},409);
 await action('pullApprove',{pullId:first.pullId,sourceOid:first.sourceOid,targetOid:first.targetOid},403,'b');
 await approve(first);
 const approved=(await store.getPull(a,id,first.pullId)).pull;
 const candidate=await nativeGitMerge(repo,approved);
 // The final live lease runs after all SQL changes. Revocation here must roll
 // back the ref, review consumption, quota and audit in the same transaction.
 let leaseChecks=0;
 await assert.rejects(()=>store.mergePull(a,id,first.pullId,repo.revision,first.sourceOid,first.targetOid,candidate,()=>++leaseChecks<3));
 assert.equal(leaseChecks,3);assert.equal((await current()).revision,repo.revision);
 assert.equal((await store.getPull(a,id,first.pullId)).pull.status,'approved');
 const alternate={...a,sessionId:randomUUID()};active.add(alternate.sessionId);
 await assert.rejects(()=>store.mergePull(alternate,id,first.pullId,repo.revision,first.sourceOid,first.targetOid,candidate,()=>true));
 active.delete(alternate.sessionId);
 const raced=await Promise.all([
  merge(first,repo.revision,[200,403,409]),merge(first,repo.revision,[200,403,409])
 ]);
 assert.equal(raced.filter(result=>result.status===200).length,1);
 const merged=await current();
 assert.equal(merged.refs['refs/heads/main'],first.sourceOid);assert.equal(merged.revision,repo.revision+1);
 assert.equal((await pulls()).pulls.find(p=>p.pullId===first.pullId).status,'merged');
 await merge(first,merged.revision,409);
 report('PASS native review owner isolation, pinned comparison, mandatory approval, atomic rollback, session binding and one-winner merge');

 const base=await fetchMain();
 await start('stale',base);await push('stale','stale.txt','reviewed\n');
 const stale=await open('stale','Reject a changed source');await approve(stale);
 await push('stale','stale.txt','changed after approval\n');
 repo=await current();await merge(stale,repo.revision,409);
 assert.equal((await pulls()).pulls.find(p=>p.pullId===stale.pullId).stale,true);
 await action('pullClose',{pullId:stale.pullId});
 assert.equal((await pulls()).pulls.find(p=>p.pullId===stale.pullId).status,'closed');

 await start('left',base);const leftOid=await push('left','left.txt','keep this main change\n');
 await start('right',base);const rightOid=await push('right','right.txt','merge this source change\n');
 const left=await open('left','Left change'),oldRight=await open('right','Old target');
 await approve(left);await approve(oldRight);await merge(left,(await current()).revision);
 await merge(oldRight,(await current()).revision,409);
 await action('pullClose',{pullId:oldRight.pullId});
 const right=await open('right','Clean divergent merge');
 const rightDiff=(await action('pullCompare',{pullId:right.pullId})).comparison.diff;
 assert.match(rightDiff,/right.txt/);assert.doesNotMatch(rightDiff,/left.txt/,'Review must show the actual merged result, not delete target-only content');
 await approve(right);const mergedRight=await merge(right,(await current()).revision);
 const main=await fetchMain();assert.equal(main,mergedRight.mergedOid);
 const raw=(await git(client,['cat-file','commit',main])).toString();
 assert.match(raw,new RegExp('parent '+leftOid+'\nparent '+rightOid));
 assert.equal((await git(client,['show',main+':left.txt'])).toString(),'keep this main change\n');
 assert.equal((await git(client,['show',main+':right.txt'])).toString(),'merge this source change\n');
 await git(client,['fsck','--strict']);
 report('PASS native review stale-source/target denial, closure, clean two-parent merge and exact comparison of retained main files');

 await start('conflict-a',main);await push('conflict-a','README.md','conflicting A\n');
 await start('conflict-b',main);await push('conflict-b','README.md','conflicting B\n');
 const clean=await open('conflict-a','First change');await approve(clean);await merge(clean,(await current()).revision);
 repo=await current();const priorPulls=(await pulls()).pulls.length;
 await action('pullOpen',{revision:repo.revision,sourceRef:'refs/heads/conflict-b',title:'Conflicting merge'},409);
 assert.equal((await current()).revision,repo.revision);assert.equal((await pulls()).pulls.length,priorPulls);
 const beforeMfa=a.mfaAt;a.mfaAt=Date.now()-300001;
 await action('pulls',{},401);a.mfaAt=beforeMfa;
 active.delete(a.sessionId);await action('pulls',{},403);active.add(a.sessionId);
 report('PASS native review conflicts leave refs/reviews unchanged; expired MFA and revoked sessions cannot read reviews');
 if(typeof store.editRepository==='function')await nativeGitLifecycleSmoke({store,a,b,active,id,client,git,grant,remote,control,controlResponse,report});
 const expiryPull=await open('stale','Approval expiry fixture');await approve(expiryPull);
 return {repositoryId:id,revision:(await current()).revision,expiryPull};
}
