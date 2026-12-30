'use strict';
// Issue #140 manual test sheet walk. It follows each check of the owner's sheet as worded, in a
// fresh page, on the v0.17.02 release and on the branch, both opened from disk, and prints one
// Pass / Fail / Not automatable result per check, version and browser. The sheet's Automated
// columns are filled from this output, never by judgement.
//
// Usage: node docs/testing/issue_140_manual_sheet_walk.js <v0.17.02-dir> [branch-dir]
//          [--browsers=firefox,chromium] [--json=<file>] [--control]
//        node docs/testing/issue_140_manual_sheet_walk.js [branch-dir] --current-only [--browsers=...] [--json=<file>]
// --control puts the release in the branch's slot, to show that the checks tell the versions apart.
// --current-only walks the branch alone, without a copy of the release. CI uses it.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {chooseColour,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control'),currentOnly=process.argv.includes('--current-only');
if(currentOnly?control||args.length>1:!args[0]){console.error('Usage: node docs/testing/issue_140_manual_sheet_walk.js <v0.17.02-dir> [branch-dir] [--browsers=firefox,chromium] [--json=file] [--control]\n       node docs/testing/issue_140_manual_sheet_walk.js [branch-dir] --current-only [--browsers=firefox,chromium] [--json=file]');process.exit(2);}
const versions=currentOnly?{branch:path.resolve(args[0]||'.')}:{release:path.resolve(args[0]),branch:path.resolve(control?args[0]:(args[1]||'.'))};
const browsers=(flag('browsers')||'firefox,chromium').split(',');

const A600_STATS='586 components · 5,844 pads/vias · 660 trace records';
const PIN36='click_BOT_10051'; // A600 CN15 pin 36, bottom side.
const RESET_PROMPT='Reset all view settings to their defaults? This will reset the current board view and connection panel layout, and turn off this board\'s opposite transparency.';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const visible=(page,sel)=>page.locator(sel).first().isVisible().catch(()=>false);
const count=(page,sel)=>page.locator(sel).count();
const box=(page,sel)=>page.locator(sel).first().evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,top:r.top,bottom:r.bottom,left:r.left,right:r.right};});
// Issue #189: with Canvas drawing the view and the layers are not in the page. Releases before it have no renderer.
const viewBox=page=>page.evaluate(()=>typeof renderer!=='undefined'&&renderer?[vb.x,vb.y,vb.w,vb.h]:document.getElementById('pcbSvg').getAttribute('viewBox').split(/\s+/).map(Number));
const layerVisible=(page,id)=>page.evaluate(id=>(typeof renderer!=='undefined'&&renderer?renderer.element(id):document.getElementById(id))?.getAttribute('visibility')==='visible',id);
const all=xs=>xs.every(Boolean);

// The grip is grabbed a quarter of the way down: the panel's collapse tab covers its midpoint.
async function dragGrip(page,dx,dy){
 const g=await page.locator('#panelResize').boundingBox();
 const x=g.x+g.width/2,y=g.height>g.width?g.y+g.height/4:g.y+g.height/2;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:4});await page.mouse.up();await sleep(150);
}
// The side control's label: its accessible name, which its tooltip starts with. Since #124 the tooltip
// also names the key ("Top view (switch side: Space)"); a tooltip that does not start with the name fails.
async function sideLabel(t){const name=await t.getAttribute('aria-label'),title=await t.getAttribute('title');return title&&title.startsWith(name.replace(/\)$/,''))?name:`mismatch: "${title}" / "${name}"`;}
// Check 13's steps: search CN15 and choose the result for pin 36 on the bottom side.
async function choosePin36(page){
 await page.locator('#search').fill('CN15');
 const row=page.locator(`#searchResults button[data-dot="${PIN36}"]`);
 await row.waitFor({state:'visible',timeout:10000});
 const text=(await row.innerText()).replace(/\s+/g,' ').trim();
 await row.click();
 await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('CC_CD_1'),null,{timeout:10000});
 return text;
}

// Checks 24–27: the logo's size and place, and whether the board menu is wide enough for its label.
const logoFacts=page=>page.evaluate(()=>{const h=document.querySelector('header').getBoundingClientRect(),l=document.getElementById('appLogo').getBoundingClientRect(),m=document.getElementById('boardSelect').getBoundingClientRect();
 const items=[...document.querySelectorAll('header button,header select,header input:not([type=checkbox]),#appLogo')].filter(e=>e.offsetParent!==null).map(e=>{const b=e.getBoundingClientRect();return b.top+b.height/2;});
 return {headerH:Math.round(h.height),logoH:Math.round(l.height),logoL:Math.round(l.left),logoR:Math.round(l.right),inside:l.top>=h.top-0.5&&l.bottom<=h.bottom+0.5,ratioOk:Math.abs(l.width/l.height-9050/1513)<0.1,
  spread:Math.round(Math.max(...items)-Math.min(...items)),logoAlone:l.bottom<=m.top};});
