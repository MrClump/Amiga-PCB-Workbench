'use strict';
// Issue #236 manual test sheet walk: selecting several traces, with their cards and the pin. It follows each
// check of the owner's sheet as worded, in a fresh page opened from
// disk, on the latest release and on the new version, and prints one result per check and version. A pass means
// that version did what the sheet's expected column for it says. The sheet's Automated columns are filled from
// this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_236_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.20.00 | tar -x -C <v0.20.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// Chromium only: it emulates the phone and the tablet.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_236_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const touch=(width,height)=>({viewport:{width,height},hasTouch:true,isMobile:true});
const DEVICES={desktop:{viewport:{width:1440,height:860}},phone:touch(412,840),sideways:touch(844,390),tablet:touch(800,1280)};

const ready=page=>page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
// Pads on the side in view of the Amiga 500 Rev 8A, by trace and part. Works on both versions.
const PADS={AS:['LINE471','U1'],A1:['LINE190','U2'],TICK:['LINE314','U7'],INT2:['LINE407','U3']};
const MORE=[['LINE401','U4'],['LINE200','U8'],['LINE371','U4'],['LINE356','U8'],['LINE379','U3'],['LINE158','U6'],['LINE417','U1'],['LINE426','U5'],['LINE311','U5']];
const spot=(page,[line,part])=>page.evaluate(([line,part])=>{
 const pads=PADS_BY_LINE.get(line).filter(p=>p.name===part),pad=pads.find(p=>(BOARD.manifest.layerToSide[p.layer]||BOARD.manifest.defaultSide)===side)||pads[0];
 const v=viewBounds(artworkBounds(artworkElement(pad.id))),r=viewerRect(),k=viewScale(vb,r);return {x:r.left+(v.x-vb.x-vb.w/2)*k+r.width/2,y:r.top+(v.y-vb.y-vb.h/2)*k+r.height/2};
},[line,part]);
const pause=page=>page.waitForTimeout(120);
async function press(page,pad,how='click'){const at=await spot(page,pad);if(how==='tap')await page.touchscreen.tap(at.x,at.y);else await page.mouse.click(at.x,at.y);await pause(page);}
async function empty(page){const r=await page.locator('.boardarea').boundingBox();await page.mouse.click(r.x+r.width*.8,r.y+r.height*.85);await pause(page);}
// What can be seen: the net in the panel, how many colours of highlighted track there are, and the cards.
const look=page=>page.evaluate(()=>{
 const shown=id=>{const el=document.getElementById(id);return Boolean(el&&!el.hidden&&el.getClientRects().length);},box=artworkElement('svg_drawbox');
 return {name:document.querySelector('#selectedInfo .signal-name')?.textContent||'',lit:box.querySelectorAll('.net-selected').length,cards:[...document.querySelectorAll('.trace-card-open')].map(c=>c.innerText.replace(/\s+/g,' ').trim()),active:document.querySelector('.trace-card.is-active .trace-card-open')?.innerText.replace(/\s+/g,' ').trim()||'',pin:shown('tracePin'),keep:shown('keepTrace'),message:shown('boardMessage')?document.getElementById('boardMessage').textContent:'',on:document.getElementById('multiSelect')?.getAttribute('aria-pressed')==='true',pulse:document.getElementById('tracePulse')?.style.display==='block',w:vb.w};
});
const say=s=>`panel: ${s.name||"nothing"}; cards: ${s.cards.join(", ")||"none"}${s.active?` (bright: ${s.active})`:""}`;
const noCards=s=>({pass:!s.cards.length&&!s.pin,detail:say(s)});
const three=async page=>{await page.locator('#multiSelect').click();for(const p of ['AS','A1','TICK'])await press(page,PADS[p]);await page.locator('#multiSelect').click();};
const BOARD_500='Choose Amiga 500 Rev 8A. ',CLICK3='Click three pads of different chips, such as U1, U2 and U7. ',NONE='Not possible: only one trace can be selected.',KEPT='Keep three traces with the Select several traces icon. ',SAME='The same as v0.20.00.';
const oneOnly=async page=>{for(const p of ['AS','A1','TICK'])await press(page,PADS[p]);const s=await look(page);return {pass:s.name==='TICK'&&!s.cards.length,detail:say(s)};};

