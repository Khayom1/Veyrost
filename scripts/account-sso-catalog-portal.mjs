// Run only in the CLI fixture, after portal initialization and before client registration.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalogGatePasses} from './account-sso-catalog-gate.mjs';

export function verifyPortalCatalog(query) {
  const gate = readFileSync(new URL('../supabase/ACCOUNT-SSO-PREFLIGHT.sql', import.meta.url), 'utf8');
  const read = () => JSON.parse(query(gate));
  const initial = read();
  assert.ok(catalogGatePasses(initial), 'Missing first-party boundary');
  assert.equal(initial.checked_relations, 10, 'Review fixture inventory changes');
  for (const [change, expected] of [
    ['create table public.extra_surface(id integer); alter table public.extra_surface enable row level security;', 'rls_guard_coverage'],
    ['alter role authenticator reset pgrst.db_pre_request;', 'direct_session_hook'],
    ['alter policy account_first_party_only on public.studio_projects with check (true);', 'rls_guard_coverage'],
    ['alter policy account_first_party_only on storage.objects using (true);', 'rls_guard_coverage'],
  ]) {
    const receipt = JSON.parse(query('begin;\n' + change + '\n' + gate + '\nrollback;'));
    assert.equal(receipt.ok, false);
    assert.deepEqual(receipt.blocked, [expected]);
    assert.deepEqual(read(), initial, 'Catalog rollback failed');
  }
  console.log('PASS portal SSO catalog, ten protected relations and four drift rollbacks');
}
