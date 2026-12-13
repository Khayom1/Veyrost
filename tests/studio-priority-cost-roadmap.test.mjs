import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const rows=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8').split('\n').filter(x=>/^\| S-\d{3} \|/.test(x)).map(l=>l.split('|').slice(1,-1).map(s=>s.trim()));
test('priority/cost roadmap preserves all 68 parity criteria exactly once',()=>{
 const plan=rows('STUDIO-PRIORITY-COST-ROADMAP.md'),tracker=rows('STUDIO-PARITY-TRACKER.md');
 assert.equal(plan.length,68);assert.equal(tracker.length,68);
 assert.deepEqual(plan.map(x=>x[0]),Array.from({length:68},(_,i)=>'S-'+String(i+1).padStart(3,'0')));
 assert.deepEqual(plan.map(x=>x.slice(0,2)),tracker.map(x=>x.slice(0,2)));
 assert.ok(plan.every(x=>x.length===7&&x[6].length>0));
});
test('priority and cost classification each covers the same 68 features independently',()=>{
 const plan=rows('STUDIO-PRIORITY-COST-ROADMAP.md');
 const counts=(i)=>Object.fromEntries([...new Set(plan.map(r=>r[i]))].map(k=>[k,plan.filter(r=>r[i]===k).length]));
 assert.deepEqual(counts(4),{'P0 mandatory':37,'P1 improvement':14,'P2 optional':13,'P3 defer costly':4});
 assert.deepEqual(counts(5),{'L — local':36,'Q — quota':21,'E — external':7,'H — compute':4});
 assert.ok(plan.some(r=>r[4]==='P0 mandatory'&&r[5]==='Q — quota'));
});