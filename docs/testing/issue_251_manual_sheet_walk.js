'use strict';
// Issue #251 manual test sheet walk: the undockable connection panel. It follows each check of the owner's sheet, on
// the latest release and on the new version, each in a fresh page opened from disk, and prints one result per check
// and version. A pass means that version did what the sheet's expected column for it says. The sheet's Automated
// columns are filled from this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_251_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.20.00 | tar -x -C <v0.20.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// Chromium only: it emulates the phone and the tablet. Smoothness, and how things look, are left to the owner.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_251_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const touch=(width,height)=>({viewport:{width,height},hasTouch:true,isMobile:true});
const DEVICES={desktop:{viewport:{width:1440,height:900}},phone:touch(390,844),tablet:touch(1180,820)};
const NONE='There is no undock icon, so this cannot be done.';
const CCK='Choose Amiga 1200 Rev 2B in the board menu. Type CCK in the search box and choose the first result (E126C pin 1, bottom side, pad click_BOT_13278).';
const GND='Choose Amiga 1200 Rev 2B. Type GND in the search box and choose the first result (BT9 pin 3, bottom side, pad click_BOT_13031).';
const ICON='the icon at the right end of the Connection details title bar';

const ready=page=>page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:90000});
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
async function pick(page,text){
 await page.locator('#search').fill(text);await page.locator('#searchResults [role=option]').first().click();await frames(page);
}
const look=page=>page.evaluate(()=>{
 const box=q=>{const e=document.querySelector(q);if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),right:Math.round(r.right),bottom:Math.round(r.bottom)};};
 const button=document.getElementById('panelUndock'),list=document.getElementById('connectedPads'),view=document.getElementById('pcbSvg');
 return {icon:Boolean(button),blue:Boolean(button?.classList.contains('is-on')),panel:box('#infoPanel'),card:box('#infoPanel .connection-card'),bar:box('#panelBar'),board:box('#svgHost'),
  main:box('main'),list:Boolean(list.getClientRects().length),rows:list.querySelectorAll('tbody tr').length,scrolls:list.scrollHeight>list.clientHeight+1,scrolled:list.scrollTop,
  background:getComputedStyle(document.querySelector('#infoPanel .connection-card')).backgroundColor,dot:selectedDot,boardId:window.PCB_BOARD.manifest.id,
  view:(typeof renderer!=='undefined'&&renderer?[vb.x,vb.y,vb.w,vb.h]:view.getAttribute('viewBox').split(/\s+/).map(Number)).map(Math.round)};
});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const say=s=>`panel ${s.panel?s.panel.w+'×'+s.panel.h+' at '+s.panel.x+','+s.panel.y:'hidden'}, board ${s.board.w} wide, ${s.rows} pads${s.list?'':' (list hidden)'}`;
async function toggle(page,how='click'){await page.locator('#panelUndock')[how]();await frames(page);return look(page);}
async function drag(page,x,y){
 const s=await look(page);
 await page.mouse.move(s.bar.x+40,s.bar.y+s.bar.h/2);await page.mouse.down();await page.mouse.move(x,y,{steps:8});await page.mouse.up();await frames(page);
 return look(page);
}
const inside=s=>s.bar.x>=0&&s.bar.right<=s.main.right+1&&s.bar.y>=s.main.y&&s.bar.bottom<=s.main.bottom+1;
// The release has no undock icon; where that is all a check expects of it, this is the whole check.
const absent=async page=>{const s=await look(page);return {pass:!s.icon,detail:s.icon?'there is an undock icon':'no undock icon'};};
const check=(id,name,yourCheck,steps,expectA,expectB,runNew,more={})=>({id,name,yourCheck,device:'desktop',steps,release:expectA,branch:expectB,
 run:(page,version)=>version==='release'?absent(page):runNew(page),...more});
