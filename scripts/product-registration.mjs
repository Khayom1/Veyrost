// Check a private inventory on stdin. Do not emit identifiers, URLs or input values.
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";

export function checkRegistrations(records){
 const fail=()=>{throw Error("Invalid or overlapping product registration");};
 if(!Array.isArray(records)||!records.length)fail();
 const used=new Set(),products=new Map();
 const name=/^[a-z][a-z0-9_-]{0,62}$/;
 const fields="client,data,deploy,environment,product,redirect,rollback,scopes";
 for(const r of records){
  if(!r||Object.keys(r).sort().join()!==fields||typeof r.product!=="string"||!name.test(r.product))fail();
  if(!["development","production"].includes(r.environment))fail();
  if(typeof r.client!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(r.client))fail();
  if(!["openid","openid email"].includes(r.scopes))fail();
  if(typeof r.redirect!=="string")fail();
  let url;
  try{url=new URL(r.redirect);}catch{fail();}
  const host=url.hostname;
  if(!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+veyrost\.com$/.test(host)||
     /(^|\.)(account|accounts|www)\.veyrost\.com$/.test(host)||
     url.protocol!=="https:"||url.port||url.origin+url.pathname!==r.redirect||
     !/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(url.pathname))fail();
  for(const id of [r.data,r.deploy])if(typeof id!=="string"||!name.test(id))fail();
  for(const id of [host,r.client,r.data,r.deploy]){
   if(used.has(id))fail();
   used.add(id);
  }
  if(typeof r.rollback!=="string"||!/^[a-f0-9]{40}$/.test(r.rollback)||/^0+$/.test(r.rollback))fail();
  const stages=products.get(r.product)??new Set();
  if(stages.has(r.environment))fail();
  stages.add(r.environment);
  products.set(r.product,stages);
 }
 for(const stages of products.values())if(stages.size!==2)fail();
 return products.size;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const count=checkRegistrations(JSON.parse(readFileSync(0,"utf8")));
  console.log("PASS registration format and separation for",count,"products. Live configuration remains unverified.");
 }catch{
  console.error("Registration check failed. Review fields, environments and isolation.");
  process.exitCode=1;
 }
}
