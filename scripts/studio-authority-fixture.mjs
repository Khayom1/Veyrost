// Disposable local PKI only. Nothing here is imported by either service.
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {names} from '../hosting/studio-authority/transport.mjs';
export async function freePort(){const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;}
export async function fixtureKeys(root){
 const dir=join(root,'isolated-control-pki');await mkdir(dir,{mode:0o700});
 const run=(...args)=>execFileSync('openssl',args,{cwd:dir,stdio:'ignore'});
 const key=['-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes'];
 run('req','-x509','-new',...key,'-days','1','-subj','/CN=Disposable-private-control','-keyout','ca.key','-out','ca.pem','-addext','basicConstraints=critical,CA:TRUE');
 for(const [id,san] of Object.entries({...names,other:'other.veyrost.internal'})){
  run('req','-new',...key,'-subj','/CN=Disposable-peer','-keyout',id+'.key','-out',id+'.csr');
  await writeFile(join(dir,id+'.ext'),'basicConstraints=critical,CA:FALSE\nextendedKeyUsage=clientAuth,serverAuth\nsubjectAltName=DNS:'+san+'\n');
  run('x509','-req','-in',id+'.csr','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial','-days','1','-extfile',id+'.ext','-out',id+'.pem');
 }
 const read=n=>readFile(join(dir,n),'utf8');
 const get=async id=>({ca:await read('ca.pem'),cert:await read(id+'.pem'),key:await read(id+'.key')});
 return {studio:await get('studio'),account:await get('account'),other:await get('other')};
}
