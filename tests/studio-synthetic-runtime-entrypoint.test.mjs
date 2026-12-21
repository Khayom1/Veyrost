import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const runtime = new URL('../hosting/studio-synthetic-runtime/', import.meta.url);
const dockerfile = readFileSync(new URL('Dockerfile', runtime), 'utf8');
const entrypoint = JSON.parse(dockerfile.match(/^ENTRYPOINT (\[.*\])$/m)[1]);
const command = entrypoint[0];
const args = [...entrypoint.slice(1, -1), fileURLToPath(new URL('entrypoint.sh', runtime))];
const marker = 'SYNTHETIC_STARTUP_MARKER';
const base = { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', NODE_OPTIONS: 'forbidden-synthetic-marker' };
const expected = process.getuid() === 0
  ? 'Synthetic acceptance must run as an unprivileged user.'
  : 'Inherited Node configuration is forbidden in synthetic acceptance.';

function run(extra = {}) {
  const r = spawnSync(command, args, { env: { ...base, ...extra }, encoding: 'utf8', timeout: 5000 });
  assert.ifError(r.error);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr.trim(), expected);
}

test('synthetic runtime ignores inherited Bash startup file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-startup-'));
  try {
    const startup = join(dir, 'startup.sh');
    writeFileSync(startup, `printf '%s\\n' '${marker}' >&2\n`);
    run({ BASH_ENV: startup });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('synthetic runtime ignores inherited shell functions before preflight', () => {
  run({ 'BASH_FUNC_id%%': `() { printf '%s\\n' '${marker}' >&2; printf '0\\n'; }` });
});

test('synthetic runtime pins executable lookup before preflight', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-path-'));
  try {
    writeFileSync(join(dir, 'id'), `#!/bin/sh\nprintf '%s\\n' '${marker}' >&2\nprintf '0\\n'\n`, { mode: 0o700 });
    run({ PATH: `${dir}:${base.PATH}` });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('synthetic runtime retains early configuration rejection', () => run());

// Each value is synthetic; no provider configuration or customer data is used.
for (const name of ['NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_EXTRA_CA_CERTS', 'NODE_REDIRECT_WARNINGS']) {
  test(`synthetic runtime rejects inherited ${name} before Node preflight`, { skip: process.getuid() === 0 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'studio-node-config-'));
    try {
      run({ NODE_OPTIONS: undefined, [name]: join(dir, 'marker') });
      assert.deepEqual(readdirSync(dir), [], 'preflight must not create caller-selected files');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

for (const name of ['NODE_V8_COVERAGE', 'NODE_COMPILE_CACHE', 'NODE_EXTRA_CA_CERTS', 'NODE_REDIRECT_WARNINGS']) {
  test(`synthetic runtime rejects even empty inherited ${name}`, { skip: process.getuid() === 0 }, () => {
    run({ NODE_OPTIONS: undefined, [name]: '' });
  });
}

// Run the actual diagnostic command against native Git, without requiring the
// PostgreSQL image. Trace paths are synthetic and belong only to this test.
test('synthetic Git version diagnostic ignores caller-selected trace files', () => {
  const source = readFileSync(new URL('entrypoint.sh', runtime), 'utf8');
  const diagnostics = source.split('\n').filter(line => /(?:^| )git --version$/.test(line));
  assert.equal(diagnostics.length, 1);
  const dir = mkdtempSync(join(tmpdir(), 'studio-git-trace-'));
  try {
    const result = spawnSync('/bin/bash', ['-p', '-c', diagnostics[0]], {
      env: { PATH: base.PATH, LANG: base.LANG, GIT_TRACE: join(dir, 'trace'),
        GIT_TRACE2_EVENT: join(dir, 'event'), GIT_TRACE2_PERF: join(dir, 'perf') },
      encoding: 'utf8', timeout: 5000, cwd: dir,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^git version \d+\.\d+/);
    assert.equal(result.stderr, '');
    assert.deepEqual(readdirSync(dir), [], 'Git diagnostic must not create caller-selected trace files');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
