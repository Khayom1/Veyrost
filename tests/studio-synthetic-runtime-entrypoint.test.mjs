import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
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
