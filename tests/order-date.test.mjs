import test from "node:test";
import assert from "node:assert/strict";
import {getDushanbeDate,syncOrderDeadline} from "../assets/order-date.mjs";
test("Dushanbe date rolls over at local midnight including year boundary",()=>{
 for(const [iso,want] of [["2026-12-04T18:59:59Z","2026-12-04"],["2026-12-04T19:00:00Z","2026-12-05"],["2026-12-31T19:00:00Z","2027-01-01"]])assert.equal(getDushanbeDate(new Date(iso)),want);
});
test("refreshing a stale minimum preserves the customer's entered deadline",()=>{
 const input={min:"2026-12-04",value:"2026-12-08"};
 assert.equal(syncOrderDeadline(input,new Date("2026-12-04T19:00:00Z")),"2026-12-05");
 assert.deepEqual(input,{min:"2026-12-05",value:"2026-12-08"});
});
