// Store all attachments as a single uncompressed ZIP; the private bucket enforces the same byte cap.
export const LIMIT=10_000_000, BUCKET="order-attachments";
const encoder=new TextEncoder();
const allowed=/\.(pdf|zip|txt|md|csv|json|xml|ya?ml|js|mjs|ts|py|html|css|sql|java|kt|c|cpp|rs|go|docx|xlsx|pptx|png|jpe?g|webp)$/i;
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=i&1?(i>>>1)^0xedb88320:i>>>1;return i>>>0;});
function crc32(bytes){let c=0xffffffff;for(const x of bytes)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function header(length){const bytes=new Uint8Array(length),v=new DataView(bytes.buffer);return {bytes,u16:(o,n)=>v.setUint16(o,n,true),u32:(o,n)=>v.setUint32(o,n,true)};}
export function plan(files){
 const list=Array.from(files);if(!list.length||list.length>30)throw Error("count");
 let total=22;
 const entries=list.map((file,i)=>{
  if(!allowed.test(file.name)||!Number.isSafeInteger(file.size)||file.size<=0)throw Error("type");
  const safe=(file.name.normalize("NFKC").replace(/[^\p{L}\p{N}._ -]/gu,"_").replace(/^\.+/,"").slice(-120)||"file");
  const name=encoder.encode(String(i+1).padStart(2,"0")+"-"+safe);
  total+=file.size+76+2*name.length;
  if(total>LIMIT)throw Error("size");
  return {file,name};
 });
 return {entries,total};
}
export async function pack(files){
 const {entries,total}=plan(files),local=[],central=[];let offset=0,centralSize=0;
 for(const {file,name} of entries){
  const data=new Uint8Array(await file.arrayBuffer());
  if(data.length!==file.size)throw Error("size");
  const crc=crc32(data),h=header(30),c=header(46);
  h.u32(0,0x04034b50);h.u16(4,20);h.u16(6,0x800);h.u16(12,33);h.u32(14,crc);h.u32(18,data.length);h.u32(22,data.length);h.u16(26,name.length);
  c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(14,33);c.u32(16,crc);c.u32(20,data.length);c.u32(24,data.length);c.u16(28,name.length);c.u32(42,offset);
  local.push(h.bytes,name,data);central.push(c.bytes,name);offset+=30+name.length+data.length;centralSize+=46+name.length;
 }
 const end=header(22);end.u32(0,0x06054b50);end.u16(8,entries.length);end.u16(10,entries.length);end.u32(12,centralSize);end.u32(16,offset);
 const blob=new Blob([...local,...central,end.bytes],{type:"application/zip"});
 if(blob.size!==total||blob.size>LIMIT)throw Error("size");
 return blob;
}
export function attachmentPath(id){if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))throw Error("id");return id.toLowerCase()+"/attachments.zip";}
export async function downloadBundle(client,id){
 const {data,error}=await client.storage.from(BUCKET).download(attachmentPath(id));if(error||!data)throw Error("download");
 const url=URL.createObjectURL(data),a=document.createElement("a");a.href=url;a.download="veyrost-attachments.zip";a.rel="noopener";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
