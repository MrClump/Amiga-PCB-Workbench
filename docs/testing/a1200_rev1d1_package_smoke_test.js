'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(process.argv[2] || '.');
const data = path.join(root, 'data', 'a1200-rev1d1');
const context = vm.createContext({ window: {} });

for (const name of ['board.js', 'pads.js', 'traces.js', 'components.js', 'qa.js', 'adapter.js']) {
  const source = fs.readFileSync(path.join(data, name), 'utf8');
  vm.runInContext(source, context, { filename: 'data/a1200-rev1d1/' + name });
}

const board = context.window.PCB_BOARD;
function assert(ok, message) {
  if (!ok) throw new Error(message);
}
assert(board, 'A1200 adapter did not publish PCB_BOARD');
assert(board.manifest.id === 'a1200-rev1d1', 'Unexpected board ID');
assert(board.manifest.name === 'Amiga 1200', 'Unexpected board name');
assert(board.manifest.revision === 'Rev 1D.1', 'Unexpected board revision');
assert(board.manifest.viewBox.x === 0 && board.manifest.viewBox.y === 58.8 &&
  board.manifest.viewBox.width === 3153.4 && board.manifest.viewBox.height === 1540 &&
  board.manifest.viewBoxRevision === 4,
  'Unexpected board viewBox or revision');
// The trapdoor connector tab starts at y 753, the source's own edge line, so pins 149 and 150 are inside it, and the
// key slot is cut out along the source's edge lines at y 1261.2 and 1273 (issue #217).
assert(board.manifest.viewportClip && board.manifest.viewportClip.margin === 50 &&
  board.manifest.viewportClip.d === 'M50 108.8 H3103 V904.4 H2550 V697.2 H1984 V753 H2054 V1261.2 H1984 V1273 H2054 V1531.4 H1984 V1548.8 H50 Z',
  'A1200 physical-perimeter viewport clip is missing or has changed');
assert(board.manifest.sides.TOP && board.manifest.sides.BOT, 'Top/bottom side configuration missing');
assert(board.pads.length === 7759, 'Unexpected pad/via count: ' + board.pads.length);
assert(board.components.length === 658, 'Unexpected component-index count: ' + board.components.length);
assert(board.qa.counts.lineRecords === 1052, 'Unexpected source LINE row count');
assert(board.qa.counts.missingLineRecords === 13, 'Unexpected missing LINE row count');
assert(board.qa.counts.padsOnMissingLineRecords === 40, 'Unexpected pad count on missing LINE rows');

