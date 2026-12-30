// The player of the walkthrough (issue #322), used only to capture its slides: it is not part of the app (issue #353).
// scripts/capture-tour.js adds it to index.html?board=a600-rev2a&tour=<chapter> before the app's own scripts.
// js/storage.js gives a tour its own, empty database. Classic script: defines window.PCBTour.
(function(){
 'use strict';
 if(!/[?&]tour=/.test(location.search))return;
 // Each chapter has a file of its own, tour-player/chapter-<number>.js, so that they can be built side by side. It defines
 // window.PCBTourChapter = {number, name, project, keep, steps(tools)}. project: a made-up project is set up out of sight
 // before the first step, and setup(tools), if there is one, then fills it. keep: more things the card must not cover, as in
 // KEEP. steps: [heading, caption, act, beside] each; beside, if given, is a selector: the card stays just left of that, so
 // the eyes need not travel between them. As {near: selector} it may be on any side of that, as close as it can be without
 // covering what matters.
 const CHAPTER=Number(new URLSearchParams(location.search).get('tour'))||0;
 const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
 const wait=ms=>new Promise(done=>setTimeout(done,ms));
 // How long things stay, in milliseconds, so that they can be taken in. The caption is read first, at 15 characters a
 // second (a little slower than the 17 that Netflix allows for subtitles), and only then does anything move.
 const AIM=2000;                         // the ring is on a control before it is pressed
 const SEE=3500;                         // what a press did
 const STUDY=6000;                       // something new with words in it, or the board turned over (the "six second rule")
 const readingTime=text=>Math.max(3000,text.length/15*1000);
 // While Repeat or Back catches up, only what the app needs: after a press, longer than it takes a second press for a
 // double click.
 let catchingUp=false;
 // scripts/capture-tour.js sets PCBTourShot: it takes a picture at each pause instead of waiting.
 // press: something is pressed when this pause ends, and the slide viewer shows it.
 const sleep=(ms,press)=>window.PCBTourShot&&!catchingUp?window.PCBTourShot(ms,press):wait(catchingUp?(ms===SEE?420:30):ms);
 // Repeat loads the demo afresh and runs quickly, out of sight, up to the step to be shown again, so that it starts as before.
 const REPEAT=Number(new URLSearchParams(location.search).get('step'))||0;
 const shown=el=>Boolean(el&&el.getClientRects().length>0);
 async function until(find,ms=8000){for(const end=Date.now()+ms;Date.now()<end;await wait(100)){const found=find();if(found)return found;}return null;}
 const byText=text=>[...document.querySelectorAll('button')].find(el=>shown(el)&&!el.disabled&&!el.closest('.tour-card')&&(el.textContent.trim().startsWith(text)||el.getAttribute('aria-label')===text));
 const click=el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));

 // Fills the tour's own project with made-up records, so that the report has something in it. It is saved through the
 // app's storage, into the database of the tour, and the Project tab then reads it back.
 async function fill({board,click}){
  const storage=window.PCBStorage,F=window.PCBBackupFormat,rules=window.PCBContinuity.create(board),parts=window.PCBComponentParts.create(board);
  const project=(await storage.getAll('projects')).find(one=>one.kind===F.REPAIR_PROJECT);if(!project)return;
  const pads=new Map(board.pads.map(pad=>[pad.id,pad]));
  // Some ordinary nets of U5, each tested from its pin there to one other.
  const nets=[],seen=new Set();
  for(const pad of board.pads){
   const net=pad.name==='U5'&&rules.netOf(pad.id);
   if(!net||net.large||seen.has(net.id))continue;
   seen.add(net.id);
   const other=[...net.pins.values()].map(ids=>ids[0]).find(id=>net.pinOf.get(id)!==net.pinOf.get(pad.id));
   if(other)nets.push({net,start:pad.id,other});
   if(nets.length===6)break;
  }
  // The story, over one morning: the last net failed, a wire link mended it and it then passed.
  const day=new Date(Date.now()-86400000);day.setHours(10,0,0,0);
  const at=minutes=>new Date(day.getTime()+minutes*60000).toISOString();
  const id=(()=>{let n=0;return prefix=>`demo-${prefix}-${++n}`;})();
  const tests=[];
  const test=({net,start,other},result,minutes)=>{
   for(const one of rules.results({net,start,[result==='pass'?'good':'bad']:[other]}))tests.push({id:id('test'),...one,note:'',testedAt:at(minutes),withdrawnAt:null,ic:null});
  };
  const broken=nets.pop();
  // The project itself was started before any of that, and the history must say so.
  const events=[{id:id('created'),type:'created',createdAt:at(0)}];
  nets.forEach((one,n)=>test(one,'pass',2+n));
  const refs=(ids=[],components=[])=>({pads:ids,nets:[],components});
  const entry=(type,minutes,details,about,note='')=>{const one={id:id(type),type,createdAt:at(minutes),details,refs:about,note};events.push(one);return one;};
  if(broken){
   const name=pads.get(broken.start).value||'the signal';
   test(broken,'fail',10);
   const fault=entry('fault',12,{kind:'Open circuit',where:`Between U5 and ${pads.get(broken.other).name}`},refs([broken.start,broken.other]),`No continuity on ${name}.`);
   entry('repair',30,{kind:'Wire link',where:'Underside of the board',fixes:fault.id},refs([broken.start,broken.other]),'Fitted a short wire link over the break.');
   test(broken,'pass',35);
  }
  const part=parts.all().find(one=>/^C\d/.test(one.id)&&one.box&&one.pads.length===2);
  if(part)entry('component',40,{label:part.label,condition:'Suspect',fitted:'Original'},refs([],[{id:part.id,pads:part.pads}]),'Looks damaged. Check it again.');
  entry('note',45,{},refs(),'Bought as not booting. Case and keyboard are clean.');
  // History is only added to, so the empty project is made again under the same ID, and stays the one that is open.
  await storage.deleteProject(project.id);
  await storage.setPreference(storage.OPEN_PROJECT+board.id,project.id);
  await storage.saveProject({...project,revision:0,createdAt:at(0),updatedAt:at(45)},{events:F.storedParts(project,events),tests:F.storedParts(project,tests)});
  // Choosing the tab has the project read again.
  click(document.getElementById('projectTab'));
 }

 // For a chapter whose file sets up a project.
 window.PCBTourFill=fill;

 function attach({board,selectPad,view}){
  const style=make('link');style.rel='stylesheet';style.href='tour-player/tour.css';document.head.append(style);
  const block=make('div','tour-block'),ring=make('div','tour-ring'),card=make('div','tour-card');
  const kicker=make('small'),title=make('h2'),words=make('p');
  // The controls, like those of a video recorder: a drawing over a word for each.
  const control=(name,path,cls='')=>{
   const el=make('button',cls),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),shape=document.createElementNS('http://www.w3.org/2000/svg','path');
   el.type='button';svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');shape.setAttribute('d',path);svg.append(shape);el.append(svg,make('span','',name));return el;
  };
  const again=control('Restart','M5 5h2.5v14H5zM19 5v14L8.5 12z'),back=control('Back','M11.5 6v12L3 12zM20.5 6v12L12 12z'),
   repeat=control('Repeat','M12 5V2L7.5 6 12 10V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z'),next=control('Forward','M3.5 6v12L12 12zM12.5 6v12L21 12z','is-main'),
   exit=control('Exit','M12 5l8 9H4zM4 16h16v3H4z');
  const buttons=make('div','tour-buttons');buttons.append(again,back,repeat,next,exit);card.append(kicker,title,words,buttons);next.disabled=repeat.disabled=back.disabled=true;
  const veil=make('div','tour-veil');veil.hidden=false;card.append(kicker,title,words,buttons);
  ring.hidden=true;document.body.append(block,veil,ring,card);
  let ringOn=null,advance=null,shownStep=0;
  (function follow(){const host=document.querySelector('dialog[open]:not(.tour-hidden)')||document.body;if(card.parentNode!==host||!card.isConnected)host.append(ring,card);const el=ringOn?.();ring.hidden=!shown(el);if(!ring.hidden){const r=el.getBoundingClientRect();Object.assign(ring.style,{left:r.left-7+'px',top:r.top-7+'px',width:r.width+14+'px',height:r.height+14+'px'});}requestAnimationFrame(follow);})();
  // The card keeps clear of what is being shown: each of these has a box that it must not cover, the higher the number the
  // more it matters. It moves only when it covers one, to the nearest place that covers least, so that it stays put.
  const KEEP=[['.tour-ring',20],['#testMarks .test-label',10],['#testMarks .test-probe',10],['#testMarks circle',10],['#traceTest',10],
   ['.board-message',6],['.test-window',5],['#testPanel',4],['#projectStrip',2],['header',2],['.verified-tools',1],['#infoPanel',1],['dialog[open] > :not(.tour-card):not(.tour-ring)',4]];
  const GAP=12;
  let spot=null,covering=0,chapter=null,beside=null;
  // The connection being shown: one box round all its pads, so that the copper between them is not covered either.
  function net(){
   const area=document.querySelector('.boardarea').getBoundingClientRect(),f=view.frame();
   const at=[...document.querySelectorAll('#connectedPads tr[data-dot]')].map(row=>view.box(row.dataset.dot)).filter(Boolean)
    .map(box=>({x:area.left+(box.x-f.x)*f.scale+f.width/2,y:area.top+(box.y-f.y)*f.scale+f.height/2}));
   if(!at.length)return [];
   const xs=at.map(p=>p.x),ys=at.map(p=>p.y),r={left:Math.max(area.left,Math.min(...xs)),right:Math.min(area.right,Math.max(...xs)),top:Math.max(area.top,Math.min(...ys)),bottom:Math.min(area.bottom,Math.max(...ys))};
   return r.right>r.left&&r.bottom>r.top?[{r,weight:.5}]:[];
  }
  // The place that covers least at a width; of those, the closest to where the card is.
  function find(boxes,width,from){
   card.style.width=width+'px';
   const w=card.offsetWidth,h=card.offsetHeight,right=Math.max(GAP,innerWidth-w-GAP),bottom=Math.max(GAP,innerHeight-h-GAP);
   const cost=(x,y)=>boxes.reduce((sum,{r,weight})=>sum+weight*Math.max(0,Math.min(x+w,r.right+GAP)-Math.max(x,r.left-GAP))*Math.max(0,Math.min(y+h,r.bottom+GAP)-Math.max(y,r.top-GAP)),0);
   const along=end=>{const all=[];for(let at=GAP;at<end;at+=30)all.push(at);all.push(end);return all;};
   let best=null;
   for(const x of along(right))for(const y of along(bottom)){const one={x,y,width,cost:cost(x,y),far:from?Math.hypot(x-from.x,y-from.y):Math.hypot(x-GAP,y-bottom)};if(!best||one.cost<best.cost||one.cost===best.cost&&one.far<best.far)best=one;}
   return {...best,now:from?cost(Math.min(right,from.x),Math.min(bottom,from.y)):Infinity};
  }
  // The place beside an object: on any side of it, where covering least and being close are weighed against each other, so
  // that a sliver of something is covered before the card goes to the far side of the screen.
  const NEAR_PULL=60,NEAR_HOLD=1500;      // what a pixel of distance is worth, and how much better a new place must be
  function nearTo(boxes,t){
   let best=null,held=null;
   for(const width of [440,360,300]){
    card.style.width=Math.min(width,innerWidth-2*GAP)+'px';
    const w=card.offsetWidth,h=card.offsetHeight,right=Math.max(GAP,innerWidth-w-GAP),bottom=Math.max(GAP,innerHeight-h-GAP);
    const score=(x,y)=>boxes.reduce((sum,{r,weight})=>sum+weight*Math.max(0,Math.min(x+w,r.right+GAP)-Math.max(x,r.left-GAP))*Math.max(0,Math.min(y+h,r.bottom+GAP)-Math.max(y,r.top-GAP)),0)
     +NEAR_PULL*Math.hypot(Math.max(0,t.left-x-w,x-t.right),Math.max(0,t.top-y-h,y-t.bottom));
    const along=(end,more)=>{const all=[end,...more.map(at=>Math.max(GAP,Math.min(end,at)))];for(let at=GAP;at<end;at+=30)all.push(at);return all;};
    for(const x of along(right,[t.left-w-GAP,t.right+GAP,t.left]))for(const y of along(bottom,[t.top-h-GAP,t.bottom+GAP,t.top])){const one={x,y,width:w,score:score(x,y)};if(!best||one.score<best.score)best=one;}
    if(spot&&spot.width===w)held=score(spot.x,spot.y);
   }
   return held!==null&&held<best.score+NEAR_HOLD?spot:best;
  }
  function place(){
   const boxes=[...[...KEEP,...(chapter?.keep||[])].flatMap(([name,weight])=>[...document.querySelectorAll(name)].filter(shown).map(el=>({r:el.getBoundingClientRect(),weight}))),...net()];
   // Something passing under it for a moment, as the ring does on its way, is not worth a move.
   const object=beside&&[...document.querySelectorAll(beside.near||beside)].find(shown)?.getBoundingClientRect(),edge=!beside?.near&&object;
   const held=!object&&spot&&find(boxes,spot.width,spot);
   if(beside?.near&&object){spot=nearTo(boxes.filter(one=>one.weight>=1),object);covering=0;}
   else if(held&&held.now===0)covering=0;
   else if(edge||!spot||++covering>1){
    // As wide as it can be without covering anything; a narrower card if that is what it takes.
    let best=null;
    for(const width of [440,360,300]){const wide=Math.min(width,innerWidth-2*GAP),one=find(boxes,wide,edge?{x:edge.left-wide-2*GAP,y:edge.top}:spot);if(!best||one.cost<best.cost)best=one;if(!best.cost)break;}
    spot=best;covering=0;
   }
   card.style.width=spot.width+'px';
   spot.y=Math.min(spot.y,Math.max(GAP,innerHeight-card.offsetHeight-GAP));   // longer text must not push it off the screen
   card.style.left=spot.x+'px';card.style.top=spot.y+'px';
  }
  place();setInterval(place,300);
  const point=find=>{ringOn=typeof find==='string'?()=>document.querySelector(find):find;};
  // Points at a control, waits long enough to see which, and presses it.
  async function press(find,aim=AIM){const el=await until(find,3000);if(!el)return false;point(()=>el);await sleep(aim,true);click(el);await sleep(SEE);return true;}
  const passing=()=>byText('\u2713 Pass'),moved=()=>[...document.querySelectorAll('.test-info.is-move,.test-info.is-apart')].find(shown);
  async function choosePad(id){
   // Where the pad is on the screen. The board may be drawn on a canvas, so it has no element to ask.
   const area=document.querySelector('.boardarea'),spot=make('div','tour-spot');area.append(spot);
   const box=await until(()=>view.box(id)),f=view.frame(),a=area.getBoundingClientRect(),at={x:a.left+(box.x-f.x)*f.scale+f.width/2,y:a.top+(box.y-f.y)*f.scale+f.height/2};
   const size=Math.max(14,box.width*f.scale);Object.assign(spot.style,{left:at.x-a.left-size/2+'px',top:at.y-a.top-size/2+'px',width:size+'px',height:size+'px'});
   point(()=>spot);await sleep(AIM+1000,true);selectPad(id,at);await sleep(SEE);
   await press(()=>[document.getElementById('traceTest'),document.querySelector('.test-begin')].find(shown));
  }

  // The number is digits only, so the address cannot make this load anything else.
  const load=()=>new Promise((done,fail)=>{const script=make('script');script.src=`tour-player/chapter-${CHAPTER}.js`;script.onload=()=>done(window.PCBTourChapter);script.onerror=()=>fail(new Error('There is no chapter '+CHAPTER+' yet.'));document.body.append(script);});
  // A made-up project, made through the app's own windows while the card waits.
  async function makeProject(){
   document.body.classList.add('tour-setup');   // the window is above the dark screen, so it is hidden too
   const dialog=document.getElementById('projectsDialog');dialog.classList.add('tour-hidden');
   click(document.getElementById('projects'));
   click(await until(()=>byText('New project')));
   const name=await until(()=>dialog.querySelector('input'));name.value='Demo Amiga 600';name.dispatchEvent(new Event('input',{bubbles:true}));
   click(await until(()=>byText('Create and open')));
   await until(()=>!dialog.open);await wait(600);document.body.classList.remove('tour-setup');dialog.classList.remove('tour-hidden');
  }
  async function play(){
   chapter=await load();catchingUp=REPEAT>0;
   const label=`CHAPTER ${chapter.number} \u00b7 `,steps=chapter.steps({board,view,selectPad,make,point,press,choosePad,sleep,until,shown,byText,click,passing,moved,AIM,SEE,STUDY});
   kicker.textContent=label+'DEMO';title.textContent=chapter.name;words.textContent=REPEAT?'Going back to the start of this step\u2026':'Setting up the demo\u2026';
   if(chapter.project)await makeProject();
   if(chapter.setup)await chapter.setup({board,until,byText,click,sleep});
   for(const [n,[heading,text,act,nextTo]] of steps.entries()){
    beside=nextTo||null;
    kicker.textContent=label+`${chapter.name.toUpperCase()} \u00b7 STEP ${n+1} OF ${steps.length}`;title.textContent=heading;words.textContent=text;next.disabled=repeat.disabled=true;back.disabled=n===0||n<REPEAT;
    if(n===REPEAT){catchingUp=false;veil.hidden=true;}shownStep=n;point(null);await sleep(readingTime(text));
    try{await act();}catch(error){console.warn('Tour step failed',error);}
    // The step stays until the user is ready.
    if(n<REPEAT)continue;
    next.disabled=repeat.disabled=false;await new Promise(done=>{advance=done;});
   }
   point(null);kicker.textContent=label+'DEMO';title.textContent='End of the demo';words.textContent='Your own projects are unchanged.';next.disabled=true;repeat.disabled=back.disabled=false;
  }
  const leave=()=>{const url=new URL(location.href);url.searchParams.delete('tour');url.searchParams.delete('board');url.searchParams.delete('step');location.href=url.toString();};
  next.addEventListener('click',()=>{advance?.();advance=null;});
  const goTo=step=>{const url=new URL(location.href);if(step)url.searchParams.set('step',step);else url.searchParams.delete('step');location.replace(url.toString());};
  repeat.addEventListener('click',()=>goTo(shownStep));
  back.addEventListener('click',()=>goTo(Math.max(0,shownStep-1)));
  again.addEventListener('click',()=>{if(REPEAT)goTo(0);else location.reload();});
  exit.addEventListener('click',leave);
  // The user's keys do nothing to the app underneath.
  addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopImmediatePropagation();leave();}else if(!card.contains(event.target)){event.stopImmediatePropagation();event.preventDefault();}},true);
  setTimeout(()=>play().catch(error=>{console.warn('Tour failed',error);words.textContent='The demo could not run: '+error.message;}),800);
 }
 window.PCBTour=Object.freeze({attach});
})();
