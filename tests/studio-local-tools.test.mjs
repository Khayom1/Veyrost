import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
import {credentialFindings} from '../studio/credential-preflight.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const M=new Function(js.slice(js.indexOf('function studioSyntax('),js.indexOf('function collectFileDiagnostics('))+';return {studioSyntax,studioSqlOutline,studioSecretReport,studioOsvScan,studioSbom,studioMarkdownBlocks,studioSemver,studioSemverCompare,studioOsvRange,studioOsvRangeMatches}')();
test('syntax preserves source and highlights bounded recognized tokens',()=>{const s='const x = "<img src=x>"; // comment\nlet n=10;\n',r=M.studioSyntax('app.js',s);assert.equal(r.tokens.map(x=>x.text).join(''),s);for(const k of ['keyword','string','comment','number'])assert.ok(r.tokens.some(x=>x.kind===k),k);assert.equal(M.studioSyntax('plain.txt','a').supported,false);assert.equal(M.studioSyntax('large.js','x'.repeat(65537)).limited,true)});
test('SQL outline ignores quoted/commented semicolons and dollar bodies',()=>{const r=M.studioSqlOutline("select ';';\n-- ignore ;\nselect 2;\ndo $$ begin perform 1; end $$;\n/* a; /* b; */ c; */ select 3;");assert.deepEqual(r.statements,[{line:1,kind:'SELECT'},{line:3,kind:'SELECT'},{line:4,kind:'DO'},{line:5,kind:'SELECT'}]);assert.equal(r.limited,false);assert.equal(M.studioSqlOutline("select 'unfinished").limited,true);assert.equal(M.studioSqlOutline('select 1;'.repeat(101)).limited,true)});
test('secret report contains index, line and code, not secret or file path',()=>{const secret='fixture-only-long-value',f=[{path:'private-fixture.txt',source:'password="'+secret+'"\npostgres://u:fixture-secret@db.invalid'}],r=M.studioSecretReport(f,credentialFindings);for(const code of ['SECRET_ASSIGNMENT','URL_CREDENTIALS'])assert.ok(r.findings.some(x=>x.code===code));assert.equal(JSON.stringify(r).includes(secret),false);assert.equal(JSON.stringify(r).includes('private-fixture'),false);assert.ok(M.studioSecretReport([{path:'.env',source:'fixture'}],credentialFindings).findings.some(x=>x.code==='CREDENTIAL_FILE'))});
const inv={status:'inspected',packages:[{name:'@scope/a',version:'1.0.0'},{name:'@scope/a',version:'1.0.0'},{name:'b',version:'2.0.0'}]};
const record={id:'OSV-fixture',affected:[{package:{ecosystem:'npm',name:'@scope/a'},versions:['1.0.0'],ranges:[{type:'SEMVER',events:[]}]}]};
test('OSV matches explicit versions, deduplicates, flags ranges and withdrawn entries',()=>{const r=M.studioOsvScan(inv,[record,record,{...record,id:'OSV-withdrawn',withdrawn:'fixture'}]);assert.equal(r.matches.length,1);assert.equal(r.status,'incomplete');assert.ok(r.unsupported>0);assert.equal(M.studioOsvScan(inv,[{...record,affected:[{package:{ecosystem:'npm',name:'b'},versions:['1.0.0']}]}]).matches.length,0);assert.equal(M.studioOsvScan({status:'manifest-only'},[record]).status,'invalid')});
test('SBOM unique locked component identities and incomplete composition',()=>{const r=M.studioSbom(inv);assert.equal(r.bomFormat,'CycloneDX');assert.equal(r.specVersion,'1.7');assert.equal(r.components.length,2);assert.equal(r.components[0].purl,'pkg:npm/%40scope/a@1.0.0');assert.equal(r.compositions[0].aggregate,'incomplete');assert.equal(M.studioSbom({status:'manifest-only'}),null)});
test('Markdown keeps HTML literal and fenced code separate; bounds input',()=>{const r=M.studioMarkdownBlocks('# Heading\n~~~js\n<script>alert(1)</script>\n~~~\n<img src=x>');assert.deepEqual(r.blocks,[{tag:'h1',text:'Heading'},{tag:'pre',text:'<script>alert(1)</script>'},{tag:'p',text:'<img src=x>'}]);assert.equal(M.studioMarkdownBlocks('~~~\nunfinished').limited,true);assert.equal(M.studioMarkdownBlocks('x'.repeat(65537)).limited,true)});
test('local tools use text-only rendering, explicit input and stale context guards',()=>{const ui=js.slice(js.indexOf('let localSecurity='),js.indexOf('function bindFileDiagnostics('));assert.ok(ui.includes('studioContextValid(ctx)'));assert.ok(ui.includes('span.textContent=item.text'));assert.ok(ui.includes('f.size>1048576'));assert.ok(!ui.includes('fetch('));assert.ok(!ui.includes('innerHTML'))});

test('OSV SEMVER evaluates exclusive fixes/limits and inclusive last affected; sorted multiple windows',()=>{
 const check=(events,version)=>M.studioOsvRangeMatches(M.studioOsvRange({type:'SEMVER',events}),M.studioSemver(version));
 const events=[{fixed:'3.2.0'},{introduced:'0'},{fixed:'1.2.0'},{introduced:'3.0.0'}];
 for(const [v,expected] of [['0.0.0',true],['1.2.0',false],['2.0.0',false],['3.0.0',true],['3.2.0',false]])assert.equal(check(events,v),expected,v);
 assert.equal(check([{introduced:'1.0.0'},{last_affected:'2.0.0'}],'2.0.0'),true);assert.equal(check([{introduced:'1.0.0'},{last_affected:'2.0.0'}],'2.0.1'),false);
 assert.equal(check([{introduced:'0'},{limit:'2.0.0'}],'2.0.0'),false);assert.equal(check([{introduced:'0'},{limit:'2.0.0'},{limit:'*'}],'8.0.0'),true);
});
test('strict SemVer precedence ignores builds, compares arbitrary precision and rejects invalid prerelease',()=>{
 const cmp=(a,b)=>M.studioSemverCompare(M.studioSemver(a),M.studioSemver(b));
 assert.equal(cmp('1.0.0-alpha.10','1.0.0-alpha.2'),1);assert.equal(cmp('1.0.0-rc.1','1.0.0'),-1);assert.equal(cmp('1.0.0+x','1.0.0+y'),0);assert.equal(cmp('99999999999999999.0.0','100000000000000000.0.0'),-1);
 for(const v of ['1','01.0.0','1.0.0-01','v1.0.0'])assert.equal(M.studioSemver(v),null);
});
test('range-only OSV import matches locked versions without inferring unsupported ranges',()=>{
 const r=M.studioOsvScan(inv,[{id:'RANGE-fixture',affected:[{package:{ecosystem:'npm',name:'@scope/a'},ranges:[{type:'SEMVER',events:[{introduced:'0'},{fixed:'1.1.0'}]},{type:'GIT',events:[{introduced:'0'}]}]}]}]);
 assert.deepEqual(r.matches,[{id:'RANGE-fixture',name:'@scope/a',version:'1.0.0'}]);assert.equal(r.unsupported,1);
 for(const events of [[{fixed:'1.0.0'}],[{introduced:'0'},{fixed:'1.0.0'},{last_affected:'2.0.0'}],[{introduced:'0'},{introduced:'1.0.0'}],[{introduced:'0',fixed:'1.0.0'}]])assert.equal(M.studioOsvRange({type:'SEMVER',events}),null);
});
test('editable highlighting preserves native textarea, screen reader and IME fallback',()=>{
 assert.ok(js.includes('liveSyntaxComposing=true;clearLiveSyntax()'));assert.ok(js.includes('ta.value!==source'));assert.ok(js.includes('source-shell').toString());assert.ok(js.includes('out.scrollLeft=ta.scrollLeft'));assert.ok(js.includes('span.textContent=item.text'));
});
