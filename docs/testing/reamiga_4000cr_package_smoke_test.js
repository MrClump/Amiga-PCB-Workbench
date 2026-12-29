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
const EXPECTED={components:823,holes:4458,unplatedHoles:16,pads:7656,vias:3210,numberedPins:2970,partPads:4435,tracks:6002,pourCutouts:40,copperTexts:6,copperAreas:14,pourAreas:788,silkTexts:1620,hiddenTexts:67,silkShapes:3686,connections:1117,namedConnections:696,singlePadConnections:215,labelConflicts:7,sharedNames:79,copperWithoutPads:800,padRecords:20982,namedPins:2746,namesFromDocuments:538,signalsFromRev2:19,traceRecords:1117};
assert(same(qa.counts,EXPECTED),'Wrong counts: '+JSON.stringify(qa.counts));
for(const [layer,count] of Object.entries({TOP:6874,IN1:4442,IN2:4442,BOT:5224}))
 assert(qa.layers[layer].padRecords===count&&board.pads.filter(p=>p.layer===layer).length===count,'Wrong pad records on '+layer);
assert(fs.statSync(path.join(root,'data',ID,'board.js')).size<12*1024*1024,'board.js has grown past 12 MiB; the website refuses files over 25 MiB');

// Views: four, in order; each shows only its own layer, with the drilled holes in every view.
assert(same(Object.keys(manifest.sides),['TOP','IN1','IN2','BOT'])&&same(Object.values(manifest.sides).map(s=>s.label),['Top','Inner 1','Inner 2','Bottom']),'Wrong views');
assert(same(Object.entries(manifest.sides).filter(([,s])=>s.mirrored).map(([k])=>k),['BOT']),'Only the bottom view is mirrored');
assert(manifest.rotation===90&&manifest.viewBoxRevision===3,'Every view is shown a quarter turn clockwise from the source');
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
const split=info=>{const m=/^(\S+) \((.+)\)$/.exec(info||'');return m?[m[1],m[2]]:[info||'',''];};      // '24 (RGA6)' is pin 24, named RGA6
const pad=(name,pin,layer='TOP')=>board.pads.find(p=>p.name===name&&split(p.pinInfo)[0]===pin&&p.layer===layer);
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
// So are the signal names taken from the Rev 2: they would only agree with themselves.
const added=new Set(qa.signalsFromRev2.map(s=>s.traceId)),agree={};let right=0;const wrong=[];
for(const p of board.pads){
 const [pin]=split(p.pinInfo),other=known.get(p.name+' '+pin);if(p.layer!=='TOP'||!p.pinInfo||!p.signal||!other||CHANGED.has(p.name)||added.has(p.traceId))continue;
 if(plain(p.signal)===other){right++;agree[p.name]=(agree[p.name]||0)+1;}else wrong.push(`${p.name} pin ${pin}: ${p.signal}, Rev 2 has ${other}`);
}
assert(right>=1650&&wrong.length<=25,`Pin numbers do not match the A4000D Rev 2: ${right} agree, ${wrong.length} differ: ${wrong.slice(0,5).join('; ')}`);
for(const [part,count] of Object.entries({CN651:180,CN452:98,CN600:93,U250:96,U211:78,U150:70,U175:40,U176:40,U400:45,CN900:29,CN351:27}))assert(agree[part]===count,`${part}: ${agree[part]} pins agree, not ${count}`);
// Pin 1 is where the silkscreen marks it: on the power and drive connectors, and on the processor.
assert(pad('CN160','1').signal==='_FAIL'&&pad('CN900','1').signal==='_RESET'&&pad('U100','1').signal==='GND','Pin 1 is not at its silkscreen mark');
const unnumbered=['BT176','CN175','CN200','CN300B','CN302','CN303','CN402','CN403','CN404','J110','J500','J823','J900','J901'];
assert(same(qa.partsWithoutPinNumbers,unnumbered),'Parts without pin numbers changed: '+qa.partsWithoutPinNumbers.join(' '));
for(const part of unnumbered)assert(board.pads.some(p=>p.name===part)&&board.pads.every(p=>p.name!==part||p.pinInfo===''),part+' shows a pin number that was not confirmed');

