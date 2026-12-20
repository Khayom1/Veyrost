// An operator-owned off-repo module re-exports this reviewed factory; it cannot be chosen by HTTP.
import {getCredential} from '../../scripts/studio-node-deploy.mjs';
import {studioPrivateBridge} from './bridge.mjs';
export async function createStudioAuthorityBridge(registration){
 const dir=process.env.CREDENTIALS_DIRECTORY;
 const read=(name,max=32768)=>getCredential(dir,name,max);
 const [raw,ca,cert,key]=await Promise.all([read('authority-ports.json',128),read('authority-ca.pem'),read('authority-cert.pem'),read('authority-key.pem')]);
 const o=JSON.parse(raw),port=n=>Number.isInteger(n)&&n>=1024&&n<=65535;
 if(!o||typeof o!=='object'||Object.keys(o).length!==2||!port(o.accountPort)||!port(o.studioPort)||o.accountPort===o.studioPort)throw Error('Invalid private authority ports');
 return studioPrivateBridge(registration,{accountPort:o.accountPort,studioPort:o.studioPort,tls:{ca,cert,key}});
}
