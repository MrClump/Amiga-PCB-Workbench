'use strict';
// Simulated (vm) package check for Amiga 2000 EATX Rev 3.1 (issue #166). No browser is involved.
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto');
const root=path.resolve(process.argv[2]||'.'),ID='a2000-eatx-r31',dir=path.join(root,'data',ID);
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const context=vm.createContext({window:{}});
for(const file of ['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'])
 vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),context,{filename:`data/${ID}/${file}`});
const board=context.window.PCB_BOARD,{manifest,qa}=board,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function assert(ok,message){if(!ok)throw new Error(message);}

// Identity, registry, licence and credit.
assert(read('js/board-registry.js').includes(`{ id: '${ID}', label: 'Amiga 2000 EATX — Rev 3.1' }`),'Registry entry missing or mislabelled');
assert(manifest.id===ID&&manifest.name==='Amiga 2000 EATX'&&manifest.revision==='Rev 3.1'&&manifest.versionLabel==='A2000 EATX REV 3.1','Wrong board identity');
const UPSTREAM='https://github.com/jasonsbeer/Amiga-2000-EATX';
const attribution=read('README.md').split(/\r?\n/).find(l=>l.includes('PCB source data attribution'))||'';
assert(attribution.includes(UPSTREAM)&&attribution.includes('GPL-3.0'),'README attribution does not credit jasonsbeer/Amiga-2000-EATX (GPL-3.0)');
assert(crypto.createHash('sha256').update(read(`licenses/${ID}/GPL-3.0.txt`).replace(/\r\n/g,'\n')).digest('hex')==='3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986','The GPL-3.0 text is not the upstream copy');
const notice=read(`licenses/${ID}/NOTICE.txt`);
assert(notice.includes(UPSTREAM)&&notice.includes('dfde4574396919e9cc51f5079ef054e4de3b9a07')&&notice.includes('Changes made'),'The licence notice lacks the source or the changes');
assert(read('package-contents.txt').split(/\r?\n/).includes('licenses/'),'The licence files are not in the application ZIP');
for(const file of ['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'])
 assert(fs.readFileSync(path.join(dir,file),'utf8').slice(0,300).includes(`licenses/${ID}/NOTICE.txt`),file+' does not point to its licence notice');
const report=read(`js/data-quality/data-quality-${ID}.js`);
assert(manifest.dataQualityReport.script===`js/data-quality/data-quality-${ID}.js`&&manifest.dataQualityReport.title==='Amiga 2000 EATX Rev 3.1 — Data Quality Report'&&report.includes(UPSTREAM)&&report.includes('GPL-3.0'),'Data-quality report missing, or without its source and licence notice');

// Source identity and contents. KiCad 10 and a separately written converter gave the same counts.
assert(qa.source.fileSha256==='6581dccb1db15d71f8b356d917788b1e13814758937d43f16dba868f226791c6'&&qa.source.archiveSha256===crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'docs/provenance/A2000_EATX_R31.7z'))).digest('hex'),'Wrong source checksums');
const EXPECTED={footprints:614,physicalPads:3726,vias:1212,namedNets:858,tracks:13740,zoneAreas:366,padRecords:14223,padsWithoutNet:20,netlessCopperShapes:2,silkTexts:1007,traceRecords:878,unusedPinNets:65};
assert(same(qa.counts,EXPECTED),'Wrong counts: '+JSON.stringify(qa.counts));
const LAYERS={TOP:[4803,7340,195],IN1:[3095,58,32],IN2:[3095,135,5],BOT:[3230,6207,134]};
for(const [layer,[pads,tracks,zones]] of Object.entries(LAYERS)){
 assert(same(qa.layers[layer],{padRecords:pads,tracks,zoneAreas:zones})||(qa.layers[layer].padRecords===pads&&qa.layers[layer].tracks===tracks&&qa.layers[layer].zoneAreas===zones),'Wrong counts on '+layer);
 assert(board.pads.filter(p=>p.layer===layer).length===pads,'Wrong pad records on '+layer);
}

// The website refuses files over 25 MiB; the size agreed on #166 is well under it.
assert(fs.statSync(path.join(dir,'board.js')).size<12*1024*1024,'board.js has grown past 12 MiB');

// Views: four, in order; each shows only its own layer, with the drilled holes in every view.
assert(same(Object.keys(manifest.sides),['TOP','IN1','IN2','BOT'])&&same(Object.values(manifest.sides).map(s=>s.label),['Top','Inner 1','Inner 2','Bottom']),'Wrong views');
assert(same(Object.entries(manifest.sides).filter(([,s])=>s.mirrored).map(([k])=>k),['BOT']),'Only the bottom view is mirrored');
assert(same(Object.values(manifest.sides).map(s=>s.opposite),[['BOT'],['TOP','BOT'],['TOP','BOT'],['TOP']]),'Wrong opposite sides');
const ids=Array.from(board.svg.matchAll(/\bid="([^"]+)"/g),m=>m[1]),idSet=new Set(ids);
assert(ids.length===idSet.size,'Duplicate SVG IDs');
for(const [key,side] of Object.entries(manifest.sides)){
 for(const group of Object.keys(side.groups))assert(idSet.has(group),'Missing SVG group '+group);
 const shown=Object.keys(side.groups).filter(g=>side.groups[g]).sort();
 const expected=['copper_','pads_','targets_'].map(g=>g+key).concat('holes',key==='TOP'||key==='BOT'?['silk_'+key]:[]).sort();
 assert(same(shown,expected),key+' shows '+shown.join(', '));
}
assert(/<circle id="hole_[^"]+" class="hole"/.test(board.svg)&&(board.svg.match(/class="hole"/g)||[]).length===3095,'Drilled holes must be drawn once each');
assert(board.svg.indexOf('<g id="holes">')<board.svg.indexOf('<g id="targets_TOP">'),'Holes must lie under the click targets');
assert(!/<style|\sstyle=/.test(board.svg),'The artwork carries its own styling');