// Pin names (issue #295). The layout file has none: each comes from the same pin of the same type of part on the
// Rev 2, or, for the parts listed in qa.pinNamesFromDocuments, from a datasheet or Commodore's schematic. Power and
// ground pins must then land on power and ground here.
const documented=new Map();
for(const {parts,pins,source,url} of qa.pinNamesFromDocuments){assert(source&&/^https:/.test(url),parts+' has no source');for(const part of parts){assert(!documented.has(part),part+' has two sources');documented.set(part,pins);}}
const fromDocument=(part,pin)=>documented.has(part)&&(documented.get(part)==='All'||documented.get(part).split(', ').includes(pin));
const NOT_NAMED=['U198','U212','U261','U460','J100','J104','J151','J212','J352','J852'],SAME_TYPE={U121:'U104',U160:'U352',U300:'U350',U854:'U850',U861:'U710'};
const pinName=new Map();for(const r of rev2)if(r._NAME!=='Via'){const [n,name]=split(r._PININFO);if(name&&name!==n)pinName.set(r._NAME+' '+n,name);}
// The Rev 2 repeats the number as the name of these connectors' pins, so here each takes its signal's name there.
const CONNECTORS={CN651:180,CN600:94,CN452:100},connectorNames={};
for(const r of rev2)if(CONNECTORS[r._NAME]&&!r._SIGNAL.startsWith('N$')){const [n,name]=split(r._PININFO);assert(name===n,`${r._NAME} pin ${n} has a name of its own on the Rev 2`);pinName.set(r._NAME+' '+n,({GROUND:'GND',AUDIO:'AGND'})[r._SIGNAL]||r._SIGNAL);(connectorNames[r._NAME]??=new Set()).add(n);}
for(const [part,count] of Object.entries(CONNECTORS))assert(connectorNames[part].size===count,`${part}: ${connectorNames[part].size} pins have a signal on the Rev 2, not ${count}`);
const namedPins=new Set(),powerPins=new Set();let documentPins=0;
for(const p of board.pads){
 // The rear ports take their names from the standard Amiga pinouts: rgb_video_port_test.js and port_pins_test.js check them.
 if(['CN450','CN350','CN300','CN352','CN975','CN976'].includes(p.name))continue;
 const [pin,name]=split(p.pinInfo),expected=NOT_NAMED.includes(p.name)?'':pinName.get((SAME_TYPE[p.name]||p.name)+' '+pin)||'';
 if(fromDocument(p.name,pin))assert(name&&!expected,`${p.name} pin ${pin} should be named from its document only`);
 else assert(name===expected,`${p.name} pin ${pin} is named '${name}', not '${expected}'`);
 if(!name)continue;if(!namedPins.has(p.name+' '+pin)&&fromDocument(p.name,pin))documentPins++;namedPins.add(p.name+' '+pin);
 // Paula's two audio supply pins are on the audio supply and the audio ground.
 const supply=/^(GND|VSS)\d*$/.test(name)?p.signal==='GND':/^(VCC|VDD)\d*$/.test(name)&&!/^RP/.test(p.name)?/^\+5V|VCC$/.test(p.signal)||p.name==='U400'&&p.signal==='+AUD':null;
 if(supply!==null){powerPins.add(p.name+' '+pin);assert(supply,`${p.name} pin ${pin}, ${name}, is on ${p.signal||'an unlabelled connection'}`);}
}
assert(namedPins.size===2746&&documentPins===538,`Wrong number of named pins: ${namedPins.size}, ${documentPins} from documents`);
assert(pad('U400','24').pinInfo==='24 (RGA6)'&&pad('U700','61').pinInfo==='61 (EA3)'&&pad('U300','37').pinInfo==='37 (/RESET)','Chip pins are not named');
for(const part of [...NOT_NAMED.filter(n=>!documented.has(n)),'CN900'])assert(board.pads.every(p=>p.name!==part||!split(p.pinInfo)[1]),part+' shows a pin name that was not confirmed');

// The connectors, against the designers' own labels: every pin that the schematic leaves unconnected (NC) reaches no
// other part here, and every other pin has the name of its signal, apart from CN600 pin 35.
const connectorsDiffer=[];
for(const part of Object.keys(CONNECTORS))for(const p of board.pads){
 if(p.name!==part||p.layer!=='TOP'||!p.pinInfo)continue;
 const [pin,name]=split(p.pinInfo);
 if(name==='NC')assert(!p.signal&&board.pads.every(q=>q.traceId!==p.traceId||q.name===part||q.name==='Via'),`${part} pin ${pin} is named NC but is connected`);
 else if(plain(name)!==plain(p.signal))connectorsDiffer.push(`${part} ${pin} ${name} ${p.signal}`);
}
assert(same(connectorsDiffer,['CN600 35 MS_2 MB_2']),'Connector pins are not named after their signals: '+connectorsDiffer.join('; '));