const hiddenCards=page=>page.evaluate(()=>{
 const over=document.getElementById('infoPanel').getBoundingClientRect(),cards=[...document.querySelectorAll('#traceCards>*')].filter(c=>c.getClientRects().length);
 return {cards:cards.length,hidden:cards.filter(c=>{const r=c.getBoundingClientRect();return r.left<over.right&&r.right>over.left&&r.top<over.bottom&&r.bottom>over.top;}).length};
});
const NETS=[['LINE471','U1'],['LINE190','U2'],['LINE314','U7'],['LINE401','U4'],['LINE407','U3'],['LINE200','U8'],['LINE371','U4'],['LINE356','U8'],['LINE379','U3'],['LINE158','U6'],['LINE417','U1'],['LINE426','U5']];
async function keepTwelve(page){
 await page.locator('#multiSelect').click();
 for(const [line,part] of NETS){
  const at=await page.evaluate(([line,part])=>{const pads=PADS_BY_LINE.get(line).filter(p=>p.name===part),id=(pads.find(p=>(BOARD.manifest.layerToSide[p.layer]||BOARD.manifest.defaultSide)===side)||pads[0]).id;
   const el=renderer?.element(id)||document.getElementById(id),b=renderer?renderer.bounds(el):el.getBBox(),svg=document.getElementById('pcbSvg'),before=svg.getAttribute('viewBox');
   svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);let m=svg.getScreenCTM();for(const t of (renderer?.element('svg_drawbox')||document.getElementById('svg_drawbox')).transform.baseVal)m=m.multiply(t.matrix);
   if(before===null)svg.removeAttribute('viewBox');else svg.setAttribute('viewBox',before);
   const p=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(m);return {x:p.x,y:p.y};},[line,part]);
  await page.mouse.click(at.x,at.y);await frames(page);
 }
}
// Drags with a finger, which only the browser's debugging protocol can do.
async function fingerDrag(page,dy){
 const s=await look(page),x=s.bar.x+60,y=s.bar.y+s.bar.h/2,session=await page.context().newCDPSession(page);
 const send=(type,points)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 await send('touchStart',[{x,y}]);for(let i=1;i<=5;i++)await send('touchMove',[{x,y:y+dy*i/5}]);await send('touchEnd',[]);
 await page.waitForTimeout(300);return look(page);
}
const touchRun=dy=>async page=>{
 await pick(page,'CCK');const docked=await look(page),up=await toggle(page,'tap'),moved=await fingerDrag(page,dy),back=await toggle(page,'tap');
 return {pass:up.blue&&up.panel.w<docked.panel.w&&Math.abs(moved.panel.y-up.panel.y-dy)<=2&&same(back.panel,docked.panel),detail:`docked ${say(docked)}; undocked ${say(up)}; dragged to y ${moved.panel.y}; docked again ${say(back)}`};
};

