// DEMO ONLY (issue #334): chapter 6 of the walkthrough, Reports, exports and imports. tour-player/tour.js plays it.
(function(){
 'use strict';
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

 window.PCBTourChapter=Object.freeze({number:6,poster:[1,-1],name:'Reports, exports and imports',project:true,setup:({board,click})=>window.PCBTourFill({board,click}),
  keep:[['#settingsMenu',4]],
  steps:({make,point,press,sleep,until,shown,byText,AIM,SEE,STUDY})=>[
   ['Create a report','Choose what goes into your report before saving.',async()=>{
    await press(()=>document.getElementById('projectReport'));
    if(!await until(()=>shown(document.querySelector('.report-preview'))))return;
    const sections=[...document.querySelectorAll('.report-options label')].filter(label=>!label.textContent.startsWith('Preview'));
    for(const label of sections){point(()=>label);await sleep(AIM-500);}
    point(inView(make));await sleep(STUDY);
   }],
   ['How does the report work?','A report is a single web page that opens without the app. Read it, print it or send it to someone.',async()=>{
    // Nothing is saved: Save report is never pressed.
    const box=scroller();point(inView(make));
    if(box)for(const part of [.25,.5,.75,1]){box.scrollTo({top:(box.scrollHeight-box.clientHeight)*part,behavior:'smooth'});await sleep(SEE);}
   }],
   ['Export and Import Data','Your data is stored in your browser\u2019s local storage. Save and import allows you to back data up, and also move it between computers.',async()=>{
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
   ['The End','This now completes the demonstration, thank you for watching and please provide feedback.',async()=>{
    point(null);
    const dialog=document.getElementById('backupDialog');if(dialog.open)dialog.close();
   }]
  ]});
})();
