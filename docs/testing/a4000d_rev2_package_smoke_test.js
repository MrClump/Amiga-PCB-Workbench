'use strict';
// Amiga 4000D Rev 2 package smoke test (issue #31). Simulated: the package runs in a Node VM, no browser.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const root = path.resolve(process.argv[2] || '.'), ID = 'a4000d-rev2';
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
for (const [file, hash] of Object.entries({
  'docs/provenance/A4000D_REV2.7z': 'd55b988c1bce136af85767e95b1f10832da64b0631a81e04dc65058550a68eae',
  'docs/provenance/a4000d-rev-b/A4000D_RevB_GND.gbr': '9a699268a898edb83b75c484ed442a4330ecf4fb8db43bee471a64400e8bc2cc',
  'docs/provenance/a4000d-rev-b/A4000D_RevB_OVV_VCC.gbr': '5c46b439dfc226c8bf22cb8fbe521c4d9c4e04757db2d7a0d303cf8b1ec85729',
  'docs/provenance/a4000d-rev-b/A4000D_RevB_drill.drl': '817d01a265893fa82ba1f6bf8bcfb903e6d98a3bdf05d1b7c68c17ff61cf2cdd',
  'docs/provenance/locator2/a4000d-rev-b.geometry.json.xz': '1612c77ff13aa9ff44ddcd12e8e48fc32b9c421b5a898ee5d736be465b4e82c6'
})) assert.equal(sha(file), hash, file);

