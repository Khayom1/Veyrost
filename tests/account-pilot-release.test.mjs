import test from "node:test";
import assert from "node:assert/strict";
import {readFile,mkdtemp,readdir,rm} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {buildAccountPilot} from "../scripts/account-pilot-release.mjs";
test("isolated account artifact includes only its own five files and no production Auth SDK",async()=>{const parent=await mkdtemp(join(tmpdir(),"veyrost-account-pilot-"));try{const out=join(parent,"release"),commit=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();const result=await buildAccountPilot({root:process.cwd(),destination:out,commit});assert.equal(result.files.length,5);assert.deepEqual((await readdir(out)).sort(),["account.html","assets"]);assert.deepEqual((await readdir(join(out,"assets"))).sort(),["account-pilot.css","account-pilot.mjs","veyrost-emblem.png","veyrost-emblem.svg"]);const html=await readFile(join(out,"account.html"),"utf8"),js=await readFile(join(out,"assets/account-pilot.mjs"),"utf8");assert.match(html,/data-sitekey="ACCOUNT_TEST_SITEKEY"/);assert.match(html,/id="login" hidden/);assert.doesNotMatch(html+js,/supabase\.co|localStorage|sessionStorage|refresh_token|access_token|veyrost-auth-client/);assert.match(js,/\/api\/session\/login/);assert.match(js,/\/api\/session\/logout/);assert.match(js,/textContent/);}finally{await rm(parent,{recursive:true,force:true});}});
