'use strict';
// Simulated (vm) package check for the ReAmiga 4000CR (issue #287). No browser is involved.
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto');
const root=path.resolve(process.argv[2]||'.'),ID='reamiga-4000cr';
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const FILES=['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'];
const context=vm.createContext({window:{}});
for(const file of FILES)vm.runInContext(read(`data/${ID}/${file}`),context,{filename:`data/${ID}/${file}`});
const board=context.window.PCB_BOARD,{manifest,qa}=board,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function assert(ok,message){if(!ok)throw new Error(message);}

// Identity, registry, terms and credit. The designers' terms go with the data, and their text is their own.
assert(read('js/board-registry.js').includes(`{ id: '${ID}', label: 'ReAmiga 4000CR' }`),'Registry entry missing or mislabelled');
assert(manifest.id===ID&&manifest.name==='ReAmiga'&&manifest.revision==='4000CR'&&manifest.versionLabel==='REAMIGA 4000CR','Wrong board identity');
const HOMEPAGE='https://www.reamiga.info/?page_id=165',oneLine=text=>text.replace(/\s+/g,' ');
const attribution=read('README.md').split(/\r?\n/).find(l=>l.includes('PCB source data attribution'))||'';
assert(attribution.includes(HOMEPAGE)&&attribution.includes('John Hertell and Róbert Tihanyi'),'README attribution does not credit the ReAmiga 4000CR');
// Line endings can change on checkout; the archive holds the exact file.
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
assert(sha(Buffer.from(fs.readFileSync(path.join(root,`licenses/${ID}/AboutThis.txt`),'latin1').replace(/\r?\n/g,'\r\n'),'latin1'))==='a5efe51384a0608f4b9ff9788cc8b5c34cb2dc3323fb4c95fba6624cc3cfdff8','AboutThis.txt is not the designers\' own text');
const terms=['AmigaKit is not allowed to sell','must contact John or Róbert before selling it','your version must stay open'];
const report=read(`js/data-quality/data-quality-${ID}.js`);
for(const [name,text] of [['NOTICE.txt',read(`licenses/${ID}/NOTICE.txt`)],['The data-quality report',report],['The README',read('README.md').replace('AmigaKit is not allowed to sell it','AmigaKit is not allowed to sell')]])
 for(const term of terms)assert(oneLine(text).includes(term),name+' does not say: '+term);
assert(oneLine(read(`licenses/${ID}/NOTICE.txt`)).includes("not covered by the application's GPL licence"),'The notice does not set the board data apart from the GPL');
for(const file of FILES)assert(read(`data/${ID}/${file}`).slice(0,300).includes(`licenses/${ID}/NOTICE.txt`),file+' does not point to its notice');
assert(manifest.dataQualityReport.script===`js/data-quality/data-quality-${ID}.js`,'Wrong data-quality report');

// Contents. The connections were also worked out from the Gerber and drill files alone, with the same 1,117 groups.
const EXPECTED={components:823,holes:4458,unplatedHoles:16,pads:7656,vias:3210,numberedPins:2861,partPads:4435,tracks:6002,pourCutouts:40,copperTexts:6,copperAreas:14,pourAreas:788,silkTexts:1620,hiddenTexts:67,silkShapes:3686,connections:1117,namedConnections:696,singlePadConnections:215,labelConflicts:7,sharedNames:79,copperWithoutPads:800,padRecords:20982,traceRecords:1117};
assert(same(qa.counts,EXPECTED),'Wrong counts: '+JSON.stringify(qa.counts));
for(const [layer,count] of Object.entries({TOP:6874,IN1:4442,IN2:4442,BOT:5224}))
 assert(qa.layers[layer].padRecords===count&&board.pads.filter(p=>p.layer===layer).length===count,'Wrong pad records on '+layer);
assert(fs.statSync(path.join(root,'data',ID,'board.js')).size<12*1024*1024,'board.js has grown past 12 MiB; the website refuses files over 25 MiB');

