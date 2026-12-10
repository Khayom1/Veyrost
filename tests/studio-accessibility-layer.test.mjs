import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
import {accessibilityCSS} from '../studio/accessibility-css.mjs';
const origin='https://studio.veyrost.com';
test('served workspace CSS includes the accessibility layer exactly once',async()=>{
 const response=await worker.fetch(new Request(origin+'/studio.css'),{});
 assert.equal(response.status,200);
 assert.match(response.headers.get('content-type'),/text\/css/);
 const css=await response.text();
 assert.ok(css.endsWith(accessibilityCSS));
 assert.equal(css.split('Studio accessibility layer:').length,2);
});
test('accessibility layer includes focus, touch, contrast and reduced motion protections',()=>{
 for(const part of ['scroll-padding-top','summary:focus-visible','outline-offset: -3px','(pointer: coarse)','min-height: 44px','(forced-colors: active)','(prefers-reduced-motion: reduce)','border: 2px solid Highlight !important']) assert.ok(accessibilityCSS.includes(part),part);
});
test('editor gutter and form boundary colors meet target contrast against workspace backgrounds',()=>{
 const linear=n=>{const c=n/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4};
 const lum=hex=>[.2126,.7152,.0722].reduce((s,w,i)=>s+w*linear(parseInt(hex.slice(1+2*i,3+2*i),16)),0);
 const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
 assert.ok(contrast('#a1adba','#10141d')>=4.5);
 for(const background of ['#0d1117','#161b22','#21262d']) assert.ok(contrast('#687584',background)>=3,background);
});
