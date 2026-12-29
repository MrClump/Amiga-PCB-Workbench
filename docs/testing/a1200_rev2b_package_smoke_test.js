'use strict';
// Amiga 1200 Rev 2B package smoke test (issue #28). Simulated: the package runs in a Node VM, no browser.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const root = path.resolve(process.argv[2] || '.'), ID = 'a1200-rev2b';
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
assert.equal(sha('docs/provenance/A1200_REV2B.7z'), 'ecf4677824eca05e4bcd1c1ea32664de6c124781d5d1084b148ec6adef5a63d0', 'source archive');
assert.equal(sha('docs/provenance/locator2/a1200-rev-2b.geometry.json.xz'), '7cbc03d01e9d48ef7d9c75dd36b8c263a48cde6bf3814f2b19f322bd759acccf', 'Locator2 snapshot');

const context = vm.createContext({ window: {} });
for (const name of ['board.js', 'pads.js', 'traces.js', 'components.js', 'qa.js', 'adapter.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'data', ID, name), 'utf8'), context, { filename: 'data/' + ID + '/' + name });
}
const board = context.window.PCB_BOARD, m = board.manifest, qa = board.qa;
const source = vm.runInContext('FULL_SET', context), byId = new Map(board.pads.map(p => [p.id, p]));
assert.deepEqual([m.id, m.name, m.revision], [ID, 'Amiga 1200', 'Rev 2B']);
assert.match(fs.readFileSync(path.join(root, 'js/board-registry.js'), 'utf8'), /id: 'a1200-rev2b', label: 'Amiga 1200 — Rev 2B'/);
assert.deepEqual({ ...m.viewBox }, { x: 40, y: 98.8, width: 3073, height: 1460 });
assert.equal(m.viewportClip.d, 'M50 108.8 H3103 V904.4 H2830 V697.2 H1984 V753 H2054 V1261.2 H1984 V1273 H2054 V1531.4 H1984 V1548.8 H50 Z');

// Every record and every reference resolves.
const svgIds = new Set(Array.from(board.svg.matchAll(/\bid="([^"]+)"/g), x => x[1]));
assert.equal(board.pads.length, 8146);
assert.equal(board.components.length, 728);
assert.equal(Object.keys(board.traces).filter(t => t.startsWith('LINE')).length, 938);
assert(board.pads.every(p => svgIds.has(p.id) && board.traces[p.traceId]), 'a pad has no artwork or no trace');
for (const [line, trace] of Object.entries(board.traces)) for (const f of m.geometryFields) for (const id of trace[f]) assert(svgIds.has(id), line + '.' + f + ': ' + id);
for (const side of Object.values(m.sides)) for (const group of Object.keys(side.groups)) assert(svgIds.has(group), group);

const net = id => board.canonicalTraceId(byId.get(id).traceId), name = id => board.signalName(byId.get(id));
const finger = pin => 'click_' + (pin % 2 ? 'BOT_CONNB' : 'TOP_CONNT') + pin;
const notes = id => board.traceWarnings(net(id)).join('');
const onNet = trace => board.pads.filter(p => board.relatedTraceIds(trace).includes(p.traceId));

// Trapdoor connector: 11 pins on VCC, two on their copper's signal, 17 not connected, the rest as in the source.
const VCC = [10, 20, 30, 40, 50, 60, 70, 80, 102, 120, 140], NC = [1, 2, 3, 4, 5, 6, 7, 8, 84, 87, 88, 95, 107, 108, 109, 110, 113];
const GROUND = [9, 19, 29, 39, 49, 59, 69, 79, 101, 119, 139, 141, 142, 145, 146];
for (const pin of VCC) assert.deepEqual([net(finger(pin)), name(finger(pin))], ['PLANE:VCC', 'VCC'], 'pin ' + pin);
assert.deepEqual([net(finger(91)), name(finger(91))], ['LINE589', '_AS']);
assert.deepEqual([net(finger(135)), name(finger(135))], ['LINE842', '_ZORRO']);
for (const pin of NC) {
  const id = finger(pin), trace = 'NULL_PAD:' + id;
  assert.deepEqual([byId.get(id).traceId, name(id), onNet(trace).length], [trace, 'N/C', 1], 'pin ' + pin);
  assert(board.isUnconnectedTrace(trace) && !board.isGroundLine(trace) && Object.values(board.traces[trace]).every(x => !x.length));
  assert.match(notes(id), /Not connected \(N\/C\)/);
}
assert.deepEqual(board.pads.filter(p => /^P1[AB]$/.test(p.name) && board.isGroundLine(p.traceId)).map(p => +p.pinInfo).sort((a, b) => a - b), GROUND);
assert.equal(board.pads.filter(p => /^P1[AB]$/.test(p.name)).length, 149);
assert(!byId.has(finger(150)) && svgIds.has(finger(150)), 'pin 150 has artwork but no source record, and none is added');

// VCC, and what is kept out of it.
assert.equal(board.relatedTraceIds('PLANE:VCC').length, 171);
assert.equal(onNet('PLANE:VCC').length, 606);
assert(['click_BOT_13842', 'click_TOP_8084', 'click_BOT_14231'].every(id => net(id) === 'PLANE:VCC'), 'C2A pin 2 or the via above U30 is not on VCC');
assert.match(notes('click_TOP_8084'), /issue #113/);
const ferrites = board.pads.filter(p => /^FB401[AB]$/.test(p.name));
assert.deepEqual(ferrites.map(p => p.pinInfo.split(' ')[0] + ' ' + board.signalName(p)).sort(), ['1 VCC', '1 VCC', '2 VCC (after FB401)', '2 VCC (after FB401)']);
assert.equal(board.canonicalTraceId('LINE639'), 'LINE639');
assert.equal(board.canonicalTraceId('LINE34'), 'LINE34');

// Ground, and the via beside C214.
assert.deepEqual([...board.relatedTraceIds('LINE1')], ['LINE1', 'LINE903']);
assert(board.isGroundLine('LINE903') && !board.isGroundLine('LINE2'));
assert.equal(name('click_TOP_7025'), 'GROUND', 'R205 pin 1');
assert.equal(onNet('LINE1').length, 1193 - 11 - 17 - 2 - 2 + 3);
assert.deepEqual([net('click_TOP_7896'), net('click_BOT_14043'), name('click_TOP_7896')], ['LINE768', 'LINE768', 'MONO']);

// R954C's name, and nothing else about any pad, is corrected; every change is listed and the source is kept.
assert.deepEqual(board.pads.filter(p => p.name === 'R954C').map(p => p.value), ['Resistor 1k\u2126', 'Resistor 1k\u2126']);
assert.equal(board.components.find(c => c.id === 'R954C').value, '1k\u2126');
const changed = board.pads.filter((p, i) => p.traceId !== source[i]._LINE).map(p => p.id).sort();
assert.deepEqual([...qa.padCorrections.map(x => x.padId)].sort(), changed);
assert.equal(changed.length, 34);
assert(board.pads.every((p, i) => p.sourceTraceId === source[i]._LINE && p.sourceSignal === source[i]._SIGNAL));

// Hidden inner-layer artwork (issue #71) and notes.
assert.equal(Object.keys(qa.innerLayerArtwork.lines).length, 26);
assert.equal((board.svg.match(/class="draw2 svghidden"/g) || []).length, 420);
for (const line of Object.keys(qa.innerLayerArtwork.lines)) assert.match(board.traceWarnings(line).join(''), /Part of this connection is on an inner layer, which is not shown\./);
assert(!board.traceWarnings('LINE589').join('').includes('inner layer, which'), 'a net without hidden artwork has the note');
console.log(JSON.stringify({ status: 'PASS', board: ID, pads: board.pads.length, corrections: changed.length, vccRecords: 606 }));