// A native menu needs room for its label and its arrow. Measured in headless Firefox 162 and
// Chromium 160: a menu 36 px wider than its label's text shows the label whole; one 25 px wider
// cuts it off in Firefox. So a label fits where the menu is at least 34 px wider than its text.
const menuFacts=page=>page.evaluate(()=>{const sel=document.getElementById('boardSelect'),cs=getComputedStyle(sel),c=document.createElement('canvas').getContext('2d');c.font=cs.font;
 const label=sel.options[sel.selectedIndex].text,need=Math.ceil(c.measureText(label).width+34),width=Math.round(sel.getBoundingClientRect().width);
 return {label,need,width,fits:width>=need};});

// Checks 29–32: where the board area and connection panel sit inside main.
const layoutFacts=page=>page.evaluate(()=>{const r=e=>e.getBoundingClientRect();const m=r(document.querySelector('main')),b=r(document.querySelector('.boardarea')),panel=document.getElementById('infoPanel'),p=r(panel);
 return {mainW:Math.round(m.width),mainH:Math.round(m.height),boardW:Math.round(b.width),boardH:Math.round(b.height),panelH:Math.round(p.height),panelHidden:getComputedStyle(panel).display==='none',
  panelBelow:p.top>=b.bottom-1,fills:Math.abs(b.width-m.width)<=2&&Math.abs(b.height-m.height)<=2};});

// Checks 33–36: where the panel sits on a short landscape screen.
const sideFacts=page=>page.evaluate(()=>{const r=e=>e.getBoundingClientRect();const h=r(document.querySelector('header')),m=r(document.querySelector('main')),b=r(document.querySelector('.boardarea')),p=r(document.getElementById('infoPanel'));
 return {h:innerHeight,headerH:Math.round(h.height),mainTop:Math.round(m.top),boardW:Math.round(b.width),boardH:Math.round(b.height),panelW:Math.round(p.width),panelTop:Math.round(p.top),
  beside:p.left>=b.right-1&&Math.abs(p.top-b.top)<2,onScreen:p.bottom<=innerHeight+1&&p.right<=innerWidth+1,overflow:document.documentElement.scrollWidth>innerWidth};});

