import test from "node:test";
import assert from "node:assert/strict";
import {createPrivatePageGuard} from "../assets/veyrost-auth-guard.mjs";
const pending="veyrost-auth-pending";
const confirmed=id=>({id,email_confirmed_at:"2026-12-01"});
function fixture({owners=["A","A"],assurance={currentLevel:"aal1",nextLevel:"aal1"},duringAssurance,failImport=false,verificationDeadlineMs=12000,loadBarrier,path="/dashboard"}={}){
 const classes=new Set(),handlers=new Map(),redirects=[],stored=new Map();
 let reads=0,reloads=0,notify=()=>{},replacement=null,currentAssurance=assurance;
 const document={documentElement:{lang:"en",classList:{add:s=>classes.add(s),remove:s=>classes.delete(s)}},
 body:{replaceChildren:value=>{replacement=value;}},
 createElement:tag=>({tag,style:{},append(){},addEventListener(){}})};
 const location={origin:"https://veyrost.com",pathname:path,search:"",hash:"",
 replace:path=>redirects.push(path),reload:()=>{reloads++;}};
 const window={addEventListener:(event,handler)=>handlers.set(event,handler)};
 const localStorage={getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)};
 const loadClient=async()=>{
  if(failImport)throw Error("offline fixture");
  if(loadBarrier)await loadBarrier;
  return {supabase:{auth:{
   getUser:async()=>({data:{user:owners[Math.min(reads++,owners.length-1)]?confirmed(owners[Math.min(reads-1,owners.length-1)]):null}}),
   onAuthStateChange:fn=>{notify=fn;},
   mfa:{getAuthenticatorAssuranceLevel:async()=>{await duringAssurance?.(notify);return {data:currentAssurance};}}
  }}};
 };
 return {classes,redirects,stored,handlers,get reloads(){return reloads;},get reads(){return reads;},get replacement(){return replacement;},
 run:()=>createPrivatePageGuard({document,location,window,localStorage,loadClient,verificationDeadlineMs}),
 event:(...args)=>notify(...args),setAssurance:value=>{currentAssurance=value;}};
}
test("guard opens only after verified owner and assurance agree twice",async()=>{
 const f=fixture();await f.run();
 assert.equal(f.reads,2);assert.equal(f.classes.has(pending),false);assert.deepEqual(f.redirects,[]);
 f.event("TOKEN_REFRESHED",{user:confirmed("A")});assert.equal(f.classes.has(pending),true);
 await new Promise(resolve=>setTimeout(resolve,20));assert.equal(f.classes.has(pending),false);assert.equal(f.reads,4);
});
test("guard keeps the view closed on owner change or sign-out during admission",async()=>{
 for(const options of [{owners:["A","B"]},{duringAssurance:notify=>notify("SIGNED_OUT",null)},{duringAssurance:notify=>notify("TOKEN_REFRESHED",null)}]){
  const f=fixture(options);await f.run();
  assert.equal(f.classes.has(pending),true);assert.deepEqual(f.redirects,["/account"]);
 }
});
test("guard closes a previously verified page after an account switch",async()=>{
 const f=fixture();await f.run();f.event("SIGNED_IN",{user:confirmed("B")});f.event("SIGNED_OUT",null);
 assert.equal(f.classes.has(pending),true);assert.deepEqual(f.redirects,["/account"]);
});
test("guard never admits an incomplete MFA state or absent verified account",async()=>{
 for(const options of [{assurance:{currentLevel:"aal1",nextLevel:"aal2"}},{owners:[null]}]){
  const f=fixture(options);await f.run();assert.equal(f.classes.has(pending),true);assert.deepEqual(f.redirects,["/account"]);
 }
 for(const options of [{assurance:{}},{failImport:true}]){
  const f=fixture(options);await f.run();assert.equal(f.replacement.tag,"main");assert.deepEqual(f.redirects,[]);
 }
});
test("cached private views are hidden before caching and reloaded on restoration",async()=>{
 const f=fixture();await f.run();
 f.handlers.get("pagehide")({persisted:false});assert.equal(f.classes.has(pending),false);
 f.handlers.get("pagehide")({persisted:true});assert.equal(f.classes.has(pending),true);
 f.handlers.get("pageshow")({persisted:true});assert.equal(f.reloads,1);assert.equal(f.classes.has(pending),true);
});

test("same-account security change rechecks assurance before displaying private content",async()=>{
 const f=fixture();await f.run();
 f.setAssurance({currentLevel:"aal1",nextLevel:"aal2"});
 f.event("USER_UPDATED",{user:confirmed("A")});
 assert.equal(f.classes.has(pending),true);
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.deepEqual(f.redirects,["/account"]);assert.equal(f.classes.has(pending),true);
});
test("password recovery and sign-out cannot reopen private content",async()=>{
 for(const event of ["PASSWORD_RECOVERY","SIGNED_OUT"]){
  const f=fixture();await f.run();
  f.event("MFA_CHALLENGE_VERIFIED",{user:confirmed("A")});
  f.event(event,event==="SIGNED_OUT"?null:{user:confirmed("A")});
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(f.classes.has(pending),true);assert.deepEqual(f.redirects,["/account"]);
 }
});
test("same-owner MFA event during initial admission invalidates stale verification",async()=>{
 let changed=false;
 const f=fixture({duringAssurance:notify=>{if(!changed){changed=true;notify("MFA_CHALLENGE_VERIFIED",{user:confirmed("A")});}}});
 await f.run();assert.equal(f.classes.has(pending),true);
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(f.classes.has(pending),false);assert.equal(f.reads,3);
});
test("refresh with an unconfirmed or replaced account redirects before showing content",async()=>{
 for(const user of [{id:"A"},{id:"B",email_confirmed_at:"2026-12-01"}]){
  const f=fixture();await f.run();f.event("TOKEN_REFRESHED",{user});
  assert.equal(f.classes.has(pending),true);assert.deepEqual(f.redirects,["/account"]);
 }
});

test("stalled SDK import times out and late completion cannot reveal private content",async()=>{
 let release;const loadBarrier=new Promise(resolve=>{release=resolve;});
 const f=fixture({verificationDeadlineMs:15,loadBarrier});await f.run();
 assert.equal(f.replacement.tag,"main");assert.equal(f.reads,0);release();
 await new Promise(resolve=>setTimeout(resolve,5));assert.equal(f.reads,0);
 assert.deepEqual(f.redirects,[]);
});
test("stalled assurance times out and late success cannot finish the verification",async()=>{
 let release;const waiting=new Promise(resolve=>{release=resolve;});
 const f=fixture({verificationDeadlineMs:15,duringAssurance:()=>waiting});await f.run();
 assert.equal(f.replacement.tag,"main");assert.equal(f.reads,1);release();
 await new Promise(resolve=>setTimeout(resolve,5));assert.equal(f.reads,1);
 assert.deepEqual(f.redirects,[]);
});
test("revalidation does not consume a pending destination belonging to a later navigation",async()=>{
 const f=fixture({path:"/orders"});await f.run();
 f.stored.set("veyrost-auth-next",JSON.stringify({path:"/dashboard",createdAt:Date.now()}));
 f.event("TOKEN_REFRESHED",{user:confirmed("A")});
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(f.classes.has(pending),false);assert.deepEqual(f.redirects,[]);
 assert.ok(f.stored.has("veyrost-auth-next"));
});
