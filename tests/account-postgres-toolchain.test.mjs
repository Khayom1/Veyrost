import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const operator = new URL('../scripts/account-postgres-recovery.sh', import.meta.url);
function check(t, versions, expected = '17') {
  const dir = mkdtempSync(join(tmpdir(), 'account-clients-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  for (const name of ['pg_dump', 'pg_restore', 'psql']) {
    const file = join(dir, name);
    // The fixture refuses every invocation that could connect or process data.
    writeFileSync(file, `#!/bin/sh\n[ "$#" = 1 ] && [ "$1" = --version ] || exit 91\nprintf '%s\\n' '${name} (PostgreSQL) ${versions[name] ?? '17.12 (fixture)'}'\n`);
    chmodSync(file, 0o700);
  }
  return spawnSync('bash', [operator.pathname, '--check-clients', expected], {
    encoding: 'utf8', timeout: 3000,
    env: {...process.env, PATH: dir + ':' + process.env.PATH,
      PGHOST: 'unused-private-host', PGUSER: 'unused-private-user', PGPASSWORD: 'unused-private-password'}
  });
}

test('token-free preflight accepts matching stable clients without touching connection settings', t => {
  const result = check(t, {pg_dump: '17.12', pg_restore: '17.11 (distribution)', psql: '17.7'});
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PostgreSQL 17 client tools match/);
  assert.match(result.stdout, /No database connection or token used/);
  assert.doesNotMatch(result.stdout + result.stderr, /unused-private/);
});

for (const name of ['pg_dump', 'pg_restore', 'psql']) {
  test(`preflight rejects a newer ${name} before any database access`, t => {
    const result = check(t, {[name]: '18.7'});
    assert.equal(result.status, 1);
    assert.match(result.stderr, /stopped at postgres-clients/);
    assert.doesNotMatch(result.stdout + result.stderr, /client tools match|unused-private/);
  });
}

test('preflight rejects older, unparseable and prerelease clients and ambiguous target majors', t => {
  for (const value of ['16.12', '17beta1', '17.12\n18.7', 'unknown']) {
    assert.equal(check(t, {pg_dump: value}).status, 1);
  }
  for (const value of ['9.6', '17.12', '017', '17\n18', 'main']) {
    assert.equal(check(t, {}, value).status, 1);
  }
});

test('Android wrapper pins the reviewed recovery operator and checks clients before generating a key', () => {
  const bytes = readFileSync(operator);
  const wrapper = readFileSync(new URL('../scripts/account-termux-backup.sh', import.meta.url), 'utf8');
  assert.ok(wrapper.includes(createHash('sha256').update(bytes).digest('hex') + '  -'));
  assert.ok(wrapper.indexOf('--check-clients 17') < wrapper.indexOf('stage=key'));
});
