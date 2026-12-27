const fs=require('fs'),vm=require('vm'),path=require('path');
const T={'a500-rev8a':'CN9','a600-rev2a':'CN9','a1200-rev1d1':'CN9','a1200-rev2b':'CN9','a2000-rev6a':'CN202','a4000d-rev2':'CN450','reamiga-4000cr':'CN450'};
for(const [id,ref] of Object.entries(T)){
  const w={}; w.window=w; vm.createContext(w);
  for(const f of ['board.js','components.js','traces.js','pads.js','qa.js','adapter.js']) vm.runInContext(fs.readFileSync(path.join('data',id,f),'utf8'),w);
  const b=w.PCB_BOARD, seen=new Set(), out=[];
  for(const p of b.pads){ if(p.name!==ref)continue; const n=parseInt(String(p.pinInfo).replace(/^pin/,'')); if(!(n>=1&&n<=23)||seen.has(n))continue; seen.add(n);
    const on=b.pads.filter(q=>q.traceId===p.traceId); const nets=[...new Set(on.map(q=>b.signalName(q)))];
    out.push([n,`${n} ${JSON.stringify(p.pinInfo)} ${p.traceId}${b.isGroundLine(p.traceId)?' GND':''} pads=${on.length} ${nets.join('/')} [${[...new Set(on.map(q=>q.name))].filter(x=>x!==ref).slice(0,6)}]`]); }
  console.log('==',id,ref,seen.size); console.log(out.sort((a,b)=>a[0]-b[0]).map(x=>x[1]).join('\n'));
}
