import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pageFiles} from "../hosting/portal-routes.mjs";
function jpegSize(bytes){
 assert.equal(bytes.readUInt16BE(0),0xffd8);
 let i=2;
 while(i+8<bytes.length){
  assert.equal(bytes[i++],255);
  while(bytes[i]===255)i++;
  const marker=bytes[i++];
  if(marker===217||marker===218)break;
  if(marker===1||(marker>=208&&marker<=215))continue;
  const n=bytes.readUInt16BE(i);assert.ok(n>=2&&i+n<=bytes.length);
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))return {height:bytes.readUInt16BE(i+3),width:bytes.readUInt16BE(i+5)};
  i+=n;
 }
 throw Error("JPEG dimensions not found");
}
test("all twelve localized article banners reserve their actual JPEG dimensions",()=>{
 const articles=pageFiles.filter(p=>p.startsWith("posts/"));assert.equal(articles.length,12);
 const images=new Set();
 for(const page of articles){
  const html=readFileSync(page,"utf8");
  const tag=html.match(/<img\b[^>]*class="banner"[^>]*>/)?.[0];assert.ok(tag,page);
  const src=tag.match(/src="\.\.\/(posts\/banner-[^"]+\.jpg)"/)?.[1];assert.ok(src,page);images.add(src);
  const dimensions=jpegSize(readFileSync(src));
  assert.deepEqual(dimensions,{width:1024,height:576},src);
  assert.ok(tag.includes('width="'+dimensions.width+'"'),page);assert.ok(tag.includes('height="'+dimensions.height+'"'),page);
 }
 assert.equal(images.size,4);
 assert.match(readFileSync("assets/article-language.css","utf8"),/img\.banner\{height:auto;aspect-ratio:auto 1024 \/ 576\}/);
});