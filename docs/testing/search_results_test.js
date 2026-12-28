'use strict';
// Issue #302: how search results are arranged (js/search-results.js), checked in Node: one row per pin
// with a side for each copper layer, never two different pads in one row, headings by part type with
// vias together and closed, and the types worked out from each part's description and designator.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=process.argv[2]||'.',context={window:{}};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root,'js/search-results.js'),'utf8'),context,{filename:'js/search-results.js'});
const S=context.window.PCBSearch;
// Values made inside the other context are compared as plain data.
const plain=value=>JSON.parse(JSON.stringify(value));

const pad=(id,name,pinInfo,layer,x,net='N1',value='')=>({id,name,pinInfo,layer,x,traceId:net,value,signal:net,signalLabel:''});
const build=records=>S.buildRows(records,{sides:['TOP','IN1','IN2','BOT'],netOf:r=>r.traceId,placeOf:r=>r.x===null?null:{x:r.x,y:0}});
const shape=rows=>plain(rows.map(row=>row.sides.map(s=>s.record.id).join('+'))).sort();

// The layers of one pin make one row, its sides in the order given, whatever order the records are in.
let rows=build([pad('b','CN9','10 (_CSYNC)','BOT',5),pad('t','CN9','10 (_CSYNC)','TOP',5),pad('i2','CN9','10','IN2',5),pad('i1','CN9','10','IN1',5)]);
assert.deepEqual(shape(rows),['t+i1+i2+b']);
assert.equal(rows[0].pin,'10');assert.equal(rows[0].record.id,'t');
// Another pin, net or place is another row, and so is a pad with no known place.
assert.deepEqual(shape(build([pad('a','U1','1','TOP',5),pad('b','U1','2','BOT',5)])),['a','b']);
assert.deepEqual(shape(build([pad('a','U1','1','TOP',5),pad('b','U1','1','BOT',5,'N2')])),['a','b']);
assert.deepEqual(shape(build([pad('a','D1','','TOP',5),pad('b','D1','','BOT',40)])),['a','b']);
assert.deepEqual(shape(build([pad('a','U1','1','TOP',null),pad('b','U1','1','BOT',null)])),['a','b']);
// Two pads of one layer at one place stay apart.
assert.deepEqual(shape(build([pad('a','J1','','TOP',5),pad('b','J1','','TOP',5),pad('c','J1','','BOT',5)])),['a+c','b']);
// A via's two records have numbers of their own: they are matched by place.
assert.deepEqual(shape(build([pad('a','Via','','TOP',5,'N1','#1'),pad('b','Via','','BOT',5,'N1','#1'),pad('c','Via','','TOP',9,'N1','#3')])),['a+b','c']);

// Types: the description first, then the designator's letters.
const type=(name,value)=>S.partType({name,value});
for(const [name,value,wanted] of [
 ['U2','IC 8375','ICs'],['U50','74HCT373','ICs'],['XU1','16R4','ICs'],['P1','PAL P16L8-10','ICs'],
 ['CN9','DB23S','Connectors'],['P2','CONN','Connectors'],['S1','SOCKET X32SIMM','Connectors'],['HY1','connector VIDIOT_CONNECTOR','Connectors'],
 ['E253C','Capacitor 100pF','Capacitors'],['C1','Electrolytic 470µF','Capacitors'],['EMI3','100pF','Capacitors'],['VC1','22-47pF','Capacitors'],['C2','capacitor 1000pF','Capacitors'],
 ['E253R','Resistor 47Ω','Resistors'],['FB1','Resistor 150Ω','Resistors'],['RP2','RPK 1K','Resistors'],
 ['D1','Diode 1N914','Diodes'],['D2','PIN','Diodes'],['Q1','3904','Transistors'],['X9','NPN 2N3904','Transistors'],
 ['FB2','FB','Other parts'],['E12','FB 100','Other parts'],['Y1','Crystal 3MHz','Other parts'],['MT1','Mounting hole','Other parts'],['J7','CLK','Other parts']
])assert.equal(type(name,value),wanted,`${name} ${value}`);

// Groups: a heading for each type there is, however few, then every via together, closed.
rows=build([pad('r','R1','1','TOP',1,'N1','Resistor 1kΩ'),pad('v2','Via','','TOP',2,'B','#2'),pad('v1','Via','','TOP',3,'A','#9'),pad('u','U1','1','TOP',4,'N1','IC X')]);
let groups=S.groupRows(rows,r=>r.traceId);
assert.deepEqual(plain(groups.map(g=>[g.title,g.startsOpen,g.rows.map(r=>r.record.id)])),[['ICs',true,['u']],['Resistors',true,['r']],['Vias',false,['v1','v2']]]);
assert.deepEqual(plain(S.groupRows(build([pad('v','Via','','TOP',1)]),r=>r.traceId).map(g=>[g.title,g.startsOpen])),[['Vias',false]]);
assert.equal(S.groupRows([],r=>r.traceId).length,0);
// Parts are in order of name, then pin, numbers as numbers.
rows=build([pad('a','U10','1','TOP',1),pad('b','U9','10','TOP',2),pad('c','U9','9','TOP',3)]);
assert.deepEqual(plain(S.groupRows(rows,r=>r.traceId)[0].rows.map(r=>r.record.id)),['c','b','a']);
// A row matches when any of its sides does.
rows=build([pad('a','Via','','TOP',5,'N1','#1'),pad('b','Via','','BOT',5,'N1','#77')]);
assert(S.matches(rows[0],'#77')&&S.matches(rows[0],'n1')&&!S.matches(rows[0],'zz'));

// The page loads the rules before Loupe, and Loupe uses them.
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),app=fs.readFileSync(path.join(root,'js/loupe.js'),'utf8');
const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1]);
assert(scripts.includes('js/search-results.js')&&scripts.indexOf('js/search-results.js')<scripts.indexOf('js/bootstrap.js'),'index.html must load js/search-results.js before the bootstrap starts Loupe');
assert(/PCBSearch\.buildRows\(/.test(app)&&/PCBSearch\.groupRows\(/.test(app),'js/loupe.js must use the shared search-result rules');
console.log('PASS Grouped search results (issue #302)');