// Every record resolves, and a net's copper is on the layer its field names.
const sideOfPrefix={top:'TOP',inner1:'IN1',inner2:'IN2',bottom:'BOT'};
for(const pad of board.pads)assert(idSet.has(pad.id)&&board.traces[pad.traceId],'Pad does not resolve: '+pad.id);
const listed=new Set();
for(const [trace,record] of Object.entries(board.traces))for(const field of manifest.geometryFields)for(const id of record[field]){
 assert(idSet.has(id),`Geometry ID absent from SVG: ${trace}.${field}:${id}`);
 assert(!listed.has(id),'Geometry ID listed twice: '+id);listed.add(id);
 if(/Pad/.test(field))assert(id.includes('_'+sideOfPrefix[field.match(/^(top|inner1|inner2|bottom)/)[1]]+'_'),`${id} is listed under ${field}`);
}
const groupOf=(id)=>{const at=board.svg.indexOf(`id="${id}"`);return board.svg.lastIndexOf('<g id="',at)>=0?board.svg.slice(board.svg.lastIndexOf('<g id="',at)+7).split('"')[0]:'';};
for(const [prefix,side] of Object.entries(sideOfPrefix))
 assert(groupOf(board.traces.NET1[prefix+'Copper'][0]||board.traces.NET850[prefix+'Copper'][0])==='copper_'+side,prefix+' copper is not drawn in copper_'+side);

// Ground, planes and special endpoints.
const net=name=>Object.values(board.pads).find(p=>p.signal===name).traceId;
assert(net('GND')==='NET1'&&board.isGroundLine('NET1')&&Object.keys(board.traces).filter(board.isGroundLine).length===1,'GND must be the only ground net');
const zones=(trace,field)=>board.traces[trace][field].filter(id=>id.startsWith('zone_')).length;
assert(zones('NET1','inner1Copper')===32&&zones('NET1','topCopper')===195&&zones('NET1','bottomCopper')===134,'GND areas are wrong');
assert(['+5V','-5V','+12V','-12V'].map(n=>zones(net(n),'inner2Copper')).join()==='2,1,1,1','Inner 2 power areas are wrong');
const isolated=Object.keys(board.traces).filter(board.isUnconnectedTrace);
assert(isolated.length===20&&isolated.every(t=>board.traceWarnings(t).length===1&&new Set(board.pads.filter(p=>p.traceId===t).map(p=>p.name)).size===1),'Pads without a net must be isolated endpoints');
assert(same(qa.netlessCopper.map(b=>[b.component,...b.joins.map(j=>j.net)]),[['J503','+5V','Mcc'],['J900','_BGACK','Net-(J900-B)']]),'Bridged solder jumpers are wrong');
for(const b of qa.netlessCopper)for(const j of b.joins)assert(board.traceWarnings(j.traceId).join().includes('Solder jumper '+b.component),j.net+' does not warn about '+b.component);

// Text shown for a pad.
const pad=(name,pin,layer)=>board.pads.find(p=>p.name===name&&p.pinInfo.split(' ')[0]===pin&&p.layer===layer);
assert(pad('CN600','36','TOP').signal==='A11'&&pad('CN600','36','TOP').pinInfo==='36','CN600 pin 36 is not A11, or repeats its number');
assert(pad('R1000','1','TOP').value==='Resistor 470'&&pad('C201','1','TOP').value==='Capacitor 0.22uF'&&pad('FB401','1','TOP').value==='Ferrite_Bead'&&board.pads.find(p=>p.name==='RN200').value==='Resistor pack 4.7k','Part types are not shown with their values');
assert(!board.pads.some(p=>p.pinInfo.includes('~{')),'KiCad active-low markup is shown');

// All connectors are ordinary through-hole pads, so no card-edge finger geometry is declared (see "Edge-connector hover").
for(const id of ['CN203','CN207','CN600','CN601','CN602','CN603','CN604','CN605','CN700','CN701','CN702']){
 const c=qa.connectors.find(x=>x.id===id);assert(c&&new Set(Object.values(c.padsByLayer)).size===1&&Object.keys(c.padsByLayer).length===4,id+' is not through-hole on all layers');
}
assert(!manifest.hoverablePadGeometry,'No card-edge finger geometry should be declared');
console.log(JSON.stringify({status:'PASS',board:ID,counts:qa.counts}));
