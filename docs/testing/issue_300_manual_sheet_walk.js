'use strict';
// Issue #300 manual test sheet walk: the signal names on the parallel, serial, floppy, joystick and CD32 AUX port pins.
// It follows each check of the owner's sheet, in a fresh page opened from disk, on the latest release and on the new
// version, and prints one result per check and version. A pass means that version did what the sheet's expected column
// for it says. Three checks run at a time.
//
// Usage: node docs/testing/issue_300_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control runs only the new version's checks, on the release, to show that they tell the versions apart.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_300_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};

const open=async(page,version,board)=>{await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board='+board);
 await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',board,{timeout:60000});};
const card=async page=>{await page.waitForFunction(()=>!document.getElementById('connectedPads').textContent.includes('No connection selected'));
 return (await page.locator('.connection-card').first().innerText()).replace(/\s+/g,' ');};
const results=async(page,text)=>{await page.locator('#search').fill(text);return page.locator('#searchResults [role=option]');};
const judge=(text,{has=[],not=[]})=>{const missing=has.filter(s=>!text.includes(s)),extra=not.filter(s=>text.includes(s));
 return {pass:!missing.length&&!extra.length,detail:missing.length||extra.length?`missing [${missing}], unexpected [${extra}] in: ${text.slice(0,500)}`:`shows [${has}]`};};
const NOTE='The source does not name this connection',DIFFERS='in the standard pinout';
// Search for the connector, click its first result for the pin, and read Connection details.
const pin=(ref,number,branch,old)=>async(page,version)=>{
 const rows=await results(page,ref);
 // By the visible text: a row's two lines run together in its plain text, so that CN13's "pin 2", "6-PIN" reads "pin 26".
 const wanted=new RegExp('^'+ref+' · \\w+ · pin (pin)?'+number+'(?!\\d)'),index=(await rows.allInnerTexts()).findIndex(text=>wanted.test(text));
 if(index<0)throw new Error('no search result for '+ref+' pin '+number);
 await rows.nth(index).click();
 return judge(await card(page),version==='branch'?branch:old);
};
const found=(text,wanted)=>async(page,version)=>{const all=await (await results(page,text)).allInnerTexts(),hit=all.some(t=>wanted.test(t));
 return {pass:hit===(version==='branch'),detail:`search for ${text} lists it: ${hit}`};};

const checks=[
 {id:1,board:'a500-rev8a',run:pin('CN7',2,{has:['2 (D0)',NOTE,'CN7 pin 2'],not:['N$35']},{has:['N$35'],not:['D0)',NOTE]})},
 {id:2,board:'a600-rev2a',run:pin('CN6',2,{has:['2 (TXD)',NOTE]},{has:['N$14764'],not:['(TXD)',NOTE]})},
 {id:3,board:'a600-rev2a',run:found('_FORWARD',/^CN1 · \w+ · pin 1\b/)},
 {id:4,board:'a1200-rev1d1',run:pin('CN5',9,{has:['9 (_SEL2)',NOTE]},{has:['N$28017'],not:['(_SEL2)',NOTE]})},
 {id:5,board:'a4000d-rev2',run:pin('CN352',9,{has:['9 (_SEL3)',NOTE]},{has:['N$44281'],not:['(_SEL3)',NOTE]})},
 {id:6,board:'a1200-rev2b',run:pin('CN2',6,{has:['6 (_FIRE)',NOTE]},{has:['N$7442'],not:['(_FIRE)',NOTE]})},
 {id:7,board:'a2000-rev6a',run:pin('CN301',10,{has:['pin10 (_ACK)','_BUSRST',DIFFERS,'Which is right is not known']},{has:['_BUSRST'],not:['(_ACK)',DIFFERS]})},
 {id:8,board:'a2000-rev6a',run:pin('CN302',16,{has:['pin16 (_DKWE)','DKWDB',DIFFERS,'look swapped']},{has:['DKWDB'],not:['(_DKWE)',DIFFERS]})},
 {id:9,board:'a2000-eatx-r31',run:pin('CN305',27,{has:['27 (TXD)',NOTE]},{has:['Net-(CN305-Pad27)'],not:['(TXD)',NOTE]})},
 {id:10,board:'a2000-eatx-r31',run:pin('CN304',8,{has:['8 (_DKWE)',NOTE]},{has:['Net-(CN304-Pin_8)'],not:['(_DKWE)',NOTE]})},
 {id:11,board:'a4000t-rev4',run:pin('CN550',35,{has:['35 (_RESET)',NOTE]},{has:['N$62626'],not:['(_RESET)',NOTE]})},
 {id:12,board:'a4000t-rev4',run:pin('CN560',1,{has:['1 (_FORWARD)','RIGHT_1',DIFFERS]},{has:['RIGHT_1'],not:['(_FORWARD)',DIFFERS]})},
 {id:13,board:'cd32-rev4-1',run:pin('CN13',2,{has:['2 (_TXD)',NOTE]},{has:['N$21383'],not:['(_TXD)',NOTE]})},
 {id:14,board:'cd32-rev3',run:pin('CN2',5,{has:['5 (POTX)',NOTE]},{has:['N$21067'],not:['(POTX)',NOTE]})},
 // The ReAmiga is newer than the release, so there is nothing there to compare.
 {id:15,board:'reamiga-4000cr',only:'branch',run:pin('CN300',20,{has:['20 (DTR)',NOTE]},{has:['Unlabelled source net']})},
 {id:16,board:'a4000d-rev2',run:pin('CN300',2,{has:['2 (TXD)'],not:[NOTE,DIFFERS]},{has:['2 (2)','TXD'],not:[NOTE]})},
 {id:17,board:'a4000d-rev2',run:pin('CN300',12,{has:['12 (NC)','N/C'],not:[NOTE]},{has:['N/C'],not:['(NC)',NOTE]})},
 {id:18,board:'a500-rev8a',run:pin('CN7',20,{has:['20 (GND)','GROUND'],not:[NOTE]},{has:['20 (20)','GROUND'],not:[NOTE]})},
 // Control: a chip pin on a signal behind the port is as it was.
 {id:19,board:'a600-rev2a',run:pin('U7',12,{has:['PPD_0'],not:[NOTE,DIFFERS]},{has:['PPD_0'],not:[NOTE,DIFFERS]})}
];

(async()=>{
 const browser=await playwright.chromium.launch(),jobs=checks.flatMap(check=>(control?check.only?[]:['branch']:check.only?[check.only]:['release','branch']).map(version=>({check,version}))),lines=[];
 const work=async()=>{for(let job;(job=queue.shift());){
  const {check,version}=job,context=await browser.newContext({viewport:{width:1280,height:720}}),errors=[];let r;
  try{const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
   await open(page,version,check.board);
   r=await check.run(page,version);if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
  }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
  finally{await context.close();}
  lines[jobs.indexOf(job)]={r,text:`check ${check.id} ${version} chromium ${browser.version()} ${r.pass?'Pass':'Fail'} — ${r.detail}`};
 }};
 const queue=[...jobs];
 try{await Promise.all([work(),work(),work()]);}finally{await browser.close();}
 for(const line of lines)console.log(line.text);
 const failures=lines.filter(l=>!l.r.pass).length;
 console.log(`${lines.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
