import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const migration=readFileSync(new URL("../supabase/migrations/20261206160000_vrc_internal_request_credits.sql",import.meta.url),"utf8");
test("VRC ledger is private, atomic, and nontransferable",()=>{
 assert.match(migration,/enable row level security/g);
 assert.match(migration,/revoke all on all tables in schema veyrost_vrc from public, anon, authenticated/);
 assert.match(migration,/primary key\(user_id,event_key\)/);
 assert.match(migration,/for update/);
 assert.match(migration,/p_user is distinct from auth.uid\(\)/);
 assert.match(migration,/create trigger vrc_charge_order after insert on public.orders/);
 assert.match(migration,/vrc_insufficient_balance/);
 assert.match(migration,/w.period<m/);
 assert.match(migration,/create trigger vrc_refund_rejected_order after update of status/);
 assert.match(migration,/grant execute on function public.vrc_wallet\(\) to authenticated/);
});
test("wallet UI renders server balance on account and orders, with no browser-side minting",()=>{
 for(const file of ["account.html","orders.html"]){
  const html=readFileSync(new URL("../"+file,import.meta.url),"utf8");
  assert.match(html,/id="vrc-wallet"/);assert.match(html,/rpc\("vrc_wallet"\)/);
  assert.match(html,/vrcEpoch/);assert.match(html,/textContent=d\?d.balance/);
  assert.match(html,/20 VRC/);
 }
});
