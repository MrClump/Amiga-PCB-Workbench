// The parallel, serial, external floppy, mouse/joystick and CD32 AUX port pins carry their standard names on every
// board that has the port (issue #300). The pinouts are written out again here, not read from scripts/port_pins.py.
// Each signal is also followed through its filter part to the chip or the named connection behind it, so that a wrong
// order in both copies would show.
'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(__dirname,'..','..');
const list=text=>text.trim().split(/\s+/);
const PARALLEL=list('_STROBE D0 D1 D2 D3 D4 D5 D6 D7 _ACK BUSY POUT SEL +5V NC _RESET GND GND GND GND GND GND GND GND GND');
const SERIAL=list('SHIELD TXD RXD RTS CTS DSR GND CD +12V -12V AUDO NC NC NC NC NC NC AUDI NC DTR NC RI NC NC NC');
const FLOPPY=list('_RDY _DKRD GND GND GND GND GND _MTRXD _SEL2 _DRES _CHNG +5V _SIDE _WPRO _TK0 _DKWE _DKWD _STEP DIR _SEL3 _SEL1 _INDEX +12V');
const FLOPPY_BIG_BOX=list('_RDY _DKRD GND GND GND GND GND _MTRXD _SEL3 _DRES _CHNG +5V _SIDE _WPRO _TK0 _DKWE _DKWD _STEP DIR NC _SEL2 _INDEX +12V');
const JOYSTICK=list('_FORWARD _BACK _LEFT _RIGHT POTX _FIRE +5V GND POTY');
const AUX=list('_KBDATA _TXD GND +5V KBCLOCK _RXD');
// The names on the headers, in header pin order; - is a pin that belongs to neither port.
const CN550=list('_FORWARD _FIRE _BACK +5V _LEFT GND _RIGHT POTY POTX - - - - - - SEL GND POUT GND BUSY GND _ACK GND D7 GND D6 GND D5 GND D4 GND D3 GND D2 _RESET D1 NC D0 +5V _STROBE');
const CN560=list('_FORWARD _FIRE _BACK +5V _LEFT GND _RIGHT POTY POTX - - - - - SHIELD NC TXD NC RXD NC RTS NC CTS AUDI DSR NC GND DTR CD NC +12V RI -12V NC AUDO NC NC NC NC -');
const CN304=list('_RDY _SIDE _DKRD _WPRO GND _TK0 GND _DKWE _DKWD _STEP DIR _MTRXD _SEL3 _SEL2 _DRES _INDEX _CHNG +12V +5V GND');

