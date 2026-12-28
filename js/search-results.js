// How Loupe arranges search results (issue #302), shared by every board; it has no DOM access, so
// the rules can be checked in Node (docs/testing/search_results_test.js).
//
// - One row per pin: the source has a record for each copper layer a pin or via is on. Records of
//   one part, pin and net at the same place on the board make one row, with a side for each layer.
//   Records that cannot be matched that way keep rows of their own.
// - Every list has headings, however short: parts are grouped by type, then all vias are together.
//   Parts start open and vias closed.
// - A part's type comes from what its description says, then from its designator's letters: on
//   several boards an "E" part is a capacitor, a resistor or a ferrite bead.
// Classic script: defines window.PCBSearch.
(function(){
 'use strict';
 const TYPES=Object.freeze(['ICs','Connectors','Capacitors','Resistors','Diodes','Transistors','Other parts']);
 const BY_VALUE=[
  [/^(IC|PAL|GAL)\b/i,'ICs'],
  [/^(connector|socket)\b/i,'Connectors'],
  [/^((variable )?capacitor|electrolytic|varicap|vcap|cap)\b|^[\d.]+ ?[pnuµ]F\b/i,'Capacitors'],
  [/^resistor\b/i,'Resistors'],
  [/^(diode|zener)\b/i,'Diodes'],
  [/^(npn|pnp|jfet|mosfet|transistor)\b/i,'Transistors']
 ];
 const BY_LETTERS={U:'ICs',XU:'ICs',CN:'Connectors',P:'Connectors',
  C:'Capacitors',EC:'Capacitors',CE:'Capacitors',CX:'Capacitors',XC:'Capacitors',VC:'Capacitors',TC:'Capacitors',
  R:'Resistors',ER:'Resistors',RP:'Resistors',RN:'Resistors',XR:'Resistors',RX:'Resistors',
  D:'Diodes',XD:'Diodes',Q:'Transistors'};

 const compare=(a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:'base'});
 const isVia=record=>/^via$/i.test(String(record.name||''));
 // "10 (_CSYNC)" is pin 10.
 const pinNumber=info=>String(info||'').replace(/\s*\([^()]*\)\s*$/,'').trim();
 function partType(record){
  const value=String(record.value||'').trim(),byValue=BY_VALUE.find(([pattern])=>pattern.test(value));
  if(byValue)return byValue[1];
  const letters=(String(record.name||'').match(/^[A-Za-z]+/)||[''])[0].toUpperCase();
  return Object.prototype.hasOwnProperty.call(BY_LETTERS,letters)?BY_LETTERS[letters]:'Other parts';
 }

 // records: the board's pad records. sides: its layer names, in the order their buttons are shown.
 // netOf(record): the net the board puts it on. placeOf(record): where it is, as {x,y}, or null.
 // Returns rows: {sides:[{layer,record}], record (the first side's), via, pin}.
 function buildRows(records,{sides,netOf,placeOf}){
  const alike=new Map();
  for(const record of records){
   const key=[record.name,isVia(record)?'':pinNumber(record.pinInfo),netOf(record)].join('\n');
   if(!alike.has(key))alike.set(key,[]);
   alike.get(key).push(record);
  }
  const rank=layer=>{const at=sides.indexOf(layer);return at<0?sides.length:at;};
  const rows=[];
  const add=list=>{
   const ordered=list.map(record=>({layer:record.layer,record})).sort((a,b)=>rank(a.layer)-rank(b.layer));
   const record=ordered[0].record;
   rows.push({sides:ordered,record,via:isVia(record),pin:pinNumber(record.pinInfo)});
  };
  for(const list of alike.values()){
   // Only records on different layers can share a row, so most need no position.
   if(list.length===1||new Set(list.map(r=>r.layer)).size===1){for(const record of list)add([record]);continue;}
   const places=new Map(),alone=[];
   for(const record of list){
    const place=placeOf(record);
    if(!place){alone.push(record);continue;}
    let key=`${Math.round(place.x*2)}:${Math.round(place.y*2)}`;
    // Two records of one layer at one place are two pads, not two sides of one.
    while(places.get(key)?.some(other=>other.layer===record.layer))key+='+';
    if(!places.has(key))places.set(key,[]);
    places.get(key).push(record);
   }
   for(const together of places.values())add(together);
   for(const record of alone)add([record]);
  }
  return rows;
 }

 // The rows that match, in groups: [{key,title,rows,startsOpen}]. netLabel(record) is the net as shown.
 function groupRows(rows,netLabel){
  const byName=(a,b)=>compare(a.record.name,b.record.name)||compare(a.pin,b.pin)||compare(a.record.value,b.record.value);
  const byType=new Map(),vias=[];
  for(const row of rows){
   if(row.via){vias.push(row);continue;}
   const type=partType(row.record);
   if(!byType.has(type))byType.set(type,[]);
   byType.get(type).push(row);
  }
  const groups=TYPES.filter(type=>byType.has(type)).map(type=>({key:type,title:type,rows:byType.get(type).sort(byName),startsOpen:true}));
  // Vias on one net sit next to each other.
  if(vias.length)groups.push({key:'Vias',title:'Vias',startsOpen:false,rows:vias.sort((a,b)=>compare(netLabel(a.record),netLabel(b.record))||byName(a,b))});
  return groups;
 }

 const matches=(row,query)=>row.sides.some(({record:r})=>[r.name,r.value,r.pinInfo,r.signal,r.signalLabel,r.traceId].join(' ').toLowerCase().includes(query));

 window.PCBSearch=Object.freeze({TYPES,partType,pinNumber,buildRows,groupRows,matches});
})();
