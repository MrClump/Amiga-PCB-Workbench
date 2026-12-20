'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
async function run(browserName){
 const browser=await playwright[browserName].launch({headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(pathToFileURL(path.resolve('index.html')).href);
 await page.waitForFunction(()=>/components/.test(document.getElementById('status')?.textContent||''),null,{timeout:60000});
 assert.equal(await page.locator('#toolbarToggle').count(),0);
 assert.equal(await page.locator('#boardVersion').count(),0);
 assert.equal(await page.locator('#infoPanel .card').count(),1);
 assert.equal(await page.locator('#appVersion').evaluate(e=>e.closest('#settingsMenu')!==null),true);
 assert.equal(await page.locator('#settingsMenu a').count(),4);
 await page.locator('#settingsToggle').click();assert.equal(await page.locator('#settingsMenu').isVisible(),true);
 await page.locator('#search').click();assert.equal(await page.locator('#settingsMenu').isHidden(),true);
 await page.locator('#settingsToggle').click();await page.keyboard.press('Escape');assert.equal(await page.locator('#settingsMenu').isHidden(),true);
 await page.locator('#settingsToggle').click();await page.locator('#settingsMenu a[href="CHANGELOG.md"]').click();assert.equal(await page.locator('#settingsMenu').isHidden(),true);
 await page.locator('#showOppositeSide').check();assert.equal(await page.locator('#showOppositeSide').isChecked(),true);await page.locator('#showOppositeSide').uncheck();
 await page.locator('#fit').click();await page.locator('#zoomIn').click();await page.locator('#zoomOut').click();
 assert.equal(await page.locator('#front').isVisible(),true);assert.equal(await page.locator('#back').isVisible(),true);
 await page.locator('#back').click();
 const supports=await page.evaluate(()=>typeof document.documentElement.requestFullscreen==='function');
 if(supports){await page.locator('#fullscreenToggle').click();await page.waitForFunction(()=>Boolean(document.fullscreenElement),null,{timeout:5000});assert.equal(await page.locator('#fullscreenToggle').getAttribute('aria-pressed'),'true');await page.locator('#fullscreenToggle').click();await page.waitForFunction(()=>!document.fullscreenElement,null,{timeout:5000});}
 await page.setViewportSize({width:600,height:900});
 const phone=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,panel:document.getElementById('infoPanel').getBoundingClientRect(),board:document.querySelector('.boardarea').getBoundingClientRect(),cursor:getComputedStyle(document.getElementById('panelResize')).cursor}));
 assert.equal(phone.overflow,false);assert(phone.panel.width>0&&phone.panel.height>0);assert(phone.board.height>0);assert.equal(phone.cursor,'ns-resize');
 await page.setViewportSize({width:820,height:1180});
 const tablet=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,panel:document.getElementById('infoPanel').getBoundingClientRect()}));
 assert.equal(tablet.overflow,false);assert(tablet.panel.width>0&&tablet.panel.height>0);
 assert.equal(errors.length,0,'page errors: '+errors.join('; '));
 await browser.close();return browserName;
}
(async()=>{const names=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium').split('=')[1].split(',');for(const name of names){await run(name);console.log('PASS Issue #140 UI regression — '+name);}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
