import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {portalUiPages,portalUiRelease} from "../hosting/portal-ui-routes.mjs";
import {publishedPaths,transformPublicFile} from "../scripts/portal-release.mjs";
test("standard portal pages include the shared presentation layer",()=>{
 const paths=Object.keys(portalUiPages);
 assert.equal(paths.length,41);
 assert.ok(publishedPaths().includes("assets/veyrost-portal-ui.css"));
 for(const path of paths){
  assert.ok(publishedPaths().includes(path.slice(1)), path);
  const source=readFileSync(new URL(".."+path,import.meta.url));
  for(const html of [source.toString(),transformPublicFile(path.slice(1),source).toString()]){
   assert.ok(html.includes('data-vr-ui="'+portalUiPages[path]+'"'),path);
   assert.ok(html.includes('data-vr-ui-release="'+portalUiRelease+'"'),path);
   assert.equal((html.match(/veyrost-portal-ui\.css/g)||[]).length,1,path);
  }
 }
 for(const file of ["account.html","company.html","3d/index.html","spatial.html","add-cars/index.html"])assert.ok(!portalUiPages["/"+file]);
});
