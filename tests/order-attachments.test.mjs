import test from "node:test";
import assert from "node:assert/strict";
import {LIMIT,plan,pack,attachmentPath} from "../assets/order-attachments.mjs";
const file=(name,size)=>({name,size,arrayBuffer:async()=>new Uint8Array(size).buffer});
test("multiple PDF and ZIP files fit the shared size cap",async()=>{
 const files=[file("report.pdf",123),file("project.zip",456)],blob=await pack(files),bytes=await blob.arrayBuffer(),v=new DataView(bytes);
 assert.equal(blob.size,plan(files).total);assert.equal(v.getUint32(0,true),0x04034b50);
 assert.equal(v.getUint32(blob.size-22,true),0x06054b50);assert.equal(v.getUint16(blob.size-12,true),2);
});
test("aggregate and archive overhead cannot exceed the shared 10 MB cap",()=>{
 assert.throws(()=>plan([file("a.pdf",6_000_000),file("b.zip",5_000_000)]),/size/);
 assert.throws(()=>plan([file("a.pdf",LIMIT)]),/size/);
 assert.throws(()=>plan([file("a.exe",1)]),/type/);
 assert.throws(()=>plan(Array.from({length:31},()=>file("a.pdf",1))),/count/);
});
test("archive names cannot traverse paths and storage key is fixed",()=>{
 const name=new TextDecoder().decode(plan([file("../a.pdf",1)]).entries[0].name);
 assert.ok(!name.includes("/"));assert.throws(()=>attachmentPath("../abc"));
 assert.equal(attachmentPath("12345678-1234-1234-1234-123456789abc"),"12345678-1234-1234-1234-123456789abc/attachments.zip");
});