const checks=[
 check(1,'The undock icon',true,'Look at the right end of the Connection details title bar.',
  'There is no icon there.','There is a “pop out” icon (a square with an arrow leaving it). It matches the style of the other icons.',
  async page=>{const s=await look(page);return {pass:s.icon&&s.bar.h>0,detail:`icon present: ${s.icon}`};}),
 check(2,'Undock the panel',true,`${CCK} Click ${ICON}.`,NONE,
  'The panel becomes a little smaller all round and only as tall as its six pads, with a see-through background and a shadow. The icon turns blue. The board widens into the space. The text is still easy to read.',
  async page=>{await pick(page,'CCK');const a=await look(page),b=await toggle(page);return {pass:b.blue&&b.rows===6&&b.panel.w===a.panel.w-24&&b.panel.h<a.panel.h&&b.board.w>a.board.w&&b.background!==a.background,detail:`${say(a)} → ${say(b)}`};}),
 check(3,'Move it around',true,`With the panel undocked, drag its title bar with the mouse to the middle of the board, then far beyond the top left corner of the window, then far beyond the bottom right.`,NONE,
  'The panel follows the mouse. It stops at the edges below the top toolbar, and its title bar never leaves the window.',
  async page=>{await pick(page,'CCK');await toggle(page);const mid=await drag(page,600,400),lost=await drag(page,-500,-500),far=await drag(page,3000,3000);
   return {pass:Math.abs(mid.panel.x-560)<=2&&inside(lost)&&lost.panel.x===0&&inside(far)&&far.bar.y>600,detail:`middle ${say(mid)}; top left ${say(lost)}; bottom right ${say(far)}`};}),
 check(4,'Readable over the White board',true,`${CCK} Undock the panel, choose White in the colour menu and drag the panel over the middle of the board.`,NONE,
  'The board shows faintly through the panel, and its text is still easy to read.',
  async page=>{await pick(page,'CCK');await toggle(page);await page.locator('#pcbColour').selectOption('white');const s=await drag(page,600,300);return {pass:/rgba\(.+, 0\.8\d*\)/.test(s.background),detail:`panel background ${s.background}`};}),
 check(5,'A long list',false,`${GND} Undock the panel. Drag it down until it reaches the bottom of the window. Turn the mouse wheel over the list of pads.`,NONE,
  'The panel ends at the bottom of the window. The list scrolls with the wheel, and the board does not zoom.',
  async page=>{await pick(page,'GND');await toggle(page);const s=await drag(page,900,600),view=s.view;
   await page.mouse.move(s.panel.x+100,s.panel.bottom-60);await page.mouse.wheel(0,400);await page.waitForTimeout(300);const after=await look(page);
   return {pass:s.rows>500&&s.scrolls&&s.panel.bottom<=s.main.bottom+1&&after.scrolled>0&&same(after.view,view),detail:`${say(s)}; bottom ${s.panel.bottom} of ${s.main.bottom}; scrolled ${after.scrolled}`};}),
 check(6,'Hide and show the list',false,`${CCK} Undock the panel. Click the arrow at the right of Connected pads, then click it again.`,NONE,
  'The first click hides the list and the panel gets shorter. The second brings the list back.',
  async page=>{await pick(page,'CCK');const a=await toggle(page);await page.locator('#padsToggle').click();await frames(page);const b=await look(page);await page.locator('#padsToggle').click();await frames(page);const c=await look(page);
   return {pass:!b.list&&b.panel.h<a.panel.h&&c.list&&c.panel.h===a.panel.h,detail:`${a.panel.h} → ${b.panel.h} → ${c.panel.h} px tall`};}),
 check(7,'Click a pad in the list',false,`${CCK} Undock the panel. Click the second row of the list.`,NONE,
  'That pad becomes the selected one: the name and details at the top of the panel change to it.',
  async page=>{await pick(page,'CCK');const a=await toggle(page),row=page.locator('#connectedPads tbody tr').nth(1),dot=await row.getAttribute('data-dot');await row.click();await frames(page);const b=await look(page);
   return {pass:a.dot!==dot&&b.dot===dot,detail:`${a.dot} → ${b.dot}`};}),
 check(8,'Cards of kept connections',true,'Choose Amiga 500 Rev 8A. Click the Select several traces icon in the top bar, then click pads on different tracks until there are twelve cards. Undock the panel, then drag it to the top left of the board.',
  'There is no Select several traces icon in this version, so there are no cards and this cannot be done.','No card, and not the eraser after the cards, is ever hidden under the panel: the cards wrap beside it.',
  async page=>{await keepTwelve(page);await toggle(page);const a=await hiddenCards(page);await drag(page,0,0);const b=await hiddenCards(page);
   return {pass:a.cards===13&&!a.hidden&&!b.hidden,detail:`${a.cards} cards; hidden at the right ${a.hidden}, at the left ${b.hidden}`};},
  {board:'a500-rev8a',run:async(page,version)=>{if(version==='release'){const there=await page.locator('#multiSelect').count();return {pass:!there,detail:`Select several traces icons: ${there}`};}
   await keepTwelve(page);await toggle(page);const a=await hiddenCards(page);await drag(page,0,0);const b=await hiddenCards(page);
   return {pass:a.cards===13&&!a.hidden&&!b.hidden,detail:`${a.cards} cards; hidden at the right ${a.hidden}, at the left ${b.hidden}`};}}),
 check(9,'Remembered after a reload and on another board',false,`${CCK} Undock the panel, drag it to the middle and hide the list. Wait a second, press F5, then choose Amiga 500 Rev 8A in the board menu.`,NONE,
  'After F5, and again on the Amiga 500, the panel is still undocked, in the same place, with the list hidden.',
  async page=>{await pick(page,'CCK');await toggle(page);await drag(page,600,300);await page.locator('#padsToggle').click();await frames(page);const a=await look(page);
   await page.waitForTimeout(1000);await page.reload();await ready(page);await frames(page);const b=await look(page);
   await Promise.all([page.waitForEvent('load'),page.locator('#boardSelect').selectOption('a500-rev8a')]);await ready(page);await frames(page);const c=await look(page);
   const kept=s=>s.blue&&!s.list&&s.panel.x===a.panel.x&&s.panel.y===a.panel.y;
   return {pass:kept(b)&&kept(c)&&c.boardId==='a500-rev8a',detail:`before ${say(a)}; after F5 ${say(b)}; Amiga 500 ${say(c)}`};}),
 check(10,'Dock it again',false,`${CCK} Note the size of the panel. Undock it, drag it elsewhere, then click the icon again.`,NONE,
  'The panel returns to its place at the right, at exactly the size it was, with the full list. The board returns to its earlier size.',
  async page=>{await pick(page,'CCK');const a=await look(page);await toggle(page);await drag(page,400,300);const b=await toggle(page);
   return {pass:!b.blue&&b.list&&same([a.panel,a.board,a.view],[b.panel,b.board,b.view]),detail:`${say(a)} → ${say(b)}`};}),
 check(11,'Reset view settings',false,'Undock the panel. Open Settings, choose Reset view settings and confirm.',NONE,
  'The panel is docked again at its usual size.',
  async page=>{const a=await look(page);await toggle(page);await page.locator('#settingsToggle').click();page.once('dialog',d=>d.accept());await page.locator('#resetViewSettings').click();await page.waitForTimeout(500);const b=await look(page);
   return {pass:!b.blue&&same(a.panel,b.panel),detail:`${say(a)} → ${say(b)}`};}),
 check(12,'Make the window narrower',false,'Undock the panel. Make the browser window much narrower, then wide again.',NONE,
  'The panel stays in the window at every width, with its title bar in reach.',
  async page=>{await toggle(page);await page.setViewportSize({width:600,height:800});await frames(page);const a=await look(page);await page.setViewportSize({width:1440,height:900});await frames(page);const b=await look(page);
   return {pass:a.blue&&b.blue&&inside(a)&&inside(b),detail:`narrow ${say(a)}; wide ${say(b)}`};}),
 {id:13,name:'Smooth with Accelerated rendering off',yourCheck:true,device:'desktop',notAutomatable:true,
  steps:'Choose Amiga 4000T Rev 4. In Settings, untick Accelerated rendering. Undock the panel and drag it around with nothing selected. Tick the box again afterwards.',
  release:NONE,branch:'The panel moves with the mouse without long stalls.'},
 {id:14,name:'Docked panel still collapses and resizes (control)',yourCheck:false,device:'desktop',
  steps:'With the panel docked, drag its left edge to make it wider. Then click the tab on its left edge to collapse it, and the tab at the right of the window to bring it back.',
  release:'The panel gets wider, collapses and comes back.',branch:'The same as v0.20.00.',
  async run(page){const a=await look(page);await page.mouse.move(a.panel.x+3,a.panel.y+200);await page.mouse.down();await page.mouse.move(a.panel.x-80,a.panel.y+200,{steps:5});await page.mouse.up();await frames(page);const b=await look(page);
   await page.locator('#panelCollapse').click();await frames(page);const c=await look(page);await page.locator('#panelExpand').click();await frames(page);const d=await look(page);
   return {pass:b.panel.w>a.panel.w&&!c.panel&&d.panel.w===b.panel.w,detail:`widths ${a.panel.w} → ${b.panel.w} → hidden ${!c.panel} → ${d.panel.w}`};}},
 check(15,'Tablet',true,'On your tablet, held sideways: choose CCK as in check 2, tap the undock icon, drag the title bar down with a finger, then tap the icon again.',NONE,
  'The tap undocks the panel, it follows your finger without the page scrolling, and the second tap docks it at its earlier size.',touchRun(150),{device:'tablet'}),
 check(16,'Phone, held upright',true,'On your phone: choose CCK as in check 2, tap the undock icon (left of the collapse tab), drag the title bar up with a finger, then tap the icon again.',NONE,
  'The icon is not covered by the collapse tab. The panel undocks, follows your finger, and docks again at its earlier size.',touchRun(-150),{device:'phone'})
];