const context = vm.createContext({ window: {} });
for (const name of ['board.js', 'pads.js', 'traces.js', 'components.js', 'qa.js', 'adapter.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'data', ID, name), 'utf8'), context, { filename: 'data/' + ID + '/' + name });
}
const board = context.window.PCB_BOARD, m = board.manifest, qa = board.qa;
const source = vm.runInContext('FULL_SET', context), byId = new Map(board.pads.map(p => [p.id, p]));
assert.deepEqual([m.id, m.name, m.revision], [ID, 'Amiga 4000D', 'Rev 2']);
assert.match(fs.readFileSync(path.join(root, 'js/board-registry.js'), 'utf8'), /id: 'a4000d-rev2', label: 'Amiga 4000D — Rev 2'/);
assert.deepEqual({ ...m.viewBox }, { x: 40, y: 120, width: 1934, height: 2742 });
// Shown a quarter turn clockwise from the source, at the owner's request.
assert.deepEqual([m.rotation, m.viewBoxRevision], [90, 3]);
assert.equal(m.viewportClip.d, 'M50 2852 V130 H223 V146 H243 V130 H289 V146 H309 V130 H325 V146 H345 V130 H391 V146 H411 V130 H1964 V2852 Z');

// Every record and every reference resolves.
const svgIds = new Set(Array.from(board.svg.matchAll(/\bid="([^"]+)"/g), x => x[1]));
assert.equal(board.pads.length, 10989);
assert.equal(board.components.length, 784);
assert.equal(Object.keys(board.traces).filter(t => t.startsWith('LINE')).length, 1054);
assert(board.svg.endsWith('</svg>'));
assert(board.pads.every(p => svgIds.has(p.id) && board.traces[p.traceId]), 'a pad has no artwork or no trace');
for (const [line, trace] of Object.entries(board.traces)) for (const f of m.geometryFields) for (const id of trace[f]) assert(svgIds.has(id), line + '.' + f + ': ' + id);
for (const side of Object.values(m.sides)) for (const group of Object.keys(side.groups)) assert(svgIds.has(group), group);

const net = id => board.canonicalTraceId(byId.get(id).traceId), name = id => board.signalName(byId.get(id));
const pin = (part, number, layer) => board.pads.find(p => p.name === part && p.layer === layer && p.pinInfo.startsWith(number + ' ')).id;
const notes = trace => board.traceWarnings(trace).join('');
const onNet = trace => board.pads.filter(p => board.relatedTraceIds(trace).includes(p.traceId));

// Ground and the plane nets.
assert.deepEqual(['LINE1', 'PLANE:+5V', 'PLANE:+AVID', 'PLANE:AUDIO'].map(n => [n, onNet(n).length, board.relatedTraceIds(n).filter(x => /^LINE\d+$/.test(x) && x !== 'LINE1').length]),
  [['LINE1', 1222, 19], ['PLANE:+5V', 939, 42], ['PLANE:+AVID', 31, 7], ['PLANE:AUDIO', 54, 13]]);
assert(['LINE1', 'LINE97', 'LINE369', 'LINE102', 'POUR:GROUND'].every(board.isGroundLine), 'a ground line is not ground');
assert(['LINE93', 'LINE94', 'PLANE:AUDIO', 'PLANE:+5V'].every(x => !board.isGroundLine(x)));
assert.deepEqual([pin('U460', 26, 'TOP'), pin('J500', 1, 'TOP')].map(name), ['GROUND', 'GROUND']);
assert.deepEqual([net(pin('CN452', 74, 'TOP')), name(pin('CN452', 74, 'TOP'))], ['PLANE:AUDIO', 'AUDIO']);
assert.deepEqual([net('click_BOT_21677'), name('click_BOT_21677')], ['PLANE:+5V', '+5V'], 'LINE117');
assert.match(notes('PLANE:+5V'), /LINE117 is recorded as _CWE/);
// Every pad labelled with a plane's name is on that net.
for (const [label, trace] of [['GROUND', 'LINE1'], ['+5V', 'PLANE:+5V'], ['+AVID', 'PLANE:+AVID'], ['AUDIO', 'PLANE:AUDIO'], ['VIDEO', 'LINE1']]) {
  assert.deepEqual([...new Set(board.pads.filter(p => p.sourceSignal === label).map(p => board.canonicalTraceId(p.traceId)))], [trace], label);
}

// The outer ground copper that no source line lists.
const pour = board.traces['POUR:GROUND'];
assert.deepEqual([pour.topCopper.length, pour.bottomCopper.length], [5623, 7186]);
const listed = new Set(Object.entries(board.traces).filter(([t]) => t.startsWith('LINE')).flatMap(([, g]) => m.geometryFields.flatMap(f => g[f])));
assert([...pour.topCopper, ...pour.bottomCopper].every(id => !listed.has(id)), 'attached ground copper belongs to a source line');

// Unconnected pads: exactly these leave the source's ground, and the source is kept.
const changed = board.pads.filter((p, i) => p.traceId !== source[i]._LINE);
assert.deepEqual(changed.map(p => p.id).sort(), [...qa.unconnected.flatMap(e => [...e.padIds])].sort());
assert.deepEqual([changed.length, qa.unconnected.length, qa.unconnected.filter(e => e.component !== 'Via').length], [364, 191, 61]);
assert(changed.every(p => p.sourceTraceId === 'LINE1' && p.sourceSignal !== 'GROUND' && board.signalName(p) === 'N/C' && !board.isGroundLine(p.traceId)));
assert(board.pads.every((p, i) => p.sourceTraceId === source[i]._LINE && p.sourceSignal === source[i]._SIGNAL));
assert.deepEqual(board.pads.filter(p => p.name === 'CN651' && p.layer === 'TOP' && board.isUnconnectedTrace(p.traceId)).map(p => +p.pinInfo.split(' ')[0]).sort((a, b) => a - b),
  [30, 34, 42, 46, 54, 58, 70, 78, 79, 90, 100, 101, 104, 111, 114, 116, 136, 146, 150, 158, 162, 170, 171]);
for (const e of qa.unconnected) {
  assert.deepEqual(onNet(e.trace).map(p => p.id).sort(), [...e.padIds].sort(), e.trace);
  assert(Object.values(board.traces[e.trace]).every(x => !x.length), e.trace + ' has geometry');
}
assert.equal(net(pin('CN651', 100, 'TOP')), net(pin('CN651', 100, 'BOT')), 'the two pads of one hole are not together');
assert.match(notes(net(pin('CN651', 100, 'TOP'))), /Not connected \(N\/C\).*clearance around its hole.*signal name _ECS/);
assert.match(notes(net(pin('U152', 7, 'TOP'))), /it has no hole/);

// Differences from Rev B, and pads that stay on their own.
assert.equal(net(pin('U700', 11, 'TOP')), 'LINE881');
assert.match(notes('LINE881'), /On Rev B boards, U700 pin 11 is wired to _CCS instead/);
for (const line of ['LINE39', 'LINE40', 'LINE41', 'LINE42', 'LINE98']) { assert.equal(onNet(line).length, 1, line); assert.match(notes(line), /no track/); }
for (const line of ['LINE93', 'LINE94']) assert.match(notes(line), /not in the Rev B drill file/);

// Parts list, hidden inner-layer artwork (issue #71) and notes.
const ids = board.components.map(c => c.id);
assert.equal(new Set(ids).size, ids.length, 'a part is listed twice');
for (const part of ['C456', 'C456B', 'CN350', 'MT1', 'MT9', 'R992']) assert(ids.includes(part), part);
assert.equal(Object.keys(qa.innerLayerArtwork.lines).length, 87);
assert.equal((board.svg.match(/class="draw2[ "]/g) || []).length, 459);
for (const line of Object.keys(qa.innerLayerArtwork.lines)) assert.match(notes(line), /Part of this connection is on an inner layer, which is not shown\./);
assert(!notes('LINE1').includes('inner layer, which'), 'ground has the hidden-artwork note');
console.log(JSON.stringify({ status: 'PASS', board: ID, pads: board.pads.length, unconnected: changed.length, ground: 1222 }));
