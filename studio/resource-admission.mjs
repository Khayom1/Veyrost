// Server-only policy candidate. Inputs MUST come from verified server state.
// This module performs no network calls, provisioning, billing or quota writes.
const providers = Object.freeze(['supabase', 'neon', 'cloudflare', 'github', 'gitlab', 'vercel', 'netlify', 'render', 'railway']);
const environments = ['development', 'staging', 'production'];
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype && Reflect.ownKeys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const deny = code => Object.freeze({ allowed: false, code });
export const METADATA_PROVIDERS = providers;

// An allow result is a policy decision ONLY. The caller must atomically reserve
// the quota before dispatch, bind the connection to a fixed adapter, and recheck
// revocation. Never dispatch based on browser-supplied connection or budget data.
export function admitResourceRead(actor, connection, budget) {
  if (!exact(actor, ['ownerId', 'projectId', 'environment', 'operation', 'freshMfa']) ||
      !exact(connection, ['ownerId', 'projectId', 'environment', 'provider', 'mode', 'active', 'adapterVerified', 'scopeVerified', 'userConsent']) ||
      !exact(budget, ['limit', 'used', 'zeroCostVerified'])) return deny('invalid_context');
  if (![actor.ownerId, actor.projectId, connection.ownerId, connection.projectId].every(uuid) ||
      !environments.includes(actor.environment) || !environments.includes(connection.environment) ||
      typeof actor.operation !== 'string' || typeof actor.freshMfa !== 'boolean' ||
      !['active', 'adapterVerified', 'scopeVerified', 'userConsent'].every(k => typeof connection[k] === 'boolean') ||
      typeof budget.zeroCostVerified !== 'boolean' || !count(budget.limit) || !count(budget.used)) return deny('invalid_context');
  if (actor.ownerId !== connection.ownerId || actor.projectId !== connection.projectId || actor.environment !== connection.environment) return deny('scope_mismatch');
  if (actor.operation !== 'metadata:read' || !providers.includes(connection.provider)) return deny('unsupported_operation');
  if (actor.freshMfa !== true || !connection.active || !connection.adapterVerified || !connection.scopeVerified) return deny('connection_not_verified');
  if (!['managed-free', 'bring-your-own'].includes(connection.mode)) return deny('billing_disabled');
  if (connection.mode === 'bring-your-own' && !connection.userConsent) return deny('consent_required');
  if (!budget.zeroCostVerified) return deny('cost_not_verified');
  if (budget.used >= budget.limit) return deny('quota_exhausted');
  return Object.freeze({ allowed: true, code: 'reserve_required', units: 1 });
}