(async()=>{
 const browser=await playwright.chromium.launch(),results=[];
 try{
  for(const one of checks){
   const row={id:one.id,name:one.name,yourCheck:one.yourCheck,steps:one.steps,expected:{release:one.release,branch:one.branch},automated:{}};
   for(const version of ['release','branch']){
    if(one.notAutomatable&&version==='branch'&&!control){row.automated[version]={result:'Not automatable',detail:'smoothness is judged by eye'};continue;}
    const context=await browser.newContext(DEVICES[one.device]),page=await context.newPage(),errors=[];
    page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
    let outcome;
    try{
     await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board='+(one.board||'a1200-rev2b'));await ready(page);await frames(page);
     outcome=one.notAutomatable?await absent(page):await one.run(page,version);
    }catch(error){outcome={pass:false,detail:error.message.split('\n')[0]};}
    if(errors.length)outcome={pass:false,detail:'page errors: '+errors.join('; ')};
    row.automated[version]={result:outcome.pass?'Pass':'Fail',detail:outcome.detail};await context.close();
   }
   results.push(row);
   console.log(`${String(one.id).padStart(2)} ${one.name}\n   release: ${row.automated.release.result} — ${row.automated.release.detail}\n   new:     ${row.automated.branch.result} — ${row.automated.branch.detail}`);
  }
  if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({browser:browser.version(),control,checks:results},null,1));
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
