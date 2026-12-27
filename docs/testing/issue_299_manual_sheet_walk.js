'use strict';
// Issue #299 manual test sheet walk: the signal names on the RGB video port's pins. It follows each check of the
// owner's sheet, in a fresh page opened from disk, on the latest release and on the new version, and prints one
// result per check and version. A pass means that version did what the sheet's expected column for it says.
//
// Usage: node docs/testing/issue_299_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/pr_298_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};

const ready=(page,id)=>page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',id,{timeout:60000});
const open=async(page,version,board)=>{await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board='+board);await ready(page,board);};
// Search for the connector, then click its first result for the pin, and read what Connection details shows.
const choose=async(page,ref,pin)=>{
 await page.locator('#search').fill(ref);
 const wanted=new RegExp('^'+ref+' · \\w+ · pin (pin)?'+pin+'(?!\\d)');
 await page.locator('#searchResults [role=option]').filter({hasText:wanted}).first().click();
 await page.waitForFunction(()=>!document.getElementById('connectedPads').textContent.includes('No connection selected'));
 return (await page.locator('.connection-card').first().innerText()).replace(/\s+/g,' ');
};
const NOTE='The source does not name this connection';
// What the card of each version must and must not contain.
const pinCheck=(ref,pin,want)=>async(page,version)=>{const text=await choose(page,ref,pin),w=want[version];
 const missing=w.has.filter(s=>!text.includes(s)),extra=(w.not||[]).filter(s=>text.includes(s));
 return {pass:!missing.length&&!extra.length,detail:missing.length||extra.length?`missing [${missing}], unexpected [${extra}] in: ${text.slice(0,400)}`:`card has [${w.has}]`};};

// A pin the new version names: the release shows only its number.
const named=(ref,pin,label,newHas,oldHas,{note=true}={})=>pinCheck(ref,pin,{release:{has:oldHas,not:[label,NOTE]},branch:{has:[label,...newHas,...(note?[NOTE]:[])],not:note?[]:[NOTE]}});
const found=async(page,version)=>{await page.locator('#search').fill('CSYNC');const rows=await page.locator('#searchResults [role=option]').allInnerTexts();
 const hit=rows.some(t=>/^CN9 · \w+ · pin 10\b/.test(t));return {pass:hit===(version==='branch'),detail:`search for CSYNC lists CN9 pin 10: ${hit}`};};

const checks=[
 {id:1,board:'a500-rev8a',run:named('CN9',3,'3 (RED)',['RED'],['N$7510'])},
 {id:2,board:'a600-rev2a',run:found},
 {id:3,board:'a500-rev8a',run:named('CN9',2,'2 (_XCLKEN)',['_XCLKEN'],['_XCLKEN'],{note:false})},
 {id:4,board:'a500-rev8a',run:named('CN9',16,'16 (GND)',['GROUND'],['GROUND'],{note:false})},
 {id:5,board:'a600-rev2a',run:named('CN9',21,'21 (-12V)',['-12V'],['N$18661'])},
 {id:6,board:'a1200-rev1d1',run:named('CN9',10,'10 (_CSYNC)',['_CSYNC'],['N$18644'])},
 {id:7,board:'a1200-rev2b',run:named('CN9',15,'15 (_C1)',['_C1'],['N$18638'])},
 {id:8,board:'a2000-rev6a',run:named('CN202',10,'pin10 (_CSYNC)',['_CSYNC'],['N$135'])},
 {id:9,board:'a4000d-rev2',run:named('CN450',21,'21 (-5V)',['-M450'],['-M450'],{note:false})},
 // The ReAmiga is newer than the release, so there is nothing there to compare.
 {id:10,board:'reamiga-4000cr',only:'branch',run:named('CN450',5,'5 (BLUE)',['BLUE'],['Unlabelled source net'])},
 // Control: the Amiga 4000T has no name added.
 {id:11,board:'a4000t-rev4',run:pinCheck('CN450',5,{release:{has:['ARED'],not:[NOTE]},branch:{has:['ARED'],not:[NOTE]}})}
];

(async()=>{
 const browser=await playwright.chromium.launch(),results=[];
 try{for(const check of checks)for(const version of check.only&&!control?[check.only]:['release','branch']){
  const context=await browser.newContext({viewport:{width:1280,height:720}}),errors=[];let r;
  try{const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
   await open(page,version,check.board);
   r=await check.run(page,version);if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
  }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
  finally{await context.close();}
  results.push(r);console.log(`check ${check.id} ${version} chromium ${browser.version()} ${r.pass?'Pass':'Fail'} — ${r.detail}`);
 }}finally{await browser.close();}
 const failures=results.filter(r=>!r.pass).length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
