import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const css=readFileSync(new URL("../assets/veyrost-portal-ui.css",import.meta.url),"utf8");
const candidate=css.split("/* VEYROST design system foundations")[1];
const groups=[...candidate.matchAll(/--vds-([a-z-]+):(#(?:[0-9a-f]{6}));/g)];
const themes=[Object.fromEntries(groups.slice(0,16).map(m=>[m[1],m[2]])),Object.fromEntries(groups.slice(16).map(m=>[m[1],m[2]]))];
function lum(hex){const rgb=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];}
function ratio(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
const pairs=[["text","surface",4.5],["text","surface-alt",4.5],["text","canvas",4.5],["muted","surface",4.5],["muted","surface-alt",4.5],["muted","canvas",4.5],["accent","surface",4.5],["accent","surface-alt",4.5],["accent","canvas",4.5],["focus","surface",3],["focus","surface-alt",3],["focus","canvas",3],["border","surface",3],["border","surface-alt",3],["border","canvas",3],["on-primary","primary",4.5],["error","error-surface",4.5],["success","success-surface",4.5],["warning","warning-surface",4.5]];
for(const [i,theme] of themes.entries()){
 test("semantic palette has all 16 roles "+i,()=>assert.equal(Object.keys(theme).length,16));
 for(const [fg,bg,min] of pairs)test("theme "+i+" "+fg+" on "+bg,()=>assert.ok(ratio(theme[fg],theme[bg])>=min,fg+" / "+bg+": "+ratio(theme[fg],theme[bg])));
}
test("foundation preserves scope and does not add remote dependencies",()=>{assert.ok(candidate);assert.doesNotMatch(candidate,/@import|url\(/);assert.match(candidate,/body\[data-vr-ui\]/);});
test("target, forced colors, reduced motion and textual status contracts",()=>{assert.match(candidate,/--vds-target:44px/);assert.match(candidate,/forced-colors:active/);assert.match(candidate,/prefers-reduced-motion:reduce/);assert.match(candidate,/aria-invalid=true/);});
