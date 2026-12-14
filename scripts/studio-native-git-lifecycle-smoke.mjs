import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeGitReceive} from '../studio/native-git-process.mjs';
import {packetLine} from '../studio/native-git-pack.mjs';
import {nativeGitExportSmoke} from './studio-native-git-export-smoke.mjs';

// Real Git and PostgreSQL are required; use only disposable fixture identities.
export async function nativeGitLifecycleSmoke({store,a,b,active,id,client,git,grant,remote,control,controlResponse,report}){
 const action=(name,fields={},status=200,who='a')=>control(who,{action:name,repositoryId:id,...fields},status);
 const current=()=>store.get(a,id);
 let repo=await current();
 await action('repositoryRename',{revision:repo.revision,name:'Other owner'},403,'b');
 await action('repositoryArchive',{revision:repo.revision},403,'b');
 for(const fields of [{query:null},{query:'x'.repeat(61)},{query:'line\nbreak'},{query:'\ud800'},{query:'',ownerId:b.ownerId}]){
  await control('a',{action:'list',...fields},400);
 }
 await action('repositoryArchive',{revision:repo.revision,name:'extra'},400);
 await action('repositoryRename',{revision:repo.revision,name:'\ud800'},400);
 let checks=0;
 await assert.rejects(()=>store.editRepository(a,id,repo.revision,'rename','Must roll back',()=>++checks<3),{code:'ACCESS_DENIED'});
 assert.equal(checks,3);assert.equal((await current()).name,repo.name);assert.equal((await current()).revision,repo.revision);
 const renamed=await action('repositoryRename',{revision:repo.revision,name:'  Бойгонии Ｇｉｔ  '});
 assert.equal(renamed.revision,repo.revision+1);
 const afterRename=await current();assert.equal(afterRename.name,'Бойгонии Ｇｉｔ');
 assert.deepEqual(afterRename.refs,repo.refs);assert.deepEqual(afterRename.bundle,repo.bundle);assert.equal(afterRename.digest,repo.digest);
 const found=(await control('a',{action:'list',query:'  GIT  '})).repositories;
 assert.deepEqual(found.map(r=>r.repositoryId),[id]);assert.equal(found[0].cloneUrl,remote);
 assert.equal((await control('b',{action:'list',query:'бойгонии'})).repositories.length,0);
 assert.equal((await control('a',{action:'list',query:'%'})).repositories.length,0,'Search treats SQL wildcards literally');
 assert.equal((await control('a',{action:'list',query:'['})).repositories.length,0,'Search is not a regular expression');
 await action('repositoryRename',{revision:repo.revision,name:'Stale name'},409);
 const raced=await Promise.all([
  action('repositoryRename',{revision:afterRename.revision,name:'Бойгонии Git A'},[200,409]),
  action('repositoryRename',{revision:afterRename.revision,name:'Бойгонии Git B'},[200,409])
 ]);
 assert.equal(raced.filter(r=>r.status===200).length,1);
 report('PASS native repository rename preserves IDs, objects and clone URL; literal Unicode search is owner-scoped; stale/concurrent edits and final-lease rollback are enforced');

 repo=await current();
 const opened=await action('pullOpen',{revision:repo.revision,sourceRef:'refs/heads/stale',title:'Archive approval fixture'});
 const pull=(await store.getPull(a,id,opened.pullId)).pull;
 const pins={pullId:pull.pullId,sourceOid:pull.sourceOid,targetOid:pull.targetOid};
 await action('pullApprove',pins);
 const readBefore=await grant('a',id,'read'),writeBefore=await grant('a',id,'write','refs/heads/archive-guard');
 const emptyPack=Buffer.alloc(12);emptyPack.write('PACK');emptyPack.writeUInt32BE(2,4);
 const input=Buffer.concat([packetLine('0'.repeat(40)+' '+repo.refs['refs/heads/main']+' refs/heads/archive-guard\0report-status-v2\n'),Buffer.from('0000'),emptyPack,createHash('sha1').update(emptyPack).digest()]);
 const candidate=await nativeGitReceive(repo,input);
 checks=0;
 await assert.rejects(()=>store.editRepository(a,id,repo.revision,'archive',null,()=>++checks<3),{code:'ACCESS_DENIED'});
 assert.equal(checks,3);assert.equal((await store.getPull(a,id,pull.pullId)).pull.status,'approved');
 assert.equal((await current()).archived,false);assert.equal((await current()).revision,repo.revision);
 const archived=await action('repositoryArchive',{revision:repo.revision});
 const frozen=await current();assert.equal(archived.revision,repo.revision+1);assert.equal(frozen.archived,true);
 assert.deepEqual(frozen.refs,repo.refs);assert.deepEqual(frozen.bundle,repo.bundle);
 assert.equal((await store.getPull(a,id,pull.pullId)).pull.status,'open');
 await assert.rejects(()=>git(client,['ls-remote',remote],readBefore.secret));
 await assert.rejects(()=>git(client,['push',remote,'HEAD:refs/heads/archive-guard'],writeBefore.secret));
 await control('a',{action:'grant',repositoryId:id,scope:'write',ref:'refs/heads/archive-guard'},403);
 const readArchived=await grant('a',id,'read');
 const listed=(await git(client,['ls-remote',remote],readArchived.secret)).toString();
 assert.ok(listed.includes(repo.refs['refs/heads/main']+'\trefs/heads/main'));
 await git(client,['fetch',remote,'refs/heads/main'],readArchived.secret);
 await action('repositoryRename',{revision:frozen.revision,name:'Blocked'},403);
 await action('pullApprove',pins,403);
 await action('pullClose',{pullId:pull.pullId},403);
 await action('pullOpen',{revision:frozen.revision,sourceRef:'refs/heads/stale',title:'Blocked'},403);
 await action('pullMerge',{...pins,revision:frozen.revision},403);
 await action('pullCompare',{pullId:pull.pullId});
 // Exercise the SQL entrypoints independently of the HTTP archive check.
 await assert.rejects(()=>store.commit(a,id,repo.revision,candidate,()=>true),{code:'CONFLICT'});
 await assert.rejects(()=>store.commit(a,id,frozen.revision,candidate,()=>true),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>store.approvePull(a,id,pull.pullId,pull.sourceOid,pull.targetOid,()=>true),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>store.closePull(a,id,pull.pullId,()=>true),{code:'ACCESS_DENIED'});
 assert.equal((await current()).revision,frozen.revision);
 await nativeGitExportSmoke({store,a,b,active,id,client,git,controlResponse,report});
 // Repeating the same state is idempotent and cannot spend another revision.
 const repeated=await action('repositoryArchive',{revision:frozen.revision});assert.equal(repeated.revision,frozen.revision);
 const restored=await action('repositoryUnarchive',{revision:frozen.revision});
 assert.equal(restored.revision,frozen.revision+1);assert.equal((await current()).archived,false);
 await assert.rejects(()=>git(client,['ls-remote',remote],readArchived.secret));
 assert.equal((await store.getPull(a,id,pull.pullId)).pull.status,'open');
 await action('pullMerge',{...pins,revision:restored.revision},403);
 await action('pullApprove',pins);await action('pullClose',{pullId:pull.pullId});
 assert.ok((await grant('a',id,'write','refs/heads/archive-guard')).secret);
 report('PASS native archive is durable/read-only, revokes grants and owner approval, blocks direct SQL writes, preserves objects, and requires fresh approval/passwords after unarchive');
}
