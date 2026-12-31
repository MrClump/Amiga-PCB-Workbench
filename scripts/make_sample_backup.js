#!/usr/bin/env node
'use strict';
// Makes docs/testing/sample-data/sample-projects.pcbproj, a file of made-up projects to import when testing by hand:
//   node scripts/make_sample_backup.js [--out=<file>]
// The projects are the ones in the README's screenshots, but the saved circuits are real signals. The app itself exports
// the file, and it is then imported into an empty browser to check it. Run it again if the file format changes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {openBoard,withProject,records,settle}=require('./capture_readme_screenshots.js');

const out=path.resolve((process.argv.find(a=>a.startsWith('--out='))||'').slice(6)||path.join(__dirname,'..','docs','testing','sample-data','sample-projects.pcbproj'));
const SIZE={width:1280,height:860};
// The part and pin of each net, by the saved circuit's ID in the made-up projects.
const CIRCUITS={s1:['AR','AG','AB','_CSYNC_B'],s2:['_DKRD','_DKWD','_STEP','DIR','_RDY','_CHNG'],s3:['_KB_CLOCK','_KB_DATA']};
const names=page=>page.evaluate(async()=>(await PCBStorage.getAll('projects')).map(r=>`${r.kind} ${r.boardId} ${r.name}`).sort());
const kept=page=>page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces')).length);
const press=(page,name)=>page.locator('#backupDialog').getByRole('button',{name}).click();
async function openBackup(page){await page.locator('#settingsToggle').click();await page.locator('#openBackup').click();await page.locator('#backupTitle').waitFor();}

(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await withProject(browser,SIZE);page.setDefaultTimeout(15000);await records(page);
  await page.evaluate(async circuits=>{
   window.showSaveFilePicker=undefined;          // so that the file is a download
   for(const [id,signals] of Object.entries(circuits)){
    const record=(await PCBStorage.getAll('projects')).find(one=>one.id===id);
    record.traces.items=signals.map((signal,i)=>{
     const pad=BOARD.pads.find(p=>BOARD.signalName(p)===signal&&p.name!=='Via'&&p.layer==='TOP');if(!pad)throw new Error('No pad on '+signal);
     return {rawLine:pad.traceId,dot:pad.id,origin:null,home:pad.id,colour:i,saved:true,used:i};
    });
    await PCBStorage.put('projects',record);
   }
  },CIRCUITS);
  const before=await names(page),tests=await kept(page);
  await openBackup(page);await settle(page);
  const [download]=await Promise.all([page.waitForEvent('download'),press(page,/^Export \d/)]);
  fs.mkdirSync(path.dirname(out),{recursive:true});await download.saveAs(out);

  const clean=await openBoard(browser,'a600-rev2a',SIZE);clean.setDefaultTimeout(15000);await openBackup(clean);await press(clean,'Import a file');
  const [chooser]=await Promise.all([clean.waitForEvent('filechooser'),press(clean,'Choose a file')]);await chooser.setFiles(out);
  await press(clean,/^Import \d/);await clean.waitForFunction(async n=>(await PCBStorage.getAll('projects')).length>=n,before.length);
  assert.deepEqual(await names(clean),before);assert.equal(await kept(clean),tests);assert(tests>0);
  console.log(`Wrote ${path.relative(process.cwd(),out)}: ${before.length} items and ${tests} test results, all there after an import\n${before.join('\n')}`);
 }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exit(1);});
