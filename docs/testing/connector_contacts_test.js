#!/usr/bin/env node
// Generated edge-connector contacts (issue #217). Simulated: loads each board package in a Node vm; no browser.
// Every trapdoor or expansion connector finger must have one silver contact exactly over its copper, named by
// its pin number, on the same line, drawn above the copper and below the printing, and letting the pointer through.
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const root=path.resolve(process.argv[2]||'.');
const FILES=['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'];
// pins: how many on each side. at: where some printed pin numbers are, by the finger's centre across the connector.
const BOARDS={
 'a1200-rev1d1':{pins:75,noLine:10,vertical:false,along:[1984,2054],at:{TOP:{150:762.4,52:1252.4,50:1282.4,2:1522.4},BOT:{149:762.4,51:1252.4,49:1282.4,1:1522.4}}},
 'cd32-rev3':{pins:91,noLine:20,vertical:true,along:[131.2,201.2],at:{TOP:{182:1271.46,86:1751.46,84:1781.46,2:2191.46},BOT:{181:1271.46,85:1751.46,83:1781.46,1:2191.46}}},
 'cd32-rev4-1':{pins:91,noLine:20,vertical:true,along:[78.7,148.7],at:{TOP:{182:1271.46,86:1751.46,84:1781.46,2:2191.46},BOT:{181:1271.46,85:1751.46,83:1781.46,1:2191.46}}}
};
const attr=(tag,name)=>(tag.match(new RegExp('\\s'+name+'="([^"]*)"'))||[])[1]||'';
const near=(a,b)=>Math.abs(a-b)<.051;
for(const [id,want] of Object.entries(BOARDS)){
 const context=vm.createContext({window:{}});
 for(const file of FILES)vm.runInContext(fs.readFileSync(path.join(root,'data',id,file),'utf8'),context,{filename:id+'/'+file});
 const board=context.window.PCB_BOARD,lineOf=field=>new Map(Object.entries(board.traces).flatMap(([line,r])=>r[field].map(i=>[i,line])));
 let noLine=0;
 for(const [side,group,copper,mask] of [['TOP','layer_top','topCopper','topSolderMask'],['BOT','layer_bot','bottomCopper','bottomSolderMask']]){
  const start=board.svg.search(new RegExp('<g[^>]*\\bid="'+group+'"')),markup=board.svg.slice(start,board.svg.indexOf('</g>',start));
  const contacts=[...markup.matchAll(/<rect\b[^>]*\bid="contact_[^>]*>/g)].map(m=>({tag:m[0],index:m.index,id:attr(m[0],'id')}));
  assert.equal(contacts.length,want.pins,id+' '+side+': number of contacts');
  assert.equal(new Set(contacts.map(c=>c.id)).size,want.pins,id+' '+side+': contact IDs repeat');
  const fingers=[...markup.matchAll(/<path\b[^>]*\bclass="draw"[^>]*>/g)].map(m=>{
   const v=(attr(m[0],'d').match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);if(v.length!==4||!near(+attr(m[0],'stroke-width'),7))return null;
   const [x1,y1,x2,y2]=v,[a,b,c,d]=want.vertical?[y1,y2,x1,x2]:[x1,x2,y1,y2];
   return near(Math.min(a,b),want.along[0])&&near(Math.max(a,b),want.along[1])&&near(c,d)?{id:attr(m[0],'id'),centre:c,index:m.index}:null;}).filter(Boolean);
  assert.equal(fingers.length,want.pins,id+' '+side+': number of fingers');
  const copperLine=lineOf(copper),contactLine=lineOf(mask),firstPrinting=markup.search(/class="silk"/);
  for(const contact of contacts){
   const [x,y,w,h]=['x','y','width','height'].map(n=>+attr(contact.tag,n)),centre=want.vertical?x+w/2:y+h/2;
   assert(near(want.vertical?y:x,want.along[0])&&near(want.vertical?h:w,70)&&near(want.vertical?w:h,7),contact.id+' on '+id+' is not the size of a finger');
   const under=fingers.filter(f=>near(f.centre,centre));
   assert.equal(under.length,1,contact.id+' on '+id+' is not over one finger');
   assert.equal(contactLine.get(contact.id),copperLine.get(under[0].id),contact.id+' on '+id+' is not on its finger\'s line');
   assert(under[0].index<contact.index&&contact.index<firstPrinting,contact.id+' on '+id+' is out of order');
   assert(/\sclass="pads"/.test(contact.tag)&&/\sstyle="pointer-events:none"/.test(contact.tag),contact.id+' on '+id+' has the wrong class or takes the pointer');
   if(!contactLine.has(contact.id)){noLine++;assert(board.qa.generatedContacts.withoutLine.includes(contact.id),contact.id+' on '+id+' has no line and QA does not say so');}
   contact.centre=centre;
  }
  for(const [pin,centre] of Object.entries(want.at[side]))assert(near(contacts.find(c=>c.id==='contact_'+side+'_'+pin).centre,centre),id+' '+side+' pin '+pin+' is in the wrong place');
 }
 assert.equal(noLine,want.noLine,id+': contacts without a line');
 assert.equal(board.qa.generatedContacts.withoutLine.length,want.noLine,id+': QA list of contacts without a line');
}
console.log('Generated connector contacts passed: '+Object.entries(BOARDS).map(([id,b])=>id+' '+2*b.pins).join(', ')+'.');
