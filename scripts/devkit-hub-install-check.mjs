// Execute the exact commands copied from the three-language browser-tested hub.
// One bounded public source download, then local offline npm operations.
// Synthetic repositories only; no customer source, registry publication or benchmark.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, chmod, lstat, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const commandsPath = process.argv[2] || process.env.DEVKIT_HUB_COMMANDS_OUT;
assert.ok(commandsPath, 'Browser-verified command JSON is required');
const commands = JSON.parse(await readFile(commandsPath, 'utf8'));
for (const key of ['install', 'path', 'before', 'after', 'compare', 'report', 'json', 'threshold']) {
  assert.equal(typeof commands[key], 'string');
  assert.ok(commands[key].length > 5 && commands[key].length < 16384);
}
const nativeCommit = '9c97d4a8490401b14a00c2ba0c1f3b7451e25e2f';
const nativeSha256 = 'ce0d0f0eaca02ed6b4ab6ea7d4ab1d57f07a75184d7ba1b5843811eb6001f492';
assert.ok(commands.install.includes(nativeCommit) && commands.install.includes(nativeSha256));
const scratch = await mkdtemp(join(process.env.RUNNER_TEMP || tmpdir(), 'veyrost-hub-instructions-'));
const prefix = join(scratch, 'verified install');
const records = [];
const baseEnv = { ...process.env, DEVKIT_PREFIX: prefix, npm_config_update_notifier: 'false' };
function run(script, { cwd = scratch, env = baseEnv, expected = 0, timeout = 120000 } = {}) {
  // Do not add -e/-u here: the displayed recipe must fail closed itself.
  const result = spawnSync('bash', ['--noprofile', '--norc', '-c', script], {
    cwd, env, encoding: 'utf8', timeout, maxBuffer: 2 * 1024 * 1024
  });
  assert.equal(result.error, undefined, result.error?.message || 'Bounded shell execution');
  assert.equal(result.signal, null);
  assert.equal(result.status, expected, 'Displayed command exit mismatch; stdout=' +
    (result.stdout || '').slice(-2000) + '; stderr=' + (result.stderr || '').slice(-2000));
  return result;
}
function pass(name, details = {}) {
  records.push({ name, ...details });
  console.log('PASS ' + name + ' ' + JSON.stringify(details));
}
const exists = path => lstat(path).then(() => true, error => {
  if (error.code === 'ENOENT') return false;
  throw error;
});
try {
  const guards = join(scratch, 'guards');
  await mkdir(guards);
  const downloadLog = join(scratch, 'synthetic-download.called');
  const unsafeLog = join(scratch, 'extraction-or-npm.called');
  await writeFile(join(guards, 'curl'), '#!' + process.execPath + '\n' +
    "const fs=require('node:fs');const args=process.argv.slice(2);" +
    "const at=args.findIndex(x=>x==='--output'||x==='-o');" +
    "if(at<0||!args[at+1])process.exit(89);" +
    "fs.writeFileSync(process.env.DEVKIT_HUB_DOWNLOAD_LOG,'called');" +
    "fs.writeFileSync(args[at+1],'INTENTIONALLY CORRUPT SYNTHETIC ARCHIVE');\n");
  for (const name of ['tar', 'npm']) {
    await writeFile(join(guards, name), '#!' + process.execPath + '\n' +
      "require('node:fs').appendFileSync(process.env.DEVKIT_HUB_UNSAFE_LOG," + JSON.stringify(name + '\n') + ");process.exit(88);\n");
  }
  for (const name of ['curl', 'tar', 'npm']) await chmod(join(guards, name), 0o700);
  const guardedEnv = {
    ...baseEnv, PATH: guards + ':' + process.env.PATH,
    DEVKIT_HUB_DOWNLOAD_LOG: downloadLog, DEVKIT_HUB_UNSAFE_LOG: unsafeLog
  };
  const corruptPrefix = join(scratch, 'corrupt archive');
  run(commands.install, { env: { ...guardedEnv, DEVKIT_PREFIX: corruptPrefix }, expected: 1, timeout: 15000 });
  assert.equal(await exists(downloadLog), true, 'Corrupt response was actually presented to the recipe');
  assert.equal(await exists(unsafeLog), false, 'No extraction or npm after a failed checksum');
  assert.equal(await exists(join(corruptPrefix, 'app')), false);
  pass('displayed install rejects corrupt archive before extraction or npm');

  await rm(downloadLog);
  run(commands.install, { env: { ...guardedEnv, DEVKIT_PREFIX: 'relative-prefix' }, expected: 1, timeout: 15000 });
  assert.equal(await exists(downloadLog), false, 'Relative-prefix refusal precedes download');
  assert.equal(await exists(unsafeLog), false);
  pass('displayed install rejects relative destination before download');

  const install = run(commands.install, { timeout: 180000 });
  const archive = await readFile(join(prefix, 'source.tar.gz'));
  assert.ok(archive.length > 0 && archive.length <= 10485760);
  assert.equal(createHash('sha256').update(archive).digest('hex'), nativeSha256);
  const packageJson = JSON.parse(await readFile(join(prefix, 'app/node_modules/veyrost-devkit/package.json'), 'utf8'));
  assert.equal(packageJson.version, '0.3.0');
  assert.equal(packageJson.license, 'MIT');
  assert.ok(!Object.keys(packageJson.dependencies || {}).length);
  assert.match(install.stdout, /0\.3\.0/);
  assert.match(install.stdout, /Usage:/i);
  const installPath = run(commands.path + '\nveyrost-review --help\nveyrost-devkit --help');
  assert.match(installPath.stdout, /veyrost-review snapshot/);
  assert.match(installPath.stdout, /VEYROST/i);
  pass('unchanged copied install and PATH commands work in an absolute prefix with spaces', {
    archiveBytes: archive.length, nativeCommit, archiveSha256: nativeSha256,
    node: process.version, npm: spawnSync('npm', ['--version'], { encoding: 'utf8' }).stdout.trim()
  });

  run(commands.install, { env: guardedEnv, expected: 1, timeout: 15000 });
  assert.equal(await exists(downloadLog), false, 'Existing installation is refused before download');
  assert.equal(await exists(unsafeLog), false, 'Existing installation is not modified');
  assert.equal(JSON.parse(await readFile(join(prefix, 'app/node_modules/veyrost-devkit/package.json'), 'utf8')).version, '0.3.0');
  pass('displayed install refuses an existing prefix without overwriting it');

  const project = join(scratch, 'example repository');
  await mkdir(join(project, 'src'), { recursive: true });
  await mkdir(join(project, 'test'), { recursive: true });
  const files = {
    'README.md': '# Synthetic instruction fixture\n\n## Install\nLocal fixture only.\n\n## Usage\nExercise documented commands.\n\n## License\nMIT.\n',
    'LICENSE': 'MIT License\n\nCopyright (c) 2026 Synthetic acceptance fixture\n',
    'SECURITY.md': '# Security\nReport synthetic issues locally.\n',
    'CHANGELOG.md': '# Changelog\n\n## 1.0.0\nSynthetic fixture.\n',
    '.gitignore': 'node_modules/\n.env\n*.log\n',
    'package.json': JSON.stringify({ name: 'devkit-hub-instruction-fixture', version: '1.0.0', private: true,
      license: 'MIT', scripts: { test: 'node --test' } }, null, 2) + '\n',
    'src/index.js': 'export const example = 1;\n',
    'test/example.test.js': 'throw new Error("Repository code must never execute during review");\n'
  };
  for (const [path, content] of Object.entries(files)) await writeFile(join(project, path), content);
  // The only addition to the displayed review commands is their displayed PATH setup.
  const inProject = (command, expected = 0) => run(commands.path + '\n' + command, { cwd: project, expected });
  inProject(commands.before);
  const artifactRoot = resolve(project, '../review-artifacts');
  const before = JSON.parse(await readFile(join(artifactRoot, 'before.json'), 'utf8'));
  assert.equal(before.kind, 'veyrost-review-snapshot');
  assert.equal(before.report.coverage.complete, true);
  // Construct a deliberately synthetic credential shape without publishing a real secret.
  await writeFile(join(project, 'src/index.js'),
    'export const example = "gh' + 'p_' + 'a'.repeat(36) + '";\n');
  inProject(commands.after);
  const after = JSON.parse(await readFile(join(artifactRoot, 'after.json'), 'utf8'));
  assert.equal(after.report.coverage.complete, true);
  assert.ok(after.report.findings.some(finding => finding.ruleId === 'SECRET002'));
  inProject(commands.compare, 1);
  inProject(commands.report, 1);
  inProject(commands.json, 1);
  inProject(commands.threshold, 1);
  const report = JSON.parse(await readFile(join(artifactRoot, 'review.json'), 'utf8'));
  assert.equal(report.kind, 'veyrost-review-comparison');
  assert.equal(report.status, 'fail');
  assert.equal(report.exitCode, 1);
  assert.ok(report.introduced.some(finding => finding.ruleId === 'SECRET002'));
  const html = await readFile(join(artifactRoot, 'review.html'), 'utf8');
  assert.match(html, /<!doctype html>/i);
  assert.ok(!html.includes('gh' + 'p_' + 'a'.repeat(36)), 'Rendered report does not expose credential material');
  pass('unchanged copied snapshot, compare, HTML, JSON and threshold commands preserve exit1', {
    snapshots: 2, complete: true, introduced: report.counts.introduced,
    reportFiles: ['review.html', 'review.json']
  });
  console.log('DEVKIT_HUB_INSTALL_RESULT ' + JSON.stringify({
    sourceSha: process.env.SOURCE_SHA || null, nativeCommit, archiveSha256: nativeSha256,
    observedAt: new Date().toISOString(), scenarios: records.length, records
  }));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
