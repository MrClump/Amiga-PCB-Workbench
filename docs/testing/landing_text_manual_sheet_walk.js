'use strict';
// Walks the manual test sheet for the landing page's new text and title (pull request 382) in headless Chromium.
// It builds the website from v0.90.00 and from a new commit (default HEAD) with scripts/build_online.js and
// serves each from disk, so nothing is requested from a network.
//   node docs/testing/landing_text_manual_sheet_walk.js [--commit=<sha>] [--pictures=<folder>]
const fs=require('fs'),os=require('os'),path=require('path');
const {chromium}=require('playwright');
const {buildOnline}=require('../../scripts/build_online.js');

const ROOT=path.resolve(__dirname,'../..'),SITE='https://site.test/';
const OLD='0b72e8fbc5d1e9df8132bfbff5d76e12c55a186a';
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png'};
const option=name=>(process.argv.find(a=>a.startsWith(`--${name}=`))||'').slice(name.length+3);
const HEADING='Amiga motherboard repair and fault finding';
const TITLE='Amiga PCB Workbench: interactive Amiga motherboard viewer';

async function open(browser,folder,address,viewport){
  const page=await browser.newPage({viewport});
  await page.route(SITE+'**',route=>{let file=decodeURIComponent(new URL(route.request().url()).pathname);if(file.endsWith('/'))file+='index.html';
    const full=path.join(folder,file);return fs.existsSync(full)?route.fulfill({body:fs.readFileSync(full),contentType:TYPES[path.extname(full)]}):route.fulfill({status:404,body:''});});
  await page.goto(SITE+address);return page;
}
const layout=page=>page.evaluate(()=>{const more=document.querySelector('.more'),boards=document.querySelector('.boards');
  return {heading:more?more.querySelector('h2').textContent:'',paragraphs:more?more.querySelectorAll('p').length:0,
    below:Boolean(more)&&more.getBoundingClientRect().top>=boards.getBoundingClientRect().bottom,wide:document.documentElement.scrollWidth>innerWidth};});

(async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'landing-walk-')),pictures=option('pictures');
  const browser=await chromium.launch();
  try{
    for(const [name,commit] of [['new',option('commit')||'HEAD'],['v0.90.00',OLD]]){
      const out=path.join(temp,name);buildOnline({root:ROOT,out,commit});
      const results={};
      for(const [id,size] of [[1,{width:1280,height:900}],[2,{width:390,height:844}]]){
        const page=await open(browser,out,'',size),seen=await layout(page);
        results[id]=seen.heading===HEADING&&seen.paragraphs===2&&seen.below&&!seen.wide;
        if(pictures)await page.screenshot({path:path.join(pictures,`${name}-${size.width}.png`),fullPage:true});
        await page.close();
      }
      let page=await open(browser,out,'',{width:1280,height:900});results[3]=await page.title()===TITLE;await page.close();
      page=await open(browser,out,'board/a500-rev8a/',{width:1280,height:900});
      results[4]=await page.title()==='Amiga 500 Rev 8A | Amiga PCB Workbench'&&await page.locator('.more').count()===0;await page.close();
      console.log(name,Object.entries(results).map(([id,pass])=>`${id}:${pass?'Pass':'Fail'}`).join(' '));
    }
    console.log('Chromium',browser.version());
  }finally{await browser.close();fs.rmSync(temp,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exit(1);});
