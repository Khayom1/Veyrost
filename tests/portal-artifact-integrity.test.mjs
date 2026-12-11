import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,symlink,link,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import {inspectArtifact,verifyArtifact,rehearseRestore} from "../scripts/portal-artifact-integrity.mjs";
const paths=["index.html","assets/example.css"];
const hash=b=>createHash("sha256").update(b).digest("hex");
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),"portal-integrity-test-"));t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,"assets"));await writeFile(join(root,"index.html"),"home");await writeFile(join(root,"assets/example.css"),"css");
 return root;
}
test("artifact identity is deterministic and matches ordered build manifest",async t=>{
 const root=await fixture(t),manifest=[{path:"index.html",bytes:4,sha256:hash("home")},{path:"assets/example.css",bytes:3,sha256:hash("css")}];
 const result=await inspectArtifact(root,paths);assert.deepEqual(result,{files:2,bytes:7,artifactSha256:hash(JSON.stringify(manifest))});
 assert.deepEqual(await verifyArtifact(root,result,paths),result);
});
test("modified bytes, missing or extra paths and symlinks cannot pass integrity",async t=>{
 const root=await fixture(t),evidence=await inspectArtifact(root,paths);
 await writeFile(join(root,"index.html"),"fake");await assert.rejects(verifyArtifact(root,evidence,paths),/mismatch/);
 await writeFile(join(root,"index.html"),"home");
 await writeFile(join(root,"unpublished.txt"),"unexpected");await assert.rejects(verifyArtifact(root,evidence,paths),/Unexpected artifact file/);await rm(join(root,"unpublished.txt"));
 await rm(join(root,"assets/example.css"));await assert.rejects(verifyArtifact(root,evidence,paths),/Missing artifact file/);
 await symlink(join(root,"index.html"),join(root,"assets/example.css"));await assert.rejects(verifyArtifact(root,evidence,paths),/symlink/);
 await assert.rejects(inspectArtifact(root,["../outside"]),/Invalid expected/);
});
test("local restore detects corruption, restores exact bytes and preserves source",async t=>{
 const root=await fixture(t),evidence=await inspectArtifact(root,paths);
 const result=await rehearseRestore(root,evidence,paths);
 assert.equal(result.corruptionDetected,true);assert.equal(result.restored,true);assert.equal(result.artifactSha256,evidence.artifactSha256);
 assert.equal(result.productionRollback,"NOT_EXECUTED");assert.equal(result.databaseRestore,"NOT_EXECUTED");
 assert.equal(await readFile(join(root,"index.html"),"utf8"),"home");
});

test("artifact rejects shared hard links even when bytes and manifest agree",async t=>{
 const root=await fixture(t),evidence=await inspectArtifact(root,paths);
 const target=join(root,"assets/example.css"),outside=join(root,"outside-fixture");
 await link(target,outside);
 await assert.rejects(inspectArtifact(root,paths),/Unexpected artifact file/);
 // Put the second link outside the artifact inventory.
 const external=await mkdtemp(join(tmpdir(),"portal-link-fixture-"));
 t.after(()=>rm(external,{recursive:true,force:true}));
 await link(target,join(external,"alias"));await rm(outside);
 await assert.rejects(verifyArtifact(root,evidence,paths),/single-link/);
});
test("Portal and Studio artifact builders both disable Git replacement objects",async()=>{
 const [portal,studio]=await Promise.all([readFile(new URL("../scripts/portal-release.mjs",import.meta.url),"utf8"),readFile(new URL("../scripts/studio-release.mjs",import.meta.url),"utf8")]);
 assert.match(portal,/GIT_NO_REPLACE_OBJECTS:"1"/);
 assert.match(studio,/GIT_NO_REPLACE_OBJECTS:'1'/);
});
