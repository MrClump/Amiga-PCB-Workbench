'use strict';
const fs=require('fs');
const path=require('path');
const root=path.resolve(process.argv[2]||'.');
function assert(ok,message){if(!ok)throw new Error(message);}
function sourceObject(file,constant){
 const text=fs.readFileSync(path.join(root,file),'utf8');
 const match=text.match(new RegExp('const '+constant+' = (.*);\\s*$','s'));
 assert(match,'Could not read '+constant+' from '+file);
 return JSON.parse(match[1]);
}
const lineData=sourceObject('data/a1200-rev1d1/traces.js','LINE_DATA');
const svgMarkup=sourceObject('data/a1200-rev1d1/board.js','SVG_MARKUP');
const adapter=fs.readFileSync(path.join(root,'data/a1200-rev1d1/adapter.js'),'utf8');
const builder=fs.readFileSync(path.join(root,'scripts/build_a1200_rev1d1.py'),'utf8');
const signature=/hoverablePadGeometry:\{x1:1984,x2:2054,yFirst:762\.4,yLast:1522\.4,pitch:10,tolerance:0\.05\}/;
assert(signature.test(adapter),'A1200 adapter is missing the verified P1 contact geometry signature');
assert(signature.test(builder),'A1200 package builder will not preserve the P1 geometry signature');
const geometry=new Map();
for(const [lineId,line] of Object.entries(lineData)){
 for(const [field,side] of [['topCopper','TOP'],['bottomCopper','BOT']]){
  for(const id of line[field]||[]){
   assert(!geometry.has(id),'Duplicate copper geometry ID '+id);
   geometry.set(id,{lineId,side});
  }
 }
}
const contacts=[];
const pathPattern=/<path\b([^>]*)>/g;
function attr(attributes,name){
 const value=attributes.match(new RegExp('(?:^|\\s)'+name+'="([^"]*)"'));
 return value?.[1]||'';
}
let match;
while((match=pathPattern.exec(svgMarkup))){
 const id=attr(match[1],'id');
 const mapped=geometry.get(id);
 if(!mapped)continue;
 const d=attr(match[1],'d');
 const values=(d.match(/[-+]?(?:\d*\.)?\d+(?:[eE][-+]?\d+)?/g)||[]).map(Number);
 if(values.length!==4)continue;
 const [x1,y1,x2,y2]=values;
 const row=(y1-762.4)/10;
 if(Math.abs(x1-1984)<=0.05&&Math.abs(x2-2054)<=0.05&&
    Math.abs(y1-y2)<=0.05&&y1>=762.35&&y1<=1522.45&&
    Number.isFinite(row)&&Math.abs(row-Math.round(row))<=0.01){
  contacts.push({id,lineId:mapped.lineId,side:mapped.side,y:y1});
 }
}
assert(contacts.length===140,'Expected 140 P1 copper-finger paths, found '+contacts.length);
assert(new Set(contacts.map(x=>x.y.toFixed(1))).size===75,'Expected 75 distinct P1 contact positions');
assert(contacts.filter(x=>x.side==='TOP').length===67,'Expected 67 top-side P1 finger paths');
assert(contacts.filter(x=>x.side==='BOT').length===73,'Expected 73 bottom-side P1 finger paths');
assert(new Set(contacts.map(x=>x.lineId)).size===128,'Expected 128 distinct P1 net IDs');
// Issue #217: every finger must lie wholly inside the outline that masks the artwork. The fingers are 7 units wide.
const outline=adapter.match(/viewportClip:\{d:'([^']+)'/)?.[1]||'';
assert(builder.includes("viewportClip:{d:'"+outline+"'"),'A1200 package builder and adapter outlines differ');
// The tab is in two parts, above and below the key slot between pins 51/52 and 49/50.
const tab=outline.match(/ H1984 V([\d.]+) H2054 V([\d.]+) H1984 V([\d.]+) H2054 V([\d.]+) H1984 /);
assert(tab,'Could not find the trapdoor connector tab and key slot in the A1200 outline');
const [tabTop,slotTop,slotBottom,tabBottom]=tab.slice(1).map(Number);
const cut=contacts.filter(x=>!(x.y-3.5>=tabTop&&x.y+3.5<=slotTop)&&!(x.y-3.5>=slotBottom&&x.y+3.5<=tabBottom));
assert(!cut.length,'P1 fingers cut off by the outline: '+cut.map(x=>x.side+' y '+x.y.toFixed(1)+' '+x.lineId).join(', '));
console.log('A1200 P1 hover geometry passed: 140 paths, 75 positions, 128 nets (67 top / 73 bottom).');
