// The saved continuity tests as a list (issue #283): in the Project tab, and for the connection in view under Connected
// pads. Also what a test is called and what it was of, the window with its details, renaming and withdrawing.
//
// A result is never changed. A mistake is withdrawn, which stays in the history (js/project-history.js), and a name is only
// a label. js/continuity.js says what became of each test. Names and notes come from storage and files, and names of pads
// from board data, so they only reach the page as text.
// Classic script: defines window.PCBTestList.
(function(){
 'use strict';
 const FIRST=20,MORE=50;         // how many tests are listed at first, and how many each press adds
 const NAMED=4;                  // a test of more pads than this names only the first ones in a list

 // Puts new content in an element, with the focus on what has the same data-key as the one that had it.
 function swap(el,nodes){
  const key=el.contains(document.activeElement)?document.activeElement.dataset.key:undefined;
  el.replaceChildren(...nodes);
  if(key!==undefined)[...el.querySelectorAll('[data-key]')].find(one=>one.dataset.key===key)?.focus({preventScroll:true});
 }

 // rules, padName and titleOf(padId): the board's. amend(id,changes): changes one test and saves it; '' or the problem.
 // open(from,title,subtitle,content,actions) and close(): the app's window. showOne(id): shows one test by itself on the
 // board, or all again for null. testAgain(row): opens a test of its pads. goToBoard(): Connection details.
 function create({rules,padName,titleOf,amend,open,close,say,showOne,testAgain,goToBoard}){
  const {make,button,count,day}=window.PCBWindow,F=window.PCBBackupFormat;
  const chip=(text,look='')=>make('span','test-chip '+look,text),titles=new Map(),full=new Set();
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
  const resultChip=row=>row.due?chip('Retest','is-warning'):row.test.result==='pass'?chip('\u2713 Pass','is-good'):chip('\u00d7 Fail','is-bad');
  // Why a test that was not withdrawn is not marked on the board: 'later', because another one took its place; 'loose', on
  // a large net, because nothing that it was tested from counts now; or ''.
  function hiddenBy(row){
   if(row.shown||row.due||row.state==='withdrawn')return '';
   if(row.state==='retest'||!rules.netOf(row.test.padIds.at(-1)).large)return 'later';
   const after=rows.slice(rows.indexOf(row)+1).filter(one=>one.netId===row.netId&&(one.state==='pass'||one.state==='fail'));
   return [...row.pins].every(pin=>pin===row.from||after.some(one=>one.from!==pin&&one.pins.has(pin)))?'later':'loose';
  }

  // --- One test in a list ---
  function item(row){
   const {test}=row,{name,what}=describe(row),{id}=test,why=hiddenBy(row);
   const openIt=button('',()=>details(id,openIt),'test-open'),rename=button(name,()=>startRename(id,rename),'test-name');
   openIt.dataset.key='open '+id;openIt.setAttribute('aria-label',`Details: ${name}, ${what}, ${row.due?'retest':test.result}`);
   rename.dataset.key='name '+id;rename.title='Rename';rename.setAttribute('aria-label','Rename '+name);
   const small=make('span','test-item-small',[day(test.testedAt,true),{later:'Replaced by a later test',loose:'Does not count now'}[why],test.note].filter(Boolean).join(' \u00b7 ')),more=button('',()=>{if(!full.delete(id))full.add(id);clip();},'test-link test-more');
   more.dataset.key='more '+id;more.hidden=true;small.dataset.test=id;
   const el=make('li','test-item',openIt,make('div','test-item-top',rename,resultChip(row)),make('div','',what),small,more);
   if(only===id)el.setAttribute('aria-current','true');
   return el;
  }
  // A long note is cut short, with a button that opens it in place. It depends on the width, so it is measured.
  function clip(){
   for(const small of [...el.querySelectorAll('.test-item-small'),...netEl.querySelectorAll('.test-item-small')]){
    if(!small.clientHeight)continue;
    const more=small.nextElementSibling,on=full.has(small.dataset.test);small.classList.remove('is-full');
    more.hidden=small.scrollHeight<=small.clientHeight+1;small.classList.toggle('is-full',on&&!more.hidden);
    more.textContent=on?'Show less':'Show more';more.setAttribute('aria-expanded',String(on));
   }
  }

  // --- The lists ---
  const el=make('div','test-list'),netEl=make('div','net-tests');netEl.hidden=true;
  const wide=new ResizeObserver(()=>requestAnimationFrame(clip));wide.observe(el);wide.observe(netEl);
  const lists=[{el,key:'',limit:FIRST},{el:netEl,key:'',limit:FIRST}];let net=null,noted=false;
  function draw(){
   if(renaming)return;
   const live=rows.filter(row=>row.state!=='withdrawn').reverse(),own=net===null?[]:live.filter(row=>row.netId===net);
   netEl.hidden=!own.length;
   fill(lists[0],live,shown=>{
    if(!live.length)return [make('div','test-none',make('b','','No tests yet'),make('p','muted','Select a connection on the board, then press Test this net.'),button('Go to Connection details',goToBoard))];
    const {verified,failed,retest}=rules.count(rows);
    return [make('div','test-chips',chip(verified+' verified','is-good'),chip(failed+' failed','is-bad'),...(retest?[chip(retest+' to retest','is-warning')]:[])),
     ...(retest&&!noted?[make('div','test-info is-warning','The board data for a net has changed since it was tested, so it is not shown in green. Test it again.')]:[]),...shown];
   },noted);
   fill(lists[1],own,shown=>own.length?[make('h3','','Tests on this net'),...shown]:[]);
  }
  // Written again only when something in it is different, so that a button is never replaced under the pointer.
  function fill(list,all,around,...also){
   const seen=all.slice(0,list.limit),key=JSON.stringify([seen.map(row=>[row.test.id,describe(row).name,describe(row).what,row.test.note,row.state,row.due,hiddenBy(row),row.test.id===only]),all.length,rules.count(rows),...also]);
   if(key===list.key)return;list.key=key;
   const left=all.length-seen.length,add=button(`Show ${Math.min(left,MORE)} more`,()=>{list.limit+=MORE;draw();},'test-add');add.dataset.key='add';
   swap(list.el,around([make('ul','',...seen.map(item)),...(left?[add]:[])]));clip();
  }

  // --- Renaming, in place ---
  function startRename(id,from){
   const row=rows.find(one=>one.test.id===id);if(!row||renaming)return;
   const input=make('input');input.type='text';input.value=row.test.name||describe(row).title;input.maxLength=F.LIMITS.name;input.autocomplete='off';input.setAttribute('aria-label','Name of the test');
   renaming=id;from.replaceWith(input);input.focus();input.select();
   const done=(keep,back)=>{
    if(renaming!==id)return;renaming=null;
    const now=F.cleanName(input.value),name=now&&now!==describe(row).title?now:null,changed=keep&&name!==row.test.name;
    input.replaceWith(from);if(back)from.focus({preventScroll:true});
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
  function details(id,from){
   const row=rows.find(one=>one.test.id===id);if(!row)return;
   const {test}=row,{name,what,pads}=describe(row),[look,...words]=meaning(row),again=row.due&&test.padIds.some(rules.netOf),onBoard=row.state==='pass'||row.state==='fail';
   open(from,name,what,[make('div','test-chips',resultChip(row)),make('p','test-when',day(test.testedAt,true)),...(test.note?[make('p','test-note-text',test.note)]:[]),
    ...(test.scope!=='net'&&pads.length>NAMED?[make('p','test-pads',make('b','','Pads: '),pads.map(padName).join(', '))]:[]),make('div','test-info '+look,...words)],[
    button('Withdraw this test',()=>{close();amend(id,{withdrawnAt:new Date().toISOString()}).then(problem=>{if(!problem)say('Withdrawn. It stays in the history.');});}),
    ...(onBoard?[button('Show it on the board',()=>{close();showOne(id);},'is-primary')]:[]),
    ...(again?[button('Test it again',()=>{close();testAgain(row);},'is-primary')]:[])]);
  }

  return Object.freeze({el,netEl,describe,details,
   // now: what review() makes of the project's tests. one: the ID of the test that is shown by itself, or null.
   // inView: the ID of the net that is selected, or null. told: the note about changed board data is showing.
   update(now,one,inView,told){if(rows===now&&only===one&&net===inView&&noted===told)return;if(net!==inView)lists[1].limit=FIRST;rows=now;only=one;net=inView;noted=told;draw();},
   reset(){renaming=null;full.clear();for(const list of lists)list.limit=FIRST;}
  });
 }
 window.PCBTestList=Object.freeze({create,swap});
})();
