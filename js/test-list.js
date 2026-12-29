// The saved continuity tests as a list (issue #283): in the Project tab, and for the connection in view under Connected
// pads. A test opens in place, with its details and what can be done with it. Also what a test is called and what it was of.
//
// A result is never changed. A mistake is withdrawn, which stays in the history (js/project-history.js), and a name is only
// a label. js/continuity.js says what became of each test. Names and notes come from storage and files, and names of pads
// from board data, so they only reach the page as text.
// Classic script: defines window.PCBTestList.
(function(){
 'use strict';
 const FIRST=20,MORE=50;         // how many tests are listed at first, and how many each press adds
 const NAMED=4;                  // a test of more pads than this names only the first ones in a list

 // Puts new content in an element, with the focus on what has the same data-key as the one that had it, or if
 // that has gone, on the first that has one.
 function swap(el,nodes){
  const key=el.contains(document.activeElement)?document.activeElement.dataset.key:undefined;
  el.replaceChildren(...nodes);
  if(key===undefined)return;
  const all=[...el.querySelectorAll('[data-key]')];(all.find(one=>one.dataset.key===key)||all[0])?.focus({preventScroll:true});
 }

 // rules, padName and titleOf(padId): the board's. amend(id,changes): changes one test and saves it; '' or the problem.
 // startFault({where, refs, note}): opens the window for a fault, filled in from a failed test. showOne(id): shows one test by itself on the
 // board, or all again for null. testAgain(row): opens a test of its pads. goToBoard(): Connection details.
 function create({rules,padName,titleOf,amend,say,showOne,testAgain,goToBoard,startFault}){
  const {make,button,iconButton,count,day}=window.PCBWindow,F=window.PCBBackupFormat;
  const titles=new Map();let opened=null,asking=false,filter=null;
  let rows=[],only=null,renaming=null;

  // --- What a test is called ---
  // The name of its net: the first of the net's pads that has one that is not made up by the PCB software.
  function netTitle({netId,test}){
   if(netId===null)return test.traceId||'Unknown net';
   if(!titles.has(netId)){
    const net=rules.netOf(test.padIds.at(-1)),all=[...net.pins.values()].map(ids=>titleOf(ids[0]));
    titles.set(netId,all.find(title=>!/^(N\$|NET|LINE)/i.test(title))||all[0]);
   }
   return titles.get(netId);
  }
  // One pad for each pin that was tested, the held one first.
  function padsOf({netId,test}){
   const net=netId===null?null:rules.netOf(test.padIds.at(-1)),pins=new Map();
   for(const id of test.padIds){const pin=net?rules.startOf(net,id):id;if(!pins.has(pin))pins.set(pin,id);}
   return [...pins.values()];
  }
  function describe(row){
   const {test}=row,title=netTitle(row),pads=padsOf(row),names=(test.scope==='net'?[]:pads.length>NAMED?pads.slice(0,NAMED-1):pads).map(padName);
   const what=test.scope==='net'?`Whole net, ${count(pads.length,'pad')}`:names.join(' to ')+(pads.length>NAMED?` and ${pads.length-names.length} more`:'');
   return {title,name:test.name||title,what:(test.name?title+' \u00b7 ':'')+what,pads};
  }
  // The result as a small square, like those of the board's legend: green, red with a cross, or amber for a retest.
  function resultMark(row,cover){
   const [label,look]=row.due?['Retest','is-retest']:row.test.result==='pass'?['Pass','is-verified']:['Fail',''],mark=make('i','result-mark '+look,look?'':'\u00d7');
   mark.title=label;mark.setAttribute('role','img');mark.setAttribute('aria-label',label);mark.addEventListener('click',()=>cover.click());return mark;
  }
  // Why a test that was not withdrawn is not marked on the board: 'later', because another one took its place; 'loose', on
  // a large net, because nothing that it was tested from counts now; or ''.
  function hiddenBy(row){
   if(row.shown||row.due||row.state==='withdrawn')return '';
   if(row.state==='retest'||!rules.netOf(row.test.padIds.at(-1)).large)return 'later';
   const after=rows.slice(rows.indexOf(row)+1).filter(one=>one.netId===row.netId&&(one.state==='pass'||one.state==='fail'));
   return [...row.pins].every(pin=>pin===row.from||after.some(one=>one.from!==pin&&one.pins.has(pin)))?'later':'loose';
  }

  // --- One test in a list ---
  // The whole card opens and closes it, but for the buttons on it, which lie over that one. One card is open at a time. The second
  // press of a double one is left out, because what was pressed first may have moved.
  function item(row){
   const {test}=row,{name,what,pads}=describe(row),{id}=test,why=hiddenBy(row),isOpen=opened===id,title=make('span','test-name',name);
   const cover=button('',event=>{if(event.detail>1)return;opened=isOpen?null:id;asking=false;keepPlace(cover,draw);},'test-open'),rename=iconButton('pencil','Rename',()=>startRename(id,title,rename));
   cover.dataset.key='open '+id;cover.setAttribute('aria-expanded',String(isOpen));cover.setAttribute('aria-label',`${name}, ${what}, ${row.due?'retest':test.result}`);
   rename.className='test-rename';rename.dataset.key='name '+id;rename.setAttribute('aria-label','Rename '+name);
   const el=make('li','test-item',cover,make('div','test-item-top',make('span','test-item-name',title,rename),actions(row,isOpen),resultMark(row,cover)),make('div','',isOpen&&test.scope!=='net'?(test.name?describe(row).title+' \u00b7 ':'')+pads.map(padName).join(' to '):what),
    make('span','test-item-small',[day(test.testedAt,true),{later:'Replaced by a later test',loose:'Does not count now'}[why],test.note].filter(Boolean).join(' \u00b7 ')),...(isOpen?[words(row),...(test.result==='fail'&&!asking&&startFault?[faultButton(row)]:[])]:[]));
   el.classList.toggle('is-open',isOpen);el.dataset.test=id;if(only===id)el.setAttribute('aria-current','true');
   return el;
  }

  function faultButton(row){
   const {test}=row,{title,pads}=describe(row),one=button('Start a fault from this',()=>startFault({where:title+': '+pads.map(padName).join(' to '),refs:{pads,nets:[],components:[]},note:test.note}),'record-fix');
   one.dataset.key='fault '+test.id;return one;
  }

  // --- The lists ---
  const el=make('div','test-list'),netEl=make('div','net-tests');netEl.hidden=true;
  const lists=[{el,key:'',limit:FIRST},{el:netEl,key:'',limit:FIRST}];let net=null,noted=false;
  // The counts at the top are filters too: each shows the tests that it counts. A second press, or the
  // cross that is there while one is on, shows all again.
  const FILTERS={verified:row=>row.shown&&row.state==='pass',failed:row=>row.shown&&row.state==='fail',retest:row=>row.due};
  const setFilter=name=>{filter=name;opened=null;asking=false;lists[0].limit=FIRST;draw();};
  function filterChip(name,n,text,look){
   const one=button(`${n} ${text}`,()=>setFilter(filter===name?null:name),'test-chip '+look);
   one.dataset.key='only '+name;one.disabled=!n;one.setAttribute('aria-pressed',String(filter===name));one.title=filter===name?'Show all tests':'Show only these';return one;
  }
  function clearFilter(){const one=iconButton('x','Show all tests',()=>setFilter(null));one.dataset.key='all';return one;}
  function draw(){
   if(renaming)return;
   const live=rows.filter(row=>row.state!=='withdrawn').reverse(),own=net===null?[]:live.filter(row=>row.netId===net);
   netEl.hidden=!own.length;if(filter&&!live.some(FILTERS[filter]))filter=null;   // the last one may have been withdrawn or tested again
   fill(lists[0],filter?live.filter(FILTERS[filter]):live,shown=>{
    if(!live.length)return [make('div','test-none',make('b','','No tests yet'),make('p','muted','Select a connection on the board, then press Test this net.'),button('Go to Connection details',goToBoard))];
    const {verified,failed,retest}=rules.count(rows);
    return [make('div','test-chips',filterChip('verified',verified,'verified','is-good'),filterChip('failed',failed,'failed','is-bad'),...(retest?[filterChip('retest',retest,'to retest','is-warning')]:[]),...(filter?[clearFilter()]:[])),
     ...(retest&&!noted?[make('div','test-info is-warning','The board data for a net has changed since it was tested, so it is not shown in green. Test it again.')]:[]),...shown];
   },noted,filter);
   fill(lists[1],own,shown=>own.length?[make('h3','','Tests on this net'),...shown]:[]);
  }
  // Written again only when something in it is different, so that a button is never replaced under the pointer.
  function fill(list,all,around,...also){
   const seen=all.slice(0,list.limit),key=JSON.stringify([seen.map(row=>[row.test.id,describe(row).name,describe(row).what,row.test.note,row.state,row.due,hiddenBy(row),row.test.id===only,row.test.id===opened&&[asking]]),all.length,rules.count(rows),...also]);
   if(key===list.key)return;list.key=key;
   const left=all.length-seen.length,add=button(`Show ${Math.min(left,MORE)} more`,()=>{list.limit+=MORE;draw();},'test-add');add.dataset.key='add';
   swap(list.el,around([make('ul','',...seen.map(item)),...(left?[add]:[])]));
  }

  // Another card may close above the one pressed, which must not move away from the pointer.
  function keepPlace(from,change){
   const list=from.closest('.test-list,.net-tests'),{key}=from.dataset,top=from.getBoundingClientRect().top;change();
   const now=[...list.querySelectorAll('.test-open')].find(one=>one.dataset.key===key);let area=list;while(area&&!/auto|scroll/.test(getComputedStyle(area).overflowY))area=area.parentElement;
   if(now&&area)area.scrollTop+=now.getBoundingClientRect().top-top;
  }

  // --- Renaming, in place ---
  function startRename(id,title,pencil){
   const row=rows.find(one=>one.test.id===id);if(!row||renaming)return;
   const input=make('input');input.type='text';input.value=row.test.name||describe(row).title;input.maxLength=F.LIMITS.name;input.autocomplete='off';input.setAttribute('aria-label','Name of the test');
   renaming=id;title.replaceWith(input);pencil.hidden=true;input.focus();input.select();
   const done=(keep,back)=>{
    if(renaming!==id)return;renaming=null;
    const now=F.cleanName(input.value),name=now&&now!==describe(row).title?now:null,changed=keep&&name!==row.test.name;
    input.replaceWith(title);pencil.hidden=false;if(back)pencil.focus({preventScroll:true});
    if(changed)amend(id,{name}).then(problem=>{if(!problem)say(name?'Renamed.':'The test has the name of its net again.');});
    draw();
   };
   input.addEventListener('blur',()=>done(true,false));
   input.addEventListener('keydown',event=>{if(event.isComposing||event.key!=='Enter'&&event.key!=='Escape')return;event.preventDefault();event.stopPropagation();done(event.key==='Enter',true);});
  }

  // --- The details of a test ---
  // What it says about the board, as [look, ...content].
  function meaning(row){
   const {test,state}=row,large=row.netId!==null&&rules.netOf(test.padIds.at(-1)).large,why=hiddenBy(row);
   if(row.due)return ['is-warning',make('b','','Board data changed: retest'),make('p','','The app\u2019s data for this net has changed since this test, for example because a mistake in it was corrected. The result may no longer be valid. Test it again to be sure.')];
   if(state==='retest')return ['','The app\u2019s data for this net changed after this test, and its pads have been tested again since.'];
   if(why==='later')return ['','A later test has taken the place of this one, so it is not marked on the board.'];
   if(why==='loose')return ['is-warning','This does not count now, because a pad that it was tested from has not passed. Test it again.'];
   if(state==='fail')return ['is-bad',large?'Only the pad that failed is marked on the board, with a red cross.':'Only its pads are marked on the board, with a red cross.'];
   if(large)return ['is-good','Only the pads are shown in green, because no one route between them is certain on a net this large.'];
   if(test.scope==='net')return ['is-good','The whole net is shown in green.'];
   const {unsure,layers}=rules.verified(test);
   if(!unsure.length)return ['is-good','The copper between these pads is shown in green.'];
   const cause=unsure.every(one=>one.why==='loop')?'there is more than one way between them through the copper':'the app cannot be certain which copper joins them';
   return ['is-warning',layers.size?`Some of the copper is shown in green. For the other pads only the pads are, because ${cause}.`:`Only the pads are shown in green, because ${cause}.`];
  }
  function words(row){
   if(!asking){const [look,...content]=meaning(row);return make('div','test-info '+look,...content);}
   const el=make('div','test-info is-bad',make('b','','Withdraw this test?'),make('p','','It leaves the list and the board, and stays in the history. This cannot be undone.'));el.setAttribute('role','alert');return el;
  }
  // The buttons at the top of a card. css/explorer.css shows them while the mouse is over it, or, without a mouse, while it is
  // open. Withdrawing asks first, in the card. The button that keeps the test then has the place of the bin, so that a
  // double press withdraws nothing.
  function actions(row,isOpen){
   const {test}=row,{id}=test,alone=only===id,act=(name,icon,label,does)=>{const one=iconButton(icon,label,does);one.dataset.key=name+' '+id;return one;};
   const turn=(on,event,key)=>{
    const list=event.currentTarget.closest('.test-list,.net-tests');keepPlace(event.currentTarget.closest('.test-item').querySelector('.test-open'),()=>{opened=id;asking=on;draw();});
    [...list.querySelectorAll('[data-key]')].find(one=>one.dataset.key===key+' '+id)?.focus({preventScroll:true});
   };
   if(isOpen&&asking){
    const yes=act('sure','bin','Withdraw this test',()=>{asking=false;amend(id,{withdrawnAt:new Date().toISOString()}).then(problem=>{if(!problem)say('Withdrawn. It stays in the history.');else draw();});}),no=act('keep','x','Keep this test',event=>{if(event.detail<2)turn(false,event,'withdraw');});
    yes.classList.add('is-danger');const el=make('div','test-actions',yes,no);
    el.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();no.click();}});return el;
   }
   const known=test.padIds.some(rules.netOf),shown=act('show','eye',alone?'Show all again':'Show it on the board',()=>showOne(alone?null:id));shown.classList.toggle('is-on',alone);
   return make('div','test-actions',...(known?[shown,act('again','continuity','Test it again',()=>testAgain(row))]:[]),
    act('withdraw','bin','Withdraw this test',event=>turn(true,event,'keep')));
  }
  // Opens a test in the Project tab's list and brings it into view.
  function openCard(id){
   const at=rows.filter(row=>row.state!=='withdrawn').reverse().findIndex(row=>row.test.id===id);if(at<0)return;
   filter=null;opened=id;asking=false;lists[0].limit=Math.max(lists[0].limit,at+1);draw();
   const card=[...el.querySelectorAll('.test-item')].find(one=>one.dataset.test===id);card?.scrollIntoView({block:'nearest'});card?.querySelector('.test-open').focus({preventScroll:true});
  }

  // A test as the report has it: with all its pads, and why it is not marked on the board.
  function forReport(row){
   const {test}=row,{title,pads}=describe(row);
   return {at:test.testedAt,name:test.name||title,what:(test.name?title+' \u00b7 ':'')+(test.scope==='net'?`Whole net, ${count(pads.length,'pad')}`:pads.map(padName).join(' to ')),result:test.result,retest:row.due,note:test.note,withdrawnAt:test.withdrawnAt,
    remark:{later:'Replaced by a later test',loose:'Does not count now'}[hiddenBy(row)]||''};
  }

  return Object.freeze({el,netEl,describe,openCard,forReport,
   showAll(){filter=null;draw();},
   // now: what review() makes of the project's tests. one: the ID of the test that is shown by itself, or null.
   // inView: the ID of the net that is selected, or null. told: the note about changed board data is showing.
   update(now,one,inView,told){if(rows===now&&only===one&&net===inView&&noted===told)return;if(net!==inView)lists[1].limit=FIRST;rows=now;only=one;net=inView;noted=told;draw();},
   reset(){renaming=null;opened=filter=null;asking=false;for(const list of lists)list.limit=FIRST;}
  });
 }
 window.PCBTestList=Object.freeze({create,swap});
})();
