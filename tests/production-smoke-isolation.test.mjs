import test from "node:test";
import assert from "node:assert/strict";
import {checkPublicEdge} from "../scripts/new-domain-smoke.mjs";
test("production smoke has no legacy-host dependency unless explicitly requested",async()=>{
 const exercise=async includeLegacy=>{const hosts=[];await checkPublicEdge(async url=>{hosts.push(new URL(url).hostname);return new Response("",{status:404});},{includeLegacy});return hosts;};
 const current=await exercise(false);assert.ok(current.includes("veyrost.com"));assert.ok(!current.includes("veyrost.is-a.dev"));
 const transitional=await exercise(true);assert.ok(transitional.includes("veyrost.is-a.dev"));
});
