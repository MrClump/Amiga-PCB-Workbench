// The RGB video port's pins carry the names of the standard Amiga pinout on every board that has the port.
'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(__dirname,'..','..');
const NAMES=['_XCLK','_XCLKEN','RED','GREEN','BLUE','DI','DB','DG','DR','_CSYNC','_HSYNC','_VSYNC','GNDRTN','_ZD','_C1','GND','GND','GND','GND','GND',null,'+12V','+5V'];
// Board, connector, voltage on pin 21, and the connections that keep the source's own name, by pin.
const BOARDS=[
 ['a500-rev8a','CN9','-12V',{2:'_XCLKEN',14:'PIXLSW'}],
 ['a600-rev2a','CN9','-12V',{}],
 ['a1200-rev1d1','CN9','-12V',{}],
 ['a1200-rev2b','CN9','-12V',{}],
 ['a2000-rev6a','CN202','-5V',{2:'_XCLKEN',3:'RED',4:'GREEN',5:'BLUE',6:'DI',7:'DB',8:'DG',9:'DR',11:'_HSYNC',12:'_VSYNC',14:'PIXELSW',15:'_VC1',21:'-5V',22:'+12V_USER',23:'+5V_USER'}],
 ['a4000d-rev2','CN450','-5V',{14:'PIXELSW',21:'-M450',22:'+M451',23:'+M452'}],
 ['reamiga-4000cr','CN450','-5V',{14:'PIXELSW',21:'-M450',22:'+M451',23:'+M452'}]
];
for(const [id,ref,negative,sourceNames] of BOARDS){
 const window={};window.window=window;vm.createContext(window);
 for(const file of ['board.js','components.js','traces.js','pads.js','qa.js','adapter.js'])vm.runInContext(fs.readFileSync(path.join(root,'data',id,file),'utf8'),window);
 const board=window.PCB_BOARD;
 for(let pin=1;pin<=23;pin++){
  const name=pin===21?negative:NAMES[pin-1],label=id+' '+ref+' pin '+pin;
  const rows=board.pads.filter(p=>p.name===ref&&new RegExp('^(pin)?'+pin+'(?!\\d)').test(p.pinInfo));
  assert(rows.length,label+' has no pad');
  for(const row of rows){
   assert(new RegExp('^(pin)?'+pin+' \\('+name.replace(/[+]/g,'\\+')+'\\)$').test(row.pinInfo),label+' is named '+row.pinInfo);
   const ground=board.isGroundLine(row.traceId),expected=ground?'GROUND':sourceNames[pin]||name;
   assert.strictEqual(board.signalName(row),expected,label+' connection');
   assert.strictEqual(ground,pin===13||(pin>=16&&pin<=20),label+' ground');
   const noted=board.traceWarnings(row.traceId,board.relatedTraceIds(row.traceId)).some(w=>w.includes('RGB video port pin'));
   assert.strictEqual(noted,!ground&&!sourceNames[pin],label+' note');
  }
 }
 console.log('PASS '+id+' '+ref);
}
