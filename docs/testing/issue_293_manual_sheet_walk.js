'use strict';
// Issue #293 manual test sheet walk: the board menu as a grid of pictures, on computers (part 1) and tablets
// (part 2). It follows each check of the owner's sheet,
// on the latest release and on the new version, each in a fresh browser profile, and prints one result per check and
// version. A pass means that version did what the sheet's expected column for it says. The sheet's Automated columns are
// filled from this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_293_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// The app is opened from disk with the network off. The website is built from this repository, at the tag with the
// release's own build script, and at HEAD with this one, so commit first. Nothing is fetched from the real website.
// --control puts the release in the new version's slot, to show that the checks tell the versions apart. Chromium only.
// Tablets and phones are emulated, each with the browser description of a real one. That cannot show whether a real
// tablet's own list appears, or how a real tap behaves, so checks 1 and 2 are also for the owner.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {boardContext,waitForApp,chooseColour,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_293_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const root=path.resolve(__dirname,'..','..'),release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const SITE='https://dev.amigapcbworkbench.app',TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const DESKTOP={viewport:{width:1440,height:900}};
const device=(width,height,userAgent)=>({viewport:{width,height},hasTouch:true,isMobile:true,userAgent});
const IPAD='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const ANDROID_TABLET='Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
const PHONE='Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36';
const PHONE_DESKTOP_SITE='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

const grid=page=>page.locator('#boardMenu');
const isOpen=async page=>await grid(page).count()===1&&await grid(page).isVisible();
const items=page=>page.locator('#boardMenu [data-board]');
const boardId=page=>page.evaluate(()=>window.PCB_BOARD.manifest.id);
const openApp=async(page,version)=>{await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await waitForApp(page);};
const openMenu=page=>page.locator('#boardSelect').click();
async function loaded(page){
 await page.waitForFunction(()=>[...document.querySelectorAll('#boardMenu img')].every(i=>i.complete));
 return page.locator('#boardMenu img').evaluateAll(all=>({total:all.length,broken:all.filter(i=>!i.naturalWidth).length,colours:[...new Set(all.map(i=>i.getAttribute('src').split('assets/boards/')[1]?.split('/')[0]))].join()}));
}
const result=(pass,detail)=>({pass:!!pass,detail});
// The release has no grid: it passes a check by showing none.
const listOnly=async page=>{await openMenu(page);const open=await isOpen(page);return result(!open&&await page.locator('#boardSelect').count()===1,open?'a grid opened':'no grid; the plain list');};

// Taps the menu, and says whether the tap reached the browser, which then opens the device's own list.
async function tapMenu(page){
 await page.evaluate(()=>{window.reached=false;window.addEventListener('mousedown',e=>{if(e.target.id==='boardSelect'&&!e.defaultPrevented)window.reached=true;},{once:true});});
 await page.locator('#boardSelect').tap();await page.waitForFunction(()=>window.reached||document.getElementById('boardMenu')?.hidden===false);
 return {open:await isOpen(page),own:await page.evaluate(()=>window.reached)};
}
const ownList=async page=>{const tap=await tapMenu(page);return result(tap.own&&!tap.open,tap.open?'a grid opened':'no grid; the tap reached the browser (emulated)');};
// A pad clear of the grid, found with the grid shut and the place where it opens left out.
async function outsidePad(page,box){
 return page.evaluate(box=>{const r=document.getElementById('pcbSvg').getBoundingClientRect();for(let y=Math.ceil(r.top)+4;y<r.bottom-4;y+=3)for(let x=Math.ceil(r.left)+4;x<r.right-4;x+=3){if(x>box.x-4&&x<box.x+box.width+4&&y>box.y-4&&y<box.y+box.height+4)continue;const e=testArt.hit(x,y);if(e&&DOT_MAP.has(e.id))return {x,y};}return null;},box);
}
const selection=page=>page.locator('#selectedInfo').innerText();
// Opens the grid, presses a pad outside it, and says whether only the grid closed. Then presses the pad again, to
// show that the pad was there to be selected.
async function pressOutside(page,openIt,press){
 await openIt();const box=await grid(page).boundingBox();await page.keyboard.press('Escape');
 const pad=await outsidePad(page,box),before=await selection(page);if(!pad)return result(false,'no pad clear of the grid');
 await openIt();await press(pad);await page.waitForTimeout(300);const shut=!await isOpen(page),same=await selection(page)===before;
 await press(pad);await page.waitForFunction(before=>document.getElementById('selectedInfo').innerText!==before,before);
 return result(shut&&same,`grid ${shut?'closed':'open'}, ${same?'nothing selected':'pad selected'}; a second press selected the pad`);
}