const svgIds = new Set(Array.from(board.svg.matchAll(/\bid="([^"]+)"/g), match => match[1]));
assert(board.manifest.svg.outlineId && svgIds.has(board.manifest.svg.outlineId),
  'Board outline ID is missing from the SVG artwork');
for (const [side, config] of Object.entries(board.manifest.sides)) {
  for (const groupId of Object.keys(config.groups)) {
    assert(svgIds.has(groupId), 'Side-layer group ' + groupId + ' (' + side + ') is missing from the SVG artwork');
  }
}
const missingSvgPads = board.pads.filter(row => !svgIds.has(row.id)).map(row => row.id).sort();
const qaMissingSvgPads = Object.values(board.qa.missingSvgPadIdsByLine).flat().sort();
assert(JSON.stringify(missingSvgPads) === JSON.stringify(qaMissingSvgPads),
  'SVG click-target omissions do not match QA report');
assert(missingSvgPads.join(',') === 'click_TOP_5405,click_TOP_5407',
  'Unexpected missing SVG pad-target IDs: ' + missingSvgPads.join(', '));

for (const pad of board.pads) {
  assert(Object.prototype.hasOwnProperty.call(board.traces, pad.traceId),
    'Pad ' + pad.id + ' points to absent trace object ' + pad.traceId);
}
const selectableGeometryCount = Object.values(board.traces).reduce((total, line) =>
  total + board.manifest.selectableGeometryFields.reduce((count, field) => count + (line[field] || []).length, 0), 0);
assert(selectableGeometryCount > 10000,
  'Selectable copper geometry is unexpectedly empty or incomplete: ' + selectableGeometryCount);
const documentedNonSvgIds = new Set([
  ...Object.values(board.qa.orphanPadArrayIdsByLine).flat(),
  ...Object.values(board.qa.missingSvgPadIdsByLine).flat()
]);
const padTargetFields = new Set(['topPadTargets', 'bottomPadTargets']);
const unexplainedGeometry = [];
for (const [lineId, line] of Object.entries(board.traces)) {
  for (const field of board.manifest.geometryFields) {
    for (const id of line[field] || []) {
      if (svgIds.has(id)) continue;
      if (padTargetFields.has(field) && documentedNonSvgIds.has(id)) continue;
      unexplainedGeometry.push({ lineId, field, id });
    }
  }
}
assert(unexplainedGeometry.length === 0,
  'Unexplained geometry IDs are absent from the SVG: ' + JSON.stringify(unexplainedGeometry.slice(0, 10)));
assert(board.isGroundLine('LINE1'), 'LINE1 is not recognised as GROUND');
assert(!board.isGroundLine('LINE2'), 'Non-ground line incorrectly recognised as GROUND');
assert(board.signalName({ traceId: 'LINE1', signal: 'VIDEO', signalLabel: 'VIDEO' }) === 'GROUND',
  'LINE1 was not normalised to GROUND');
assert(board.canonicalTraceId('LINE1') === 'LINE1', 'Unexpected trace canonicalisation');
assert(board.relatedTraceIds('LINE1').join(',') === 'LINE1', 'Unexpected related trace mapping');

const missingLine = Object.keys(board.qa.missingLineRecordsByLine)[0];
assert(board.traceWarnings(missingLine).some(text => text.includes('No LINE geometry record')),
  'Missing LINE record warning is not surfaced');
const noCopper = Object.keys(board.qa.noCopperGeometryByLine).find(id => !board.qa.missingLineRecordsByLine[id]);
assert(noCopper && board.traceWarnings(noCopper).some(text => text.includes('No top- or bottom-copper strokes')),
  'Copper-free source warning is not surfaced');

// Issue #82: LINE1345 is a source catch-all, not a net. The 19 vias that the Locator2 snapshot
// places on GND join LINE1 (GROUND), the 6 it places on main VCC join PLANE:VCC (issue #81), and
// every other record is its own isolated endpoint.
const GROUND_VIAS = ['click_BOT_11869', 'click_BOT_12923', 'click_BOT_12954', 'click_BOT_12964', 'click_BOT_12965',
  'click_BOT_12966', 'click_BOT_15074', 'click_TOP_7628', 'click_TOP_7629', 'click_TOP_7631', 'click_TOP_7743',
  'click_TOP_7961', 'click_TOP_7962', 'click_TOP_9295', 'click_TOP_9314', 'click_TOP_9316', 'click_TOP_9317',
  'click_TOP_9322', 'click_TOP_9323'];
const catchAllPads = board.pads.filter(pad => pad.sourceTraceId === 'LINE1345');
assert(catchAllPads.length === 107 && catchAllPads.every(pad => pad.name === 'Via'),
  'Expected 107 LINE1345 via records, found ' + catchAllPads.length);
assert(!board.pads.some(pad => pad.traceId === 'LINE1345'), 'A pad still uses LINE1345 as its trace');
const joinedPads = catchAllPads.filter(pad => pad.traceId === 'LINE1');
assert(JSON.stringify(joinedPads.map(pad => pad.id).sort()) === JSON.stringify([...GROUND_VIAS].sort()),
  'Unexpected LINE1345 vias joined to GROUND: ' + joinedPads.map(pad => pad.id).join(', '));
assert(board.isGroundLine('LINE1') && board.signalName(joinedPads[0]) === 'GROUND', 'Joined vias are not GROUND');
assert(board.pads.filter(pad => pad.traceId === 'LINE1').length ===
  board.pads.filter(pad => pad.sourceTraceId === 'LINE1').length + 19, 'GROUND did not gain exactly the 19 joined vias');
const VCC_VIAS = ['click_BOT_11937', 'click_BOT_11956', 'click_BOT_12164', 'click_TOP_7746', 'click_TOP_7966', 'click_TOP_9293'];
const vccViaPads = catchAllPads.filter(pad => pad.traceId === 'PLANE:VCC');
assert(JSON.stringify(vccViaPads.map(pad => pad.id).sort()) === JSON.stringify(VCC_VIAS),
  'Unexpected LINE1345 vias joined to PLANE:VCC: ' + vccViaPads.map(pad => pad.id).join(', '));
const isolatedPads = catchAllPads.filter(pad => pad.traceId !== 'LINE1' && pad.traceId !== 'PLANE:VCC');
assert(isolatedPads.length === 82 && new Set(isolatedPads.map(pad => pad.traceId)).size === 82 &&
  isolatedPads.every(pad => pad.traceId === 'NULL_PAD:' + pad.id),
  'The other LINE1345 records do not each have their own NULL_PAD trace');
assert(isolatedPads.every(pad => board.isUnconnectedTrace(pad.traceId) &&
  Object.values(board.traces[pad.traceId]).every(field => field.length === 0)),
  'LINE1345 isolated traces are not unconnected or not empty');
assert(!Object.keys(board.traces).some(id => GROUND_VIAS.concat(VCC_VIAS).some(dot => id === 'NULL_PAD:' + dot)),
  'A joined GROUND or VCC via still has an isolated trace');
assert(!board.isUnconnectedTrace('LINE1') && !board.isUnconnectedTrace('LINE922') && !board.isUnconnectedTrace('LINE1345'),
  'An ordinary or source line is reported as an isolated endpoint');
assert(board.unconnectedTraceLabel('NULL_PAD:click_BOT_11877') === 'LINE1345 · isolated endpoint (source catch-all)',
  'Unexpected isolated-endpoint label');
const catchAllWarning = board.traceWarnings('NULL_PAD:click_BOT_11877');
assert(catchAllWarning.length === 1 && catchAllWarning[0].includes('LINE1345 is a source catch-all record'),
  'Catch-all warning is not surfaced for an isolated LINE1345 via');
assert(board.traceWarnings('NULL_PAD:click_TOP_5405').some(text => text.includes('no SVG click target')),
  'Missing SVG target is not reported for an isolated LINE1345 via');
assert(board.traceWarnings('LINE1').some(text => text.includes('19 via(s) on this net are recorded in the source under the catch-all LINE1345')),
  'GROUND does not note the joined LINE1345 vias');
assert(!board.traceWarnings('LINE468').some(text => text.includes('catch-all')), 'An ordinary signal net mentions the catch-all');
const catchAllQa = board.qa.catchAllLines && board.qa.catchAllLines.LINE1345;
assert(catchAllQa && catchAllQa.recordCount === 107 && catchAllQa.emptyLineRow &&
  catchAllQa.sourceSignalLabelCounts['(blank)'] === 76 && catchAllQa.sourceSignalLabelCounts.null === 31 &&
  catchAllQa.isolatedPadIds.length === 82 && catchAllQa.joinedToGround.length === 19 &&
  catchAllQa.joinedToGround.every(x => x.locator2NetName === 'GND' && x.viewerTrace === 'LINE1') &&
  catchAllQa.joinedToPlaneNets.length === 6 &&
  catchAllQa.joinedToPlaneNets.every(x => x.locator2Net === 5 && x.viewerTrace === 'PLANE:VCC'),
  'LINE1345 catch-all QA entry is missing or unexpected');
const evidence = board.qa.locator2Evidence;
assert(evidence && evidence.groundNetName === 'GND' && evidence.jsonSha256.startsWith('f0e4e707') &&
  evidence.maxMatchDistanceMm <= evidence.matchLimitMm && evidence.fitMedianResidualMm < 0.01 &&
  evidence.groundLinePadsOnGroundNet * 2 > evidence.groundLinePadsMatched,
  'Locator2 evidence for the joined GROUND vias is missing or weak');
const control = board.pads.find(pad => pad.id === 'click_BOT_12522');
assert(control && control.traceId === 'LINE922' && control.sourceTraceId === 'LINE922' &&
  board.pads.filter(pad => pad.traceId === 'LINE922').length === 20,
  'Source line of C216 pin 1 (LINE922) changed');

// Issue #81: inner-layer plane groups. VCC and +12V reach many pads only through inner copper that
// the source lacks; the groups join their LINE fragments. The FB401A/B output side stays separate.
const padById = new Map(board.pads.map(pad => [pad.id, pad]));
const groupOf = id => board.canonicalTraceId(padById.get(id).traceId);
const groupPads = plane => { const lines = board.relatedTraceIds(plane); return board.pads.filter(pad => lines.includes(pad.traceId)); };
const expectedPlanes = { 'PLANE:VCC': [172, 585, 'VCC'], 'PLANE:VCC_FB401': [3, 43, 'VCC (after FB401)'], 'PLANE:+12V': [4, 53, '+12V'] };
for (const [plane, [lines, padCount, name]] of Object.entries(expectedPlanes)) {
  const related = board.relatedTraceIds(plane);
  assert(related[0] === plane && related.length === lines + 1, plane + ' has ' + (related.length - 1) + ' member lines, expected ' + lines);
  assert(related.slice(1).every(line => board.canonicalTraceId(line) === plane && board.relatedTraceIds(line).join() === related.join()),
    plane + ' members do not resolve to the group');
  assert(groupPads(plane).length === padCount, plane + ' has ' + groupPads(plane).length + ' pad records, expected ' + padCount);
  assert(board.signalName({ traceId: related[1] }) === name, plane + ' is not named ' + name);
  assert(Object.values(board.traces[plane]).every(field => field.length === 0), plane + ' has geometry of its own');
  assert(!board.isGroundLine(plane) && !board.isUnconnectedTrace(plane), plane + ' is treated as ground or isolated');
  assert(board.traceWarnings(plane).some(text => text.includes('Plane net assembled from ' + lines + ' source LINE fragments')),
    plane + ' panel warning is missing');
  const qaPlane = board.qa.planeNets.planes[plane];
  assert(qaPlane && qaPlane.lineCount === lines && qaPlane.padRecords === padCount && qaPlane.locator2PadsOutsideGroup.length === 0,
    plane + ' QA entry is missing or unexpected');
}
// The reported case: C216 pin 1 (LINE922) and U49 pin 2 (LINE544) are both main VCC.
assert(groupOf('click_BOT_12522') === 'PLANE:VCC' && groupOf('click_TOP_7234') === 'PLANE:VCC',
  'C216 pin 1 and U49 pin 2 are not in the same VCC group');
assert(groupOf('click_TOP_8977') === 'PLANE:VCC' && board.qa.planeNets.planes['PLANE:VCC'].unlabelledLinesFromLocator2.join() === 'LINE157',
  'Unlabelled LINE157 did not join PLANE:VCC on Locator2 evidence');
assert(board.traceWarnings('PLANE:VCC').some(text => text.includes('6 vias from the source catch-all LINE1345')),
  'PLANE:VCC does not note the joined catch-all vias');
// FB401A/B: inputs (pin 1) on main VCC, outputs (pin 2) on the separate group.
const ferrite = (part, pin) => board.pads.find(pad => pad.name === part && pad.pinInfo.startsWith(pin + ' '));
assert(['FB401A', 'FB401B'].every(part => groupOf(ferrite(part, 1).id) === 'PLANE:VCC' && groupOf(ferrite(part, 2).id) === 'PLANE:VCC_FB401'),
  'FB401A/B do not separate main VCC from the FB401 output group');
assert(board.relatedTraceIds('PLANE:VCC_FB401').slice(1).join() === 'LINE154,LINE382,LINE558', 'Unexpected FB401 output group members');
assert(board.relatedTraceIds('PLANE:+12V').slice(1).join() === 'LINE84,LINE552,LINE995,LINE1127', 'Unexpected +12V group members');
// Lines labelled VCC that Locator2 puts on other same-named nets stay separate and say why.
for (const line of ['LINE510', 'LINE127']) {
  assert(board.canonicalTraceId(line) === line && board.traceWarnings(line).some(text => text.includes('Not joined to the VCC plane net')),
    line + ' is joined to VCC or does not explain why not');
}
assert(JSON.stringify(board.qa.planeNets.labelConflicts.map(x => x.line).sort()) === '["LINE127","LINE510"]',
  'Unexpected lines refused by the plane label guard');
// Unchanged: GROUND, VPP (issue #101), -12V and an ordinary signal net.
for (const line of ['LINE1', 'LINE826', 'LINE10', 'LINE902', 'LINE468']) {
  assert(board.canonicalTraceId(line) === line && board.relatedTraceIds(line).join() === line, line + ' unexpectedly joined a group');
}
const integrityLine = fs.readFileSync(path.join(data, 'adapter.js'), 'utf8').split(/\r?\n/)
  .find(line => line.startsWith('const PAD_LINE_INTEGRITY = '));
assert(integrityLine && integrityLine.includes('"nullCopperLines":["LINE1345"]'),
  'Adapter does not declare LINE1345 as a null-copper line');


const a600Context = vm.createContext({ window: {}, SVG_MARKUP: '<svg/>', FULL_SET: [], COMPONENTS: [], LINE_DATA: {}, QA_DATA: {} });
vm.runInContext(fs.readFileSync(path.join(root, 'data', 'a600-rev2a', 'adapter.js'), 'utf8'),
  a600Context, { filename: 'data/a600-rev2a/adapter.js' });
const a600Board = a600Context.window.PCB_BOARD;
assert(a600Board && a600Board.manifest.viewportClip &&
  a600Board.manifest.viewportClip.margin === 50 &&
  a600Board.manifest.viewportClip.d.startsWith('M50 1636') &&
  a600Board.manifest.viewportClip.d.endsWith('Z'),
  'A600 physical-perimeter viewport clip is missing or incomplete');

// Issue #71: exactly the nets that use hidden inner-layer artwork (class draw2) say so.
{
 const hidden=new Set([...board.svg.matchAll(/<(?:path|circle)\b[^>]*>/g)].map(m=>m[0]).filter(tag=>/\bclass="draw2"/.test(tag)).map(tag=>/\bid="([^"]+)"/.exec(tag)[1]));
 const uses=line=>Object.values(board.traces[line]||{}).some(ids=>ids.some(id=>hidden.has(id))),note='<li>Part of this connection is on an inner layer, which is not shown.</li>';
 const lines=Object.keys(board.traces).filter(uses);
 assert(lines.length===28&&[...lines].sort().join()===Object.keys(board.qa.innerLayerArtwork.lines).sort().join(),'Lines with hidden inner-layer artwork differ from the QA list: '+lines.join());
 for(const line of Object.keys(board.traces))assert(board.traceWarnings(line).includes(note)===board.relatedTraceIds(line).some(uses),line+' has the wrong inner-layer note');
 assert(board.traceWarnings('PLANE:+12V').includes(note)&&!board.traceWarnings('PLANE:VCC').includes(note),'Inner-layer note is wrong on PLANE:+12V or PLANE:VCC');
}
console.log(JSON.stringify({
  status: 'PASS',
  board: board.manifest.id,
  pads: board.pads.length,
  components: board.components.length,
  sourceLineRows: board.qa.counts.lineRecords,
  missingLineRecords: board.qa.counts.missingLineRecords,
  missingSvgPadTargets: missingSvgPads
}, null, 2));
