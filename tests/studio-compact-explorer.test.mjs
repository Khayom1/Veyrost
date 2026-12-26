import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import worker from '../studio/ide-worker.mjs';

const origin='https://studio.veyrost.com';
const client=await(await worker.fetch(new Request(origin+'/studio.js'),{})).text();
const snippet=client.slice(client.indexOf('const fileExplorerViewport='),client.indexOf('$("toggle-search").onclick='));
assert.match(snippet,/renderExplorerLayout\(\);\s*$/);

function workspace(compact){
 const doc={activeElement:null},nodes=new Map(),selected={focus(){doc.activeElement=this},getClientRects(){return [1]}};
 function $(id){
  if(!nodes.has(id))nodes.set(id,{
   id,hidden:false,attrs:{},handlers:{},classList:{toggle(name,v){this[name]=v}},
   focus(){doc.activeElement=this},scrollIntoView(){this.scrolled=true},setAttribute(k,v){this.attrs[k]=v},
   addEventListener(k,fn){this.handlers[k]=fn},contains(node){return this.id==='explorer'&&[selected,$('new-file')].includes(node)},querySelector(){return selected}
  });
  return nodes.get(id);
 }
 const media={matches:compact,addEventListener(k,fn){assert.equal(k,'change');this.changed=fn}};
 const closeAfterSelect=runInNewContext(snippet+';closeCompactExplorerAfterSelection',{$,document:doc,window:{matchMedia(q){assert.equal(q,'(max-width: 760px)');return media}}});
 return {$,doc,media,selected,closeAfterSelect};
}
function expectOpen($,value){
 assert.equal($('toggle-explorer').attrs['aria-expanded'],String(value));
 assert.equal($('explorer').hidden,!value);
 assert.equal($('ide').classList['explorer-closed'],!value);
}

test('compact file selection yields the editor; wide and compact remember separate choices through rotation',()=>{
 const {$,doc,media,selected,closeAfterSelect}=workspace(true);
 expectOpen($,false);$('toggle-explorer').onclick();expectOpen($,true);assert.equal(doc.activeElement,selected);
 closeAfterSelect();expectOpen($,false);assert.equal(doc.activeElement,$('source'));assert.equal($('source').scrolled,true);
 media.matches=false;media.changed();expectOpen($,true);assert.equal(doc.activeElement,$('source'));
 closeAfterSelect();expectOpen($,true);
 $('toggle-explorer').onclick();expectOpen($,false);
 media.matches=true;media.changed();$('toggle-explorer').onclick();expectOpen($,true);
 media.matches=false;media.changed();expectOpen($,false);assert.equal(doc.activeElement,$('toggle-explorer'));
 media.matches=true;media.changed();expectOpen($,true);
});

test('Escape in compact Files returns to its launcher, but not while composing or on desktop',()=>{
 const {$,doc,media,selected}=workspace(false);
 const received=[];const esc={key:'Escape',stopPropagation(){received.push('stop')},preventDefault(){received.push('prevent')}};
 selected.focus();$('explorer').handlers.keydown(esc);expectOpen($,true);assert.equal(doc.activeElement,selected);
 media.matches=true;media.changed();expectOpen($,false);assert.equal(doc.activeElement,$('toggle-explorer'));
 $('toggle-explorer').onclick();$('explorer').handlers.keydown({...esc,isComposing:true});expectOpen($,true);
 $('explorer').handlers.keydown(esc);expectOpen($,false);assert.equal(doc.activeElement,$('toggle-explorer'));assert.deepEqual(received,['prevent','stop']);
});
