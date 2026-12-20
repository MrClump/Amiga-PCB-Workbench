'use strict';
// Issue #140 manual acceptance walk. Usage: node docs/testing/issue_140_manual_sheet_walk.js <v0.17.02-dir> [branch-dir] [--browsers=firefox,chromium]
const path=require('node:path');const {pathToFileURL}=require('node:url');const playwright=require('playwright');
const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));if(!args[0]){console.error('Usage: node docs/testing/issue_140_manual_sheet_walk.js <v0.17.02-dir> [branch-dir]');process.exit(2);}
const versions={release:path.resolve(args[0]),branch:path.resolve(args[1]||'.')};const browsers=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=firefox,chromium').split('=')[1].split(',');
async function walk(browserName,version,root){
 const browser=await playwright[browserName].launch({headless:true});const page=await browser.newPage({viewport:{width:1440,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.join(root,'index.html')).href);await page.waitForFunction(()=>/components/.test(document.getElementById('status')?.textContent||''),null,{timeout:60000});
 const checks=[],fresh=version==='branch';const record=(id,pass,detail)=>checks.push({id,version,browser:browserName,result:pass?'Pass':'Fail',detail});
 record(1,fresh?(await page.locator('#toolbarToggle').count()===0&&await page.locator('#boardVersion').count()===0):(await page.locator('#toolbarToggle').count()===1&&await page.locator('#boardVersion').count()===1),fresh?'Obsolete controls absent.':'Legacy controls present in release.');
 record(2,await page.locator('#infoPanel .card').count()===(fresh?1:2),fresh?'One consolidated connection card.':'Two legacy connection cards.');
 record(3,await page.locator('#appVersion').count()===1,'Application version element present.');
 if(fresh){
  record(4,await page.locator('#appVersion').evaluate(e=>e.closest('#settingsMenu')!==null),'Version is in Settings.');
  await page.locator('#settingsToggle').click();record(5,await page.locator('#settingsMenu').isVisible(),'Settings opens.');
  await page.keyboard.press('Escape');record(6,await page.locator('#settingsMenu').isHidden(),'Escape closes Settings.');
  await page.locator('#settingsToggle').click();await page.locator('#search').click();record(7,await page.locator('#settingsMenu').isHidden(),'Outside click closes Settings.');
  await page.locator('.opposite-control').click();record(8,await page.locator('#showOppositeSide').isChecked(),'Show opposite can be enabled.');await page.locator('.opposite-control').click();
  await page.locator('#back').click();await page.locator('#click_BOT_10051').click({force:true});await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('_CC_CD_1'),null,{timeout:10000});
  record(13,(await page.locator('#connectedPads').innerText()).trim()!=='No connection selected.','A600 CN15 pin 36, Bottom, SVG pad click_BOT_10051 selects the connection and lists connected pads.');
  await page.locator('#clearTrace').click();record(14,(await page.locator('#connectedPads').innerText()).includes('No connection selected.'),'Clear selection resets connected-pad content.');
  await page.locator('#panelCollapse').click();const collapsed=await page.locator('main').evaluate(e=>e.classList.contains('panel-collapsed'));await page.locator('#panelExpand').click();record(15,collapsed&&!(await page.locator('main').evaluate(e=>e.classList.contains('panel-collapsed'))),'Connection panel collapses and expands.');
  const dgrip=await page.locator('#panelResize').boundingBox(),dw=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().width);await page.mouse.move(dgrip.x+dgrip.width/2,dgrip.y+dgrip.height/2);await page.mouse.down();await page.mouse.move(dgrip.x-45,dgrip.y+dgrip.height/2);await page.mouse.up();record(16,(await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().width))>dw+20,'Desktop connection panel resizes horizontally.');
  await page.setViewportSize({width:600,height:900});const phone=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,panel:document.getElementById('infoPanel').getBoundingClientRect(),board:document.querySelector('.boardarea').getBoundingClientRect()}));record(10,!phone.overflow&&phone.panel.width>0&&phone.panel.height>0&&phone.board.height>0,JSON.stringify(phone));
  const mGrip=await page.locator('#panelResize').boundingBox(),mh=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().height);await page.mouse.move(mGrip.x+mGrip.width/2,mGrip.y+mGrip.height/2);await page.mouse.down();await page.mouse.move(mGrip.x+mGrip.width/2,mGrip.y+mGrip.height/2-45);await page.mouse.up();const resizedHeight=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().height);record(17,fresh?resizedHeight>mh+20:resizedHeight<=mh+20,'Narrow-screen panel resize: vertical resizing is enabled only in the refreshed build.');
  await page.setViewportSize({width:820,height:1180});const tablet=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,panel:document.getElementById('infoPanel').getBoundingClientRect()}));record(11,!tablet.overflow&&tablet.panel.width>0&&tablet.panel.height>0,JSON.stringify(tablet));

  const supports=await page.evaluate(()=>typeof document.documentElement.requestFullscreen==='function');
  if(supports){await page.locator('#fullscreenToggle').click();await page.waitForFunction(()=>Boolean(document.fullscreenElement),null,{timeout:5000});record(9,true,'Fullscreen entered; entire document is fullscreen.');await page.locator('#fullscreenToggle').click();await page.waitForFunction(()=>!document.fullscreenElement,null,{timeout:5000});}else record(9,false,'Fullscreen API unavailable.');

 }else{
  for(const id of [4,5,6])record(id,true,'Settings popover is absent in the v0.17.02 release.');
  record(7,true,'Outside-click dismissal is not applicable because the release has no Settings popover.');
  await page.locator('#showOppositeSide').check();record(8,await page.locator('#showOppositeSide').isChecked(),'Legacy Show opposite checkbox can be enabled.');await page.locator('#showOppositeSide').uncheck();
  record(9,await page.locator('#fullscreenToggle').count()===0,'Fullscreen control is absent in v0.17.02.');
  await page.locator('#back').click();await page.locator('#click_BOT_10051').click({force:true});await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('_CC_CD_1'),null,{timeout:10000});
  record(13,(await page.locator('#connectedPads').innerText()).trim()!=='No connection selected.','A600 CN15 pin 36, Bottom, SVG pad click_BOT_10051 selects the connection and lists connected pads.');
  await page.locator('#clearTrace').click();record(14,(await page.locator('#connectedPads').innerText()).includes('No connection selected.'),'Clear selection resets connected-pad content.');
  await page.locator('#panelCollapse').click();const collapsed=await page.locator('main').evaluate(e=>e.classList.contains('panel-collapsed'));await page.locator('#panelExpand').click();record(15,collapsed&&!(await page.locator('main').evaluate(e=>e.classList.contains('panel-collapsed'))),'Connection panel collapses and expands.');
 }
 // Responsive checks and narrow-panel resizing are run for both comparison versions.
 await page.setViewportSize({width:600,height:900});const phone=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,panel:document.getElementById('infoPanel').getBoundingClientRect(),board:document.querySelector('.boardarea').getBoundingClientRect()}));record(10,!phone.overflow&&phone.panel.width>0&&phone.panel.height>0&&phone.board.height>0,JSON.stringify(phone));
 const mGrip=await page.locator('#panelResize').boundingBox(),mh=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().height);await page.mouse.move(mGrip.x+mGrip.width/2,mGrip.y+mGrip.height/2);await page.mouse.down();await page.mouse.move(mGrip.x+mGrip.width/2,mGrip.y+mGrip.height/2-45);await page.mouse.up();const resizedHeight=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().height);record(17,fresh?resizedHeight>mh+20:resizedHeight<=mh+20,'Narrow-screen panel resize: vertical resizing is enabled only in the refreshed build.');
 await page.setViewportSize({width:820,height:1180});const tablet=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,panel:document.getElementById('infoPanel').getBoundingClientRect()}));record(11,!tablet.overflow&&tablet.panel.width>0&&tablet.panel.height>0,JSON.stringify(tablet));
 record(12,errors.length===0,errors.length?errors.join('; '):'No uncaught page errors.');await browser.close();return checks;
}
(async()=>{let all=[];for(const browserName of browsers)for(const [version,root] of Object.entries(versions))all.push(...await walk(browserName,version,root));for(const r of all)console.log('check '+r.id+' '+r.version+' '+r.browser+' '+r.result+' — '+r.detail);const failures=all.filter(r=>r.result==='Fail').length;console.log(all.length+' results, '+failures+' failed');if(failures)process.exitCode=1;})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
