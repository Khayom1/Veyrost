import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const start=js.indexOf('function shouldWarnOnUnload('),end=js.indexOf('window.addEventListener("beforeunload"',start);
const warn=new Function(js.slice(start,end)+';return shouldWarnOnUnload')();
test('warn only for touched workspaces not saved to the active storage',()=>{assert.equal(warn(false,false,true,true),false);assert.equal(warn(true,false,true,true),true);assert.equal(warn(true,false,true,false),false);assert.equal(warn(true,true,true,false),true);assert.equal(warn(true,true,false,true),false)});
test('auth completion consumes pending intent without silently uploading',()=>{const access=js.slice(js.indexOf('async function access()'),js.indexOf('$("login-form").onsubmit'));assert.match(access,/pendingCloudSave=false;switchPage\("editor"\);say/);assert.doesNotMatch(access,/await saveCloud\(/);assert.match(js,/function clearAccount\(message\)\{workspaceTouched=false/);assert.match(js,/!zipPathsConflict\(\[\],result.files\)/)});