const small={CN7:PARALLEL,CN6:SERIAL,CN5:FLOPPY,CN1:JOYSTICK,CN2:JOYSTICK};
const big={CN350:PARALLEL,CN300:SERIAL,CN352:FLOPPY_BIG_BOX,CN975:JOYSTICK,CN976:JOYSTICK};
const BOARDS={
 'a500-rev8a':small,'a600-rev2a':small,'a1200-rev1d1':small,'a1200-rev2b':small,
 'a2000-rev6a':{CN301:PARALLEL,CN305:SERIAL,CN302:FLOPPY_BIG_BOX,CN201:JOYSTICK,CN200:JOYSTICK},
 'a2000-eatx-r31':{CN305:[...PARALLEL,...SERIAL],CN304,CN200:[...JOYSTICK,...JOYSTICK]},
 'a4000d-rev2':big,'reamiga-4000cr':big,'a4000t-rev4':{CN550,CN560},
 'cd32-rev3':{CN13:AUX,CN2:JOYSTICK},'cd32-rev4-1':{CN13:AUX,CN1:JOYSTICK,CN2:JOYSTICK}
};
// What each signal must lead to: a chip pin's function, or the source's own name for the connection.
const REACHES={
 _STROBE:/^(PSTROBE|[/_]PC)$/,_ACK:/^(_PACK|[/_]F)$/,BUSY:/^(PBUSY|PA0)$/,POUT:/^(PPOUT|PA1)$/,SEL:/^(PSEL|PA2)$/,
 TXD:/^(TXD|OUT|3Y)$/,_RDY:/^(_RDY|PA5)$/,_DKRD:/^[/_]DKRD$/,_MTRXD:/^_MTRX$|^MTRX$|^OUT$/,_CHNG:/^(_CHNG|PA2)$/,_SIDE:/^(_SIDE|PB2)$/,
 _WPRO:/^(_WPROT|PA3)$/,_TK0:/^(_TRK0|PA4)$/,_DKWE:/^_DKWEB$/,_DKWD:/^_DKWDB$/,_STEP:/^(_STEP|PB0)$/,DIR:/^(DIR|PB1)$/,_INDEX:/^(_INDEX|[/_]F)$/,
 _SEL1:/^(_SEL1|PB4)$/,_SEL2:/^(_SEL2|PB5)$/,_SEL3:/^(_SEL3|PB6)$/,POTX:/^P[01]X$|^POT_?[01]X$/,POTY:/^P[01]Y$|^POT_?[01]Y$/,_FIRE:/^(PA[67]|_FIRE?[01])$/,
 _KBDATA:/^_KB_DATA$/,_TXD:/^_TXD$/,KBCLOCK:/^_KB_CLOCK$/,_RXD:/^_RXD$/
};
for(let bit=0;bit<8;bit++)REACHES['D'+bit]=new RegExp('^(PPD_?'+bit+'|PB'+bit+')$');
// Pins whose signal cannot be told from what they reach: a source label that disagrees (DIFFER), a buffer whose output
// has no name, or, for pin 21 of CN352, jumper J352. A change here means that a name or a connection changed.
const NOT_TRACED={
 'a2000-rev6a':['CN301 10','CN302 16','CN302 17'],'a2000-eatx-r31':['CN305 27'],
 'a4000d-rev2':['CN352 13','CN352 18','CN352 19','CN352 21'],'reamiga-4000cr':['CN352 13','CN352 21']
};
const DIFFER={'a2000-rev6a':{'CN301 10':'_BUSRST','CN302 16':'DKWDB','CN302 17':'DKWEB'},'a4000t-rev4':{'CN550 1':'LEFT_0','CN560 1':'RIGHT_1'}};
const SIGNALS=new Set([...PARALLEL,...SERIAL,...FLOPPY,...JOYSTICK]);
const PORT_NOTE='The name is that of the port pin it reaches';
const split=info=>{const m=/^(?:pin)?(\d+) \((.+)\)$/.exec(info);return m?[+m[1],m[2]]:[];};
for(const [id,connectors] of Object.entries(BOARDS)){
 const window={};window.window=window;vm.createContext(window);vm.runInContext("const SVG_MARKUP='';",window);
 for(const file of ['components.js','traces.js','pads.js','qa.js','adapter.js'])vm.runInContext(fs.readFileSync(path.join(root,'data',id,file),'utf8'),window);
 const board=window.PCB_BOARD,net=p=>board.canonicalTraceId(p.traceId),nets=new Map(),parts=new Map();
 const push=(map,key,p)=>map.has(key)?map.get(key).push(p):map.set(key,[p]);
 for(const p of board.pads)if(p.name&&p.name!=='Via'){push(nets,net(p),p);push(parts,p.name,p);}
 const notes=p=>board.traceWarnings(p.traceId,board.relatedTraceIds(p.traceId)).join(' ');
 // The chip pin functions and source names on a connection, and one filter part or series resistor beyond it.
 const evidence=p=>{
  const seen=new Set([net(p)]);
  for(const q of nets.get(net(p)))if(/^(E|ER|EMI|FB|R)\d/.test(q.name))for(const far of parts.get(q.name))if(!board.isGroundLine(far.traceId))seen.add(net(far));
  const out=new Set();
  for(const n of seen)for(const q of nets.get(n)){if(!notes(q).includes(PORT_NOTE))out.add(board.signalName(q).replace(/^.*\//,''));if(/^[UQ]\d/.test(q.name))out.add((/\((.+)\)$/.exec(q.pinInfo)||[])[1]);}
  return [...out].filter(Boolean);
 };
 let named=0;const notTraced=[];
 for(const [ref,names] of Object.entries(connectors)){
  names.forEach((name,i)=>{
   const pin=i+1,label=id+' '+ref+' pin '+pin,rows=board.pads.filter(p=>p.name===ref&&parseInt(p.pinInfo.replace(/^pin/,''),10)===pin);
   assert(rows.length,label+' has no pad');
   for(const row of rows){
    const [number,shown]=split(row.pinInfo);
    if(name==='-'){assert(!SIGNALS.has(shown),label+' should not be named, but is '+shown);continue;}
    assert(number===pin&&shown===name,`${label} is shown as ${row.pinInfo}, not ${name}`);
    const signal=board.signalName(row),ground=board.isGroundLine(row.traceId),note=notes(row).includes(PORT_NOTE),differs=DIFFER[id]?.[ref+' '+pin];
    if(name==='GND')assert(ground||/^(GND|PLANE:GND|GROUND)$/.test(signal),label+' is not on ground: '+signal);
    else if(ground)assert(name==='SHIELD',label+' is on ground');
    assert(name!=='NC'||!note,label+' names a connection NC');
    assert(!note||signal===name,`${label} has the note, but its connection is ${signal}`);
    if(name!=='NC')assert(!/^(N\$|Net-|unconnected-|Unlabelled)/.test(signal),`${label} leaves its connection as ${signal}`);
    if(differs){assert(signal===differs,label+' lost the source label '+differs);assert(notes(row).includes('The source names this connection '+differs+', but '+ref+' pin '+pin+' is '+name),label+' does not say that the names differ');}
    else assert(!notes(row).includes('in the standard pinout'),label+' says that the names differ');
   }
   if(name!=='-')named++;
   if(REACHES[name]&&!evidence(rows[0]).some(e=>REACHES[name].test(e)))notTraced.push(ref+' '+pin);
  });
 }
 assert.deepStrictEqual(notTraced,NOT_TRACED[id]||[],id+': the pins that do not lead to their signal changed');
 console.log(`PASS ${id}: ${named} port pins named`);
}
