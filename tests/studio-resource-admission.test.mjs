import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admitResourceRead, METADATA_PROVIDERS } from '../studio/resource-admission.mjs';
const ownerId = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';
const otherId = '33333333-3333-4333-8333-333333333333';
const actor = { ownerId, projectId, environment: 'development', operation: 'metadata:read', freshMfa: true };
const connection = { ownerId, projectId, environment: 'development', provider: 'supabase', mode: 'managed-free', active: true, adapterVerified: true, scopeVerified: true, userConsent: false };
const budget = { limit: 2, used: 1, zeroCostVerified: true };
const check = (a = {}, c = {}, b = {}) => admitResourceRead({ ...actor, ...a }, { ...connection, ...c }, { ...budget, ...b });
const denied = (result, code) => assert.deepEqual(result, { allowed: false, code });
test('all allowlisted providers require a reservation', () => {
  for (const provider of METADATA_PROVIDERS) assert.deepEqual(check({}, { provider }), { allowed: true, code: 'reserve_required', units: 1 });
  assert.ok(Object.isFrozen(METADATA_PROVIDERS));
});
test('owner, project and environment boundaries', () => {
  for (const a of [{ ownerId: otherId }, { projectId: otherId }, { environment: 'production' }]) denied(check(a), 'scope_mismatch');
});
test('arbitrary servers, SQL and mutations are not supported', () => {
  for (const operation of ['sql:execute', 'deploy', 'metadata:write', 'ssh:connect']) denied(check({ operation }), 'unsupported_operation');
  for (const provider of ['server', 'https', 'postgres', 'https://example.invalid']) denied(check({}, { provider }), 'unsupported_operation');
});
test('rejects stale authentication and unverified connections', () => {
  denied(check({ freshMfa: false }), 'connection_not_verified');
  for (const key of ['active', 'adapterVerified', 'scopeVerified']) denied(check({}, { [key]: false }), 'connection_not_verified');
});
test('customer connections require explicit consent', () => {
  denied(check({}, { mode: 'bring-your-own' }), 'consent_required');
  assert.equal(check({}, { mode: 'bring-your-own', userConsent: true }).allowed, true);
});
test('paid modes, unknown cost and exhausted quota fail closed', () => {
  for (const mode of ['managed-paid', 'trial', 'unknown']) denied(check({}, { mode }), 'billing_disabled');
  denied(check({}, {}, { zeroCostVerified: false }), 'cost_not_verified');
  denied(check({}, { mode: 'bring-your-own', userConsent: true }, { zeroCostVerified: false }), 'cost_not_verified');
  for (const used of [2, 3]) denied(check({}, {}, { used }), 'quota_exhausted');
  denied(check({}, {}, { limit: 0, used: 0 }), 'quota_exhausted');
});
test('malformed, coercible, extra or missing values fail closed', () => {
  for (const freshMfa of [1, 'true', null]) denied(check({ freshMfa }), 'invalid_context');
  for (const limit of [-1, '2', NaN, Infinity, 1.5]) denied(check({}, {}, { limit }), 'invalid_context');
  denied(check({}, { adapterVerified: 'true' }), 'invalid_context');
  denied(check({}, {}, { zeroCostVerified: 'true' }), 'invalid_context');
  denied(check({}, { token: 'synthetic' }), 'invalid_context');
  denied(admitResourceRead(null, connection, budget), 'invalid_context');
  denied(admitResourceRead(actor, Object.create(connection), budget), 'invalid_context');
  denied(admitResourceRead(actor, connection, {}), 'invalid_context');
});
