import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const src=js.slice(js.indexOf('function inspectNpmInventory('),js.indexOf('function npmInventoryCurrent('));
const scan=new Function(src+';return inspectNpmInventory')();
const sbomStart=js.indexOf('function studioSbom(');
const buildSbom=new Function(js.slice(sbomStart,js.indexOf('\nfunction ',sbomStart+1))+';return studioSbom')();
const fixture=(manifest,lock)=>[{path:'package.json',source:JSON.stringify(manifest)},...(lock===undefined?[]:[{path:'package-lock.json',source:JSON.stringify(lock)}])];
const manifest={dependencies:{'@scope/a':'^1.0.0'},devDependencies:{b:'~2.0.0'}};
const lock={lockfileVersion:3,packages:{'':manifest,'node_modules/@scope/a':{version:'1.0.0',resolved:'https://registry.example.invalid/a.tgz',integrity:'sha512-YQ=='},'node_modules/b':{version:'2.0.1',dev:true},'node_modules/@scope/a/node_modules/b':{version:'1.0.0'}}};
const has=(r,code)=>r.findings.some(f=>f.code===code);
test('npm v2/v3 inventory distinguishes root declarations, direct and nested package instances',()=>{
 for(const lockfileVersion of [2,3]){
  const r=scan(fixture(manifest,{...lock,lockfileVersion}));
  assert.equal(r.status,'inspected');assert.equal(r.lockfileVersion,lockfileVersion);assert.equal(r.declarations.length,2);assert.equal(r.packages.length,3);
  assert.equal(r.packages.filter(p=>p.direct).length,2);
  assert.equal(r.packages.find(p=>p.depth===2).direct,false);
  assert.equal(r.packages.find(p=>p.path==='node_modules/b').development,true);
 }
});
test('no raw specifications, URL, integrity or script metadata is exported',()=>{
 const m={...manifest,scripts:{postinstall:'never execute fixture'}};
 const l=structuredClone(lock);l.packages['node_modules/@scope/a'].resolved='https://user:fixture-password@registry.example.invalid/a.tgz?token=fixture-token';
 const r=scan(fixture(m,l)),serialized=JSON.stringify(r);
 for(const secret of ['fixture-password','fixture-token','registry.example.invalid','^1.0.0','sha512-YQ==','never execute fixture'])assert.equal(serialized.includes(secret),false);
 assert.ok(has(r,'resolved-url-credentials'));assert.ok(has(r,'resolved-url-parameters'));
});
test('reports absent, malformed, unsupported and duplicate root metadata without false success',()=>{
 assert.equal(scan([]).status,'no-manifest');
 assert.ok(has(scan([{path:'package-lock.json',source:'{}'}]),'lock-without-manifest'));
 assert.equal(scan(fixture(manifest)).status,'manifest-only');
 assert.equal(scan([{path:'package.json',source:'{'}]).status,'invalid-manifest');
 assert.equal(scan([...fixture(manifest),{path:'package.json',source:'{}'}]).status,'invalid-manifest');
 assert.equal(scan(fixture(manifest,{lockfileVersion:1})).status,'unsupported-lock');
 assert.equal(scan(fixture(manifest,{lockfileVersion:3,packages:{}})).status,'invalid-lock');
});
test('workspace, link, alias, malformed version and non-registry metadata are explicit limitations',()=>{
 const m={...manifest,workspaces:['packages/*'],optionalDependencies:{optional:'file:../fixture'}};
 const l=structuredClone(lock);l.packages['']=m;
 l.packages['packages/a']={version:'1.0.0'};l.packages['node_modules/link']={link:true};
 l.packages['node_modules/alias']={name:'real',version:'1.0.0'};l.packages['node_modules/unresolved']={version:'git:fixture'};
 const r=scan(fixture(m,l));assert.equal(r.status,'partial');assert.ok(has(r,'workspaces-not-inspected'));assert.ok(has(r,'unsupported-lock-entry'));assert.ok(has(r,'unresolved-or-aliased-package'));assert.ok(has(r,'nonstandard-declaration'));assert.equal(r.packages.length,3);
});
test('detects declaration mismatch, missing required package, insecure source and missing integrity metadata',()=>{
 const m={dependencies:{a:'^1',missing:'2'},optionalDependencies:{optional:'1'}};
 const l={lockfileVersion:3,packages:{'':{dependencies:{a:'^2'}},'node_modules/a':{version:'1.0.0',resolved:'http://registry.example.invalid/a.tgz'}}};
 const r=scan(fixture(m,l));for(const code of ['manifest-lock-declaration-mismatch','required-direct-package-not-listed','insecure-http-source','integrity-omitted'])assert.ok(has(r,code),code);
 assert.equal(r.findings.find(f=>f.code==='required-direct-package-not-listed').count,1);
});
test('limits root declaration and lock package count, ignores nested project manifests',()=>{
 const huge=Object.fromEntries(Array.from({length:1025},(_,i)=>['pkg'+i,'1']));
 assert.equal(scan(fixture({dependencies:huge})).status,'limit');
 const packages={'':manifest,...Object.fromEntries(Array.from({length:2049},(_,i)=>['node_modules/p'+i,{version:'1.0.0'}]))};
 assert.equal(scan(fixture(manifest,{lockfileVersion:3,packages})).status,'limit');
 assert.equal(scan([{path:'child/package.json',source:'{}'}]).status,'no-manifest');
});
test('scan does not mutate its input and results are repeatable',()=>{
 const input=fixture(manifest,lock),before=JSON.stringify(input);
 assert.deepEqual(scan(input),scan(input));assert.equal(JSON.stringify(input),before);
});
test('UI uses current workspace and epoch, explicit consent and credential preflight; no network',()=>{
 const ui=js.slice(js.indexOf('function npmInventoryCurrent('),js.indexOf('function makeReviewReport('));
 for(const term of ['npmInventoryState.epoch===authEpoch','npmInventoryState.version===editVersion','npmInventoryState.workspace===state','credentialFindings','confirm(tr("npmInventoryConfirm"))','out.textContent='])assert.ok(ui.includes(term),term);
 assert.equal(ui.includes('fetch('),false);
});

