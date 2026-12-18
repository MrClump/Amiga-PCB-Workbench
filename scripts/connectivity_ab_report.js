'use strict';
// Before/after screenshot report for connectivity fixes (issue #83).
//
// For each probe pad that scripts/check_connectivity.py lists for a board, this selects the pad in two
// copies of the app served from the same working tree:
//   before: the source passed straight through (scripts/connectivity_before_view.js is appended to the
//           board's adapter.js response; no file is changed);
//   after:  the board package as committed.
// It screenshots the board and the selection panel in each, counts the highlighted pad elements, compares
// them with the counts the check expects, and writes one HTML page with the pairs side by side.
//
// The report supports the owner's manual A/B confirmation; it does not replace it. A highlight shows how
// the data is grouped, not physical continuity. Screenshots are not committed.
//
// Usage, from the repository root (Node 22+, Playwright installed as for the browser tests):
//   node scripts/connectivity_ab_report.js <board-id> [--out=DIR] [--browsers=chromium,firefox]
// Default output: .build/connectivity-ab/<board-id>/index.html. Exit status 1 if any measured count
// differs from the expected count, or a page error occurs.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const root=path.resolve(__dirname,'..');
const args=process.argv.slice(2);
const option=(name,fallback)=>{const a=args.find(x=>x.startsWith('--'+name+'='));return a?a.slice(name.length+3):fallback;};
const boardId=args.find(a=>!a.startsWith('--'));
if(!boardId){console.error('Usage: node scripts/connectivity_ab_report.js <board-id> [--out=DIR] [--browsers=chromium,firefox]');process.exit(2);}
const outDir=path.resolve(option('out',path.join(root,'.build','connectivity-ab',boardId)));
const browserNames=option('browsers','chromium').split(',').map(s=>s.trim()).filter(Boolean);
const shim=fs.readFileSync(path.join(root,'scripts','connectivity_before_view.js'),'utf8');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);

function probesFor(id){
 const python=process.env.PYTHON||(process.platform==='win32'?'python':'python3');
 const run=spawnSync(python,[path.join(root,'scripts','check_connectivity.py'),'--probes',id],{cwd:root,encoding:'utf8',maxBuffer:64*1024*1024});
 if(run.status!==0)throw new Error('check_connectivity.py --probes failed:\n'+run.stderr);
 return JSON.parse(run.stdout);
}
function startServer(){
 const server=http.createServer((req,res)=>{
  let pathname;
  try{pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}catch{res.writeHead(400).end('Bad request');return;}
  const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/,'');
  const filename=path.resolve(root,relative);
  if(!filename.startsWith(root+path.sep)){res.writeHead(403).end('Forbidden');return;}
  fs.readFile(filename,(error,bytes)=>{
   if(error){res.writeHead(404).end('Not found');return;}
   res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream'});res.end(bytes);
  });
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}

async function openView(browser,base,view){
 const context=await browser.newContext({viewport:{width:1400,height:900},deviceScaleFactor:2});
 if(view==='before'){
  await context.route('**/data/'+boardId+'/adapter.js',async route=>{
   const response=await route.fetch();
   await route.fulfill({response,body:(await response.text())+'\n;\n'+shim});
  });
 }
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/index.html?board='+encodeURIComponent(boardId),{waitUntil:'load'});
 await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id&&document.querySelector('#svgHost svg'),boardId,{timeout:60000});
 const isBefore=await page.evaluate(()=>window.PCB_BOARD.connectivityView==='before');
 if(isBefore!==(view==='before'))throw new Error(view+' view: the before-view shim was '+(isBefore?'applied':'not applied'));
 return {context,page,errors};
}

async function probe(page,p,shotBase){
 // Clear any selection: clicking a pad of the selected net would clear it instead of selecting.
 if(await page.locator('#clearTrace').isEnabled())await page.locator('#clearTrace').click();
 const button=await page.evaluate(layer=>{const m=window.PCB_BOARD.manifest;return m.sides[m.layerToSide[layer]]?.button;},p.side);
 if(button)await page.locator('#'+button).click();
 await page.locator('[id="'+p.pad+'"]').evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window})));
 await page.waitForFunction(id=>document.getElementById(id)?.classList.contains('net-selected'),p.pad,{timeout:60000});
 const state=await page.evaluate(()=>{
  const ids=new Set(window.PCB_BOARD.pads.map(x=>x.id));
  const selected=[...document.querySelectorAll('.net-selected')].filter(e=>ids.has(e.id)).length;
  return {highlighted:selected,info:document.getElementById('selectedInfo').innerText.replace(/\s+/g,' ').trim().slice(0,400)};
 });
 await page.locator('#svgHost').screenshot({path:shotBase+'-board.png'});
 await page.locator('#selectedInfo').screenshot({path:shotBase+'-panel.png'});
 return state;
}

