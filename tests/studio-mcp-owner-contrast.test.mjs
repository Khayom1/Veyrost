import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const css=await readFile(new URL('../studio/mcp-owner-ui.css',import.meta.url),'utf8');
const luminance=hex=>{const v=hex.match(/[0-9a-f]{2}/gi).map(h=>parseInt(h,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]};
const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
for(const [name,a,b,min] of [["light text","#172033","#ffffff",4.5],["light secondary","#475569","#f4f6f9",4.5],["light primary","#ffffff","#1248a0",4.5],["light boundary","#64748b","#ffffff",3],["light focus","#854d0e","#ffffff",3],["dark text","#f1f5f9","#101827",4.5],["dark secondary","#cbd5e1","#1b2638",4.5],["dark primary","#10213e","#a7c7ff",4.5],["dark boundary","#94a3b8","#1b2638",3],["dark focus","#facc15","#101827",3]])test('Owner UI contrast: '+name,()=>{assert.ok(css.includes(a)&&css.includes(b));assert.ok(ratio(a,b)>=min)});
