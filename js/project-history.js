// The history of a project (issue #283), in the Project tab: one heading for each day, the newest first, and one line for
// each net that was tested on it. Withdrawn tests stay here.
//
// The tests themselves say when they were made and withdrawn, so only other events have entries of their own, which
// js/backup-format.js checks. Names come from storage and files, so they only reach the page as text.
// Classic script: defines window.PCBProjectHistory.
(function(){
 'use strict';
 const FIRST=100,MORE=200;       // how many lines are shown at first, and how many each press adds
 const RUN=3;                    // this many passes in a row become one line that opens
 const KINDS={pass:'Pass',fail:'Fail',folder:'Project'},FILTERS={all:'Show everything',pass:'Passes',fail:'Failures'};
 const EVENTS={created:()=>'Project created',renamed:({name})=>`Project renamed to \u201c${name}\u201d`,boardDataNoted:()=>'Note about changed board data dismissed'};

 // describe(row): from js/test-list.js. openCard(id): opens a test in the list. showOne(id): shows one test by itself on the board, or all again.
 function create({describe,openCard,showOne}){
  const {make,button,drawing,day:date}=window.PCBWindow,{swap}=window.PCBTestList;
  const el=make('div','project-history'),bar=make('div','history-filter'),list=make('div','history-lines'),opened=new Set();
  let filter='all',limit=FIRST,item=null,rows=[],only=null,drawn='',stale=false;
  // Writing dates is slow, and each one is needed many times.
  const dates=new Map(),day=(iso,time)=>{const key=iso+(time?' time':'');if(!dates.has(key))dates.set(key,date(iso,time));return dates.get(key);};
  bar.setAttribute('role','group');bar.setAttribute('aria-label','Filter the history');
  for(const [kind,label] of Object.entries(FILTERS)){
   const one=button(kind==='all'?'All':'',()=>{filter=filter===kind?'all':kind;limit=FIRST;draw();},'is-'+kind);one.dataset.kind=kind;one.title=label;one.setAttribute('aria-label',label);
   if(kind!=='all')one.append(drawing(kind));bar.append(one);
  }
  el.append(bar,list);

  const time=iso=>new Date(iso).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  const plural=(n,word)=>n?`${n} ${word}`:'';
  // A line: {at, icon, name, extra, sub, after, gone, act, key, open, kids}. act is 'show', 'details', 'open' or nothing.
  function lineOf(row){
   const {test,due}=row,{name,what}=describe(row),gone=row.state==='withdrawn';
   return {at:test.testedAt,icon:test.result,name,sub:what,named:Boolean(test.name),after:gone?'Withdrawn '+day(test.withdrawnAt,true):due?'Board data changed: retest':'',gone,due,act:gone?'':row.state==='retest'?'details':'show',key:test.id,on:only===test.id,whole:test.scope==='net'};
  }
  function lines(){
   const all=item.history.map(({id,type,createdAt,details})=>({at:createdAt,icon:'folder',name:EVENTS[type](details||{}),key:'event '+id})),nets=new Map();
   for(const row of rows){const key=day(row.test.testedAt)+'|'+(row.netId??row.test.traceId??row.test.id);if(!nets.has(key))nets.set(key,[]);nets.get(key).unshift(row);}
   for(const [key,tests] of nets){
    // Filtered by result, each test has a line of its own.
    if(tests.length===1||filter!=='all'){all.push(...tests.map(lineOf));continue;}
    const live=tests.filter(row=>row.state!=='withdrawn'),failed=live.filter(row=>row.test.result==='fail');
    const fixed=row=>live.slice(0,live.indexOf(row)).some(next=>next.test.result==='pass'&&(next.test.scope==='net'||[...row.pins].every(pin=>next.pins.has(pin))));
    all.push({at:tests[0].test.testedAt,icon:failed.some(row=>!fixed(row))?'fail':live.length?'pass':tests[0].test.result,gone:!live.length,name:describe(tests[0]).title,
     extra:[plural(failed.length,'failed'),plural(live.length-failed.length,'passed'),plural(tests.length-live.length,'withdrawn')].filter(Boolean).join(', '),act:'open',key,open:opened.has(key),kids:(opened.has(key)?tests:failed).map(lineOf)});
   }
   return fold(all.filter(line=>filter==='all'||line.icon===filter).sort((a,b)=>a.at<b.at?1:a.at>b.at?-1:0));
  }
  function fold(all){
   if(filter!=='all')return all;
   const out=[],plain=line=>line.icon==='pass'&&!line.gone&&!line.due&&!line.kids;
   for(let from=0;from<all.length;){
    let to=from;while(to<all.length&&plain(all[to])&&day(all[to].at)===day(all[from].at))to++;
    if(to-from<RUN){out.push(all[from++]);continue;}
    const run=all.slice(from,to),key='run '+run.at(-1).key;from=to;
    out.push({at:run[0].at,icon:'pass',name:`${run.length} ${run.every(line=>line.whole)?'nets':'tests'} passed`,act:'open',key,open:opened.has(key),kids:opened.has(key)?run.map(line=>({...line,inRun:true})):[]});
   }
   return out;
  }

  function draw(){
   for(const one of bar.children)one.setAttribute('aria-pressed',String(one.dataset.kind===filter));
   const all=lines(),seen=all.slice(0,limit),key=JSON.stringify([filter,seen,all.length]);if(key===drawn)return;drawn=key;
   const nodes=[];let last='';
   for(const line of seen){const on=day(line.at);if(on!==last){last=on;nodes.push(make('h3','history-day',on));}nodes.push(...write(line));}
   if(all.length>limit){const more=button('Show earlier',()=>{limit+=MORE;draw();},'test-add');more.dataset.key='more';nodes.push(more);}
   swap(list,nodes.length?nodes:[make('p','muted',filter==='all'?'Nothing in the history yet.':`No ${FILTERS[filter].toLowerCase()} in the history.`)]);
  }
  function write(line,kid=false){
   const {act,key}=line,icon=make('span','history-icon is-'+line.icon,drawing(line.icon)),words=make('span','history-words'),when=make('time','',time(line.at)),inGroup=kid&&!line.inRun;
   icon.setAttribute('role','img');icon.setAttribute('aria-label',KINDS[line.icon]);icon.title=KINDS[line.icon];when.dateTime=line.at;
   // Under the line of its net, a test has the net's name already.
   const main=make('span','history-main',...(inGroup?[make('span','history-sub',line.named?line.name+' \u00b7 '+line.sub:line.sub)]:[make('b','',line.name),...(line.extra?[make('span','muted',' \u00b7 '+line.extra)]:[]),...(line.sub?[make('span','history-sub',line.sub)]:[])]));
   words.append(main);if(line.after)words.append(make('span','history-sub',line.after));
   const el=act?button('',()=>press(line),''):make('div');el.className='history-line'+(line.gone?' is-gone':'')+(line.inRun?' is-run':inGroup?' is-kid':'');el.append(when,icon,words);
   if(act){el.dataset.key=key;if(act!=='open'){el.title=act==='show'?'Show on the board':'Details';if(act==='show')el.setAttribute('aria-current',String(line.on));}}
   if(act==='open'){el.setAttribute('aria-expanded',String(line.open));el.append(make('span','history-more',drawing('open')));}
   return [el,...(line.kids||[]).flatMap(one=>write(one,true))];
  }
  function press({act,key,on}){
   if(act==='details')openCard(key);
   else if(act==='show')showOne(on?null:key);
   else{if(!opened.delete(key))opened.add(key);draw();}
  }
  return Object.freeze({el,
   // project: the open project. now and one: as for js/test-list.js.
   update(project,now,one){if(item?.history===project.history&&rows===now&&only===one)return;item=project;rows=now;only=one;stale=true;if(!el.hidden)this.show();},
   // It is only written while it is in view.
   show(){if(stale){stale=false;draw();}},
   reset(){opened.clear();filter='all';limit=FIRST;}
  });
 }
 window.PCBProjectHistory=Object.freeze({create});
})();
