'use strict';
// Issue #58 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page opened from disk, on the latest release and on the new version, and prints one result per check and
// version: Pass or Fail, or Not automatable where only a person or a real device can tell. A pass means
// that version did what the sheet's expected column for it says. The sheet's Automated columns are filled
// from this output, never by judgement. Each check carries its own sheet wording: --json writes it out
// with the results.
//
// Usage: node docs/testing/issue_58_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_58_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const DESKTOP={width:1400,height:900},PHONE={viewport:{width:412,height:915},isMobile:true,hasTouch:true};
const NONE='There is no Opposite Transparency button.',SAME='The same as v0.19.00.';
const MANUAL={manual:true,detail:'needs a person or a real device'};

const has=page=>page.evaluate(()=>{const button=document.getElementById('overlayToggle');return !!button&&button.getClientRects().length>0;});
const absent=async page=>{const there=await has(page);return {pass:!there,detail:there?'the button is there':'no such button'};};
const board=async(page,id)=>{if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);};
const openPanel=async page=>{if(!await has(page))throw new Error('no Opposite Transparency button');if(await page.locator('#overlayPanel').isHidden())await page.locator('#overlayToggle').click();};
// Drags the slider to a value as a person would, then puts it exactly there with the arrow keys.
async function slide(page,percent){
 await openPanel(page);const slider=page.locator('#overlayOpacity'),box=await slider.boundingBox();
 await page.mouse.move(box.x+box.width*.02,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width*percent/100,box.y+box.height/2,{steps:4});await page.mouse.up();
 for(let i=0;i<20;i++){const now=Number(await slider.inputValue());if(now===percent)break;await page.keyboard.press(now<percent?'ArrowRight':'ArrowLeft');}
}
const value=page=>page.locator('#overlayValue').textContent();
const title=page=>page.locator('#overlayToggle').getAttribute('title');
const closePanel=page=>page.keyboard.press('Escape');
// The share of the board's picture, in per cent, that is another colour than in the first picture.
async function changed(page,before){
 await page.waitForTimeout(400);const after=await page.locator('.boardarea').screenshot(),judge=await page.context().newPage();
 const share=await judge.evaluate(async images=>{const read=async data=>{const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const c=canvas.getContext('2d');c.drawImage(image,0,0);return c.getImageData(0,0,image.width,image.height).data;};
  const [a,b]=await Promise.all(images.map(read));let count=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30)count++;return 400*count/a.length;},[before.toString('base64'),after.toString('base64')]);
 await judge.close();return share;
}
const picture=async page=>{await page.waitForTimeout(400);return page.locator('.boardarea').screenshot();};
const lastRow=page=>page.evaluate(()=>{const bar=document.getElementById('toolbar').getBoundingClientRect(),boxes=[...document.getElementById('toolbar').children].map(el=>el.getBoundingClientRect()).filter(b=>b.width),low=Math.max(...boxes.map(b=>b.bottom));return Math.round(bar.right-Math.max(...boxes.filter(b=>Math.abs(b.bottom-low)<12).map(b=>b.right)));});
const onScreen=page=>page.locator('#overlayPanel').evaluate(panel=>{const p=panel.getBoundingClientRect();return p.left>=0&&p.right<=innerWidth&&p.bottom<=innerHeight;});

