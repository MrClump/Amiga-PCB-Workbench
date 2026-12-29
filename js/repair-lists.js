// The lists of faults and repairs, components and notes in the Project tab (issue #284). js/repair-records.js says what is
// in them. Clicking one shows its place on the board. A long note is cut to five lines, with a button that opens it.
// Names and notes come from storage and files, so they only reach the page as text.
// Classic script: defines window.PCBRepairLists.
(function(){
 'use strict';
 // Keeps a "Show more" button only where the text above it is cut short. How much fits follows the width of the panel.
 const cut=el=>{for(const more of el.querySelectorAll('.show-more')){const text=more.previousElementSibling;if(text.offsetParent)more.hidden=more.getAttribute('aria-expanded')==='false'&&text.scrollHeight<=text.clientHeight+1;}};
 const watch=el=>new ResizeObserver(()=>cut(el)).observe(el);
 // Text of up to five lines. full: a Set of the keys of those that are open. changed(): draws the list again.
 function long(text,key,full,changed){
  const {make,button}=window.PCBWindow,open=full.has(key),el=make('span','long-text'+(open?' is-full':''),text),more=button(open?'Show less':'Show more',()=>{if(!full.delete(key))full.add(key);changed();},'show-more');
  more.dataset.key='more '+key;more.setAttribute('aria-expanded',String(open));return [el,more];
 }

 // forms: js/repair-forms.js. showPlace(key,refs): shows the place of a record on the board. knows(refs): whether the board has it.
 // pins: js/ic-panel.js, and partOf(refs) the component that a record is about.
 function create({forms,showPlace,knows,pins,partOf}){
  const {make,button,iconButton,day}=window.PCBWindow,{swap}=window.PCBTestList,{TONES}=window.PCBPartMarks,full=new Set();
  const repairs=make('div','record-list'),parts=make('div','record-list'),notes=make('div','record-list');
  let records=null,shown=null,rows=[],drawn=new Map();
  const chip=(text,look='')=>make('span','test-chip '+look,text);
  const wide=(text,action,key)=>{const one=button(text,action,'record-add');one.dataset.key=key;return one;};

  // One record: the whole card shows it on the board, but for its buttons.
  function card(one,name,chips,where,{under=[],tools=[],change,word='Change',small}={}){
   const {id}=one,el=make('li','test-item record-item'),can=knows(one.refs),pencil=iconButton('pencil',word,change||(()=>forms.change(one)));pencil.dataset.key='change '+id;pencil.setAttribute('aria-label',`Change ${name||'this note'}`);pencil.classList.add('record-change');
   if(can){const cover=button('',()=>showPlace(id,one.refs),'test-open');cover.dataset.key='open '+id;cover.title='Show on the board';cover.setAttribute('aria-label',`${name}${where?', '+where:''}, show on the board`);cover.setAttribute('aria-pressed',String(shown===id));el.append(cover);if(shown===id)el.setAttribute('aria-current','true');}
   const when=day(one.at,true),text=one.type==='note'?one.note:[one.type==='component'?day(one.changedAt,true):when,one.note].filter(Boolean).join(' \u00b7 ');
   el.append(make('div','test-item-top',make('span','test-item-name',name||make('span','muted',when)),...chips,...tools,pencil),...(where?[make('div','',where)]:[]),small||make('div',one.type==='note'?'':'record-small',...long(text,id,full,draw)),...under);
   return el;
  }
  function testPins(one){const part=partOf(one.refs);if(!pins.isIc(part))return [];const go=iconButton('continuity','Test connections',()=>pins.open(part));go.dataset.key='pins '+one.id;go.setAttribute('aria-label',`Test connections of ${one.label}`);go.classList.add('record-change');
   const can=pins.canClear(part,rows);if(!can&&!pins.tested(rows).some(own=>own.part===part))return [go];
   const wipe=iconButton('bin','Clear its test results',()=>pins.clear(wipe,part));pins.setClear(wipe,can,'Clear its test results');wipe.dataset.key='clear '+one.id;wipe.setAttribute('aria-label',`Clear the test results of ${one.label}`);wipe.classList.add('record-change');return [go,wipe];}
  const list=(all,none)=>all.length?make('ul','',...all):make('p','muted',none);
  function put(el,key,nodes){
   key=JSON.stringify([key,shown,[...full]]);if(drawn.get(el)===key)return;drawn.set(el,key);swap(el,nodes());cut(el);
  }
  function draw(){
   if(!records)return;const {faults,repairs:made,components,notes:own}=records;
   put(repairs,[faults,made],()=>[make('div','project-buttons',wide('Add a fault',forms.addFault,'fault'),wide('Add a repair',forms.addRepair,'repair')),
    make('h3','','Faults'),list(faults.map(one=>{const fix=button('Record its repair',()=>forms.repairOf(one),'record-fix');fix.dataset.key='fix '+one.id;return card(one,one.kind,[chip(one.open?'Open':'\u2713 Fixed',one.open?'is-bad':'is-good')],one.where,{under:one.open?[fix]:[make('div','record-fixed','Fixed '+day(one.fixedAt,true))]});}),'No faults recorded.'),
    make('h3','','Repairs'),list(made.map(one=>card(one,one.kind,[],one.where)),'No repairs recorded.')]);
   // The ICs that count as tested, by tested() of js/ic-pins.js, are listed with their results, also where no status was set.
   const tested=pins.tested(rows),resultOf=new Map(tested.map(one=>[one.part,one])),recorded=new Set(components.map(one=>partOf(one.refs)));
   const results=part=>resultOf.has(part)?[make('div','record-small record-pins',...pins.sums(resultOf.get(part).info))]:[];
   const untold=tested.filter(({part})=>!recorded.has(part)).map(({part,info,at})=>{
    const one={id:'tested '+part.label,label:part.label,refs:{pads:[],nets:[],components:[{id:part.id,pads:part.pads}]}};
    return card(one,part.label+(part.detail?' \u00b7 '+part.detail:''),[],'',{tools:testPins(one),change:()=>forms.changeComponent(one),word:'Set its status',small:make('div','record-small record-pins',day(at,true)+' \u00b7 ',...pins.sums(info))});
   });
   put(parts,[tested.map(({part,info:{pins:_,...sums},at})=>[part.label,sums,at]),components,components.map(one=>{const part=partOf(one.refs);return pins.isIc(part)&&pins.canClear(part,rows);})],()=>[make('div','project-buttons',wide('Set a component\u2019s status',forms.setComponent,'component'),wide('Test the pins of an IC',pins.choose,'pins')),make('p','record-hint','Components with no status are taken as original and not checked. Click one to see it on the board.'),
    list([...components.map(one=>card(one,one.label,[chip(one.fitted),chip((TONES[one.condition]?TONES[one.condition][1]+' ':'')+one.condition,{Good:'is-good',Suspect:'is-warning',Bad:'is-bad'}[one.condition])],'',{tools:testPins(one),under:results(partOf(one.refs)),change:()=>forms.changeComponent(one)})),...untold],'No components recorded.')]);
   put(notes,own,()=>[wide('Add a note',forms.addNote,'note'),list(own.map(one=>card(one,'',[],'')),'No notes yet.')]);
  }
  for(const el of [repairs,parts,notes])watch(el);
  return Object.freeze({repairs,parts,notes,
   // now: from js/repair-records.js. place: the key of the record that is shown on the board, or null.
   // tests: from review() of js/continuity.js.
   update(now,place,tests){if(records===now&&shown===place&&rows===tests)return;records=now;shown=place;rows=tests;draw();},
   reset(){full.clear();}
  });
 }
 window.PCBRepairLists=Object.freeze({create,long,cut,watch});
})();
