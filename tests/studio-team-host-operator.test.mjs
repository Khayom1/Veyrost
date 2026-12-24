import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,chmod,symlink,link,unlink,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {validateTeamHostAdapter,startStudioTeamHost} from '../scripts/studio-team-serve.mjs';

test('operator code must be private, outside source control, and in protected directories',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-operator-guard-'));
 try{
  const good=join(dir,'operator.mjs');await writeFile(good,'export const checked=true;',{mode:0o600});
  assert.equal((await validateTeamHostAdapter(good)).href,pathToFileURL(good).href);
  await assert.rejects(validateTeamHostAdapter(fileURLToPath(import.meta.url)));
  await chmod(good,0o666);await assert.rejects(validateTeamHostAdapter(good));await chmod(good,0o600);
  const sym=join(dir,'symbolic.mjs');await symlink(good,sym);await assert.rejects(validateTeamHostAdapter(sym));
  const hard=join(dir,'hard.mjs');await link(good,hard);await assert.rejects(validateTeamHostAdapter(hard));await unlink(hard);
  const sub=join(dir,'unsafe-parent');await mkdir(sub);await chmod(sub,0o777);
  const wrong=join(sub,'operator.mjs');await writeFile(wrong,'export default null;',{mode:0o600});await assert.rejects(validateTeamHostAdapter(wrong));
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('host refuses a pool without explicit binding before it can connect',async()=>{
 let opened=0;const pool={options:{enableChannelBinding:false},connect(){opened++;}};
 await assert.rejects(startStudioTeamHost({pool}),/channel binding/);assert.equal(opened,0);
});
