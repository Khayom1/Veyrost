import {chromium} from "playwright";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const css=readFileSync(new URL("../assets/veyrost-portal-ui.css",import.meta.url),"utf8");
const browser=await chromium.launch({headless:true});
let checks=0;
try{
 for(const width of [320,390,768,1440]){
  for(const theme of ["dark","light"]){
   for(const family of ["corporate","request","services","orders","workspace","document","profile","article"]){
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
    try{
     await page.setContent('<!doctype html><html lang="tg" data-platform-theme="'+theme+'"><body data-vr-ui="'+family+'"><main><section class="card"><h1>Системаи ягонаи дизайн</h1><button class="button primary">Идома додан</button><label for="field">Маълумоти зарурӣ</label><input id="field" aria-invalid="true"><p data-vds-feedback="error">Хато: маълумотро санҷед.</p><a href="#field">Маълумоти бештар</a></section></main></body></html>');
     await page.addStyleTag({content:css});
     const data=await page.evaluate(()=>{const b=document.body, s=getComputedStyle(b), button=document.querySelector("button");button.focus();const bs=getComputedStyle(button);return {palette:s.getPropertyValue("--vds-text").trim(),target:button.getBoundingClientRect().height,outline:bs.outlineStyle,outlineWidth:parseFloat(bs.outlineWidth),scroll:document.documentElement.scrollWidth,width:innerWidth,feedback:getComputedStyle(document.querySelector("[data-vds-feedback]")).color};});
     const isLight=theme==="light"||family==="article";
     assert.equal(data.palette,isLight?"#17283b":"#eef5ff",family);
     assert.ok(data.target>=44,family);assert.equal(data.outline,"solid",family);assert.ok(data.outlineWidth>=3,family);assert.ok(data.scroll<=data.width+1,family);assert.ok(data.feedback,family);checks+=6;
     if(width===320&&theme==="light"){
      await page.emulateMedia({forcedColors:"active"});assert.equal(await page.locator("button").evaluate(e=>getComputedStyle(e).outlineStyle),"solid");checks++;
     }
    }finally{await page.close();}
   }
  }
 }
 console.log("Design system synthetic browser assertions PASS:",checks);
}finally{await browser.close();}
