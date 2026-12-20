import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogGatePasses, parseCatalogGate, runCatalogGate } from '../scripts/account-sso-catalog-gate.mjs';

const pass = { version: 1, ok: true, blocked: [], checked_relations: 10, unguarded_relations: 0 };

test('requires a consistent positive catalog receipt', () => {
  assert.equal(catalogGatePasses(pass), true);
  for (const value of [null, [], {}, { ...pass, version: 2 }, { ...pass, ok: false },
    { ...pass, blocked: ['direct_session_hook'] }, { ...pass, checked_relations: 0 },
    { ...pass, checked_relations: '10' }, { ...pass, unguarded_relations: 1 }]) {
    assert.equal(catalogGatePasses(value), false);
  }
});

test('malformed or oversized output fails closed', () => {
  for (const output of ['', 'not JSON', '[]', JSON.stringify(pass) + '\n{}', ' '.repeat(65537)]) {
    assert.equal(parseCatalogGate(output), false);
  }
  assert.equal(parseCatalogGate(JSON.stringify(pass) + '\n'), true);
});

test('psql execution forces read-only mode and never logs output', () => {
  assert.equal(runCatalogGate({ env: { PGHOST: 'fixture.invalid', PGOPTIONS: 'unsafe' }, run(command, args, options) {
    assert.equal(command, 'psql');
    assert.ok(args.includes('-X'));
    assert.ok(args.includes('ON_ERROR_STOP=1'));
    assert.ok(args.at(-1).endsWith('/supabase/ACCOUNT-SSO-PREFLIGHT.sql'));
    assert.match(options.env.PGOPTIONS, /default_transaction_read_only=on/);
    assert.match(options.env.PGOPTIONS, /statement_timeout=10000/);
    assert.equal(options.env.PGHOST, 'fixture.invalid');
    return { status: 0, stdout: JSON.stringify(pass) };
  } }), true);
});

test('connection, subprocess and negative-catalog failures block activation', () => {
  for (const result of [
    { status: 1, stdout: JSON.stringify(pass) },
    { status: null, error: new Error('timeout') },
    { status: 0, error: new Error('failed'), stdout: JSON.stringify(pass) },
    { status: 0, stdout: JSON.stringify({ ...pass, ok: false, blocked: ['rls_guard_coverage'], unguarded_relations: 10 }) },
  ]) assert.equal(runCatalogGate({ run: () => result }), false);
});

test('invalid libpq configuration returns a redacted failure instead of throwing', () => {
  // Node validates the embedded NUL before executing psql. PATH also prevents
  // launching a real client even if subprocess validation behavior changes.
  assert.equal(runCatalogGate({ env: { PATH: '/nonexistent', PGPASSWORD: 'synthetic\0private' } }), false);
});

test('thrown or malformed subprocess results are never positive evidence', () => {
  assert.equal(runCatalogGate({ env: {}, run() { throw new Error('synthetic private diagnostic'); } }), false);
  for (const result of [null, undefined, { status: 0, signal: 'SIGTERM', stdout: JSON.stringify(pass) }]) {
    assert.equal(runCatalogGate({ env: {}, run: () => result }), false);
  }
});
