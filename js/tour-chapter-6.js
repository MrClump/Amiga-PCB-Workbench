// DEMO ONLY (issue #334): chapter 6 of the walkthrough, Share it and keep it safe. js/tour.js plays it.
(function(){
 'use strict';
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

 // A plain element over the part of the report's preview that is in view, for the ring: the preview is far taller than
 // the window.
 function inView(make){
  const spot=make('div','tour-spot');
  return ()=>{
   const preview=document.querySelector('.report-preview'),dialog=preview?.closest('dialog');if(!dialog)return null;
   if(spot.parentNode!==dialog)dialog.append(spot);
   const a=preview.getBoundingClientRect(),b=dialog.getBoundingClientRect();
   // Between the window's title and its buttons, which stay where they are while it scrolls.
   const edge=(name,side,other)=>dialog.querySelector(name)?.getBoundingClientRect()[side]??other;
   const top=Math.max(a.top,edge('.backup-head','bottom',b.top+8)),bottom=Math.min(a.bottom,edge('.backup-foot','top',b.bottom-8));
   Object.assign(spot.style,{position:'fixed',left:a.left+'px',top:top+'px',width:a.width+'px',height:Math.max(0,bottom-top)+'px'});
   return spot;
  };
 }
 // The nearest element round the preview that scrolls.
 function scroller(){
  for(let el=document.querySelector('.report-preview')?.parentElement;el;el=el.parentElement)
   if(el.scrollHeight>el.clientHeight+4&&/auto|scroll/.test(getComputedStyle(el).overflowY))return el;
  return null;
 }

 window.PCBTourChapter=Object.freeze({number:6,poster:[1,-1],name:'Share it and keep it safe',project:true,setup:fill,
  keep:[['#settingsMenu',4]],
  steps:({make,point,press,sleep,until,shown,byText,AIM,SEE,STUDY})=>[
   ['Create a report','Choose what goes into your report and check it before saving.',async()=>{
    await press(()=>document.getElementById('projectReport'));
    if(!await until(()=>shown(document.querySelector('.report-preview'))))return;
    const sections=[...document.querySelectorAll('.report-options label')].filter(label=>!label.textContent.startsWith('Preview'));
    for(const label of sections){point(()=>label);await sleep(AIM-500);}
    point(inView(make));await sleep(STUDY);
   }],
   ['What the report is for','A report is a single web page that opens without the app. Read it, print it or send it to someone.',async()=>{
    // Nothing is saved: Save report is never pressed.
    const box=scroller();point(inView(make));
    if(box)for(const part of [.25,.5,.75,1]){box.scrollTo({top:(box.scrollHeight-box.clientHeight)*part,behavior:'smooth'});await sleep(SEE);}
   }],
   ['Keep a copy with Save and Import','Projects are kept in this browser only. Export a copy to keep it safe or move it to another computer.',async()=>{
    scroller()?.scrollTo({top:0});
    await press(()=>[...document.querySelectorAll('dialog[open] button')].find(el=>shown(el)&&el.textContent.trim()==='Close'));
    await press(()=>document.getElementById('settingsToggle'));
    await press(()=>document.getElementById('openBackup'));
    const dialog=document.getElementById('backupDialog'),exporting=()=>dialog.querySelector('.backup-foot button.is-primary');
    if(!await until(()=>shown(exporting())))return;
    // What would go into the file, then the button that saves it. Export is never pressed, so nothing is saved.
    point(()=>dialog.querySelector('.backup-items'));await sleep(STUDY);
    point(exporting);await sleep(STUDY);
    point(()=>byText('Import a file'));await sleep(SEE);
   }],
   ['Your turn','That is the tour. Nothing in it was saved. Now make a project for your own Amiga.',async()=>{
    point(null);
    const dialog=document.getElementById('backupDialog');if(dialog.open)dialog.close();
   }]
  ]});
})();