// Views: four, in order; each shows only its own layer, with the drilled holes in every view.
assert(same(Object.keys(manifest.sides),['TOP','IN1','IN2','BOT'])&&same(Object.values(manifest.sides).map(s=>s.label),['Top','Inner 1','Inner 2','Bottom']),'Wrong views');
assert(same(Object.entries(manifest.sides).filter(([,s])=>s.mirrored).map(([k])=>k),['BOT']),'Only the bottom view is mirrored');
assert(manifest.rotation===90&&manifest.viewBoxRevision===2,'Every view is shown a quarter turn clockwise from the source');
assert(same(Object.values(manifest.sides).map(s=>s.opposite),[['BOT'],['TOP','BOT'],['TOP','BOT'],['TOP']]),'Wrong opposite sides');
const ids=Array.from(board.svg.matchAll(/\bid="([^"]+)"/g),m=>m[1]),idSet=new Set(ids);
assert(ids.length===idSet.size,'Duplicate SVG IDs');
for(const [key,side] of Object.entries(manifest.sides)){
 for(const group of Object.keys(side.groups))assert(idSet.has(group),'Missing SVG group '+group);
 const shown=Object.keys(side.groups).filter(g=>side.groups[g]).sort();
 assert(same(shown,['copper_','pads_','targets_'].map(g=>g+key).concat('holes',key==='TOP'||key==='BOT'?['silk_'+key]:[]).sort()),key+' shows '+shown.join(', '));
}
assert((board.svg.match(/class="hole"/g)||[]).length===4458,'Drilled holes must be drawn once each');
assert(board.svg.indexOf('<g id="holes">')<board.svg.indexOf('<g id="targets_TOP">'),'Holes must lie under the click targets');
assert(!/<style|\sstyle=/.test(board.svg),'The artwork carries its own styling');

