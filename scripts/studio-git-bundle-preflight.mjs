#!/usr/bin/env node
// Offline dry run only. This never reads Studio credentials or calls a Studio endpoint.
import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {importLimits,inspectNativeImport} from '../studio/native-git-import.mjs';

const schema='studio.git-bundle-preflight.v1';
const errorCodes=new Set(['INVALID_BUNDLE','UNSUPPORTED_BUNDLE','CAPACITY','BUSY']);

async function readStableBundle(path){
 // No symlinks in the final path component, no blocking FIFO open, fixed size.
 const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const before=await file.stat({bigint:true});
  if(!before.isFile())throw Error('Invalid local file');
  if(before.size<32n||before.size>BigInt(importLimits.bundle))return null;
  const bytes=Buffer.alloc(Number(before.size));
  let offset=0;
  while(offset<bytes.length){
   const {bytesRead}=await file.read(bytes,offset,bytes.length-offset,offset);
   if(!bytesRead)throw Error('Changed local file');
   offset+=bytesRead;
  }
  const after=await file.stat({bigint:true});
  if(after.size!==before.size||after.mtimeNs!==before.mtimeNs||after.ctimeNs!==before.ctimeNs)
   throw Error('Changed local file');
  return bytes;
 }finally{await file.close();}
}

function report(value){
 process.stdout.write(JSON.stringify({schema,dryRun:true,repositoryCreated:false,...value},null,2)+'\n');
}

const args=process.argv.slice(2);
if(args.length!==1||!args[0]||args[0].startsWith('-')){
 process.stderr.write('Usage: node scripts/studio-git-bundle-preflight.mjs <path-to-local.bundle>\n');
 process.exitCode=2;
}else{
 let bytes;
 try{bytes=await readStableBundle(args[0]);}
 catch{report({accepted:false,code:'LOCAL_FILE_UNREADABLE'});process.exitCode=2;}
 if(bytes===null){report({accepted:false,code:'LOCAL_FILE_SIZE_OUT_OF_RANGE'});process.exitCode=2;}
 if(bytes)try{
  const candidate=await inspectNativeImport(bytes);
  const refs=Object.fromEntries(Object.entries(candidate.refs).sort(([a],[b])=>a<b?-1:a>b?1:0));
  report({accepted:true,...candidate,refs,notTransferred:[
   'forge-issues-pull-requests-reviews-releases-wiki','forge-access-settings-and-secrets',
   'external-lfs-objects-and-submodule-repositories'],unsupportedBundleInputs:[
   'tag-refs','incremental-bundles','v3-and-sha256-bundles','unsupported-branch-names-or-head']});
 }catch(error){
  report({accepted:false,code:errorCodes.has(error?.code)?error.code:'VALIDATION_UNAVAILABLE'});
  process.exitCode=1;
 }
}