const checks=[
 {id:1,name:'One toolbar row',async run(page,v){
  if(v==='release'){const h=await box(page,'header'),t=await box(page,'#toolbar');return {pass:t.top>=h.bottom-1,detail:`header ends at ${Math.round(h.bottom)} px, toolbar row starts at ${Math.round(t.top)} px`};}
  const h=await box(page,'header');const ids=['#appLogo','#boardSelect','#search','#fit','#zoomIn','#zoomOut','#sideToggle','.opposite-control','#fullscreenToggle','#settingsToggle'];
  const centres=[];for(const sel of ids){const b=await box(page,sel);centres.push(b.top+b.h/2);}
  const spread=Math.max(...centres)-Math.min(...centres),inside=centres.every(c=>c>h.top&&c<h.bottom),m=await box(page,'main');
  return {pass:inside&&spread<12&&Math.abs(m.top-h.bottom)<2,detail:`11 controls inside the ${Math.round(h.h)} px header, centres within ${spread.toFixed(1)} px; board starts ${Math.round(m.top-h.bottom)} px below it`};}},
 {id:2,name:'Toolbar collapse',async run(page,v){
  if(v==='branch')return {pass:await count(page,'#toolbarToggle')===0&&await count(page,'[title*="toolbar" i]')===0,detail:'No toolbar collapse control'};
  await page.locator('#toolbarToggle').click();const hidden=await page.locator('#toolbar').isHidden();await page.locator('#toolbarToggle').click();
  return {pass:hidden&&await page.locator('#toolbar').isVisible(),detail:`tab hid the toolbar: ${hidden}; shown again: true`};}},
 {id:3,name:'Board-version badge and app version',async run(page,v){
  if(v==='release'){const badge=(await page.locator('#boardVersion').innerText()).trim(),ver=(await page.locator('#appVersion').innerText()).trim();
   return {pass:badge.toUpperCase()==='A600 REV 2A'&&/^v0\.17\.02$/.test(ver)&&await page.locator('.header-brand #appVersion').isVisible(),detail:`badge "${badge}", version "${ver}" beside the logo`};}
  return {pass:await count(page,'#boardVersion')===0&&!(await page.locator('#appVersion').isVisible()),detail:'No badge; version not shown until the cog menu opens'};}},
 {id:4,name:'Statistics line',async run(page,v){
  const text=(await page.locator('#status').innerText().catch(()=>'')).trim(),shown=await visible(page,'#status');
  if(v==='release')return {pass:shown&&text===A600_STATS,detail:`status reads "${text}"`};
  const anywhere=await page.evaluate(()=>document.body.innerText.includes('trace records'));
  return {pass:!shown&&!anywhere,detail:`message line hidden (${JSON.stringify(text)}); no counts on the page`};}},
 {id:5,name:'Settings menu contents',async run(page,v){
  if(v==='release'){const links=[];for(const t of ['README','Changelog','Data quality report'])links.push(await page.locator('header a',{hasText:t}).first().isVisible());
   return {pass:await count(page,'#settingsToggle')===0&&all(links),detail:'No cog; README, Changelog and Data quality report links at top right'};}
  await page.locator('#settingsToggle').click();const open=await page.locator('#settingsMenu').isVisible();
  // #93/#124 added "Keyboard shortcuts" (with a ? key) after Reset view settings; a release before it has none.
  // #189 added "Accelerated rendering" in the same way, #230 "Touch controls", hidden without a touch screen, and #280 "Save and Import".
  const items=await page.locator('#settingsMenu .settings-link:not([hidden])').evaluateAll(es=>es.map(e=>{const c=e.cloneNode(true);c.querySelectorAll('kbd').forEach(k=>k.remove());return c.textContent.replace('↗','').trim();}));
  const ver=(await page.locator('#settingsMenu #appVersion').innerText()).trim(),label=(await page.locator('#settingsMenu .settings-version span').first().innerText()).trim();
  // The version shown must be the one js/version.js sets, so the check holds for release builds
  // (vX.Y.Z) and development builds (vX.Y.Z+dev) alike.
  const want_ver=await page.evaluate(()=>window.APP_VERSION&&window.APP_VERSION.label);
  const want=['Reset view settings',...(items.includes('Accelerated rendering')?['Accelerated rendering']:[]),...(items.includes('Save and Import')?['Save and Import']:[]),...(items.includes('Keyboard shortcuts')?['Keyboard shortcuts']:[]),...(items.includes('Touch controls')?['Touch controls']:[]),...(items.includes('Take the tour')?['Take the tour']:[]),'README','Changelog','Data quality report','GitHub project'];
  return {pass:open&&JSON.stringify(items)===JSON.stringify(want)&&label==='Application version'&&ver===want_ver,detail:`items: ${items.join(', ')}; "${label}" ${ver} (js/version.js: ${want_ver})`};}},
 {id:6,name:'Escape closes Settings',async run(page,v){
  if(v==='release')return {pass:await count(page,'#settingsToggle')===0,detail:'No cog in the release'};
  await page.locator('#settingsToggle').click();await page.keyboard.press('Escape');
  const focus=await page.evaluate(()=>document.activeElement?.id);
  return {pass:await page.locator('#settingsMenu').isHidden()&&focus==='settingsToggle',detail:`menu closed; focus on #${focus}`};}},
 {id:7,name:'Clicking elsewhere closes Settings',async run(page,v){
  if(v==='release')return {pass:await count(page,'#settingsToggle')===0,detail:'No cog in the release'};
  await page.locator('#settingsToggle').click();await page.locator('#search').click();
  return {pass:await page.locator('#settingsMenu').isHidden(),detail:'menu closed after a click in the search box'};}},
 {id:8,name:'Changelog link',async run(page,v,ctx){
  if(v==='branch')await page.locator('#settingsToggle').click();
  // Since #164 the changelog opens in a window over the app; releases from #140 to v0.19.00 open a tab.
  if(v==='branch'&&await count(page,'#openChangelog')){
   await page.locator('#openChangelog').click();await page.locator('#changelogDocument h3').first().waitFor();
   const title=await page.locator('#reportTitle').innerText(),closed=await page.locator('#settingsMenu').isHidden();
   return {pass:title==='Changelog'&&closed,detail:`window: ${title}; menu closed: ${closed}`};}
  const link=v==='branch'?page.locator('#settingsMenu a',{hasText:'Changelog'}):page.locator('header a',{hasText:'Changelog'});
  const [tab]=await Promise.all([ctx.waitForEvent('page',{timeout:10000}),link.click()]);
  const url=tab.url()||await tab.waitForURL(/CHANGELOG/,{timeout:5000}).then(()=>tab.url()).catch(()=>'');
  const closed=v==='release'||await page.locator('#settingsMenu').isHidden();
  return {pass:/CHANGELOG\.md$/.test(url)&&closed,detail:`new tab: ${path.basename(url)}${v==='branch'?'; menu closed':''}`};}},
 {id:9,name:'GitHub project link',async run(page,v){
  if(v==='release')return {pass:await count(page,'a[href*="github.com"]')===0,detail:'No GitHub link'};
  const a=page.locator('#settingsMenu a',{hasText:'GitHub project'});
  const [href,target,rel]=await Promise.all([a.getAttribute('href'),a.getAttribute('target'),a.getAttribute('rel')]);
  return {pass:href==='https://github.com/MrClump/Amiga-PCB-Workbench'&&target==='_blank'&&/noopener/.test(rel||''),detail:`${href}, new tab, rel="${rel}" (not opened: the walk is offline)`};}},
 {id:10,name:'Reset view settings',async run(page,v){
  if(v==='release')return {pass:await page.getByText('Reset view settings').count()===0,detail:'No reset action'};
  await chooseColour(page,'black');await page.locator('.opposite-control').click();await page.locator('#panelCollapse').click();await showSide(page,'BOT');
  let prompt='';page.once('dialog',d=>{prompt=d.message();d.accept();});
  await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();await sleep(400);
  const s=await page.evaluate(()=>({colour:document.querySelector('#pcbColour input:checked').value,opposite:document.getElementById('showOppositeSide').checked,collapsed:document.querySelector('main').classList.contains('panel-collapsed'),side:document.getElementById('sideToggle').dataset.side,title:document.getElementById('sideToggle').title}));
  return {pass:prompt===RESET_PROMPT&&s.colour==='black'&&!s.opposite&&!s.collapsed&&s.side==='TOP',detail:`asked "${prompt}"; then colour ${s.colour}, Show opposite ${s.opposite?'on':'off'}, panel ${s.collapsed?'collapsed':'open'}, "${s.title}"`};}},
 {id:11,name:'Fit board and zoom',async run(page){
  const v0=await viewBox(page);await page.locator('#zoomIn').click();await sleep(200);await page.locator('#zoomIn').click();await sleep(300);
  const v1=await viewBox(page);await page.locator('#zoomOut').click();await sleep(300);const v2=await viewBox(page);await page.locator('#fit').click();await sleep(300);const v3=await viewBox(page);
  const same=v3.every((n,i)=>Math.abs(n-v0[i])<=Math.max(1,Math.abs(v0[i])*0.01));
  return {pass:v1[2]<v0[2]*0.8&&v2[2]>v1[2]&&same,detail:`view width ${Math.round(v0[2])} → zoom in twice ${Math.round(v1[2])} → zoom out ${Math.round(v2[2])} → fit ${Math.round(v3[2])}`};}},
 {id:12,name:'Side control',async run(page,v){
  if(v==='release'){await page.locator('#back').click();const bot=await layerVisible(page,'layer_bot')&&await page.locator('#back.active').count()===1;await page.locator('#front').click();const top=await layerVisible(page,'layer_top')&&await page.locator('#front.active').count()===1;return {pass:bot&&top,detail:`Bottom button shows the bottom: ${bot}; Top button shows the top: ${top}`};}
  const t=page.locator('#sideToggle'),arrow=t.locator('.side-direction');const t0=await sideLabel(t),a0=await arrow.getAttribute('d');
  await t.click();await sleep(200);const bot=await layerVisible(page,'layer_bot'),t1=await sideLabel(t),a1=await arrow.getAttribute('d');
  await t.click();await sleep(200);const top=await layerVisible(page,'layer_top'),t2=await sideLabel(t);
  return {pass:t0==='Top view (switch side)'&&/^M12 19V5/.test(a0)&&bot&&t1==='Bottom view (switch side)'&&/^M12 5v14/.test(a1)&&top&&t2===t0,detail:`"${t0}" (arrow up) → click: bottom shown, "${t1}" (arrow down) → click: top shown, "${t2}"`};}},
 {id:13,name:'Side control follows a search result',async run(page,v){
  const text=await choosePin36(page);const bot=await layerVisible(page,'layer_bot');
  if(v==='release')return {pass:bot&&await page.locator('#back.active').count()===1,detail:`chose "${text}": bottom shown, Bottom button highlighted`};
  const title=await sideLabel(page.locator('#sideToggle')),d=await page.locator('#sideToggle .side-direction').getAttribute('d');
  return {pass:bot&&title==='Bottom view (switch side)'&&/^M12 5v14/.test(d),detail:`chose "${text}": bottom shown, side button "${title}", arrow down`};}},
 {id:14,name:'Show opposite',async run(page,v){
  await choosePin36(page);const ghosts=()=>page.evaluate(()=>(typeof renderer!=='undefined'&&renderer?renderer.element('svg_drawbox'):document).querySelectorAll('.opposite-side-ghost').length);const before=await ghosts();
  if(v==='release'){await page.locator('#showOppositeSide').check();await sleep(200);const on=await ghosts();await page.locator('#showOppositeSide').uncheck();await sleep(200);const off=await ghosts();return {pass:before===0&&on>0&&off===0,detail:`faint top-side pieces: ${before} → ticked ${on} → unticked ${off}`};}
  const c=page.locator('.opposite-control');await c.click();await sleep(200);const on=await ghosts(),bg=await c.evaluate(e=>getComputedStyle(e).backgroundColor);await c.click();await sleep(200);const off=await ghosts(),bgOff=await c.evaluate(e=>getComputedStyle(e).backgroundColor);
  return {pass:before===0&&on>0&&off===0&&bg==='rgb(18, 63, 112)'&&bgOff!==bg,detail:`faint top-side pieces: ${before} → on ${on} (button ${bg}) → off ${off} (button ${bgOff})`};}},
 {id:15,name:'Connection panel',async run(page,v){
  await choosePin36(page);const h2=await page.locator('#infoPanel .card h2').allInnerTexts(),rows=await page.locator('#connectedPads tr').count(),clear=await page.locator('#clearTrace').isEnabled();
  if(v==='release')return {pass:JSON.stringify(h2)===JSON.stringify(['Selected connection','Connected pads'])&&rows>0&&clear,detail:`cards: ${h2.join(' | ')}; ${rows} connected-pad rows`};
  const divider=await page.locator('.connection-divider').isVisible(),heading=(await page.locator('.connected-heading').innerText()).trim();
  const order=await page.evaluate(()=>{const ids=['selectedInfo','connectedPads','clearTrace'].map(id=>document.getElementById(id).getBoundingClientRect().top);const d=document.querySelector('.connection-divider').getBoundingClientRect().top;const clear=document.getElementById('clearTrace').getBoundingClientRect(),info=document.getElementById('selectedInfo').getBoundingClientRect();return ids[0]<d&&d<ids[1]&&clear.left>=info.right&&clear.bottom<=d;}); // Clear selection moved beside the summary (issue #234).
  return {pass:JSON.stringify(h2)===JSON.stringify(['Connection details'])&&divider&&heading==='Connected pads'&&order&&rows>0&&clear,detail:`one card "${h2[0]}": summary, line, "${heading}" (${rows} rows), Clear selection beside the summary`};}},
 {id:16,name:'Clear selection',async run(page){
  await choosePin36(page);await page.locator('#clearTrace').click();const text=(await page.locator('#connectedPads').innerText()).trim();
  return {pass:text==='No connection selected.'&&!(await page.locator('#clearTrace').isEnabled()),detail:`connected pads read "${text}"; Clear selection greyed out`};}},
 {id:17,name:'Collapse and expand the panel',async run(page){
  const tab=await box(page,'#panelCollapse'),panel=await box(page,'#infoPanel');
  await page.locator('#panelCollapse').click();const collapsed=await page.locator('#infoPanel').isHidden();await page.locator('#panelExpand').click();const back=await page.locator('#infoPanel').isVisible();
  return {pass:collapsed&&back&&Math.abs(tab.left-panel.left)<10,detail:`tab on the panel's left edge at ${Math.round(tab.top)} px; panel hidden ${collapsed}, back ${back}`};}},
 {id:18,name:'Resize the panel',async run(page){
  const w0=(await box(page,'#infoPanel')).w;await dragGrip(page,-60,0);const w1=(await box(page,'#infoPanel')).w;
  return {pass:w1>w0+40,detail:`panel width ${Math.round(w0)} → ${Math.round(w1)} px after a 60 px drag`};}},
 {id:19,name:'Panel width kept on board change',async run(page){
  await dragGrip(page,-60,0);const w1=(await box(page,'#infoPanel')).w;await switchBoard(page,'a500-rev8a');const w2=(await box(page,'#infoPanel')).w;
  return {pass:Math.abs(w2-w1)<3,detail:`${Math.round(w1)} px before, ${Math.round(w2)} px after switching to Amiga 500 — Rev 8A`};}},
 {id:20,name:'Fullscreen',async run(page,v){
  if(v==='release')return {pass:await count(page,'#fullscreenToggle')===0&&await count(page,'[title*="ullscreen"]')===0,detail:'No fullscreen button'};
  const ok=await page.evaluate(()=>typeof document.documentElement.requestFullscreen==='function'&&document.fullscreenEnabled!==false);
  if(!ok)return {pass:null,detail:'Fullscreen API unavailable in this headless browser'};
  const b=page.locator('#fullscreenToggle'),t0=await b.getAttribute('title');await b.click();
  const entered=await page.waitForFunction(()=>document.fullscreenElement===document.documentElement,null,{timeout:5000}).then(()=>true,()=>false);
  if(!entered)return {pass:null,detail:'Headless browser did not enter fullscreen'};
  const t1=await b.getAttribute('title'),pressed=await b.getAttribute('aria-pressed');await b.click();
  const left=await page.waitForFunction(()=>!document.fullscreenElement,null,{timeout:5000}).then(()=>true,()=>false);const t2=await b.getAttribute('title');
  return {pass:t0==='Enter fullscreen'&&t1==='Exit fullscreen'&&pressed==='true'&&left&&t2===t0,detail:`"${t0}" → whole page fullscreen, "${t1}" → click: left fullscreen, "${t2}" (Esc not tried: headless keys do not leave fullscreen)`};}},
 {id:21,name:'Narrow window, 600 × 900',viewport:{width:600,height:900},async run(page,v){
  const s=await page.evaluate(()=>{const r=id=>document.getElementById(id)?.getBoundingClientRect();const hb=document.querySelector('header').getBoundingClientRect(),bb=document.querySelector('.boardarea').getBoundingClientRect(),pb=r('infoPanel');
   const ctrls=[...document.querySelectorAll('header button,header select,header input,header label.icon-button')].filter(e=>e.offsetParent!==null&&!(e.tagName==='INPUT'&&e.closest('.opposite-control'))).map(e=>e.getBoundingClientRect());
   return {overflow:document.documentElement.scrollWidth>innerWidth,headerH:hb.height,below:pb.top>=bb.bottom-1,inside:ctrls.every(c=>c.left>=0&&c.right<=innerWidth+0.5),smallest:Math.min(...ctrls.map(c=>Math.min(c.width,c.height)))};});
  const h0=(await box(page,'#infoPanel')).h;await dragGrip(page,0,-45);const h1=(await box(page,'#infoPanel')).h;
  if(v==='release')return {pass:!s.overflow&&s.below&&Math.abs(h1-h0)<5,detail:`no sideways scroll; panel under the board; dragging its top edge: ${Math.round(h0)} → ${Math.round(h1)} px (no change)`};
  return {pass:!s.overflow&&s.below&&s.inside&&s.headerH>90&&s.smallest>=36&&h1>h0+20,detail:`no sideways scroll; controls wrap (header ${Math.round(s.headerH)} px, all on screen, smallest ${Math.round(s.smallest)} px); panel under the board; dragging its top edge: ${Math.round(h0)} → ${Math.round(h1)} px`};}},
 {id:22,name:'Portrait tablet, 820 × 1180',viewport:{width:820,height:1180},async run(page,v){
  const s=await page.evaluate(()=>{const bb=document.querySelector('.boardarea').getBoundingClientRect(),pb=document.getElementById('infoPanel').getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth,below:pb.top>=bb.bottom-1,beside:pb.left>=bb.right-1,cursor:getComputedStyle(document.getElementById('panelResize')).cursor};});
  if(v==='release')return {pass:!s.overflow&&s.beside,detail:'no sideways scroll; panel beside the board'};
  const h0=(await box(page,'#infoPanel')).h;await dragGrip(page,0,-45);const h1=(await box(page,'#infoPanel')).h;
  return {pass:!s.overflow&&s.below&&s.cursor==='ns-resize'&&h1>h0+20,detail:`no sideways scroll; panel under the board; its top edge resizes it: ${Math.round(h0)} → ${Math.round(h1)} px`};}},
 {id:23,name:'Load error message',broken:true,async run(page,v){
  const text=(await page.locator('#status').innerText().catch(()=>'')).trim(),shown=await visible(page,'#status');
  const want='Unable to load PCB data file: data/a600-rev2a/qa.js. Check that the selected board package \'a600-rev2a\' contains the standard data files.';
  let where='';if(shown){const s=await box(page,'#status'),h=await box(page,'header');where=v==='branch'?(s.top>=h.bottom-1?'on its own line under the toolbar':'inside the toolbar'):(s.top>=h.bottom-1?'at the right of the toolbar row':'in the header');}
  return {pass:shown&&text===want,detail:`"${text}" ${where}`};}},
 {id:24,name:'Logo fills the bar height',async run(page,v){
  const s=await logoFacts(page);
  if(v==='release')return {pass:s.inside&&s.ratioOk&&s.logoH>=s.headerH-12,detail:`logo ${s.logoH} px tall in the ${s.headerH} px header (proportions kept), toolbar on its own row below`};
  return {pass:s.inside&&s.ratioOk&&s.logoH>=s.headerH-16&&s.headerH<=70,detail:`logo ${s.logoH} px tall in the ${s.headerH} px bar (proportions kept)`};}},
 {id:25,name:'Board menu shows the longest board name',async run(page,v){
  await switchBoard(page,'a2000-rev6a');const m=await menuFacts(page);
  if(v==='release')return {pass:!m.fits,detail:`"${m.label}" needs about ${m.need} px; the menu is ${m.width} px, so it is cut off`};
  return {pass:m.fits,detail:`"${m.label}" needs about ${m.need} px; the menu is ${m.width} px`};}},
 {id:26,name:'Medium window, 1000 × 800',viewport:{width:1000,height:800},async run(page,v){
  const s=await logoFacts(page);
  if(v==='release')return {pass:s.inside&&s.logoH>=s.headerH-12&&s.spread>20,detail:`logo ${s.logoH} px tall in the ${s.headerH} px header; toolbar on a row of its own`};
  return {pass:s.inside&&s.ratioOk&&s.spread<12&&s.logoH>=31&&s.logoH<53&&s.headerH<=70,detail:`one row in a ${s.headerH} px bar (control centres within ${s.spread} px); logo ${s.logoH} px tall, smaller than at full width but not below its old 32 px`};}},
 {id:27,name:'Phone, 390 × 844',viewport:{width:390,height:844},async run(page,v){
  const s=await logoFacts(page);const off=Math.abs((s.logoL)-(390-s.logoR));
  if(v==='release')return {pass:s.logoH<45&&s.logoL<30,detail:`logo ${s.logoH} px tall at the left (${s.logoL} px in)`};
  return {pass:s.logoH>=52&&s.ratioOk&&off<=2&&s.logoAlone,detail:`logo ${s.logoH} px tall (same as on a wide window), centred to within ${off} px, on a line of its own above the board menu`};}},
 {id:28,name:'Overall look',manual:true},
 // Checks 29–32 (#142): collapsing the connection panel in the stacked layout. A pass in the release
 // column for 29 and 30 means the bug was reproduced: the board keeps its height above an empty band.
 {id:29,name:'Phone 412 × 915: collapse the panel',viewport:{width:412,height:915},async run(page,v){
  const before=await layoutFacts(page);await page.locator('#panelCollapse').click();await sleep(150);const after=await layoutFacts(page);
  const detail=`board ${before.boardH} px → ${after.boardH} px of ${after.mainH} px; panel hidden ${after.panelHidden}`;
  if(v==='release')return {pass:after.panelHidden&&Math.abs(after.boardH-before.boardH)<=2&&after.boardH<after.mainH-100,detail:detail+'; empty band below the board'};
  return {pass:after.panelHidden&&after.fills,detail:detail+'; board fills the space'};}},
 {id:30,name:'Phone 412 × 915: reload with the panel collapsed',viewport:{width:412,height:915},async run(page,v){
  await page.locator('#panelCollapse').click();await sleep(300);await page.reload();await waitForApp(page,60000);const s=await layoutFacts(page);
  const detail=`after F5: panel hidden ${s.panelHidden}; board ${s.boardH} of ${s.mainH} px`;
  if(v==='release')return {pass:s.panelHidden&&s.boardH<s.mainH-100,detail:detail+'; empty band below the board'};
  return {pass:s.panelHidden&&s.fills,detail:detail+'; board fills the space'};}},
 {id:31,name:'Landscape 900 × 600: collapse the panel',viewport:{width:900,height:600},async run(page,v){
  await page.locator('#panelCollapse').click();await sleep(150);const s=await layoutFacts(page);
  return {pass:s.panelHidden&&s.fills,detail:`panel hidden ${s.panelHidden}; board ${s.boardW} × ${s.boardH} px in main ${s.mainW} × ${s.mainH} px`};}},
 {id:32,name:'Phone 412 × 915: expand the panel again',viewport:{width:412,height:915},async run(page){
  const before=await layoutFacts(page);await page.locator('#panelCollapse').click();await sleep(150);await page.locator('#panelExpand').click();await sleep(150);const s=await layoutFacts(page);
  return {pass:!s.panelHidden&&s.panelBelow&&Math.abs(s.boardH-before.boardH)<=2&&Math.abs(s.panelH-before.panelH)<=2,detail:`panel back under the board; board ${s.boardH} px (was ${before.boardH}), panel ${s.panelH} px (was ${before.panelH})`};}},
 // Checks 33–36: a phone held sideways. The new version's stacked header and two rows pushed the panel
 // off the screen, so short landscape screens use the side-by-side layout. v0.17.02 stacks only below
 // 700 px, so at 844 × 390 it is side by side too; at 667 × 375 it stacks and loses the panel.
 {id:33,name:'Phone sideways, 844 × 390',viewport:{width:844,height:390},async run(page,v){
  const s=await sideFacts(page);
  const detail=`controls end ${s.mainTop} px down; board ${s.boardW} × ${s.boardH} px, panel ${s.panelW} px wide ${s.beside?'beside':'under'} it, fully on screen ${s.onScreen}`;
  if(v==='release')return {pass:s.beside&&s.onScreen&&!s.overflow,detail};
  return {pass:s.beside&&s.onScreen&&!s.overflow&&s.headerH<=110,detail:`header ${s.headerH} px; `+detail};}},
 {id:34,name:'Small phone sideways, 667 × 375',viewport:{width:667,height:375},async run(page,v){
  const s=await sideFacts(page);
  if(v==='release')return {pass:!s.beside&&!s.onScreen,detail:`panel under the board, its top ${s.panelTop} px down in a ${s.h} px window, so it runs off the screen`};
  return {pass:s.beside&&s.onScreen&&!s.overflow,detail:`header ${s.headerH} px; board ${s.boardW} × ${s.boardH} px, panel ${s.panelW} px wide ${s.beside?'beside':'under'} it, fully on screen ${s.onScreen}`};}},
 {id:35,name:'Phone sideways: resize the panel',viewport:{width:844,height:390},async run(page){
  const w0=(await box(page,'#infoPanel')).w;await dragGrip(page,40,0);const w1=(await box(page,'#infoPanel')).w;
  const cursor=await page.locator('#panelResize').evaluate(e=>getComputedStyle(e).cursor);
  return {pass:cursor==='ew-resize'&&w1<w0-20,detail:`grip cursor ${cursor}; dragging it 40 px right: panel ${Math.round(w0)} → ${Math.round(w1)} px wide`};}},
 {id:36,name:'Phone sideways: collapse the panel',viewport:{width:844,height:390},async run(page){
  await page.locator('#panelCollapse').click();await sleep(150);const s=await layoutFacts(page);
  return {pass:s.panelHidden&&s.fills,detail:`panel hidden ${s.panelHidden}; board ${s.boardW} × ${s.boardH} px in main ${s.mainW} × ${s.mainH} px`};}},
];

