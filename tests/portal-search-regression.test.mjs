import test from "node:test";
import assert from "node:assert/strict";
import { search, searchDestination } from "../assets/platform-core.mjs";
import records from "../assets/platform-index.mjs";

const first = q => search(records,q)[0]?.path;
test("blank command list and punctuation-only queries differ",()=>{
  assert.equal(search(records," ").length,records.length);
  assert.deepEqual(search(records,"?! …"),[]);
});
test("exact results across languages and Tajik folded letters",()=>{
  assert.equal(first("studio"),"https://studio.veyrost.com/");
  assert.equal(first("услуги"),"/services");
  assert.equal(first("хизматрасонихо"),"/services");
  assert.equal(first("фармоишхо"),"orders.html");
});
test("one-edit fallback supports EN RU TG without displacing exact results",()=>{
  assert.equal(first("studoi"),"https://studio.veyrost.com/");
  assert.equal(first("услгуи"),"/services");
  assert.equal(first("хизматрасонхо"),"/services");
  assert.equal(first("studio"),"https://studio.veyrost.com/");
});
test("unrelated and short queries do not trigger broad fuzzy results",()=>{
  assert.deepEqual(search(records,"zzzzzzzzzz"),[]);
  assert.deepEqual(search([{title:"cat",path:"cat",keywords:""}],"bat"),[]);
});
test("search results preserve safe Studio and localized service routes",()=>{
  const base=new URL("https://veyrost.com/");
  assert.equal(searchDestination(first("studoi"),"tg",base),"https://studio.veyrost.com/");
  assert.equal(searchDestination(first("услгуи"),"ru",base),"https://veyrost.com/services-ru");
  assert.equal(searchDestination("https://example.com/","en",base),null);
});