test('tilde and caret ranges remain ordinary declarations; HTTP credentials and weak hash metadata are both flagged',()=>{
 const m={dependencies:{a:'~1.0.0',b:'^2.0.0'}},l={lockfileVersion:3,packages:{'':m,'node_modules/a':{version:'1.0.0',resolved:'http://fixture:private@example.invalid/a',integrity:'sha1-YQ=='}}};
 const r=scan(fixture(m,l));
 assert.equal(has(r,'nonstandard-declaration'),false);
 for(const code of ['insecure-http-source','resolved-url-credentials','weak-integrity-metadata'])assert.ok(has(r,code),code);
});

test('CycloneDX exports only matched root lock relationships and marks the graph incomplete',()=>{
 const m={name:'private-workspace-fixture',dependencies:{'@scope/a':'^1','mismatch':'1','local':'file:../private-path','alias':'npm:real@1','missing':'1'},devDependencies:{dev:'2'},optionalDependencies:{optional:'3'},peerDependencies:{peer:'4'}};
 const l={lockfileVersion:3,packages:{
  '':{...m,dependencies:{...m.dependencies,mismatch:'2'}},
  'node_modules/@scope/a':{version:'1.0.0',resolved:'https://registry.example.invalid/fixture.tar.gz'},
  'node_modules/@scope/a/node_modules/sub':{version:'1.0.0'},
  'node_modules/@scope/a/node_modules/optional':{version:'2.0.0'},
  'node_modules/dev':{version:'2.0.0',dev:true},
  'node_modules/optional':{version:'3.0.0',optional:true},
  'node_modules/peer':{version:'4.0.0'},
  'node_modules/mismatch':{version:'2.0.0'},
  'node_modules/local':{version:'1.0.0',resolved:'file:../private-path'},
  'node_modules/alias':{name:'real',version:'1.0.0'}
 }};
 const report=scan(fixture(m,l)),bom=buildSbom(report),root=bom.metadata.component['bom-ref'];
 assert.deepEqual(bom.dependencies,[{ref:root,dependsOn:['pkg:npm/%40scope/a@1.0.0','pkg:npm/dev@2.0.0','pkg:npm/optional@3.0.0']}]);
 assert.deepEqual(bom.compositions,[{aggregate:'incomplete',dependencies:[root]}]);
 assert.equal(bom.components.filter(c=>c.name==='optional').length,2);
 const refs=new Set(bom.components.map(c=>c['bom-ref']));
 assert.equal(refs.size,bom.components.length);
 assert.ok(bom.dependencies[0].dependsOn.every(ref=>refs.has(ref)));
 assert.deepEqual(buildSbom(report),bom);
 for(const secret of ['registry.example.invalid','private-workspace-fixture','private-path','node_modules/','npm:real@1'])assert.equal(JSON.stringify(bom).includes(secret),false);
});

test('CycloneDX omits graph when there is no confirmed edge; no false empty-complete assertions',()=>{
 const m={dependencies:{demo:'1'}},l={lockfileVersion:3,packages:{'':m,'node_modules/demo':{version:'1.0.0',resolved:'https://fixture:secret@registry.invalid/demo'}}};
 const bom=buildSbom(scan(fixture(m,l)));
 assert.equal(bom.components[0].purl,'pkg:npm/demo@1.0.0');
 assert.equal(Object.hasOwn(bom,'dependencies'),false);
 assert.equal(Object.hasOwn(bom.metadata,'component'),false);
 assert.deepEqual(bom.compositions,[{aggregate:'incomplete'}]);
});
