// The guided continuity test (issue #283): one probe stays on the first pad, and the app says which pad to touch next with
// the other. It has the test in Connection details, the marks beside the connected pads, and those over the board.
//
// Each result is put in the open project at once, as one that is not saved as a test yet, so it is still there after the
// app is closed. The rules for what a finished test becomes are in js/continuity.js. It measures nothing itself.
//
// view is what js/loupe.js lets it see and do, so it knows nothing about how a board is drawn. Names come from board data
// and notes from storage, so they only reach the page as text.
// Classic script: defines window.PCBGuidedTest.
(function(){
 'use strict';
 const FIRST='#5fd4ff',NEXT='#ff9d00',BAD='#ff3b4e',GOOD={green:'#7dff5a',black:'#2fff6e',white:'#00a63c'};
 const TICK='M-5 0l3.5 4 6.5-8',CROSS='M-4-4l8 8m0-8l-8 8';
 const DOUBLE_MS=400;            // a double click must not act twice
 const SLIDE_MS=300;
 const MANY_MARKS=300;           // with more than this in view, they are all drawn close to their pads
 const SVG='http://www.w3.org/2000/svg';
 const draw=(tag,attributes={},...content)=>{const el=document.createElementNS(SVG,tag);for(const [name,value] of Object.entries(attributes))el.setAttribute(name,value);el.append(...content);return el;};

 // project(): the open project's item, or null. edit(apply,tests): changes it and saves it. ask(opener,title,text,actions):
 // a window with a question; an action is [text, what it does, look]. inView(): Connection details is showing.
 function create({view,project,edit,ask,say,inView}){
  const {make,button,count}=window.PCBWindow,at=id=>document.getElementById(id);
  const panel=at('testPanel'),list=at('connectedPads'),layer=at('testMarks'),body=at('connectionBody');
  const F=window.PCBBackupFormat,rules=window.PCBContinuity.create(view.board),rows=new Map(view.board.pads.map(pad=>[pad.id,pad]));
  // open: the test is showing. chosen: a first pad that has no results yet. jump: the pin that the user asked for.
  let open=false,chosen=null,jump=null,tapped=-Infinity,lit=null,padRows=new Map(),reviewed={tests:null,rows:[]},turned='',followed='',slide=0;

  // --- The connection in view ---
  const netOfLine=new Map();
  function netOf({line,dot}){
   if(dot&&rules.netOf(dot))return rules.netOf(dot);
   if(!netOfLine.has(line)){const pad=view.pads(line).find(pad=>rules.netOf(pad.id));netOfLine.set(line,pad?rules.netOf(pad.id):null);}
   return netOfLine.get(line);
  }
  const sideOf=padId=>view.sideOf(rows.get(padId).layer);
  // A pin through the board has a pad on each side. The one on the side in view is the one to mark.
  const padOn=(net,pin,side=view.side())=>{const ids=net.pins.get(pin);return ids.find(id=>sideOf(id)===side)||ids[0];};
  const nameOf=padId=>{const {name,pinInfo}=rows.get(padId),pin=String(pinInfo||'').replace(/\s*\(/,' (').replace(/\s+/g,' ').trim();return pin?`${name} pin ${pin}`:name;};
  const pinName=(net,pin)=>nameOf(net.pins.get(pin)[0]);
  const sideName=padId=>view.sideName(sideOf(padId)).toLowerCase()+' side';
  // The test of the connection in view: {net, entry, start, marks, skipped}, or null. marks has 'good' or 'bad' for each
  // pin that has a result. entry is what the project has of it, or null.
  function current(){
   const item=project(),selected=item&&view.selection();if(!selected)return null;
   const net=netOf(selected);if(!net)return null;
   const entry=item.unsavedTests.find(one=>rules.netOf(one.start)?.id===net.id)||null,key=selected.line+'\n'+selected.dot;
   if(chosen&&chosen.key!==key)chosen=null;
   const start=net.pinOf.get(entry?.start??chosen?.pad??selected.dot)??[...net.pins.keys()][0],marks=new Map(),skipped=[];
   for(const [ids,mark] of [[entry?.good||[],'good'],[entry?.bad||[],'bad']])for(const id of ids){const pin=net.pinOf.get(id);if(pin!==undefined&&pin!==start)marks.set(pin,mark);}
   for(const id of entry?.skipped||[]){const pin=net.pinOf.get(id);if(pin!==undefined&&pin!==start&&!marks.has(pin))skipped.push(pin);}
   return {net,entry,start,marks,skipped,key,line:selected.line};
  }
  const isOpen=()=>open&&Boolean(project())&&inView();
  const results=()=>{const {tests}=project();if(reviewed.tests!==tests)reviewed={tests,rows:rules.review(tests)};return reviewed.rows;};

  // The pads that have no result yet, the closest to the first pad first: those on its own side of the board, then the
  // others. Pads that were tested back to it before go after those, and the skipped ones last.
  function queue({net,start,marks,skipped}){
   const from=padOn(net,start),side=sideOf(from),a=view.box(from),before=new Set();
   for(const {test,netId,state} of results())if(netId===net.id&&(state==='pass'||state==='fail')&&test.padIds.some(id=>net.pinOf.get(id)===start))for(const id of test.padIds)before.add(net.pinOf.get(id));
   return [...net.pins.keys()].filter(pin=>pin!==start&&!marks.has(pin)).map(pin=>{
    const id=padOn(net,pin,side),b=view.box(id);
    return {pin,order:[skipped.indexOf(pin),before.has(pin)?1:0,sideOf(id)===side?0:1,a&&b?Math.hypot(a.x-b.x,a.y-b.y):0]};
   }).sort((a,b)=>{const n=a.order.findIndex((value,i)=>value!==b.order[i]);return n<0?0:a.order[n]-b.order[n];}).map(({pin})=>pin);
  }
  const nextOf=test=>jump!==null&&jump!==test.start&&test.net.pins.has(jump)?jump:queue(test)[0]??null;

  // --- What the user does ---
  // Puts the results of this net in the project, in place of those it had.
  function keep({net,key},{start,marks,skipped,note}){
   const padsOf=want=>[...marks].filter(([,mark])=>mark===want).map(([pin])=>padOn(net,pin)),pad=padOn(net,start);
   const entry={start:pad,good:padsOf('good'),bad:padsOf('bad'),skipped:skipped.map(pin=>padOn(net,pin)),note:F.cleanNote(note)};
   chosen={key,pad};
   const worthKeeping=entry.good.length+entry.bad.length+entry.skipped.length||entry.note;
   return edit(({unsavedTests})=>({unsavedTests:[...unsavedTests.filter(one=>rules.netOf(one.start)?.id!==net.id),...(worthKeeping?[entry]:[])]}));
  }
  const tooSoon=()=>{const now=performance.now(),soon=now-tapped<DOUBLE_MS;if(!soon)tapped=now;return soon;};
  function mark(result){
   const test=current(),pin=test&&isOpen()?nextOf(test):null;if(pin===null||tooSoon())return;
   setMark(test,pin,result);
  }
  function setMark(test,pin,result){
   const marks=new Map(test.marks);marks.delete(pin);if(result)marks.set(pin,result);
   jump=null;keep(test,{...test,marks,skipped:test.skipped.filter(one=>one!==pin),note:note.value});
  }
  function skip(){
   const test=current(),pin=test&&nextOf(test);if(pin===null||!test||test.marks.has(pin))return;
   jump=null;keep(test,{...test,skipped:[...test.skipped.filter(one=>one!==pin),pin],note:note.value});
  }
  function save(marks=current()?.marks){
   const test=current();if(!test||!marks.size)return;
   const padsOf=want=>[...marks].filter(([,mark])=>mark===want).map(([pin])=>padOn(test.net,pin)),testedAt=new Date().toISOString(),text=F.cleanNote(note.value);
   const made=rules.results({start:padOn(test.net,test.start),good:padsOf('good'),bad:padsOf('bad')}).map(one=>({id:view.newId(),...one,note:text,testedAt,withdrawnAt:null}));
   if(project().tests.length+made.length>F.LIMITS.tests){say('This project has as many tests as it can hold. Create another project to go on.');return;}
   const bad=made.filter(one=>one.result==='fail').length,good=padsOf('good').length;
   jump=null;chosen={key:test.key,pad:padOn(test.net,test.start)};note.value='';
   edit(({unsavedTests})=>({unsavedTests:unsavedTests.filter(one=>rules.netOf(one.start)?.id!==test.net.id)}),made).then(problem=>{
    if(!problem)say(made[0].scope==='net'?'Saved. The whole net passed.':bad?`Saved: ${bad} failed${good?`, ${good} checked`:''}.`:`Saved: ${good} checked.`);
   });
  }
  function askForRest(){
   const test=current();if(!test)return;
   const left=test.net.pins.size-1-test.marks.size;
   ask(rest,'Mark the rest as checked?',[make('p','',`This says that you tested the other ${count(left,'pad')} on `,make('b','',view.title()),` on the real board and that ${left===1?'it':'each one'} checked out. Pads you marked as failed stay failed.`)],[
    ['Yes, they checked out',()=>{const now=current();if(now?.net!==test.net)return;save(new Map([...now.net.pins.keys()].filter(pin=>pin!==now.start).map(pin=>[pin,now.marks.get(pin)||'good'])));},'is-pass']]);
  }
  // Results are for pads tested back to the first one. If the new first pad was itself good, the other good ones are
  // joined to it too. Any other result says nothing about it, so the user chooses what becomes of those.
  function changeStart(pin){
   const test=current();if(!test||!test.net.pins.has(pin)||pin===test.start)return;
   const good=[...test.marks].filter(([,mark])=>mark==='good').map(([pin])=>pin),carried=test.marks.get(pin)==='good'?[test.start,...good.filter(one=>one!==pin)]:[];
   const lost=test.marks.size-(carried.length?good.length:0);
   const change=()=>{const now=current();if(now?.net!==test.net)return;jump=null;keep(now,{start:pin,marks:new Map(carried.map(one=>[one,'good'])),skipped:now.skipped.filter(one=>one!==pin),note:note.value});};
   if(!lost){change();return;}
   ask(first,'Keep the probe on another pad?',[make('p','',`${count(lost,'result')} that you have not saved ${lost===1?'was':'were'} tested back to `,make('b','',pinName(test.net,test.start)),`, so ${lost===1?'it does':'they do'} not count for `,make('b','',pinName(test.net,pin)),'.')],[
    ['Save the results first',()=>{save();chosen={key:test.key,pad:padOn(test.net,pin)};refresh();}],['Clear and change',change,'is-danger']]);
  }

  // --- The panel. Its parts stay the same ones, so the focus is never lost ---
  const chips=make('div','test-chips'),retest=make('div','test-info is-warning',make('b','','Board data changed: retest'),make('p','','The app\u2019s data for this net has changed since a test on it, for example because a mistake in it was corrected. The result may no longer be valid. Test it again to be sure.'));
  const begin=button('',()=>{open=true;jump=null;refresh();(next.hidden?saveButton:good).focus({preventScroll:true});},'is-primary test-begin');
  const first=make('select'),nextName=make('b'),nextChips=make('span','test-chips'),turn=button('Turn the board over',()=>{const test=current(),pin=test&&nextOf(test);if(pin!==null&&test)view.turnTo(sideOf(padOn(test.net,pin)));},'test-wide');
  const good=button('\u2713 Good',()=>mark('good'),'is-pass test-grow'),bad=button('\u00d7 Fail',()=>mark('bad'),'is-danger test-grow'),skipButton=button('Skip',skip);
  const nextLine=make('div','test-next-name',make('i','test-dot is-next'),nextName,nextChips);nextLine.setAttribute('role','status');
  const next=make('div','test-next',make('div','muted','Now touch the other probe to'),nextLine,turn,make('div','test-row',good,bad,skipButton));
  const allDone=make('div','test-info is-good','Every pad on this net has been tested.');allDone.setAttribute('role','status');
  const fill=make('i'),bar=make('div','test-bar',fill),progress=make('p','muted'),note=make('input');
  const saveButton=button('',()=>save(),'test-grow'),rest=button('Mark the rest as checked',askForRest,'test-link');
  const box=make('div','test-box',make('div','test-row',make('b','test-grow','Continuity test'),button('Close test',()=>{open=false;jump=null;refresh();begin.focus({preventScroll:true});})),
   make('label','test-field',make('span','',make('i','test-dot is-first'),'Keep one probe on'),first),next,allDone,bar,progress,make('label','test-field',make('span','','Note (optional)'),note),make('div','test-row',saveButton),rest);
  bar.setAttribute('aria-hidden','true');note.type='text';note.maxLength=F.LIMITS.note;note.autocomplete='off';first.id='testFirstPad';note.id='testNote';begin.id='testBegin';saveButton.id='testSave';rest.id='testRest';
  panel.replaceChildren(chips,retest,begin,box);
  first.addEventListener('change',()=>{changeStart(first.value);refresh();});
  note.addEventListener('change',()=>{const test=current();if(test&&F.cleanNote(note.value)!==(test.entry?.note||''))keep(test,{...test,note:note.value});});
  const chip=(text,look='')=>make('span','test-chip '+look,text);

  let filledFor=null,noteFor=null;
  function drawPanel(test){
   panel.hidden=!test;body.classList.toggle('is-testing',Boolean(test)&&isOpen());if(!test)return;
   const {net,start,marks}=test,on=isOpen(),status=rules.status(results(),net.id),total=net.pins.size,done=marks.size+1,failed=[...marks.values()].filter(one=>one==='bad').length;
   chips.replaceChildren(...(!status.tested?[chip('Not tested')]:status.whole?[chip('\u2713 Whole net verified','is-good')]:[...(status.failed?[chip('\u00d7 Has a failed test','is-bad')]:[]),...(status.part?[chip('Partly verified','is-good')]:[])]),...(status.retest?[chip('Retest','is-warning')]:[]));
   retest.hidden=!status.retest;begin.hidden=on;box.hidden=!on;
   begin.textContent=marks.size?`Carry on testing this net: ${done} of ${count(total,'pad')}`:'Test this net';
   if(noteFor!==net.id||(document.activeElement!==note&&test.entry)||!note.value){noteFor=net.id;note.value=test.entry?.note||'';}
   if(!on)return;
   // A ground net can have over a thousand pads, so the choices are made once for each net.
   if(filledFor!==net){filledFor=net;first.replaceChildren(...[...net.pins.keys()].map(pin=>{const option=make('option','',pinName(net,pin));option.value=pin;return option;}));}
   first.value=start;
   const pin=nextOf(test),within=next.contains(document.activeElement);next.hidden=pin===null;allDone.hidden=pin!==null;
   if(pin!==null){
    const pad=padOn(net,pin),here=sideOf(pad)===view.side(),result=marks.get(pin),words=pinName(net,pin);
    if(nextName.textContent!==words)nextName.textContent=words;
    nextChips.replaceChildren(...(result?[result==='bad'?chip('\u00d7 Failed','is-bad'):chip('\u2713 Checked','is-good')]:[]),...(sideOf(pad)!==sideOf(padOn(net,start))?[chip(view.sideName(sideOf(pad))+' side')]:[]));
    turn.hidden=here;skipButton.disabled=Boolean(result)||total-done<2;
   }else if(within)saveButton.focus({preventScroll:true});
   fill.style.width=done/total*100+'%';progress.replaceChildren(`${done} of ${count(total,'pad')}`,...(failed?[', ',make('span','is-bad',`${failed} failed`)]:[]));
   saveButton.disabled=!marks.size;saveButton.classList.toggle('is-danger',failed>0);saveButton.classList.toggle('is-pass',!failed);
   saveButton.textContent=!marks.size?'Save test':failed?`Save test: \u00d7 ${failed} failed${marks.size>failed?`, ${marks.size-failed} checked`:''}`:'Save test: \u2713 Pass';
   rest.hidden=done>=total;
  }

  // --- The list of connected pads. js/loupe.js writes it again whenever another connection is shown ---
  function readList(){padRows=new Map([...list.querySelectorAll('tr[data-dot]')].map(row=>[row.dataset.dot,row]));}
  function drawList(test){
   if(!padRows.values().next().value?.isConnected)readList();    // it has just been written again
   if(!test||!isOpen()){
    for(const row of padRows.values()){row.classList.remove('is-tested');row.querySelector('.test-state')?.remove();const name=row.querySelector('button.test-link');if(name)name.replaceWith(make('strong','',name.textContent));}
    return;
   }
   const {net,start,marks}=test;
   for(const [id,row] of padRows){
    const pin=net.pinOf.get(id);if(pin===undefined)continue;
    const cell=row.children[1],strong=cell.querySelector('strong');
    // A button, so that a pad can be chosen with the keyboard too.
    if(strong){const name=make('button','test-link',strong.textContent);name.title='Show on the board, and test it next';strong.replaceWith(name);}
    const result=pin===start?'first':marks.get(pin),words={first:'\u2713 First pad',good:'\u2713 Checked',bad:'\u00d7 Failed'}[result]||'';
    row.classList.toggle('is-tested',Boolean(result));let state=row.querySelector('.test-state');
    if(!words)state?.remove();
    else{if(!state){state=make('span','test-state');cell.append(state);}if(state.textContent!==words)state.textContent=words;state.classList.toggle('is-bad',result==='bad');}
   }
   // The first pad is at the top of the list.
   const table=list.querySelector('tbody'),top=net.pins.get(start).map(id=>padRows.get(id)).filter(Boolean);
   if(table&&top.some((row,n)=>table.children[n]!==row))table.prepend(...top);
  }

  // --- The marks over the board, in the pixels of the board area ---
  function drawMarks(test){
   if(!layer)return;
   const on=Boolean(test)&&isOpen(),glow=lit&&project()&&test?.net.pinOf.has(lit)&&view.box(lit);
   layer.style.display=on||glow?'block':'none';if(!on&&!glow){layer.replaceChildren();return;}
   const frame=view.frame(),place=id=>{const b=view.box(id);return b&&{id,round:b.round,x:(b.x-frame.x)*frame.scale+frame.width/2,y:(b.y-frame.y)*frame.scale+frame.height/2,w:b.width*frame.scale,h:b.height*frame.scale};};
   const parts=[],{theme}=view,green=GOOD[theme()]||GOOD.green,other=id=>sideOf(id)!==view.side();
   const text=(x,y,words,colour,anchor='middle')=>draw('text',{x,y,'text-anchor':anchor,fill:colour},words);
   if(on){
    const {net,start,marks}=test,nextPin=nextOf(test),inside=p=>p&&p.x>-60&&p.y>-60&&p.x<frame.width+60&&p.y<frame.height+60;
    const spot=pin=>({pin,...place(padOn(net,pin))}),done=[...marks.keys()].filter(pin=>pin!==nextPin).map(spot).filter(p=>inside(p)&&!other(p.id)),from=spot(start),to=nextPin===null?null:spot(nextPin);
    const shown=[from,...done,...(to?[to]:[])],crowded=done.length>MANY_MARKS,apart=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),near=p=>shown.reduce((least,q)=>q===p?least:Math.min(least,apart(p,q)),Infinity);
    const nearest=p=>shown.reduce((found,q)=>q!==p&&(!found||apart(p,q)<apart(p,found))?q:found,null);
    // Each pad that has a result is filled in, and one that failed has a red square with a cross.
    const filled=(p,colour)=>draw('rect',{x:p.x-p.w/2,y:p.y-p.h/2,width:p.w,height:p.h,rx:p.round?p.w/2:0,fill:colour});
    const crossed=p=>{const size=Math.max(14,Math.min(30*frame.scale,30));return draw('g',{class:'test-cross',transform:`translate(${p.x} ${p.y}) scale(${size/30})`},draw('rect',{x:-15,y:-15,width:30,height:30,rx:4}),draw('path',{d:'M-7-7l14 14m0-14l-14 14'}));};
    if(!other(from.id))parts.push(filled(from,theme()==='white'?'#111':'#fff'));
    for(const p of [...done,...(to&&marks.has(nextPin)&&!other(to.id)?[to]:[])])parts.push(filled(p,marks.get(p.pin)==='bad'?'#d3122a':green),...(marks.get(p.pin)==='bad'?[crossed(p)]:[]));
    const others=[...net.pins.keys()].map(pin=>padOn(net,pin)).filter(id=>!other(id));
    // A green tick to the left of the next pad and a red cross to its right, moved out past any other pad of the net.
    const choice=(p,half)=>{
     const beside=others.filter(id=>id!==p.id).map(place).filter(q=>q&&Math.abs(q.x-p.x)<240&&Math.abs(q.y-p.y)<q.h/2+15);
     return [[-1,'good',TICK,'Good'],[1,'bad',CROSS,'Fail']].map(([way,result,path,words])=>{
      let far=half+22;while(far<160&&beside.some(q=>Math.abs(q.x-(p.x+way*far))<q.w/2+15))far+=4;
      return draw('g',{class:'test-choice is-'+result,'data-result':result,transform:`translate(${p.x+way*far} ${p.y})`},draw('title',{},words),draw('circle',{class:'test-area',r:matchMedia('(pointer:coarse)').matches?22:14}),draw('circle',{class:'test-face',r:11}),draw('path',{d:path}));
     });
    };
    const ring=(p,colour,kind,label='',up=false)=>{
     const far=other(p.id),want=Math.max(label?15:10,Math.hypot(p.w,p.h)/2+5),again=kind==='next'&&marks.get(p.pin)==='bad',tight=!again&&(kind==='done'&&crowded||near(p)<want*2+6),bw=p.w+3,bh=p.h+3,r=tight?bh/2:again?Math.max(want,25):want;
     const shape=(more,look)=>tight?draw('rect',{x:p.x-bw/2-more,y:p.y-bh/2-more,width:bw+2*more,height:bh+2*more,rx:4+more,...look}):draw('circle',{cx:p.x,cy:p.y,r:r+more,...look});
     const line=(stroke,width)=>shape(0,{fill:'none',stroke,'stroke-width':width,...(far?{'stroke-dasharray':'7 5'}:{})}),group=draw('g',{class:'test-mark is-'+kind});
     if(kind==='next')group.append(shape(4,{class:'test-halo',fill:colour,'fill-opacity':.45,stroke:colour,'stroke-width':7,'stroke-opacity':.6}),...choice(p,tight?bw/2:r));
     if(!(tight&&kind==='done'&&marks.get(p.pin)==='bad'))group.append(line('#000',tight?6:label?9:7),line(colour,tight?3.5:label?5:3.5));
     if(label){
      const words=`${label}: ${pinName(net,p.pin)}${far?` (${sideName(p.id)})`:''}`,half=words.length*4.3,above=up?p.y-r-30>0:p.y+r+30>frame.height;
      group.append(text(Math.max(half,Math.min(frame.width-half,p.x)),above?p.y-r-12:p.y+r+23,words,kind==='next'?'#ffb63d':FIRST));
     }
     return group;
    };
    // The two names go on opposite sides, away from whatever is close by.
    const up=!to||from.y<=to.y,awayFrom=(p,otherwise)=>{const q=nearest(p);return q&&apart(p,q)<45?p.y<=q.y:otherwise;};
    parts.push(...done.map(p=>ring(p,marks.get(p.pin)==='bad'?BAD:green,'done')),ring(from,FIRST,'first','First pad',awayFrom(from,up)));
    if(to)parts.push(ring(to,NEXT,'next','Next',awayFrom(to,!up)));
   }
   if(glow){
    const p=place(lit),r=Math.max(20,Math.hypot(p.w,p.h)/2+6),left=p.x>frame.width/2,dash=other(lit)?{'stroke-dasharray':'7 5'}:{};
    parts.push(draw('g',{class:'test-lit'},draw('circle',{class:'test-lit-pulse',cx:p.x,cy:p.y,r}),draw('circle',{cx:p.x,cy:p.y,r,...dash}),text(p.x+(left?-1:1)*(r+11),p.y+5,nameOf(lit)+(other(lit)?` (${sideName(lit)})`:''),'#fff',left?'end':'start')));
   }
   layer.replaceChildren(...parts);
  }
  // Turns the board over when the next pad is on the other side. Once for each next pad, so the user can turn it back.
  // It says whether it did, as the change of side has then drawn everything again.
  function turnToNext(test){
   const pin=test&&isOpen()?nextOf(test):null,key=pin===null?'':[test.net.id,test.start,pin].join('\n');
   if(key===turned)return false;
   turned=key;if(pin===null)return false;
   const goal=sideOf(padOn(test.net,pin));if(goal===view.side())return false;
   view.turnTo(goal);return true;
  }
  // Moves the view only if the next pad or the first is out of it, is too small to make out, or they are too close.
  function follow(test){
   const pin=test&&isOpen()?nextOf(test):null,key=pin===null?'':[test.net.id,test.start,pin,view.side()].join('\n');
   if(key===followed)return;followed=key;cancelAnimationFrame(slide);if(!key)return;
   const f=view.frame(),a=view.box(padOn(test.net,test.start)),b=view.box(padOn(test.net,pin));if(!a||!b||!f.scale)return;
   const w=f.width/f.scale,h=f.height/f.scale,gap=Math.hypot(a.x-b.x,a.y-b.y)*f.scale,edge=Math.max(w*.05,58/f.scale);
   const out=p=>Math.abs(p.x-f.x)>w/2-edge||Math.abs(p.y-f.y)>h*.42,aspect=f.width/f.height;
   const wide=Math.min(view.fullWidth(),Math.max(gap<34?240:360,Math.abs(a.x-b.x)*2,Math.abs(a.y-b.y)*2*aspect)),size=Math.max(b.width,b.height)*f.scale;
   if(!out(a)&&!out(b)&&gap>=34&&(size>=14||wide>w*.7))return;
   const goal={x:(a.x+b.x)/2,y:(a.y+b.y)/2,w:wide,h:wide/aspect},was={x:f.x,y:f.y,w,h};
   if(matchMedia('(prefers-reduced-motion:reduce)').matches){view.move(goal);return;}
   const began=performance.now();let last=null;
   const step=now=>{
    const seen=view.frame();if(last&&(Math.abs(seen.x-last.x)>1e-6||Math.abs(seen.y-last.y)>1e-6))return;   // the user has moved it
    const t=Math.min(1,Math.max(0,(now-began)/SLIDE_MS)),e=t*(2-t);last=Object.fromEntries(Object.keys(goal).map(name=>[name,was[name]+(goal[name]-was[name])*e]));
    view.move(last);if(t<1)slide=requestAnimationFrame(step);
   };
   slide=requestAnimationFrame(step);
  }

  function refresh(){
   const test=current();if(turnToNext(test))return;
   panel.classList.toggle('is-behind',view.previewing());
   drawPanel(test);drawList(test);drawMarks(test);view.showOrigin(!(test&&isOpen()));follow(test);
  }
  new MutationObserver(()=>{readList();const test=current();panel.classList.toggle('is-behind',view.previewing());if(!view.previewing())drawList(test);}).observe(list,{childList:true});
  const light=event=>{const id=project()?event.target.closest?.('tr[data-dot]')?.dataset.dot||null:null;if(id!==lit){lit=id;drawMarks(current());}};
  for(const type of ['pointerover','focusin'])list.addEventListener(type,light);
  for(const type of ['pointerleave','focusout'])list.addEventListener(type,()=>{if(lit){lit=null;drawMarks(current());}});
  layer?.addEventListener('click',event=>{const result=event.target.closest('[data-result]')?.dataset.result;if(result)mark(result);});
  // The wheel zooms over the tick and the cross as it does beside them.
  layer?.addEventListener('wheel',event=>{event.preventDefault();view.wheel(event);},{passive:false});
  readList();

  return Object.freeze({
   refresh,isOpen,
   viewChanged(){if(layer?.childElementCount)drawMarks(current());},
   close(){open=false;chosen=jump=lit=null;noteFor=null;refresh();},
   // A click on a pad while testing: one of this net is tested next, and a click on the next one clears its result.
   // These say whether the click was used, so that it does nothing else.
   padClicked(id){
    const test=isOpen()?current():null;if(!test)return false;
    const pin=test.net.pinOf.get(id);if(pin===undefined)return view.lineOf(id)===test.line;
    if(tooSoon()||pin===test.start)return true;
    if(pin===nextOf(test)&&test.marks.has(pin))setMark(test,pin,null);
    jump=pin;refresh();return true;
   },
   lineClicked(line){const test=isOpen()?current():null;return Boolean(test)&&(line===null||line===test.line);},
   listClicked(id){
    const test=isOpen()?current():null,pin=test?.net.pinOf.get(id);if(pin===undefined)return false;
    if(pin!==test.start)jump=pin;
    if(sideOf(id)!==view.side())view.turnTo(sideOf(id));
    refresh();return true;
   }
  });
 }
 window.PCBGuidedTest=Object.freeze({create});
})();
