// DEMO ONLY (issue #352): chapter 1 of the walkthrough, Saved circuits. tour-player/tour.js plays it.
(function(){
 'use strict';
 const BOARD='a600-rev2a',NAME='RGB Green';
 // The A600's green video signal, from the RGB socket back to the encoder, U12, as the owner gave it. Each pad is on a
 // connection of its own, so no click takes an earlier one off.
 const PADS=[
  'click_TOP_4002',     // CN9 pin 4
  'click_TOP_6295',     // E259R pin 1
  'click_BOT_12026',    // R234B pin 1
  'click_TOP_6107',     // Q232 pin 1
  'click_TOP_6252'      // R231B pin 1
 ];
 // The demo's empty database would open another board, so the board is named in the address first, as in chapter 1.
 if(document.body.dataset.pcbBoard!==BOARD){
  const url=new URL(location.href);url.searchParams.set('board',BOARD);
  const card=document.querySelector('.tour-card');if(card)card.hidden=true;   // only the dark screen until then
  location.replace(url.toString());
  window.PCBTourChapter=Object.freeze({number:1,name:'Saved circuits',steps:()=>[]});
  return;
 }
 window.PCBTourChapter=Object.freeze({number:1,poster:[2,-1],name:'Saved circuits',project:true,
  // A project opens with Show verified on. Nothing is tested in this chapter, so it is switched off out of sight.
  setup:async({until})=>{const box=await until(()=>document.getElementById('showVerified'));if(box?.checked)box.click();},
  keep:[['.tour-pad',8],['#savedMenu',8],['#traceCards',4],['#multiSelect',4]],
  steps:({view,selectPad,make,point,press,sleep,until,shown,byText,AIM,SEE,STUDY})=>{
   const element=id=>()=>document.getElementById(id);
   const bookmark=element('savedTraces');
   // Brings the whole of the signal close enough to see, on whichever side is in view.
   async function frame(){
    const boxes=await until(()=>{const all=PADS.map(id=>view.box(id));return all.every(Boolean)&&all;});if(!boxes)return;
    const xs=boxes.map(box=>box.x),ys=boxes.map(box=>box.y),f=view.frame(),shape=f.width/f.height;
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
    const w=Math.max((right-left)*1.35,(bottom-top)*1.35*shape);
    view.move({x:(left+right)/2,y:(top+bottom)/2,w,h:w/shape});
   }
   // A plain element over each pad, kept in place as the view moves: the card stays off all of them, and the ring goes
   // round one before it is clicked.
   const spots=new Map(PADS.map(id=>[id,make('div','tour-spot tour-pad')]));
   function follow(){
    const f=view.frame();
    for(const [id,spot] of spots){
     const box=view.box(id);if(!box)continue;
     if(!spot.isConnected)document.querySelector('.boardarea').append(spot);
     const size=Math.max(14,box.width*f.scale);
     Object.assign(spot.style,{left:(box.x-f.x)*f.scale+f.width/2-size/2+'px',top:(box.y-f.y)*f.scale+f.height/2-size/2+'px',width:size+'px',height:size+'px'});
    }
   }
   setInterval(follow,100);
   // Rings a pad and clicks it. The player's choosePad would also start a continuity test.
   async function pick(id){
    const spot=spots.get(id);
    await until(()=>view.box(id));
    // A pad on the other side: the board is turned over first, so that the ring is seen on it.
    if(view.sideOf(id)!==view.side()){point(null);view.turnTo(view.sideOf(id));await sleep(SEE);}
    follow();point(()=>spot);await sleep(AIM,true);
    const r=spot.getBoundingClientRect();selectPad(id,{x:r.left+r.width/2,y:r.top+r.height/2});await sleep(SEE-1500);
   }
   return [
    ['Defining a circuit','We are going to bookmark the circuit RGB green video output on the Amiga 600, from the RGB socket all the way back to the video encoder chip. You can either click the \u201cSelect several traces\u201d icon in the toolbar, {pause} hold Ctrl {pause} (or Cmd on a Mac) and click each pad in turn, or select the pin icon when you click on an individual pad.',async()=>{
     await press(element('multiSelect'));point(null);
     await frame();await sleep(SEE);
     for(const id of PADS)await pick(id);
     point(null);
    }],
    ['Save your defined circuits','To save your circuit, click the bookmark icon in the right-hand pane, name the circuit and press save. This will be kept in your browser\u2019s local storage, for this board. Saved circuits may be exported and re-imported.',async()=>{
     await press(bookmark);
     const input=await until(()=>document.querySelector('#savedMenu input'));if(!input)return;
     point(()=>input);await sleep(AIM,true);
     for(let n=1;n<=NAME.length;n++){input.value=NAME.slice(0,n);input.dispatchEvent(new Event('input',{bubbles:true}));await sleep(90);}
     await press(()=>document.querySelector('#savedMenu form button'));
     point(()=>document.querySelector('#savedMenu .saved-item'));await sleep(STUDY);
    }],
    ['Load previous circuits','To view a saved circuit, click the bookmark icon and click the name to load your chosen circuit. Whatever you previously had selected will be replaced.',async()=>{
     const menu=document.getElementById('savedMenu');
     if(!menu.hidden)bookmark().click();
     await press(element('clearAllTraces'));
     await press(bookmark);
     await press(()=>document.querySelector('#savedMenu .saved-open'));
     point(element('traceCards'));await sleep(STUDY);
    }],
    ['Add saved circuits to a project','You can add saved circuits to a repair project, which we will learn more about in the next chapter. In the Project tab, click Saved circuits and tick the circuits you want to add. This is optional, you do not need to save circuits to a project to store and re-load them.',async()=>{
     await press(element('projectTab'));
     // The bookmark is also called Saved circuits, so this one is looked for in the Project tab only.
     const button=()=>[...document.querySelectorAll('#projectBody button')].find(el=>shown(el)&&el.textContent.startsWith('Saved circuits'));
     await press(button);
     const box=await until(()=>document.querySelector('dialog[open] .backup-pick input'));if(!box)return;
     await press(()=>box.closest('label').querySelector('input'));
     await press(()=>byText('Done'));
     point(button);await sleep(SEE);
    }]
   ];
  }});
})();
