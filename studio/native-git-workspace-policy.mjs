import {GitStoreError,gitUuid} from './native-git-store.mjs';
import {gitOid,gitBranch} from './native-git-pack.mjs';
const fail=code=>{throw new GitStoreError(code)};
export function gitWorkspacePath(value,empty=false){
 return typeof value==='string'&&value.isWellFormed()&&(empty&&value===''||
  value.length>0&&value.length<=512&&!/[\x00-\x1f\x7f\\]/.test(value)&&
  value.split('/').length<=32&&value.split('/').every(p=>p&&p!=='.'&&p!=='..'&&p.toLowerCase()!=='.git'));
}
export function validateGitWorkspaceRead(data){
 const fields={tree:['path','offset'],file:['path'],raw:['path'],history:['path','offset'],
  commit:[],commitChecks:[],compare:['baseOid'],search:['query']};
 const extra=typeof data?.operation==='string'&&Object.hasOwn(fields,data.operation)?fields[data.operation]:null,keys=['action','repositoryId','revision','ref','oid','operation',...(extra||[])];
 if(!extra||!data||Array.isArray(data)||data.action!=='workspaceRead'||
  Object.keys(data).length!==keys.length||!keys.every(key=>Object.hasOwn(data,key))||
  !gitUuid(data.repositoryId)||!Number.isSafeInteger(data.revision)||data.revision<1||data.revision>128||
  !gitBranch(data.ref)||!gitOid(data.oid))fail('INVALID_ARGUMENTS');
 if(Object.hasOwn(data,'path')&&!gitWorkspacePath(data.path,['tree','history'].includes(data.operation)))fail('INVALID_ARGUMENTS');
 if(Object.hasOwn(data,'offset')&&(!Number.isSafeInteger(data.offset)||data.offset<0||data.offset>2048))fail('INVALID_ARGUMENTS');
 if(data.operation==='compare'&&!gitOid(data.baseOid))fail('INVALID_ARGUMENTS');
 if(data.operation==='search'&&(typeof data.query!=='string'||!data.query.isWellFormed()||!data.query.trim()||
  data.query.length>128||/[\x00-\x1f\x7f]/.test(data.query)))fail('INVALID_ARGUMENTS');
 return data;
}
