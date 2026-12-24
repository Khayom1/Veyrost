import {lstat,open,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
const privateFile=async path=>{
 const s=await lstat(path);
 if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||(s.mode&0o077)!==0)throw Error('Studio state ownership rejected');
};
// Single instance, on a host-protected encrypted volume; SQLite itself does not encrypt files.
export async function openStudioNodeState(dir){
 if(typeof dir!=='string'||resolve(dir)!==dir||await realpath(dir)!==dir)throw Error('Canonical Studio state directory required');
 const info=await lstat(dir);
 if(!info.isDirectory()||info.uid!==process.getuid()||(info.mode&0o077)!==0)throw Error('Private Studio state directory required');
 const path=join(dir,'studio-authority.sqlite3');
 try{const f=await open(path,'wx',0o600);await f.close();}catch(e){if(e?.code!=='EEXIST')throw e;}
 await privateFile(path);
 for(const suffix of ['-journal','-wal','-shm']){
  try{await privateFile(path+suffix);}catch(e){if(e?.code!=='ENOENT')throw e;}
 }
 const db=new DatabaseSync(path,{allowExtension:false,enableDoubleQuotedStringLiterals:false,enableForeignKeyConstraints:true});
 try{
  db.exec('PRAGMA busy_timeout=400; PRAGMA trusted_schema=OFF; PRAGMA locking_mode=EXCLUSIVE; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA max_page_count=32768;');
  db.exec('BEGIN EXCLUSIVE; CREATE TABLE IF NOT EXISTS studio_node_agent (schema_version INTEGER PRIMARY KEY CHECK(schema_version=1)); INSERT OR IGNORE INTO studio_node_agent VALUES(1); COMMIT;');
 }catch(e){db.close();throw e;}
 let closed=false,inside=false;
 const sql=Object.freeze({exec(statement,...args){
  if(closed)throw Error('Studio state is closed');
  const prepared=db.prepare(statement);
  return prepared.columns().length?prepared.all(...args):(prepared.run(...args),[]);
 }});
 const storage=Object.freeze({sql,transactionSync(fn){
  if(closed||inside||typeof fn!=='function')throw Error('Studio transaction unavailable');
  db.exec('BEGIN IMMEDIATE');inside=true;
  try{
   const value=fn();
   if(value&&typeof value.then==='function')throw Error('Asynchronous SQLite transaction refused');
   db.exec('COMMIT');return value;
  }catch(e){db.exec('ROLLBACK');throw e;}finally{inside=false;}
 }});
 return Object.freeze({storage,healthy(){try{
  return !closed&&db.prepare('SELECT schema_version FROM studio_node_agent').get()?.schema_version===1;
 }catch{return false;}},close(){if(!closed){db.close();closed=true;}}});
}
