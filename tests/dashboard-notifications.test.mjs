import test from "node:test";
import assert from "node:assert/strict";
import {eventKeys,readKeys,mergeRead,orderHref,normalizeLocale} from "../assets/dashboard-notifications.mjs";
const row={order_id:"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",created_at:"2026-12-08T00:00:00Z",event_type:"status_changed",status_to:"reviewing"};
test("duplicate events have distinct stable keys",()=>{const rows=eventKeys([row,row]);assert.notEqual(rows[0].key,rows[1].key);assert.equal(eventKeys([row])[0].key,rows[0].key)});
test("read state survives refresh and rejects malformed storage",()=>{const rows=eventKeys([row,row]);const raw=mergeRead("[]",rows);assert.equal(readKeys(raw).size,2);assert.equal(mergeRead(raw,rows),raw);assert.equal(readKeys("{}").size,0);assert.equal(readKeys("bad").size,0)});
test("only canonical internal order links and supported locales",()=>{assert.equal(orderHref(row.order_id),"/orders#order-"+row.order_id);assert.equal(orderHref("javascript:alert(1)"),"/orders#my-orders");assert.equal(normalizeLocale("tj"),"tg");assert.equal(normalizeLocale("ru"),"ru");assert.equal(normalizeLocale("bad"),"en")});
