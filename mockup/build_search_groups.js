// Writes mockup/search-groups.html (issue #302): the template with the Amiga 600's real pad
// records in it, so the mock-up is one file that opens from disk. Run: node mockup/build_search_groups.js
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.join(__dirname,'..'),context={window:{}};
context.window.window=context.window;vm.createContext(context);
for(const file of ['board','components','pads','traces','qa','adapter']){
 const full=path.join(root,'data','a600-rev2a',`${file}.js`);
 vm.runInContext(fs.readFileSync(full,'utf8'),context,{filename:full});
}
const board=context.window.PCB_BOARD;
const records=board.pads.map(r=>[r.id,r.name,r.value,r.pinInfo,r.layer,board.signalName(r),board.canonicalTraceId(r.traceId),r.signal,r.signalLabel,r.traceId]);
const data=JSON.stringify(records).replace(/</g,'\\u003c');
const template=fs.readFileSync(path.join(__dirname,'search-groups.template.html'),'utf8');
fs.writeFileSync(path.join(__dirname,'search-groups.html'),template.replace('/*DATA*/[]',()=>data));
console.log(`Wrote mockup/search-groups.html with ${records.length} records.`);