const checks=[
 {id:1,name:'A tablet opens the grid',yourCheck:true,steps:'On your tablet, held upright, open the version (see Setup) and tap the board menu.',
  release:'The tablet\'s own list of names.',branch:'The grid of pictures, four across. The tablet\'s own list does not appear, not even for a moment. The board you are on has a green border and no white ring.',
  context:device(768,1024,IPAD),async run(page,version){await openApp(page,version);if(version==='release')return ownList(page);const tap=await tapMenu(page),pictures=await loaded(page);
   const columns=await items(page).evaluateAll(all=>new Set(all.map(e=>e.offsetLeft)).size),ring=await page.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle);
   return result(tap.open&&!tap.own&&pictures.total===11&&!pictures.broken&&columns===4&&ring==='none',`${pictures.total} pictures, ${pictures.broken} broken, ${columns} across, ring ${ring}; the tap was kept from the browser`);}},
 {id:2,name:'A tap outside the grid',yourCheck:true,steps:'On your tablet, held sideways, tap the board menu, then tap a pad on the board to the left of the grid.',
  release:'The tablet\'s own list; a tap outside closes it.',branch:'The grid closes and nothing is selected. The tablet\'s own list does not appear.',
  context:device(1024,768,IPAD),async run(page,version){await openApp(page,version);if(version==='release')return ownList(page);return pressOutside(page,()=>tapMenu(page),pad=>page.touchscreen.tap(pad.x,pad.y));}},
 {id:3,name:'Choosing a board on a tablet',yourCheck:false,steps:'On your tablet, tap the board menu and tap Amiga 4000D — Rev 2.',
  release:'The Amiga 4000D opens.',branch:'The same: the Amiga 4000D opens. The tablet\'s own list does not appear.',
  context:device(768,1024,IPAD),async run(page,version){await openApp(page,version);if(version==='release')await switchBoard(page,'a4000d-rev2');else{await tapMenu(page);await Promise.all([page.waitForEvent('load'),page.locator('#boardMenu [data-board="a4000d-rev2"]').tap()]);await waitForApp(page);}
   const got=await boardId(page);return result(got==='a4000d-rev2',got);}},
 {id:4,name:'Turning the tablet',yourCheck:false,steps:'On your tablet, tap the board menu, then turn the tablet with the grid open.',
  release:'No grid. What the tablet\'s own list does depends on the tablet.',branch:'The grid stays open under the menu and fits on the screen.',
  context:device(768,1024,IPAD),async run(page,version){await openApp(page,version);if(version==='release')return ownList(page);await tapMenu(page);await page.setViewportSize({width:1024,height:768});await page.waitForTimeout(300);
   const box=await grid(page).boundingBox(),menu=await page.locator('#boardSelect').boundingBox();
   return result(box&&box.x>=0&&box.x+box.width<=1024&&box.y+box.height<=768&&Math.abs(box.y-menu.y-menu.height-6)<2,box?`open, ${Math.round(box.x)} to ${Math.round(box.x+box.width)} of 1024 across, down to ${Math.round(box.y+box.height)} of 768`:'closed');}},
 {id:5,name:'A phone keeps the list',yourCheck:false,steps:'On your phone, tap the board menu. Close the list, turn the phone sideways and tap the menu again.',
  release:'The phone\'s own list of names, both ways.',branch:'The same: the phone\'s own list, both ways, and no grid.',
  context:device(915,412,PHONE),async run(page,version){await openApp(page,version);const sideways=await ownList(page);await page.setViewportSize({width:412,height:915});const upright=await ownList(page);return result(sideways.pass&&upright.pass,`sideways: ${sideways.detail}; upright: ${upright.detail}`);}},
 {id:6,name:'An Android tablet',yourCheck:false,steps:'On an Android tablet, tap the board menu.',release:'The tablet\'s own list of names.',branch:'The grid of pictures.',
  context:device(800,1280,ANDROID_TABLET),async run(page,version){await openApp(page,version);if(version==='release')return ownList(page);const tap=await tapMenu(page);return result(tap.open&&!tap.own,tap.open?'the grid opened':'no grid');}},
 {id:7,name:'A phone asking for the desktop site',yourCheck:false,steps:'On a phone, choose Desktop site in the browser\'s menu, then tap the board menu.',release:'The phone\'s own list of names.',branch:'The grid of pictures.',
  context:device(980,2000,PHONE_DESKTOP_SITE),async run(page,version){await openApp(page,version);if(version==='release')return ownList(page);const tap=await tapMenu(page);return result(tap.open&&!tap.own,tap.open?'the grid opened':'no grid');}},
 {id:8,name:'A click outside the grid with a mouse',yourCheck:false,steps:'On a computer, click the board menu, then click a pad on the board outside the grid.',release:'A plain list; a click outside closes it.',branch:'The grid closes and nothing is selected.',
  async run(page,version){await openApp(page,version);if(version==='release')return listOnly(page);return pressOutside(page,()=>openMenu(page),pad=>page.mouse.click(pad.x,pad.y));}},
 {id:9,name:'The board menu opens as a grid',yourCheck:false,steps:'On a computer, open the version\'s index.html with the window wide. Click the board menu at the top left.',
  release:'A plain list of board names.',branch:'A grid, four across, with a picture and name for each of the 11 boards. Amiga 500 has a green border. Judge how it looks.',
  async run(page,version){if(version==='release'){await openApp(page,version);return listOnly(page);}
   await openApp(page,version);await openMenu(page);const pictures=await loaded(page),current=await page.locator('#boardMenu [aria-selected="true"]').getAttribute('data-board');
   const columns=await items(page).evaluateAll(all=>new Set(all.map(e=>e.offsetLeft)).size);
   return result(pictures.total===11&&!pictures.broken&&columns===4&&current==='a500-rev8a',`${pictures.total} pictures, ${pictures.broken} broken, ${columns} across, current ${current}`);}},
 {id:10,name:'The pictures follow the PCB colour',yourCheck:false,steps:'In Settings choose the black PCB colour square, then click the board menu. Do the same with white, then green.',
  release:'A plain list of names, whatever the colour.',branch:'The pictures are black, then white, then green, to match the board behind.',
  async run(page,version){await openApp(page,version);if(version==='release')return listOnly(page);const seen=[];
   for(const colour of ['black','white','green']){await chooseColour(page,colour);await openMenu(page);const p=await loaded(page);seen.push(p.broken?'broken':p.colours);await page.keyboard.press('Escape');}
   return result(seen.join()==='black,white,green',seen.join(', '));}},
 {id:11,name:'Choosing a board opens it',yourCheck:false,steps:'Click the board menu and choose Amiga 4000D.',release:'The Amiga 4000D opens.',branch:'The same: the Amiga 4000D opens.',
  async run(page,version){await openApp(page,version);if(version==='release')await switchBoard(page,'a4000d-rev2');else{await openMenu(page);await Promise.all([page.waitForEvent('load'),page.locator('#boardMenu [data-board="a4000d-rev2"]').click()]);await waitForApp(page);}
   const got=await boardId(page);return result(got==='a4000d-rev2',got);}},
 {id:12,name:'Closing without choosing',yourCheck:false,steps:'Click the board menu, then press Esc. Click it again, then click on the board outside the grid.',
  release:'The list closes each time and the board stays.',branch:'The grid closes each time and the board stays.',
  async run(page,version){await openApp(page,version);if(version==='release')return listOnly(page);const before=await boardId(page),seen=[];
   await openMenu(page);seen.push(await isOpen(page));await page.keyboard.press('Escape');seen.push(!await isOpen(page));
   await openMenu(page);await page.mouse.click(10,700);seen.push(!await isOpen(page));
   return result(seen.every(Boolean)&&await boardId(page)===before,seen.join());}},
 {id:13,name:'Choosing with the keyboard',yourCheck:false,steps:'Click the board menu. Press the right arrow once, then Enter.',release:'A plain list, with its usual keys.',branch:'The Amiga 600 opens.',
  async run(page,version){await openApp(page,version);if(version==='release')return listOnly(page);await openMenu(page);await page.keyboard.press('ArrowRight');
   await Promise.all([page.waitForEvent('load'),page.keyboard.press('Enter')]);await waitForApp(page);const got=await boardId(page);return result(got==='a600-rev2a',got);}},
 {id:14,name:'Board shortcuts wait while the menu is open',yourCheck:false,steps:'Click the board menu and press Space, then F, then Esc.',release:'The board does not flip while the list is open.',branch:'Space chooses the board already shown, so the grid closes and the board does not flip.',
  async run(page,version){await openApp(page,version);const side=()=>page.locator('#sideToggle').getAttribute('data-side'),before=await side();
   if(version==='release'){await page.locator('#boardSelect').focus();await page.keyboard.press('f');return result(await side()===before,'side '+await side());}
   await openMenu(page);await page.keyboard.press(' ');await page.keyboard.press('Escape');return result(await side()===before&&!await isOpen(page),'side '+await side());}},
 {id:15,name:'A narrow window keeps the list',yourCheck:false,steps:'Make the window 700 pixels wide or less, then click the board menu.',release:'A plain list.',branch:'The same: a plain list, no grid.',
  context:{viewport:{width:650,height:900}},async run(page,version){await openApp(page,version);return listOnly(page);}},
 {id:16,name:'A short window scrolls the grid',yourCheck:false,steps:'Make the window short (about 500 pixels high), click the board menu and scroll down in the grid.',release:'A plain list.',branch:'The grid stays inside the window and scrolls to the ReAmiga 4000CR.',
  context:{viewport:{width:1300,height:500}},async run(page,version){await openApp(page,version);if(version==='release')return listOnly(page);await openMenu(page);
   const box=await grid(page).boundingBox(),last=page.locator('#boardMenu [data-board="reamiga-4000cr"]');await last.scrollIntoViewIfNeeded();const end=await last.boundingBox();
   return result(box.y+box.height<=500&&end.y+end.height<=500,`grid ends at ${Math.round(box.y+box.height)}, last board at ${Math.round(end.y+end.height)}`);}},
 {id:17,name:'The website front page keeps its pictures',yourCheck:false,steps:'Open the website\'s front page.',release:'A green picture of every board.',branch:'The same, with all 11 boards.',
  site:true,async run(page,version){await page.goto(SITE+'/');await page.locator('.board img').first().waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('.board img')].every(i=>i.complete));
   const got=await page.locator('.board img').evaluateAll(all=>({total:all.length,broken:all.filter(i=>!i.naturalWidth).length}));
   return result(!got.broken&&got.total===(version==='release'?10:11),`${got.total} pictures, ${got.broken} broken`);}},
 {id:18,name:'The grid on a website board page',yourCheck:false,steps:'On the website, open the Amiga 500, then click the board menu and choose Amiga 600.',release:'A plain list; the Amiga 600 opens.',branch:'The grid with all its pictures; the Amiga 600 opens.',
  site:true,async run(page,version){await page.goto(SITE+'/board/a500-rev8a/');await waitForApp(page);
   if(version==='release'){await switchBoard(page,'a600-rev2a');return result(await grid(page).count()===0&&await boardId(page)==='a600-rev2a','plain list, '+await boardId(page));}
   await openMenu(page);const p=await loaded(page);await Promise.all([page.waitForEvent('load'),page.locator('#boardMenu [data-board="a600-rev2a"]').click()]);await waitForApp(page);
   return result(!p.broken&&p.total===11&&await boardId(page)==='a600-rev2a',`${p.total} pictures, ${p.broken} broken, then ${await boardId(page)}`);}},
];

