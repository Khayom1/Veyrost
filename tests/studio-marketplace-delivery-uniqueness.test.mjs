import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const schema=readFileSync(new URL('../studio/marketplace-schema.sql',import.meta.url),'utf8');
const migration=readFileSync(new URL('../studio/marketplace-delivery-uniqueness-review.sql',import.meta.url),'utf8');
const id='abcdef01-2345-6789-abcd-ef0123456789';
const other='abcdef02-2345-6789-abcd-ef0123456789';
const audit=`SELECT COUNT(*) AS collision_groups, COALESCE(SUM(n-1),0) AS extra_rows FROM (SELECT COUNT(*) AS n FROM studio_marketplace_events GROUP BY delivery_id COLLATE NOCASE HAVING COUNT(*)>1)`;
function fixture(t){const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec(schema);return db}
function insert(db,delivery,action='purchased'){return db.prepare('INSERT OR IGNORE INTO studio_marketplace_events (delivery_id, action, account_id, plan_id, received_at) VALUES (?, ?, ?, ?, ?)').run(delivery,action,'1','2','2026-12-10T00:00:00.000Z')}
function rows(db){return db.prepare('SELECT delivery_id,action,account_id,plan_id,received_at FROM studio_marketplace_events ORDER BY delivery_id').all().map(r=>({...r}))}
function collisions(db){return {...db.prepare(audit).get()}}
test('baseline primary key permits historical case variants',t=>{const db=fixture(t);insert(db,id.toUpperCase());insert(db,id);assert.equal(rows(db).length,2);assert.deepEqual(collisions(db),{collision_groups:1,extra_rows:1})});
test('review index preserves historical uppercase row and ignores equivalent new deliveries',t=>{const db=fixture(t);insert(db,id.toUpperCase());const before=rows(db);db.exec(migration);assert.equal(insert(db,id,'cancelled').changes,0);assert.deepEqual(rows(db),before);assert.deepEqual(collisions(db),{collision_groups:0,extra_rows:0})});
test('review index deduplicates fresh delivery variants but accepts distinct IDs',t=>{const db=fixture(t);db.exec(migration);assert.equal(insert(db,id).changes,1);assert.equal(insert(db,id.toUpperCase()).changes,0);assert.equal(insert(db,other).changes,1);assert.equal(rows(db).length,2)});
test('collision blocks index creation without deleting or rewriting historical rows',t=>{const db=fixture(t);insert(db,id.toUpperCase());insert(db,id,'cancelled');const before=rows(db);assert.throws(()=>db.exec(migration),/UNIQUE constraint failed/);assert.deepEqual(rows(db),before);assert.deepEqual(collisions(db),{collision_groups:1,extra_rows:1});assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name='studio_marketplace_delivery_nocase'").get().n,0)});
test('review index is repeatable on a clean fixture and uses indexed lookup',t=>{const db=fixture(t);db.exec(migration);db.exec(migration);insert(db,id);const plan=db.prepare('EXPLAIN QUERY PLAN SELECT delivery_id FROM studio_marketplace_events WHERE delivery_id=? COLLATE NOCASE').all(id);assert.ok(plan.some(row=>row.detail.includes('studio_marketplace_delivery_nocase')));assert.equal(rows(db).length,1)});
