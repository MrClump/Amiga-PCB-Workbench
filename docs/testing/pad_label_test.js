'use strict';
// Issue #59: pad tooltip label rules (js/pad-label.js), checked on fixed
// examples and on every component pad of every registered board.
// - Fixed examples: an IC pin shows its function; capacitors, resistors and
//   diodes show their value; diodes and electrolytic/tantalum capacitors keep
//   their polarity; placeholders fall back to the function; filters and ferrite
//   beads keep the function; a function that only repeats the pin number is dropped.
// - Every board: each label starts with the designation and pin number, every
//   capacitor/resistor/diode with a real value shows that value, and every
//   polarised part whose pin records a polarity shows it.
// Simulated: runs the classic scripts in Node's vm, no browser or DOM.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const root=path.resolve(process.argv[2]||'.');

function loadLabel(){
 const context={window:{}};vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(root,'js/pad-label.js'),'utf8'),context,{filename:'js/pad-label.js'});
 return context.window.PCBPadLabel;
}
const L=loadLabel();
assert(L&&typeof L.text==='function'&&typeof L.parts==='function','js/pad-label.js does not define window.PCBPadLabel');

// Fixed examples, taken from the board source records named in each comment.
const cases=[
 [{name:'U2',value:'IC 8375',pinInfo:'38 (CCKQ)'},'U2 · Pin 38 · CCKQ'],                // A600 Agnus (8375)
 [{name:'E692C',value:'Capacitor 47pF',pinInfo:'2 (POS)'},'E692C · Pin 2 · 47pF'],      // A600, ceramic: no polarity
 [{name:'R111',value:'Resistor 470Ω',pinInfo:'2 (POS)'},'R111 · Pin 2 · 470Ω'],         // A600
 [{name:'D573',value:'Diode 1N4001',pinInfo:'1 (POS)'},'D573 · Pin 1 (POS) · 1N4001'],  // A600
 [{name:'D573',value:'Diode 1N4001',pinInfo:'2 (NEG)'},'D573 · Pin 2 (NEG) · 1N4001'],
 [{name:'C237',value:'Electrolytic 470µF',pinInfo:'1 (+)'},'C237 · Pin 1 (+) · 470µF'],  // A600
 [{name:'C407',value:'Tantalum 10µF',pinInfo:'2 (-)'},'C407 · Pin 2 (-) · 10µF'],       // CD32 Rev 3
 [{name:'D891',value:'ZENER 6.2V',pinInfo:'3 (NEG)'},'D891 · Pin 3 (NEG) · 6.2V'],      // CD32 Rev 3
 [{name:'RP104',value:'Resistor Pack 470X7',pinInfo:'2 (O1)'},'RP104 · Pin 2 · 470X7'], // A500
 [{name:'R593',value:'JUMP-RES 470',pinInfo:'2 (B)'},'R593 · Pin 2 · 470'],             // A1200
 [{name:'C201',value:'Varicap 47pF*',pinInfo:'1 (IN)'},'C201 · Pin 1 · 47pF*'],         // A600
 [{name:'C722',value:'capacitor 1000pF',pinInfo:'pin2 (2)'},'C722 · Pin pin2 · 1000pF'],// A2000 Remake, lower case
 [{name:'D800',value:'diode 1N4148',pinInfo:'pin2 (2)'},'D800 · Pin pin2 · 1N4148'],    // A2000 Remake: no polarity recorded
 [{name:'C864A',value:'Electrolytic *',pinInfo:'2 (-)'},'C864A · Pin 2 · -'],           // CD32: placeholder value, falls back to function
 [{name:'R598',value:'JUMP-RES *',pinInfo:'2 (B)'},'R598 · Pin 2 · B'],                 // CD32: placeholder value
 [{name:'E101',value:'EMI .01UF',pinInfo:'2 (OUT)'},'E101 · Pin 2 · OUT'],              // A500 filter: not a passive here
 [{name:'FB303',value:'ferrite bead 5 mH',pinInfo:'pin1 (1)'},'FB303 · Pin pin1'],      // A2000: function repeats the number
 [{name:'CN11',value:'CONNECTOR',pinInfo:'34 (34)'},'CN11 · Pin 34'],                   // repeated number dropped
 [{name:'V15',value:'PIN',pinInfo:'1 (PIN)'},'V15 · Pin 1'],                            // "PIN" adds nothing
 [{name:'P1A',value:'CONN',pinInfo:'15'},'P1A · Pin 15'],                               // no function recorded
 [{name:'X',value:'',pinInfo:''},'X · Pin —'],
];
for(const [row,expected] of cases)assert.strictEqual(L.text(row),expected,`label for ${row.name} ${row.value} "${row.pinInfo}"`);

// Every registered board.
const registryContext={window:{}};vm.createContext(registryContext);
vm.runInContext(fs.readFileSync(path.join(root,'js/board-registry.js'),'utf8'),registryContext);
const boards=Array.from(registryContext.window.PCB_BOARD_REGISTRY||[]);
assert(boards.length>=6,'could not read the registered boards from js/board-registry.js');
// The same standard package files, in the same order, as js/board-loader.js.
const PACKAGE_FILES=['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'];
const summary=[];
for(const board of boards){
 const ctx={window:{},console,document:{}};ctx.window.window=ctx.window;vm.createContext(ctx);
 for(const f of PACKAGE_FILES){const rel=`data/${board.id}/${f}`;vm.runInContext(fs.readFileSync(path.join(root,rel),'utf8'),ctx,{filename:rel});}
 const B=ctx.window.PCB_BOARD;assert(B&&Array.isArray(B.pads),board.id+': board package did not load');
 let pads=0,valued=0,polarity=0,functions=0;
 for(const row of B.pads){
  if(row.name==='Via')continue;pads++;
  const pin=L.pinParts(row.pinInfo),p=L.parts(row),passive=L.passiveValue(row.value);
  assert(p.prefix.startsWith(`${row.name} · Pin ${pin.number||'—'}`),`${board.id} ${row.id}: label does not start with designation and pin`);
  if(passive&&passive.value){
   valued++;
   assert.strictEqual(p.detail,passive.value,`${board.id} ${row.id}: passive does not show its value`);
   if(passive.polarised&&/^(POS|NEG|\+|-)$/i.test(pin.function)){polarity++;assert(p.prefix.endsWith(`(${pin.function})`),`${board.id} ${row.id}: polarity missing`);}
   else assert(!/\(/.test(p.prefix.slice(row.name.length)),`${board.id} ${row.id}: polarity shown on a non-polarised part`);
  }else if(p.detail)functions++;
 }
 summary.push(`${board.id}: ${pads} pads, ${valued} with values (${polarity} with polarity), ${functions} with functions`);
}
console.log('Pad label checks (issue #59): PASS');
for(const line of summary)console.log('  '+line);