const checks=[
 {id:1,name:'The whole opposite layer, in each PCB colour',yourCheck:true,
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and click Fit. Click the button with a solid square in front of a dashed one, and drag its slider to 40%. Look at the board, then do the same with the colour menu set to Black and to White.',
  release:NONE,branch:'The panel says Opposite Transparency and 40%. The Bottom side\'s tracks show over the Top side in orange. In all three colours you can tell the orange tracks from the Top side\'s own, and still read the Top side.',
  async run(page,version){if(version==='release')return absent(page);await board(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();const shares=[];
   for(const colour of ['green','black','white']){await page.locator('#pcbColour').selectOption(colour);await slide(page,0);const before=await picture(page);await slide(page,40);if(await value(page)!=='40%')return {pass:false,detail:'the panel says '+await value(page)};const share=await changed(page,before);shares.push(share);}
   const says=(await page.locator('#overlayPanel').innerText()).replace(/\s+/g,' ').trim();
   return {pass:says==='Opposite Transparency 40%'&&shares.every(s=>s>10),detail:`panel says "${says}"; picture changed by ${shares.map(s=>s.toFixed(0)+'%').join(', ')} in green, black, white. Legibility is for the owner`};}},
 {id:2,name:'The two icons',yourCheck:true,
  steps:'Look at the two buttons between the side arrow and Fullscreen. Hold the mouse pointer still over each until its tooltip shows.',
  release:'One button, two stacked layers, with the tooltip Show opposite.',branch:'Two buttons that are easy to tell apart. The first, a layer with a dashed track between two pads, says Show opposite traces/pads. The second, a solid square in front of a dashed one, says Opposite Transparency: off.',
  async run(page,version){const first=await page.locator('.opposite-control').getAttribute('title');if(version==='release'){const r=await absent(page);return {pass:r.pass&&first==='Show opposite',detail:`tooltip "${first}"; ${r.detail}`};}
   const second=await has(page)?await title(page):'no button';return {pass:first==='Show opposite traces/pads'&&second==='Opposite Transparency: off',detail:`tooltips "${first}" and "${second}"`};}},
 {id:3,name:'Dragging stays smooth on the desktop',yourCheck:true,
  steps:'In Firefox, choose Amiga 1200 — Rev 1D.1, click Fit and drag the opposite transparency slider to 40%. Drag the board around for a few seconds and zoom in and out with the wheel. Set the slider to Off and do it again.',
  release:NONE,branch:'Dragging and zooming feel as smooth at 40% as with it off.',async run(page,version){return version==='release'?absent(page):MANUAL;}},
 {id:4,name:'Phone: slider, toolbar and panel',yourCheck:true,context:PHONE,
  steps:'On your phone, held upright, open the development site (see Setup). Tap the button with a solid square in front of a dashed one, and slide its slider with a finger to about half way. Tap the board to close the panel. Turn the phone sideways and look at the toolbar.',
  release:NONE,branch:'The whole panel is on screen and the slider follows your finger. The opposite side shows over the board. Held either way, the last toolbar row ends at the right edge.',
  async run(page,version){if(version==='release')return absent(page);if(!await has(page))throw new Error('no Opposite Transparency button');
   await page.locator('#overlayToggle').tap();const fits=await onScreen(page),box=await page.locator('#overlayOpacity').boundingBox();await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);const now=await value(page),up=await lastRow(page);
   await page.touchscreen.tap(200,600);const closed=await page.locator('#overlayPanel').isHidden();await page.setViewportSize({width:915,height:412});const side=await lastRow(page);
   return {pass:fits&&now==='50%'&&closed&&up<=1&&side<=1,detail:`panel on screen: ${fits}; tapped in the middle: ${now}; closed by a tap: ${closed}; space after the last row ${up} px upright, ${side} px sideways`};}},
 {id:5,name:'Tablet: nothing in the wrong place',yourCheck:true,
  steps:'On your tablet, open the development site (see Setup) and choose Amiga 1200 — Rev 1D.1. Set opposite transparency to about 40%. Zoom in and out and drag around for half a minute, on both sides.',
  release:NONE,branch:'The orange tracks stay lined up with the pads and holes, with no square blocks of the board missing or out of place. Dragging stays smooth.',async run(page,version){return version==='release'?absent(page):MANUAL;}},
 {id:6,name:'Each board keeps its own setting',
  steps:'Choose CD32 — Rev 3 and set opposite transparency to 40%. Choose CD32 — Rev 4.1 and look at the button\'s tooltip. Choose CD32 — Rev 3 again, press F5 and look at the tooltip.',
  release:NONE,branch:'CD32 Rev 4.1 says Opposite Transparency: off. CD32 Rev 3 says Opposite Transparency: 40%, also after F5.',
  async run(page,version){if(version==='release')return absent(page);await board(page,'cd32-rev3');await slide(page,40);await board(page,'cd32-rev4-1');const other=await title(page);await board(page,'cd32-rev3');await page.reload();await waitForApp(page);const back=await title(page);
   return {pass:other==='Opposite Transparency: off'&&back==='Opposite Transparency: 40%',detail:`Rev 4.1 "${other}", Rev 3 after F5 "${back}"`};}},
 {id:7,name:'Reset view settings',
  steps:'Choose CD32 — Rev 3 and set opposite transparency to 40%. Click Settings, then Reset view settings. Read the question, then click OK.',
  release:'There is no Opposite Transparency button. The question ends with PCB colour and connection panel layout.',branch:'The question ends with and turn off this board\'s opposite transparency. Afterwards the tooltip says Opposite Transparency: off.',
  async run(page,version){await board(page,'cd32-rev3');let asked='';page.once('dialog',dialog=>{asked=dialog.message();dialog.accept();});if(version==='branch'){await slide(page,40);await closePanel(page);}
   await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();await page.waitForTimeout(500);
   if(version==='release'){const r=await absent(page);return {pass:r.pass&&asked.endsWith('PCB colour and connection panel layout.'),detail:`asked "${asked}"`};}
   const now=await title(page);return {pass:asked.endsWith('and turn off this board\'s opposite transparency.')&&now==='Opposite Transparency: off',detail:`asked "${asked}"; then "${now}"`};}},
 {id:8,name:'Accelerated rendering off',
  steps:'Choose CD32 — Rev 3 and set opposite transparency to 40%. Click Settings and untick Accelerated rendering. When the page has reloaded, look at the toolbar. Then tick Accelerated rendering again.',
  release:NONE+' There is no Accelerated rendering tick box.',branch:'Unticked, the Opposite Transparency button is gone and the other buttons close the gap. Ticked again, the button is back and its tooltip says 40%.',
  async run(page,version){if(version==='release'){const r=await absent(page),box=await page.locator('#acceleratedRendering').count();return {pass:r.pass&&!box,detail:r.detail+`; tick boxes: ${box}`};}
   await board(page,'cd32-rev3');await slide(page,40);await closePanel(page);
   const press=async()=>{await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').click()]);await waitForApp(page,60000);};
   await press();const gone=!await has(page);await press();const back=await title(page);return {pass:gone&&back==='Opposite Transparency: 40%',detail:`button gone when unticked: ${gone}; ticked again: "${back}"`};}},
 {id:9,name:'Show opposite traces/pads is separate',
  steps:'Choose CD32 — Rev 3 and set opposite transparency to 40%. Click Show opposite traces/pads on, then off. Then set opposite transparency to Off.',
  release:NONE,branch:'Clicking Show opposite traces/pads leaves the tooltip at Opposite Transparency: 40%. Changing opposite transparency leaves Show opposite traces/pads as it was.',
  async run(page,version){if(version==='release')return absent(page);await board(page,'cd32-rev3');await slide(page,40);await closePanel(page);const box=page.locator('#showOppositeSide'),label=page.locator('.opposite-control');
   await label.click();const on=[await box.isChecked(),await title(page)];await slide(page,0);const kept=await box.isChecked();await slide(page,40);await closePanel(page);await label.click();const off=[await box.isChecked(),await title(page)];
   return {pass:on[0]&&kept&&!off[0]&&on[1].endsWith('40%')&&off[1].endsWith('40%'),detail:`ticked ${on[0]}, "${on[1]}"; still ticked with the overlay off: ${kept}; unticked ${!off[0]}, "${off[1]}"`};}},
 {id:10,name:'Amiga 2000 EATX: inner layers show both faces',
  steps:'Choose Amiga 2000 EATX — Rev 3.1 and click the side button until it shows 1, for Inner 1. Set opposite transparency to 40%.',
  release:'The Amiga 2000 EATX is not in the board list.',branch:'The tracks of both the Top and the Bottom side show over the inner layer in orange.',
  async run(page,version){if(version==='release'){const listed=await page.locator('#boardSelect option[value="a2000-eatx-r31"]').count();return {pass:!listed,detail:listed?'the board is listed':'the board is not listed'};}
   if(!await has(page))throw new Error('no Opposite Transparency button');
   await board(page,'a2000-eatx-r31');await showSide(page,'IN1');const before=await picture(page);await slide(page,40);const share=await changed(page,before),groups=await page.evaluate(()=>overlayGroupIds().map(id=>Object.entries(BOARD.manifest.sides).filter(([,s])=>s.groups[id]).map(([key])=>key)).flat());
   return {pass:groups.includes('TOP')&&groups.includes('BOT')&&!groups.includes('IN2')&&share>10,detail:`layers over Inner 1: ${[...new Set(groups)].join(', ')}; picture changed by ${share.toFixed(0)}%`};}},
 {id:11,name:'An ordinary signal still selects',
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and click Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){await board(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');
   const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
   const text=await page.locator('#selectedInfo').innerText(),lit=await page.evaluate(()=>selectedElements.length),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2&&lit>0,detail:`panel shows ${named.join(', ')||'none of the expected text'}; ${lit} items highlighted`};}}
];

async function runCheck(browser,browserName,check,version){
 const context=await browser.newContext(check.context||{viewport:DESKTOP}),errors=[];let r;
 try{const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await waitForApp(page,60000);
  r=await check.run(page,version);
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:check.id,version,browser:browserName,browserVersion:browser.version(),result:r.manual?'Not automatable':r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const browser=await playwright[name].launch({headless:true}),jobs=checks.flatMap(check=>['release','branch'].map(version=>({check,version}))),results=[];
  // Each check has a browser profile of its own, so three can run at a time.
  try{let next=0;await Promise.all([1,2,3].map(async()=>{for(let i;(i=next++)<jobs.length;)results[i]=await runCheck(browser,name,jobs[i].check,jobs[i].version);}));}finally{await browser.close();}
  all.push(...results);
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
