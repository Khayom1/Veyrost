import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function catalogGatePasses(report) {
  return report !== null && typeof report === 'object' && !Array.isArray(report) &&
    report.version === 1 && report.ok === true && Array.isArray(report.blocked) &&
    report.blocked.length === 0 && Number.isSafeInteger(report.checked_relations) &&
    report.checked_relations > 0 && report.unguarded_relations === 0;
}

export function parseCatalogGate(output) {
  if (typeof output !== 'string' || output.length > 65536) return false;
  try { return catalogGatePasses(JSON.parse(output)); } catch { return false; }
}

export function runCatalogGate({ run = spawnSync, env = process.env } = {}) {
  // Connection configuration is supplied privately through libpq's environment.
  // Never include a DSN, password or database output in command arguments or logs.
  try {
    const result = run('psql', [
      '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-f',
      fileURLToPath(new URL('../supabase/ACCOUNT-SSO-PREFLIGHT.sql', import.meta.url)),
    ], {
      encoding: 'utf8', timeout: 20000, maxBuffer: 65536,
      env: { ...env, PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=10000 -c lock_timeout=1000' },
    });
    return result?.status === 0 && !result.error && result.signal == null && parseCatalogGate(result.stdout);
  } catch {
    // Node may include private environment values in synchronous validation
    // errors. Treat all launch/adapter exceptions as a redacted blocked gate.
    return false;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ok = runCatalogGate();
  console.log(ok ? 'SSO database catalog gate PASS; independent runtime release gates still required.' : 'SSO database catalog gate BLOCKED; do not register OAuth clients.');
  process.exitCode = ok ? 0 : 1;
}