// Check 23 needs a copy of the version with data/a600-rev2a/qa.js missing.
function brokenCopy(root){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'issue140-'));
 for(const rel of ['index.html','css','js','assets','data/a600-rev2a'])fs.cpSync(path.join(root,rel),path.join(dir,rel),{recursive:true});
 fs.rmSync(path.join(dir,'data/a600-rev2a/qa.js'));return dir;
}

async function walk(browserName,version,root){
 const browser=await playwright[browserName].launch({headless:true});const browserVersion=browser.version();const results=[];
 try{
  for(const check of checks){
   if(check.manual){results.push({id:check.id,version,browser:browserName,browserVersion,result:'Not automatable',detail:'Appearance needs judgement'});continue;}
   const dir=check.broken?brokenCopy(root):root;
   const ctx=await browser.newContext({viewport:check.viewport||{width:1440,height:900}});const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   let r;
   try{
    // The checks are written for the A600, which is no longer the board opened first (issue #289).
    await page.goto(pathToFileURL(path.join(dir,'index.html')).href+'?board=a600-rev2a');
    if(check.broken)await page.waitForFunction(()=>/Unable/.test(document.getElementById('status')?.textContent||''),null,{timeout:30000});else await waitForApp(page,60000);
    r=await check.run(page,version,ctx);
    if(errors.length&&r.pass!==null)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
   }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
   finally{await ctx.close();if(check.broken)fs.rmSync(dir,{recursive:true,force:true});}
   results.push({id:check.id,version,browser:browserName,browserVersion,result:r.pass===null?'Not automatable':r.pass?'Pass':'Fail',detail:r.detail});
  }
 }finally{await browser.close();}
 return results;
}

(async()=>{
 const all=[];for(const b of browsers)for(const [version,root] of Object.entries(versions))all.push(...await walk(b,version,root));
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the branch slot)':''}`);
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,versions,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