function writeReport(data,results){
 const rows=data.probes.map((p,i)=>{
  const cells=results.map(r=>{
   const b=r.before[i],a=r.after[i],rel=f=>path.relative(outDir,f).split(path.sep).join('/');
   const ok=(m,e)=>m===e?'match':'<strong class="bad">MISMATCH</strong>';
   return `<tr><td colspan="2" class="meta">${esc(r.browser)}: before ${b.highlighted} highlighted (expected ${p.expectedBefore}, ${ok(b.highlighted,p.expectedBefore)}); after ${a.highlighted} (expected ${p.expectedAfter}, ${ok(a.highlighted,p.expectedAfter)})</td></tr>
<tr><td><img src="${rel(b.board)}" alt="before board"><img src="${rel(b.panel)}" alt="before panel"><div class="info">${esc(b.info)}</div></td>
<td><img src="${rel(a.board)}" alt="after board"><img src="${rel(a.panel)}" alt="after panel"><div class="info">${esc(a.info)}</div></td></tr>`;
  }).join('\n');
  return `<section><h2>${i+1}. ${esc(p.component)} ${esc(p.pin)} <code>${esc(p.pad)}</code> (${esc(p.side==='BOT'?'Bottom, mirrored':'Top')})</h2>
<p>${esc(p.finding)}: ${esc(p.key)}${p.alsoFor.map(x=>'; also '+esc(x)).join('')}. Source line <code>${esc(p.sourceLine)}</code>; after net <code>${esc(p.afterNet)}</code>.</p>
<table><thead><tr><th>Before (source passed straight through)</th><th>After (this package)</th></tr></thead><tbody>${cells}</tbody></table></section>`;
 }).join('\n');
 const mismatches=results.reduce((n,r)=>n+data.probes.filter((p,i)=>r.before[i].highlighted!==p.expectedBefore||r.after[i].highlighted!==p.expectedAfter).length,0);
 const html=`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Connectivity A/B: ${esc(data.title)}</title>
<style>body{font:14px system-ui,sans-serif;margin:24px;max-width:1500px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;vertical-align:top;width:50%}
img{max-width:100%;display:block;margin-bottom:6px}.info{font-size:12px;color:#444}.meta{background:#f4f4f4}.bad{color:#b00}code{background:#f4f4f4;padding:0 3px}</style></head><body>
<h1>Connectivity A/B report: ${esc(data.title)}</h1>
<p>Generated by <code>scripts/connectivity_ab_report.js</code> for issue #83 on ${esc(new Date().toISOString())}, in ${esc(results.map(r=>r.browser).join(' and '))}. ${data.probes.length} probe pad(s); ${mismatches} count mismatch(es).</p>
<p><strong>Before</strong> is the source passed straight through: every pad on its FULL_SET line, no alias, plane group, isolation or catch-all join. <strong>After</strong> is the committed board package. "Highlighted" counts pad elements Loupe marks when the pad is selected. This report supports the owner's manual check in the live app; it does not replace it, and a highlight is not proof of physical continuity.</p>
${rows}</body></html>`;
 fs.writeFileSync(path.join(outDir,'index.html'),html);
 fs.writeFileSync(path.join(outDir,'results.json'),JSON.stringify({board:boardId,generated:new Date().toISOString(),probes:data.probes,results},null,1));
 return mismatches;
}

(async()=>{
 const data=probesFor(boardId);
 if(!data.probes.length){console.log(boardId+': no probe pads; nothing changes between before and after, so no A/B report is needed.');return;}
 const playwright=require('playwright');
 fs.rmSync(outDir,{recursive:true,force:true});fs.mkdirSync(path.join(outDir,'shots'),{recursive:true});
 const server=await startServer(),base='http://127.0.0.1:'+server.address().port,results=[],errors=[];
 try{
  for(const name of browserNames){
   const type=playwright[name];if(!type)throw new Error('Unknown browser: '+name);
   const browser=await type.launch({headless:true});
   try{
    const result={browser:name,before:[],after:[]};
    for(const view of ['before','after']){
     const {context,page,errors:pageErrors}=await openView(browser,base,view);
     for(const [i,p] of data.probes.entries()){
      const shotBase=path.join(outDir,'shots',`${name}-${String(i+1).padStart(2,'0')}-${view}`);
      const state=await probe(page,p,shotBase);
      result[view].push({...state,board:shotBase+'-board.png',panel:shotBase+'-panel.png'});
     }
     errors.push(...pageErrors.map(e=>name+' '+view+': '+e));
     await context.close();
    }
    results.push(result);
   }finally{await browser.close();}
  }
 }finally{server.close();}
 const mismatches=writeReport(data,results);
 console.log(`${boardId}: ${data.probes.length} probe pad(s) in ${browserNames.join(', ')}; ${mismatches} count mismatch(es); ${errors.length} page error(s).`);
 console.log('Report: '+path.join(outDir,'index.html'));
 for(const e of errors)console.error('Page error: '+e);
 if(mismatches||errors.length)process.exitCode=1;
})().catch(e=>{console.error(e.stack||e.message);process.exit(1);});