function buildSite(version,out){
 const old=version==='release'||control;
 const {buildOnline}=require(old?path.join(release,'scripts','build_online.js'):path.join(root,'scripts','build_online.js'));
 buildOnline({root,out,commit:old?'v0.30.00':'HEAD',noIndex:true});
}
(async()=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'pcb-293-walk-')),sites={};
 const browser=await playwright.chromium.launch();
 try{
  for(const version of ['release','branch']){sites[version]=path.join(work,version);buildSite(version,sites[version]);}
  // Three at a time, each in its own browser profile, so that the walk takes about a minute.
  const queue=checks.flatMap(check=>['release','branch'].map(version=>({check,version})));
  const walk=async({check,version})=>{
   const context=await boardContext(browser,check.context||DESKTOP);
   try{
    if(check.site)await context.route(/^https?:/,route=>{const url=new URL(route.request().url());if(url.origin!==SITE)return route.abort();let file=decodeURIComponent(url.pathname).slice(1);if(!file||file.endsWith('/'))file+='index.html';const full=path.join(sites[version],file);return fs.existsSync(full)?route.fulfill({body:fs.readFileSync(full),contentType:TYPES[path.extname(full)]||'application/octet-stream'}):route.fulfill({status:404,body:''});});
    else await context.setOffline(true);
    // Against the release, the new version's checks are expected to fail: give up on them quickly.
    context.setDefaultTimeout(control?10000:60000);
    check[version+'Result']=await check.run(await context.newPage(),version).catch(error=>result(false,error.message.split('\n')[0]));
   }finally{await context.close();}
  };
  await Promise.all([1,2,3].map(async()=>{while(queue.length)await walk(queue.shift());}));
  for(const check of checks)for(const version of ['release','branch'])console.log(`${check.id} ${version}: ${check[version+'Result'].pass?'Pass':'Fail'} — ${check[version+'Result'].detail}`);
  if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({chromium:browser.version(),checks:checks.map(({run,context,site,...rest})=>rest)},null,1));
 }finally{await browser.close();fs.rmSync(work,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exit(1);});
