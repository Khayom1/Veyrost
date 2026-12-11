const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function orderAnchor(id){return typeof id==="string"&&uuid.test(id)?"order-"+id:null;}
export function orderHref(id){const anchor=orderAnchor(id);return "/orders#"+(anchor||"my-orders");}
export function requestedOrderAnchor(hash,orders){
 if(typeof hash!=="string"||!hash.startsWith("#order-")||!Array.isArray(orders))return null;
 const target=hash.slice(1);
 return orders.some(order=>orderAnchor(order?.id)===target)?target:null;
}