// The names from documents, against the designers' own labels: on the parts below, a pin has the name of its signal,
// apart from the ones listed, which the board calls something else. A name on the wrong pin would show up here.
const OTHER_NAME={
 U100:{6:'CPUCLKA',16:'_BG30',17:'_BGACK30',20:'_BR30',64:'_CPURST',65:'_EMUL',71:'_EMUL',129:'_HLT'},
 U101:{11:'CLK_FPU',13:'_FPURST',18:'SIZE_A0',26:'SIZE_A0',29:'_FPUCS'},
 U460:{7:'C28O',16:'GND',19:'FS_ADJUST',24:'ISYNC (SOG)',25:'AGREEN',26:'ARED',27:'ABLUE',29:'_CSYNC'},
 U260:{},U261:{},U262:{},U263:{}
};
const documentsAgree={};
for(const [part,other] of Object.entries(OTHER_NAME)){
 const differ={};documentsAgree[part]=0;
 for(const p of board.pads){
  if(p.name!==part||p.layer!=='TOP'||!p.signal)continue;
  const [pin,name]=split(p.pinInfo);if(/^(GND|VSS|VCC|VAA|NC)$/.test(name))continue;
  const label=/^U26\d$/.test(part)?p.signal.replace(/^_CCAS\d$/,'_CAS').replace(/^_CRAS$/,'_RAS').replace(/^_BCWE$/,'_WE').replace(/^CMA_/,'A').replace(/^DRD_(\d+)$/,(m,n)=>'DQ'+(n%8+1)).replace(/^GND$/,'_OE'):p.signal;
  if(plain(label)===plain(name))documentsAgree[part]++;else differ[pin]=p.signal;
 }
 assert(same(differ,other),`${part}: names that differ from the board's labels changed: ${JSON.stringify(differ)}`);
}
// The delay line has the pads of two packages. The same tap must join the same copper in both.
const tap=(form,name)=>board.pads.filter(p=>p.name==='U102'&&split(p.pinInfo)[0].startsWith(form)&&split(p.pinInfo)[1]===name).map(p=>p.traceId);
for(const name of ['IN','TAP1','TAP2','TAP3','TAP4','TAP5','GND','VCC'])assert(new Set([...tap('DIP-',name),...tap('SO-',name)]).size===1&&tap('SO-',name).length&&tap('DIP-',name).length,'The two U102 packages disagree on '+name);
// The maths chip's numbers start at the mark on the silkscreen, and its pin 1 is the only pin on D2.
assert(pad('U101','1').signal==='D2'&&pad('U101','68').signal==='D3'&&pad('U101','33').signal==='D31','U101 is not numbered from its pin 1 mark');

// No document was found for the oscillators' pin 1, so it has only a number.
for(const part of ['U104','U121','U154'])assert(pad(part,'1').pinInfo==='1',part+' pin 1 shows a name without a source');

// Connections the source does not label, named from the Rev 2: the same parts there, a name used once, and a note.
const partsOn=(rows,trace,line,name)=>[...new Set(rows.filter(r=>r[line]===trace&&!['Via','Pad'].includes(r[name])).map(r=>r[name]))].sort();
for(const {traceId,name,pin} of qa.signalsFromRev2){
 const [part,number]=pin.split(' '),there=rev2.find(r=>r._NAME===part&&split(r._PININFO)[0]===number);
 assert(there._SIGNAL===name&&pad(part,number).traceId===traceId&&pad(part,number).signal===name,`${pin} is not ${name} on both boards`);
 assert(same(partsOn(board.pads,traceId,'traceId','name'),partsOn(rev2,there._LINE,'_LINE','_NAME')),name+' does not join the same parts as on the Rev 2');
 assert(board.pads.every(p=>p.signal!==name||p.traceId===traceId),name+' is used by another connection');
 assert(board.traceWarnings(traceId).join().includes('comes from the same pin on the Amiga 4000D Rev 2'),name+' does not say where its name comes from');
}
assert(new Set(board.pads.filter(p=>p.signal).map(p=>p.traceId)).size===767,'Wrong number of named connections'); // 715 from the source and the Rev 2, 13 at the RGB video port and 39 at the other ports.

// Text shown for a pad, and connectors: ordinary through-hole pads, so no card-edge fingers are declared.
const value=name=>board.pads.find(p=>p.name===name).value;
assert(value('R302')==='Resistor 1K'&&value('C150')==='Capacitor 220n'&&value('D306')==='Diode 1N4001'&&value('RP461')==='Resistor pack 1kx8'&&value('U400')==='PAULA','Part types are not shown with their values: '+['R302','C150','D306','RP461','U400'].map(value).join(', '));
for(const c of qa.connectors)assert(new Set(Object.values(c.padsByLayer)).size===1&&Object.keys(c.padsByLayer).length===4,c.id+' is not through-hole on all layers');
assert(!manifest.hoverablePadGeometry,'No card-edge finger geometry should be declared');
console.log(JSON.stringify({status:'PASS',board:ID,counts:qa.counts,pinsMatchingRev2:right,pinsDiffering:wrong.length,namedPins:namedPins.size,namesFromDocuments:documentPins,powerPinsRight:powerPins.size,documentNamesMatchingLabels:documentsAgree}));
