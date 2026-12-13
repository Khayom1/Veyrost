const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const documents = ['docs/CORPORATE-REFERENCE.md','docs/CORPORATE-PRIVACY-DRAFT.md','docs/CORPORATE-TERMS-DRAFT.md','docs/CORPORATE-OPERATIONS-DRAFT.md','docs/CORPORATE-LICENSING-REVIEW.md','docs/CORPORATE-PR-REVIEW.md','THIRD-PARTY-NOTICES.md'];
const read = p => fs.readFileSync(path.join(root,p),'utf8');
test('corporate governance relative links target existing tracked paths', () => {
  for (const p of documents) {
    for (const m of read(p).matchAll(/\]\(([^)]+)\)/g)) {
      const target = m[1].split('#')[0];
      if (!target || /^(https?:|mailto:)/.test(target)) continue;
      assert.ok(fs.existsSync(path.resolve(root,path.dirname(p),target)), p+' missing '+target);
    }
  }
});
test('legal drafts have three parallel languages, five clauses and no effective dates or guarantees', () => {
  for (const p of documents.slice(1,3)) {
    const s = read(p);
    assert.match(s,/Not effective; owner and applicable legal review required/);
    const blocks = s.split(/^## /m).slice(1,4);
    assert.equal(blocks.length,3);
    for (let i=0;i<3;i++) {
      assert.ok(blocks[i].startsWith(['English','Тоҷикӣ','Русский'][i]));
      assert.deepEqual([...blocks[i].matchAll(/^### (\d+)\./gm)].map(m=>m[1]),['1','2','3','4','5']);
    }
    assert.doesNotMatch(s,/guaranteed uptime|100% secure|effective date:|ap-south-1/i);
  }
});
test('reference preserves boundaries and paused intake in every language', () => {
  const s = read(documents[0]);
  const blocks = s.split(/^## /m).slice(1,4);
  for (const b of blocks) for (const url of ['https://veyrost.com/','https://account.veyrost.com/','https://veyrost.com/orders']) assert.ok(b.includes(url));
  assert.match(blocks[0],/New custom orders are paused/);
  assert.match(blocks[1],/муваққатан қатъ аст/);
  assert.match(blocks[2],/приостановлен/);
  for (const p of documents.slice(0,4)) assert.doesNotMatch(read(p),/khayom1\.github\.io|is-a\.dev|ap-south-1/i);
});
test('historical MIT evidence stays qualified; no new license declared in citation', () => {
  assert.match(read('docs/CORPORATE-LICENSING-REVIEW.md'),/5d6030c46ec6960cc99d3cf644b7de7b790a6e0c/);
  assert.doesNotMatch(read('CITATION.cff'),/^license:/m);
  assert.match(read('CITATION.cff'),/digital technology and software development company/);
});
