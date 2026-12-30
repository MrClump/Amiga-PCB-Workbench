// TRIAL (issue #322): shows a captured chapter. The pictures change; the ring, the presses and the card are drawn here.
(function(){
 'use strict';
 const {chapter,size,steps}=window.PCBSlides;
 const PRESSES=[2000,3000];               // the holds after which the demo presses what the ring is on
 const stage=document.getElementById('stage');
 const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
 const images=[make('img'),make('img')],ring=make('div','tour-ring'),card=make('div','tour-card');
 const kicker=make('small'),title=make('h2'),words=make('p'),buttons=make('div','tour-buttons');
 const control=(name,path,cls='')=>{
  const el=make('button',cls),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),shape=document.createElementNS('http://www.w3.org/2000/svg','path');
  el.type='button';svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');shape.setAttribute('d',path);svg.append(shape);el.append(svg,make('span','',name));buttons.append(el);return el;
 };
 const restart=control('Restart','M5 5h2.5v14H5zM19 5v14L8.5 12z'),back=control('Back','M11.5 6v12L3 12zM20.5 6v12L12 12z'),
  repeat=control('Repeat','M12 5V2L7.5 6 12 10V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z'),next=control('Forward','M3.5 6v12L12 12zM12.5 6v12L21 12z','is-main');
 images.forEach(img=>img.alt='');
 card.append(kicker,title,words,buttons);stage.append(...images,ring,card);
 Object.assign(stage.style,{width:size.width+'px',height:size.height+'px'});
 const fit=()=>{const scale=Math.min(innerWidth/size.width,innerHeight/size.height);stage.style.transform=`scale(${scale}) translate(-50%,-50%)`;};
 addEventListener('resize',fit);fit();

 // The voiceover: one file a step, written by scripts/narrate-tour.py. The demo waits for it before it moves.
 const voice=new Audio(),sound=make('button','tour-sound','Sound on');
 sound.type='button';card.append(sound);
 let said=Promise.resolve(),at=0,run=0,front=0;
 function speak(n){
  voice.src=`chapter-${chapter}/fable-${n+1}.wav`;
  said=new Promise(done=>{voice.onended=voice.onerror=voice.onpause=done;voice.play().catch(done);});
 }
 sound.addEventListener('click',()=>{voice.muted=!voice.muted;sound.textContent=voice.muted?'Sound off':'Sound on';});
 const wait=ms=>new Promise(done=>setTimeout(done,ms));
 async function show(src){
  if(images[front].getAttribute('src')===src)return;
  const other=images[1-front];other.src=src;await other.decode().catch(()=>{});
  other.classList.add('is-shown');images[front].classList.remove('is-shown');front=1-front;
 }
 const place=box=>{card.style.left=box.x+'px';card.style.top=box.y+'px';card.style.width=box.w+'px';};
 function point(box){
  ring.hidden=!box;
  if(box)Object.assign(ring.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
 }
 function press(box){
  const dot=make('div','tour-press');dot.style.left=box.x+box.w/2+'px';dot.style.top=box.y+box.h/2+'px';
  dot.addEventListener('animationend',()=>dot.remove());stage.append(dot);
 }
 async function play(n){
  const mine=++run;at=n;
  const step=steps[n];
  kicker.textContent=step.kicker;title.textContent=step.title;words.textContent=step.words;
  back.disabled=n===0;next.disabled=true;
  voice.pause();speak(n);
  // The time the demo allows for reading the card, before anything moves.
  const reading=Math.max(3000,step.words.length/15*1000);let read=false;
  for(const frame of step.frames){
   await show(frame.image);
   if(mine!==run)return;
   point(frame.ring);place(frame.card||step.card);
   if(!frame.hold)break;
   const isReading=!read&&Math.abs(frame.hold-reading)<1;
   // Muted, the card is read at the demo's own pace; spoken, it moves on when the voice has finished.
   if(isReading){read=true;await (voice.muted||voice.paused?wait(frame.hold):said.then(()=>wait(400)));}
   else await wait(frame.hold);
   if(mine!==run)return;
   if(frame.ring&&PRESSES.includes(frame.hold)){press(frame.ring);await wait(250);if(mine!==run)return;}
  }
  await said;
  if(mine!==run)return;
  next.disabled=n===steps.length-1;
 }
 next.addEventListener('click',()=>play(at+1));
 back.addEventListener('click',()=>play(at-1));
 repeat.addEventListener('click',()=>play(at));
 restart.addEventListener('click',()=>play(0));
 const start=make('button','tour-start','Start with sound');
 start.type='button';stage.append(start);
 start.addEventListener('click',()=>{start.remove();play(0);});
})();
