// "Before" view for connectivity A/B comparison (issue #83). It is never part of the app.
//
// Run after a board's adapter.js and before js/loupe.js. It replaces the adapter's
// connectivity with the source passed straight through: each pad joins the net of
// its own FULL_SET _LINE, every source LINE is its own net, and no alias, plane
// group, null-line isolation or catch-all join applies. Artwork, components,
// sides and labels are unchanged.
//
// Geometry: a source line keeps the adapter's row for it (the source row in the
// adapter's field names). Virtual rows that builders add (PLANE:*, NULL_PAD:*,
// NO_LINE:*) are dropped, so copper that a builder attached to a plane net is not
// highlighted. A source line with pad records but no LINE row gets an empty row,
// so its pads can still be selected.
//
// Used by scripts/check_connectivity.py (expected "before" highlight counts, in
// Node) and scripts/connectivity_ab_report.js (Playwright appends it to the
// adapter.js response of the "before" page). It changes no file.
(function(){
 const B=window.PCB_BOARD;
 if(!B||typeof FULL_SET==='undefined'||typeof LINE_DATA==='undefined')throw new Error('connectivity before view: board package not loaded');
 const sourceLine=new Map(FULL_SET.map(r=>[r._DOT,r._LINE]));
 const sourceLines=new Set(FULL_SET.map(r=>r._LINE).filter(Boolean));
 for(const id of Object.keys(LINE_DATA))if(/^LINE\d+$/.test(id))sourceLines.add(id);
 const empty=()=>Object.fromEntries((B.manifest.geometryFields||[]).map(f=>[f,[]]));
 const traces={};
 for(const id of sourceLines)traces[id]=B.traces[id]||empty();
 for(const p of B.pads)if(sourceLine.has(p.id)){p.traceId=sourceLine.get(p.id);if(p.traceId&&!traces[p.traceId])traces[p.traceId]=empty();}
 B.traces=traces;
 B.canonicalTraceId=id=>id;
 B.relatedTraceIds=id=>[id];
 B.isUnconnectedTrace=()=>false;
 B.traceWarnings=()=>[];
 B.connectivityView='before';
})();
