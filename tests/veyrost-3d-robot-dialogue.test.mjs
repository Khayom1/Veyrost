import test from "node:test";
import assert from "node:assert/strict";
import { createDialogueDirector, getDialogueActionAt, getDialogueCueAtTime, getDialogueScript, getActiveDialogueCue } from "../3d/src/robot-dialogue.mjs";
import { WIRE_CONNECTIONS } from "../3d/src/sequence-contract.mjs";

const cueTimes=[0,3.4,5.3,7.4,10.8,12.4,14.2,16,17.8,19.6,21.4,23.2,25,31.2,35.7,40.4,44.2];

test("the shared robot script contains seventeen ordered cues across the 46-second operation",()=>{
 const actions=cueTimes.map(time=>getDialogueActionAt(time));
 assert.equal(actions.length,17);
 assert.equal(new Set(actions.map(cue=>cue.id)).size,17);
 assert.deepEqual(actions.map(cue=>cue.at),cueTimes);
 assert.equal(actions[0].id,"arrival");
 assert.equal(actions.at(-1).id,"departure");
 assert.equal(getDialogueActionAt(-.01),null);
 assert.equal(getDialogueActionAt(Number.NaN),null);
 assert.equal(getDialogueActionAt(46).id,"departure");
});

test("every time-coded cue has complete English, Russian and Tajik caption and speech metadata",()=>{
 for(const time of cueTimes){
  for(const language of ["en","ru","tj"]){
   const cue=getDialogueCueAtTime(time,language);
   assert.ok(cue);
   assert.ok(cue.text.length>12);
   assert.equal(cue.language,language);
   assert.equal(cue.speechLanguage,language==="tj"?"tg-TJ":language==="ru"?"ru-RU":"en-US");
   assert.ok(["assistant","technician"].includes(cue.actor));
   assert.ok(cue.emotion&&cue.focus&&cue.gesture&&cue.listenerGesture);
   assert.equal(typeof cue.speak,"boolean");
   assert.equal(cue.position.length,3);
   assert.ok(cue.position.every(Number.isFinite));
  }
 }
});

test("seven probe dialogue cues align with each individually timed cable connector",()=>{
 for(let index=0;index<WIRE_CONNECTIONS.length;index+=1){
  const cue=getDialogueCueAtTime(14.2+index*1.8,"tj");
  assert.equal(cue.id,"wire-"+(index+1));
  assert.equal(cue.wireIndex,index);
  assert.equal(cue.focus,"wire");
 }
});

test("voiced dialogue is paced so speech synthesis is not cancelled by the next cue",()=>{
 const spoken=cueTimes.map(time=>getDialogueCueAtTime(time,"en")).filter(cue=>cue.speak);
 assert.equal(spoken.length,11);
 for(let index=1;index<spoken.length;index+=1){
  assert.ok(spoken[index].at-spoken[index-1].at>=3.4-1e-9);
 }
 assert.equal(getDialogueCueAtTime(16,"en").speak,false);
 assert.equal(getDialogueCueAtTime(17.8,"en").speak,true);
});

test("dialogue director emits only new time windows and ignores pause/resume duplicates",()=>{
 const emitted=[];
 const director=createDialogueDirector(cue=>emitted.push(cue));
 assert.equal(director.observe({time:0,running:false},"en"),null);
 assert.equal(director.observe({time:.02,running:true},"en").id,"arrival");
 assert.equal(director.observe({time:1.2,running:true},"ru"),null);
 assert.equal(director.observe({time:1.2,running:false},"ru"),null);
 assert.equal(director.observe({time:3.4,running:true},"ru").id,"doors");
 assert.equal(director.observe({time:3.5,running:true},"tj"),null);
 assert.equal(emitted.length,2);
 assert.equal(director.snapshot().id,"doors");
 assert.equal(director.snapshot().emotion,"ready");
});

test("reset and backwards playback time can replay the first cue without stale suppression",()=>{
 const director=createDialogueDirector();
 const first=director.observe({time:.1,running:true},"tj");
 director.reset();
 assert.equal(director.snapshot().id,null);
 assert.equal(director.observe({time:.1,running:true},"tj").text,first.text);
 assert.equal(director.observe({time:7.5,running:true},"tj").id,"panel-found");
 assert.equal(director.observe({time:.1,running:true},"tj").id,"arrival");
});


test("localized transcript exposes all seventeen immutable cues in chronological order",()=>{
 for(const language of ["en","ru","tj"]){
  const script=getDialogueScript(language);
  assert.equal(script.length,17);
  assert.equal(Object.isFrozen(script),true);
  assert.deepEqual(script.map(cue=>cue.at),cueTimes);
  for(const cue of script){
   assert.equal(Object.isFrozen(cue),true);
   assert.equal(cue.language,language);
   assert.ok(cue.text.length>12);
   assert.ok(cue.stage&&cue.actor&&cue.id);
  }
 }
 assert.equal(getDialogueScript("unknown")[0].language,"en");
});

test("transcript active cue follows playback, remains selected while paused and clears after reset",()=>{
 assert.equal(getActiveDialogueCue({time:0,running:false},"en"),null);
 assert.equal(getActiveDialogueCue({time:0,running:true},"en").id,"arrival");
 assert.equal(getActiveDialogueCue({time:17.9,running:false},"tj").id,"wire-3");
 assert.equal(getActiveDialogueCue({time:46,running:false},"ru").id,"departure");
 assert.equal(getActiveDialogueCue({time:Number.NaN,running:true},"en"),null);
});
