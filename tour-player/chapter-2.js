// DEMO ONLY (issues #322, #331): chapter 2 of the walkthrough, Start a repair project. tour-player/tour.js plays it.
(function(){
 'use strict';
 const BOARD='a600-rev2a',NAME='Demo Amiga 600';
 // The tour is for the A600, and its empty database would open another board. Switching boards reloads the page and would
 // start the tour again, so the board is named in the address before the first step.
 if(document.body.dataset.pcbBoard!==BOARD){
  const url=new URL(location.href);url.searchParams.set('board',BOARD);
  const card=document.querySelector('.tour-card');if(card)card.hidden=true;   // only the dark screen until then
  location.replace(url.toString());
  window.PCBTourChapter=Object.freeze({number:2,name:'Start a repair project',steps:()=>[]});
  return;
 }
 // What each of the Project tab's buttons is for, in the order that they are in.
 const SECTIONS=[
  ['tests','Tests {pause} stores continuity tests you have completed, and which passed, failed or need repeating.'],
  ['power','Verified Ground and Power {pause} stores verified ground and power supply points that can be used for testing. This is pre-populated with a selection for each board, but you can add your own during testing.'],
  ['repairs','Faults and repairs: {pause} logs faults and issues, and what you have done to fix them.'],
  ['parts','Components {pause}: logs the condition of components for future work and tracks the continuity testing of every pin on selected ICs.'],
  ['notes','Notes {pause} allows you to record anything else worth remembering about this Amiga board.'],
  ['history','History {pause} provides full history of what you did and when.']
 ];
 window.PCBTourChapter=Object.freeze({number:2,poster:{from:6,clip:{x:766,y:96,width:600,height:338}},name:'Start a repair project',keep:[['.project-sections',8]],
  steps:({board,click,point,press,sleep,until,byText,AIM,SEE,STUDY})=>{
   const element=id=>()=>document.getElementById(id),dialog=()=>document.getElementById('projectsDialog');
   return [
    ['What are projects?','A project keeps your work on one Amiga in one place: completed tests, faults, repairs and notes. To start (or load) a Project, click the icon in the toolbar.',async()=>{
     await press(element('projects'));point(null);
    }],
    ['Creating a new project','Click the New Project icon, give your project a name and choose your board. You cannot change the board once you have started a project, although you can rename it.',async()=>{
     await press(()=>byText('New project'));
     const name=await until(()=>dialog().querySelector('input[type="text"]'));
     point(()=>name);await sleep(AIM,true);
     for(let n=1;n<=NAME.length;n++){name.value=NAME.slice(0,n);name.dispatchEvent(new Event('input',{bubbles:true}));await sleep(120);}
     await sleep(SEE);
     // A script cannot show the list dropped down, so the choice is made with the ring on it.
     const board=dialog().querySelector('select');
     point(()=>board);await sleep(AIM,true);board.value=BOARD;board.dispatchEvent(new Event('change',{bubbles:true}));await sleep(SEE);
     await press(()=>byText('Create and open'));point(null);
     await until(()=>!dialog().open&&document.getElementById('project-history'));
    }],
    ['Finding your way round','The top bar shows which Project is open. The Project tab contains everything in your project, your changes are saved as you go. Everything is saved locally in your browser and can be exported/re-imported.',async()=>{
     // Made-up records, so that each section has something to show. Show verified stays off: it would dim the board.
     await window.PCBTourFill({board,click});
     const verified=()=>document.getElementById('showVerified');
     await until(()=>document.querySelector('#projectBody .test-item'));
     if(verified()?.checked)click(verified());
     point('#projectStrip');await sleep(STUDY);
     await press(element('projectTab'));
     const words=document.querySelector('.tour-card p');
     for(const [section,text] of SECTIONS){
      words.textContent=text;point(element('project-'+section));
      // Pressed while the voice is still on it, so that what it holds is in view for the rest.
      await sleep(AIM,true);element('project-'+section)().click();
      await sleep(Math.max(SEE,text.length/15*1000-AIM));
     }
    },'#projectBody']   // the card stays beside the Project tab, where this step points
   ];
  }});
})();
