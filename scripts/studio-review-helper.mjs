// Git remote helper for one text snapshot. Never accepts a server URL from Git.
import {credentialFindings} from '../studio/credential-preflight.mjs';
import {cloudPortabilityReport} from '../studio/cloud-repository-paths.mjs';
import {openSync,readFileSync,fstatSync,closeSync,constants} from 'node:fs';
import {isAbsolute} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const decode=bytes=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
const git=(...args)=>execFileSync('git',['--no-replace-objects','-c','core.hooksPath=/dev/null',...args],{
 timeout:4000,maxBuffer:131072,stdio:['ignore','pipe','ignore'],
 env:{PATH:process.env.PATH,GIT_DIR:process.env.GIT_DIR,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_ALLOW_PROTOCOL:'',GIT_TERMINAL_PROMPT:'0'}
});
function snapshot(spec,repositoryId){
 const match=/^push (HEAD|refs\/heads\/[a-zA-Z0-9._/-]+|[0-9a-f]{40}):refs\/for\/([a-z0-9][a-z0-9._-]{0,47})$/.exec(spec);
 if(!match||match[2]==='main'||!uuid.test(repositoryId))throw Error();
 const [,src,name]=match;
 const oid=decode(git('rev-parse','--verify','--end-of-options',src+'^{commit}')).trim();
 if(!/^[a-f0-9]{40}$/.test(oid))throw Error();
 const raw=decode(git('cat-file','commit',oid));
 const split=raw.indexOf('\n\n'),header=raw.slice(0,split);
 if(split<0||header.split('\n').filter(line=>line.startsWith('parent ')).length!==1||/^(?:gpgsig|encoding) /m.test(header))throw Error();
 const message=raw.slice(split+2).replace(/\n$/,'');
 if(!message.trim()||message.length>120||/[\x00-\x1f\x7f]/.test(message))throw Error();
 const base=decode(git('cat-file','commit',oid+'^')).split('\n\n')[0];
 const parent=/^committer VEYROST Studio Export <snapshot-([a-f0-9-]+)@studio\.veyrost\.invalid> 0 \+0000$/m.exec(base)?.[1];
 if(!uuid.test(parent))throw Error();
 const entries=decode(git('ls-tree','-rz','--full-tree',oid)).split('\0').slice(0,-1);
 if(!entries.length||entries.length>30)throw Error();
 const files=entries.map(entry=>{
  const m=/^100644 blob ([0-9a-f]{40})\t([A-Za-z0-9_.\/-]{1,100})$/.exec(entry);
  if(!m||m[2].split('/').some(s=>/^\.(?:git|env)(?:\.|$)/i.test(s)))throw Error();
  const bytes=git('cat-file','blob',m[1]);
  if(bytes.length>65536||bytes.includes(0))throw Error();
  return {path:m[2],source:decode(bytes)};
 });
 if(!cloudPortabilityReport({files}).portable||credentialFindings([...files,{path:'message.txt',source:message}]).length)throw Error();
 const body=JSON.stringify({repositoryId,parent,name,message,files});
 if(Buffer.byteLength(body)>450000)throw Error();
 return body;
}
export async function runHelper(repositoryId,submit){
 const send=msg=>process.stdout.write(msg+'\n');
 let batch=[],dryRun=false;
 for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  if(line==='capabilities')send('push\noption\n');
  else if(line==='option dry-run true'){dryRun=true;send('ok')}
  else if(line.startsWith('option '))send('unsupported');
  else if(line==='list for-push'||line==='list')send('');
  else if(line.startsWith('push '))batch.push(line);
  else if(line===''&&batch.length){
   for(const spec of batch){
    const dest=spec.split(':').at(-1);
    let ok=false;
    try{if(batch.length===1){const data=snapshot(spec,repositoryId);ok=dryRun||await submit(data)===true}}catch{}
    send((ok?'ok ':'error ')+dest+(ok?'':' review submission rejected'));
   }
   batch=[];send('');
  }else if(!line)break;
  else throw Error('Unsupported command');
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const file=process.env.VEYROST_REVIEW_GRANT_FILE;
 delete process.env.VEYROST_REVIEW_GRANT_FILE;
 await runHelper(process.argv[3],async body=>{
  if(process.env.VEYROST_REVIEW_ORIGIN!=='https://git.studio.veyrost.com'||!file||!isAbsolute(file)||!constants.O_NOFOLLOW||!process.getuid)return false;
  const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  let secret;
  try{
   const stat=fstatSync(fd);
   if(!stat.isFile()||stat.uid!==process.getuid()||stat.nlink!==1||(stat.mode&0o777)!==0o600||stat.size>44)return false;
   secret=readFileSync(fd,'utf8').replace(/\n$/,'');
   if(!/^[a-zA-Z0-9_-]{43}$/.test(secret))return false;
  }finally{closeSync(fd)}
  const res=await fetch('https://git.studio.veyrost.com/review-push',{method:'POST',redirect:'error',credentials:'omit',
   signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body});
  return res.status===204;
 });
}