// Every record resolves, and each piece of copper is listed once, on the layer its field names.
const sideOf={top:'TOP',inner1:'IN1',inner2:'IN2',bottom:'BOT'},groupOf=new Map();
for(const g of board.svg.split('<g id="').slice(1)){const name=g.slice(0,g.indexOf('"'));for(const m of g.matchAll(/ id="([^"]+)"/g))groupOf.set(m[1],name);}
for(const pad of board.pads)assert(groupOf.get(pad.id)==='targets_'+pad.layer&&board.traces[pad.traceId],'Pad does not resolve: '+pad.id);
const listed=new Set();
for(const [trace,record] of Object.entries(board.traces))for(const field of manifest.geometryFields)for(const id of record[field]){
 const [,prefix,kind]=field.match(/^(top|inner1|inner2|bottom)(.*)$/i)||[],side=sideOf[(prefix||'').toLowerCase()];
 assert(side,'Unknown field '+field);
 assert(groupOf.get(id)===({Copper:'copper_',PadOverlay:'pads_',PadTargets:'targets_'})[kind]+side,`${trace}.${field}: ${id} is in ${groupOf.get(id)}`);
 assert(!listed.has(id),'Geometry ID listed twice: '+id);listed.add(id);
}

// Ground and power planes.
const pad=(name,pin,layer='TOP')=>board.pads.find(p=>p.name===name&&p.pinInfo===pin&&p.layer===layer);
const ground=pad('CN160','5').traceId,power=pad('CN160','6').traceId;
assert(board.isGroundLine(ground)&&Object.keys(board.traces).filter(board.isGroundLine).length===1&&pad('CN160','5').signal==='GND','Wrong ground connection');
assert(pad('CN160','6').signal==='+5V'&&pad('CN160','3').signal==='+12V'&&pad('CN160','2').signal==='-12V','Wrong power connector pins');
for(const [name,trace] of [['ground',ground],['+5V',power]])assert(['inner1Copper','inner2Copper'].some(f=>board.traces[trace][f].some(id=>id.startsWith('pour_'))),name+' has no plane');

// Source labels: where they disagree, or are used twice, the panel says so.
assert(same(qa.labelConflicts.map(c=>c.name),['GND','+5V','PPOUT','PBUSY','_RAS1','+5V / OE / _CAS_2','A10']),'Label conflicts changed: '+qa.labelConflicts.map(c=>c.name).join(', '));
for(const c of qa.labelConflicts)assert(board.traceWarnings(c.traceId).join().includes('source labels disagree'),c.traceId+' does not warn');
for(const s of qa.sharedNames)for(const id of s.traceIds)assert(board.traceWarnings(id).join().includes('separate connections are labelled'),id+' does not warn');

// Pin numbers. The layout file has none, so they are checked against the A4000D Rev 2, pin by pin, by signal name.
// Parts the designers changed, or whose signals they renamed, are left out of this comparison.
const rev2=vm.runInContext(read('data/a4000d-rev2/pads.js')+';FULL_SET',vm.createContext({}));
const plain=s=>s.replace(/[_\s/-]/g,'').replace('GROUND','GND').toUpperCase(),known=new Map();
for(const r of rev2){const n=/^\d+/.exec(r._PININFO||'');if(n&&r._SIGNAL&&!r._SIGNAL.startsWith('N$'))known.set(r._NAME+' '+n[0],plain(r._SIGNAL));}
const CHANGED=new Set(['U212','U455','U456','U457','U460','U710','U852','U261','J100','J104']);
const agree={};let right=0;const wrong=[];
for(const p of board.pads){
 const other=known.get(p.name+' '+p.pinInfo);if(p.layer!=='TOP'||!p.pinInfo||!p.signal||!other||CHANGED.has(p.name))continue;
 if(plain(p.signal)===other){right++;agree[p.name]=(agree[p.name]||0)+1;}else wrong.push(`${p.name} pin ${p.pinInfo}: ${p.signal}, Rev 2 has ${other}`);
}
assert(right>=1650&&wrong.length<=25,`Pin numbers do not match the A4000D Rev 2: ${right} agree, ${wrong.length} differ: ${wrong.slice(0,5).join('; ')}`);
for(const [part,count] of Object.entries({CN651:180,CN452:98,CN600:93,U250:96,U211:78,U150:70,U175:40,U176:40,U400:45,CN900:29,CN351:27}))assert(agree[part]===count,`${part}: ${agree[part]} pins agree, not ${count}`);
// Pin 1 is where the silkscreen marks it: on the power and drive connectors, and on the processor.
assert(pad('CN160','1').signal==='_FAIL'&&pad('CN900','1').signal==='_RESET'&&pad('U100','1').signal==='GND','Pin 1 is not at its silkscreen mark');
const unnumbered=['BT176','CN175','CN200','CN300','CN300B','CN302','CN303','CN402','CN403','CN404','J110','J500','J823','J900','J901','U101','U102'];
assert(same(qa.partsWithoutPinNumbers,unnumbered),'Parts without pin numbers changed: '+qa.partsWithoutPinNumbers.join(' '));
for(const part of unnumbered)assert(board.pads.some(p=>p.name===part)&&board.pads.every(p=>p.name!==part||p.pinInfo===''),part+' shows a pin number that was not confirmed');

// Text shown for a pad, and connectors: ordinary through-hole pads, so no card-edge fingers are declared.
const value=name=>board.pads.find(p=>p.name===name).value;
assert(value('R302')==='Resistor 1K'&&value('C150')==='Capacitor 220n'&&value('D306')==='Diode 1N4001'&&value('RP461')==='Resistor pack 1kx8'&&value('U400')==='PAULA','Part types are not shown with their values: '+['R302','C150','D306','RP461','U400'].map(value).join(', '));
for(const c of qa.connectors)assert(new Set(Object.values(c.padsByLayer)).size===1&&Object.keys(c.padsByLayer).length===4,c.id+' is not through-hole on all layers');
assert(!manifest.hoverablePadGeometry,'No card-edge finger geometry should be declared');
console.log(JSON.stringify({status:'PASS',board:ID,counts:qa.counts,pinsMatchingRev2:right,pinsDiffering:wrong.length}));
