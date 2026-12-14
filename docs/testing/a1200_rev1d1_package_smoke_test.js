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
assert(board.manifest.viewportClip && board.manifest.viewportClip.margin === 50 &&
  board.manifest.viewportClip.d.includes('H3103') && board.manifest.viewportClip.d.includes('V904.4'),
  'A1200 physical-perimeter viewport clip is missing or incomplete');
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


const a600Context = vm.createContext({ window: {}, SVG_MARKUP: '<svg/>', FULL_SET: [], COMPONENTS: [], LINE_DATA: {}, QA_DATA: {} });
vm.runInContext(fs.readFileSync(path.join(root, 'data', 'a600-rev2a', 'adapter.js'), 'utf8'),
  a600Context, { filename: 'data/a600-rev2a/adapter.js' });
const a600Board = a600Context.window.PCB_BOARD;
assert(a600Board && a600Board.manifest.viewportClip &&
  a600Board.manifest.viewportClip.margin === 50 &&
  a600Board.manifest.viewportClip.d.startsWith('M50 1636') &&
  a600Board.manifest.viewportClip.d.endsWith('Z'),
  'A600 physical-perimeter viewport clip is missing or incomplete');

console.log(JSON.stringify({
  status: 'PASS',
  board: board.manifest.id,
  pads: board.pads.length,
  components: board.components.length,
  sourceLineRows: board.qa.counts.lineRecords,
  missingLineRecords: board.qa.counts.missingLineRecords,
  missingSvgPadTargets: missingSvgPads
}, null, 2));
