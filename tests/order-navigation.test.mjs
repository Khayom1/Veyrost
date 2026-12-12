import test from "node:test";
import assert from "node:assert/strict";
import {orderAnchor,orderHref,requestedOrderAnchor} from "../assets/order-navigation.mjs";
const id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",other="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
test("order links use only canonical same-origin anchors",()=>{
 assert.equal(orderHref(id),"/orders#order-"+id);
 for(const invalid of [null,"not-an-id","https://other.invalid","a/b",""])assert.equal(orderHref(invalid),"/orders#my-orders");
});
test("order navigation resolves only orders present in the verified customer's snapshot",()=>{
 assert.equal(requestedOrderAnchor("#order-"+id,[{id}]),orderAnchor(id));
 assert.equal(requestedOrderAnchor("#order-"+other,[{id}]),null);
 assert.equal(requestedOrderAnchor("#my-orders",[{id}]),null);
 assert.equal(requestedOrderAnchor("#order-"+id,[]),null);
});
