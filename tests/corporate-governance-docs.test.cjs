const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const documents = ['docs/CORPORATE-REFERENCE.md','docs/CORPORATE-PRIVACY-DRAFT.md','docs/CORPORATE-TERMS-DRAFT.md','docs/CORPORATE-OPERATIONS-DRAFT.md','docs/CORPORATE-LICENSING-REVIEW.md','docs/CORPORATE-PR-REVIEW.md','THIRD-PARTY-NOTICES.md','docs/CORPORATE-RIGHTS-INVENTORY.md','docs/CORPORATE-RELEASE-ACCEPTANCE-DRAFT.md','docs/CORPORATE-LEGAL-REVIEW.md','SECURITY.md'];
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

test('rights inventory covers the fixed baseline without claiming clearance', () => {
  const s = read('docs/CORPORATE-RIGHTS-INVENTORY.md');
  const rows = [...s.matchAll(/^\| `([^\n`]+)` \| `([0-9a-f]{40})` \| ([A-Z-]+) \|$/gm)];
  assert.equal(rows.length,406);
  assert.equal(new Set(rows.map(r=>r[1])).size,406);
  assert.equal(rows.filter(r=>r[3]==='H-SAME').length,1);
  assert.equal(rows.filter(r=>r[3]==='H-CHANGED').length,5);
  assert.match(s,/not proof of ownership/);
  assert.doesNotMatch(s,/\| (?:CLEARED|LICENSED-FIRST-PARTY) \|/);
});
test('PR matrix records all reviewed baseline PRs exactly once', () => {
  const s=read('docs/CORPORATE-PR-REVIEW.md');
  const rows=[...s.matchAll(/^\| \[#(\d+)\]\(/gm)].map(m=>m[1]);
  assert.equal(rows.length,79);
  assert.equal(new Set(rows).size,79);
  assert.ok(!rows.includes('174'));
});
test('release and reporting proposals require verified gates and owner approval', () => {
  const release=read('docs/CORPORATE-RELEASE-ACCEPTANCE-DRAFT.md');
  assert.match(release,/This is a proposed internal acceptance record/);
  assert.match(release,/new custom orders remain paused/i);
  assert.match(release,/seven gates/);
  assert.match(read('docs/CORPORATE-OPERATIONS-DRAFT.md'),/neither the availability of the private report button nor receipt\/monitoring is confirmed/);
  assert.doesNotMatch(release,/guaranteed uptime|100% secure|effective date:/i);
});

test('legal drafts preserve existing disclosures across all languages', () => {
  const privacy=read('docs/CORPORATE-PRIVACY-DRAFT.md').split(/^## /m).slice(1,4);
  const terms=read('docs/CORPORATE-TERMS-DRAFT.md').split(/^## /m).slice(1,4);
  for (const block of privacy) for (const marker of ['VRC','SHA-256','JSON','Google','Gmail','Drive','Turnstile','Pwned Passwords','AURA','MediaPipe']) assert.ok(block.includes(marker),marker);
  for (const block of terms) assert.ok(block.includes('VRC'));
});

test('legal acceptance retains statutory obligations and private reporting is conditional', () => {
  const law=read('docs/CORPORATE-LEGAL-REVIEW.md');
  for (const marker of ['https://ncz.tj/node/53','https://ncz.tj/node/1922','Article 14(2)','three-working-day','not an erasure deadline','not a legal opinion']) assert.ok(law.includes(marker),marker);
  const privacy=read('docs/CORPORATE-PRIVACY-DRAFT.md').split(/^## /m).slice(1,4);
  for (const [i,marker] of ['three-working-day','се рӯзи корӣ','трёх рабочих дней'].entries()) assert.ok(privacy[i].includes(marker));
  const security=read('SECURITY.md');
  for (const marker of ['## English','## Тоҷикӣ','## Русский','If GitHub offers','not a claim of a monitored private channel']) assert.ok(security.includes(marker),marker);
  assert.doesNotMatch(security,/security@veyrost\.com|privacy@veyrost\.com|guaranteed response/i);
});