const checks=[
 {id:1,name:'Select several traces',yourCheck:true,device:'desktop',
  steps:BOARD_500+'Click the new icon to the left of the side arrow in the top bar. '+CLICK3+'Then choose Black and White in the colour menu.',release:NONE,
  branch:'The icon turns blue. Each pad\'s trace has its own colour, and a card at the top left with the same colour on its edge. The cards are easy to read and the colours easy to tell apart in all three board colours.',
  async run(page,version){if(version==='release')return oneOnly(page);await three(page);const s=await look(page);return {pass:s.cards.length===3&&/TICK/.test(s.active),detail:say(s)};}},
 {id:2,name:'Keep a trace with the pin',yourCheck:true,device:'desktop',
  steps:BOARD_500+'Click a pad, such as pin 6 of U1. Click the small pin that appears beside it. Then click two other pads, one after the other.',release:'No pin appears. Each click replaces the last trace.',
  branch:'The pin is easy to see and does not get in the way. Clicking it gives the trace a card. After that, the kept trace stays, and each new trace replaces the one before.',
  async run(page,version){if(version==='release')return oneOnly(page);await press(page,PADS.AS);const a=await look(page),r=await page.locator('#tracePin').boundingBox();await page.mouse.click(r.x+r.width/2,r.y+r.height/2);await press(page,PADS.A1);await press(page,PADS.INT2);const s=await look(page);return {pass:a.pin&&s.cards.join()==='U1 · pin 6 _AS'&&!s.on&&s.keep,detail:say(s)};}},
 {id:3,name:'Hold Ctrl',yourCheck:true,device:'desktop',
  steps:BOARD_500+'Hold Ctrl and click three pads. Let go of Ctrl, then click a fourth pad.',release:'Each click replaces the last trace.',
  branch:'The icon is blue only while Ctrl is held. The three traces have cards. The fourth shows as an ordinary selection with no card.',
  async run(page,version){await page.keyboard.down('Control');for(const p of ['AS','A1','TICK'])await press(page,PADS[p]);const held=await look(page);await page.keyboard.up('Control');await press(page,PADS.INT2);const s=await look(page);return version==='release'?noCards(s):{pass:held.on&&!s.on&&s.cards.length===3&&!s.active,detail:say(s)};}},
 {id:4,name:'Pulse',yourCheck:true,device:'desktop',
  steps:BOARD_500+KEPT+'Rest the pointer on each card in turn.',release:'There are no cards.',
  branch:'That card\'s trace pulses slowly, about once a second, and the others dim. It is easy to spot and comfortable to look at. It stops when the pointer leaves. Connection details does not change.',
  async run(page,version){if(version==='release'){await oneOnly(page);return noCards(await look(page));}await three(page);await page.locator('.trace-card-open').first().hover();await page.waitForTimeout(400);const s=await look(page);await page.mouse.move(900,700);await pause(page);const after=await look(page);return {pass:s.pulse&&s.name===after.name&&!after.pulse,detail:say(s)+'; pulsing: '+s.pulse+', then '+after.pulse};}},
 {id:5,name:'On your phone or tablet',yourCheck:true,device:'phone',
  steps:BOARD_500+'Tap the Select several traces icon, then three pads. Tap a card. Then tap a card twice quickly.',release:NONE,
  branch:'The cards are one line high and easy to tap. A tap shows that trace in the panel and pulses it. Two quick taps bring the pad you first tapped to the middle of the board area. The top bar still fits on the screen.',
  async run(page,version){
   if(version==='release'){await press(page,PADS.AS,'tap');return noCards(await look(page));}
   await page.locator('#multiSelect').tap();for(const p of ['AS','A1','TICK'])await press(page,PADS[p],'tap');const heights=await page.evaluate(()=>[...document.querySelectorAll('.trace-card')].map(c=>Math.round(c.getBoundingClientRect().height)));
   await page.locator('#zoomIn').tap();await page.locator('.trace-card-open').first().tap();await page.locator('.trace-card-open').first().tap();await pause(page);const s=await look(page);
   const off=await page.evaluate(()=>{const b=viewBounds(artworkBounds(artworkElement(selections[0].home)));return Math.hypot(b.x-vb.x-vb.w/2,b.y-vb.y-vb.h/2);}),wide=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
   return {pass:s.cards.length===3&&heights.every(h=>h<=28)&&/^U1/.test(s.active)&&s.pulse&&off<1&&wide,detail:say(s)+'; card heights '+heights.join('/')+' px; '+off.toFixed(2)+' from the middle'};}},
 {id:6,name:'Click a card',device:'desktop',steps:BOARD_500+KEPT+'Click the first card.',release:'There are no cards.',
  branch:'Connection details and the list of connected pads change to the first trace. Its card gets a bright border, only its trace glows, and the view does not move.',
  async run(page,version){if(version==='release'){await oneOnly(page);return noCards(await look(page));}await three(page);const w=await page.evaluate(()=>JSON.stringify(vb));await page.locator('.trace-card-open').first().click();await pause(page);const s=await look(page),still=await page.evaluate(()=>JSON.stringify(vb))===w,quiet=await page.evaluate(()=>selections.every(x=>x.els.some(e=>e.classList.contains('trace-quiet'))===(x!==activeSelection)));return {pass:/^U1/.test(s.active)&&s.name==='/AS'&&still&&quiet,detail:say(s)};}},
 {id:7,name:'Click a card twice',device:'desktop',steps:BOARD_500+KEPT+'Press + twice, press Space to turn the board over, then double-click the first card.',release:'There are no cards.',
  branch:'The board turns back and the pad you first clicked is in the middle. The zoom does not change.',
  async run(page,version){if(version==='release'){await oneOnly(page);return noCards(await look(page));}await three(page);await page.evaluate(()=>document.activeElement.blur());await page.keyboard.press('+');await page.keyboard.press('+');await page.keyboard.press('Space');const w=(await look(page)).w;await page.locator('.trace-card-open').first().dblclick();await pause(page);
   const r=await page.evaluate(()=>{const el=artworkElement(selections[0].home),b=viewBounds(artworkBounds(el));return {off:Math.hypot(b.x-vb.x-vb.w/2,b.y-vb.y-vb.h/2),own:getElementSide(el)===side,w:vb.w};});return {pass:r.off<1&&r.own&&Math.abs(r.w-w)<.01,detail:r.off.toFixed(2)+' from the middle; on its own side: '+r.own};}},
 {id:8,name:'Remove traces',device:'desktop',steps:BOARD_500+KEPT+'Click the cross on the second card. Then click the eraser after the cards.',release:'There are no cards.',
  branch:'The cross removes only the second trace, and the others keep their colours. The eraser removes the rest.',
  async run(page,version){if(version==='release'){await oneOnly(page);return noCards(await look(page));}await three(page);await page.locator('.trace-card-close').nth(1).click();const s=await look(page),colours=await page.evaluate(()=>selections.map(x=>x.colour).join());await page.locator('#clearAllTraces').click();const end=await look(page);return {pass:s.cards.length===2&&colours==='0,2'&&!end.cards.length&&!end.lit,detail:say(s)+', then '+say(end)};}},
 {id:9,name:'The limit',device:'desktop',steps:BOARD_500+'Turn on Select several traces and click thirteen pads on different traces.',release:NONE,
  branch:'After twelve, the message "You can select up to 12 traces. Remove one first." shows for a few seconds, and nothing is added.',
  async run(page,version){if(version==='release')return oneOnly(page);await page.locator('#multiSelect').click();for(const p of [...Object.values(PADS),...MORE])await page.evaluate(([l,n])=>selectDot(PADS_BY_LINE.get(l).find(x=>x.name===n).id,false,false,true),p);const s=await look(page);return {pass:s.cards.length===12&&s.message==='You can select up to 12 traces. Remove one first.',detail:s.cards.length+' cards; "'+s.message+'"'};}},
 {id:10,name:'Change Accelerated rendering',device:'desktop',steps:BOARD_500+KEPT+'Open Settings and untick Accelerated rendering.',release:'The page reloads, and only the last trace is selected.',
  branch:'The page reloads, and all three traces are back with their colours and cards.',
  async run(page,version){if(version==='release')await oneOnly(page);else await three(page);const before=await look(page);await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load',{timeout:30000}),page.locator('#acceleratedRendering').click()]);await ready(page);await pause(page);const s=await look(page);return {pass:s.name==='TICK'&&s.cards.join()===before.cards.join()&&s.cards.length===(version==='release'?0:3),detail:say(s)};}},
 {id:11,name:'An ordinary click',device:'desktop',steps:BOARD_500+'Without the icon or Ctrl, click pin 6 of U1. Click it again. Click it once more, then click an empty black area.',release:'The first click selects /AS, the second clears it, and the click on the empty area clears it too.',branch:SAME+' A pin also shows beside the pad.',
  async run(page){await press(page,PADS.AS);const a=await look(page);await press(page,PADS.AS);const b=await look(page);await press(page,PADS.AS);await empty(page);const c=await look(page);return {pass:a.name==='/AS'&&a.lit>0&&!b.lit&&!c.lit,detail:[a,b,c].map(s=>s.name||'cleared').join(', ')};}},
 {id:12,name:'Esc',device:'desktop',steps:BOARD_500+CLICK3+'Press Esc.',release:'The selection is cleared.',branch:SAME+' With several traces selected, it clears them all.',
  async run(page,version){if(version==='release')await oneOnly(page);else await three(page);await page.evaluate(()=>document.activeElement.blur());await page.keyboard.press('Escape');const s=await look(page);return {pass:!s.lit&&!s.cards.length,detail:say(s)};}},
 {id:13,name:'Ground on another board',device:'desktop',steps:'On the Amiga 600, type GND in the search box and choose the first result (U6, pin 12).',release:'GROUND is selected, with 528 connected pads.',branch:SAME,
  async run(page){await page.locator('#boardSelect').selectOption('a600-rev2a').catch(()=>{});await page.waitForFunction(()=>window.PCB_BOARD?.manifest?.id==='a600-rev2a',null,{timeout:30000});await ready(page);await page.locator('#search').fill('GND');await page.locator('#searchResults [role=option]').first().click();await pause(page);const s=await look(page),rows=await page.locator('#connectedPads tbody tr').count();return {pass:s.name==='GROUND'&&rows===528,detail:s.name+', '+rows+' pads'};}},
 {id:14,name:'Middle-click a card',yourCheck:true,device:'desktop',steps:BOARD_500+KEPT+'Click the first card once. Then middle-click the second card.',release:'There are no cards.',
  branch:'One click shows the first trace in Connection details. The middle click shows the second trace there, zooms so that all of it is in view, and turns on Show opposite traces/pads, as a middle click on the board does.',
  async run(page,version){if(version==='release'){await oneOnly(page);return noCards(await look(page));}await three(page);await page.locator('.trace-card-open').first().click();const a=await look(page);await page.locator('.trace-card-open').nth(1).click({button:'middle'});await pause(page);const s=await look(page);
   const r=await page.evaluate(()=>{const v=viewBounds(selectionBounds());return {fits:(()=>{const r=viewerRect(),k=viewScale(vb,r),w=r.width/k,h=r.height/k,cx=vb.x+vb.w/2,cy=vb.y+vb.h/2;return Math.abs(v.x-cx)+v.width/2<=w/2&&Math.abs(v.y-cy)+v.height/2<=h/2;})(),opposite:ghostOpposite};});return {pass:/^U1/.test(a.active)&&/^U2/.test(s.active)&&s.cards.length===3&&s.w!==a.w&&r.fits&&r.opposite,detail:say(s)+'; all in view: '+r.fits+'; Show opposite: '+r.opposite};}}
];

async function runCheck(browser,check,version){
 const context=await browser.newContext(DEVICES[check.device]),errors=[];let r;
 try{
  const page=await context.newPage();page.setDefaultTimeout(5000); // Loading has its own limit, in ready().
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board=a500-rev8a');await ready(page);
  r=await check.run(page,version);if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:check.id,version,browser:'chromium',browserVersion:browser.version(),result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const browser=await playwright.chromium.launch({headless:true}),jobs=checks.flatMap(check=>['release','branch'].map(version=>({check,version}))),results=[];
 // Each check has a browser profile of its own, so two can run at a time.
 try{let next=0;await Promise.all([1,2].map(async()=>{for(let i;(i=next++)<jobs.length;)results[i]=await runCheck(browser,jobs[i].check,jobs[i].version);}));}finally{await browser.close();}
 for(const r of results)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=results.filter(r=>r.result==='Fail').length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
