'use strict';
// Amiga 4000T Rev 4 package smoke test (issue #27). Simulated: the package runs in a Node VM, no browser.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const root = path.resolve(process.argv[2] || '.'), ID = 'a4000t-rev4';
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
for (const [file, hash] of Object.entries({
  'docs/provenance/A4000T_REV4.7z': 'af8056a8ff70e95867cd6dea0476498ef81406e8a0c0712e94f82cef03b89bdd',
  'docs/provenance/locator2/a4000t-rev-4.geometry.json.xz': '8a31c9585b7eabadb9a92d774b0c072d0f82fe6f6885758ac80c529450087dd7'
})) assert.equal(sha(file), hash, file);

const context = vm.createContext({ window: {} });
for (const name of ['board.js', 'pads.js', 'traces.js', 'components.js', 'qa.js', 'adapter.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'data', ID, name), 'utf8'), context, { filename: 'data/' + ID + '/' + name });
}
const board = context.window.PCB_BOARD, m = board.manifest, qa = board.qa, sides = ['TOP', 'IN1', 'IN2', 'BOT'];
const source = vm.runInContext('FULL_SET', context), byId = new Map(board.pads.map(p => [p.id, p]));
assert.deepEqual([m.id, m.name, m.revision], [ID, 'Amiga 4000T', 'Rev 4']);
assert.match(fs.readFileSync(path.join(root, 'js/board-registry.js'), 'utf8'), /id: 'a4000t-rev4', label: 'Amiga 4000T — Rev 4'/);
assert.deepEqual({ ...m.viewBox }, { x: 90, y: 40.5, width: 2520, height: 2622.6 });
assert.equal(m.viewportClip.d, 'M100 2653.1 V50.5 H2600 V2653.1 Z');

// Every record and every reference resolves.
const svgIds = new Set(Array.from(board.svg.matchAll(/\bid="([^"]+)"/g), x => x[1]));
assert.deepEqual([source.length, board.pads.length, byId.size], [12715, 22263, 22263]);
assert.equal(board.components.length, 767);
assert.equal(new Set(board.components.map(c => c.id)).size, 767, 'a part is listed twice');
assert.equal(Object.keys(board.traces).filter(t => t.startsWith('LINE')).length, 1599);
assert(board.svg.endsWith('</svg>'));
assert(board.pads.every(p => svgIds.has(p.id) && board.traces[p.traceId]), 'a pad has no artwork or no trace');
for (const [line, trace] of Object.entries(board.traces)) for (const f of m.geometryFields) for (const id of trace[f]) assert(svgIds.has(id), line + '.' + f + ': ' + id);

// Four views. Each draws its own layer and the holes, and nothing is hidden inner-layer artwork (issue #71).
assert.deepEqual(Object.keys(m.sides), sides);
assert.deepEqual(sides.map(s => m.sides[s].label), ['Top', 'Inner 1', 'Inner 2', 'Bottom']);
assert.deepEqual(sides.map(s => m.sides[s].opposite.join()), ['BOT', 'TOP,BOT', 'TOP,BOT', 'TOP']);
assert.deepEqual(sides.filter(s => m.sides[s].mirrored), ['BOT']);
const groupOf = { TOP: ['layer_top', 'layer_CLT'], IN1: ['layer_IN1', 'layer_CLIN1'], IN2: ['layer_IN2', 'layer_CLIN2'], BOT: ['layer_bot', 'layer_CLB'] };
for (const s of sides) assert.deepEqual(Object.entries(m.sides[s].groups).filter(([, on]) => on).map(([g]) => g).sort(), [...groupOf[s], 'layer_all'].sort(), s);
assert(!board.svg.includes('draw2'));
const drawnIn = new Map();
let group = '';
for (const [, open, id] of board.svg.matchAll(/<(g|path|circle|rect)\b[^>]*?\bid="([^"]+)"/g)) { if (open === 'g') group = id; else drawnIn.set(id, group); }
for (const p of board.pads) assert.equal(drawnIn.get(p.id), groupOf[p.layer][1], p.id);
const fieldSide = { top: 'TOP', inner1: 'IN1', inner2: 'IN2', bottom: 'BOT' };
for (const [line, trace] of Object.entries(board.traces)) for (const f of m.geometryFields) for (const id of trace[f]) {
  assert(groupOf[fieldSide[f.match(/^(top|inner1|inner2|bottom)/)[1]]].includes(drawnIn.get(id)), line + '.' + f + ': ' + id + ' is in ' + drawnIn.get(id));
}
const total = f => Object.entries(board.traces).reduce((n, [t, g]) => n + (t.startsWith('LINE') ? g[f].length : 0), 0);
assert.deepEqual([total('inner1Copper'), total('inner2Copper')], [1215, 1288]);

// The records of the inner pads are those of their holes.
const inner = board.pads.slice(source.length);
assert.equal(inner.length, 2 * 4774);
for (const p of inner) {
  const own = byId.get(p.id.replace(/^click_IN[12]_/, 'click_'));
  assert.deepEqual([p.traceId, p.name, p.pinInfo, p.signal], [own.traceId, own.name, own.pinInfo, own.signal], p.id);
}

const net = id => board.canonicalTraceId(byId.get(id).traceId), name = id => board.signalName(byId.get(id));
const pin = (part, number, layer) => board.pads.find(p => p.name === part && p.layer === layer && p.pinInfo.split(' ')[0] === String(number)).id;
const at = (...where) => [net(pin(...where)), name(pin(...where))];
const notes = trace => board.traceWarnings(trace).join('');
const onNet = trace => board.pads.filter(p => board.relatedTraceIds(trace).includes(p.traceId));
const outer = trace => onNet(trace).filter(p => !p.layer.startsWith('IN')).length;

// Ground, +5V and AUDIO.
assert.deepEqual([outer('LINE1'), qa.groundLines.length, outer('PLANE:+5V'), qa.supply.labelled.length, qa.supply.unlabelled.length, outer('LINE1126')], [1510, 287, 1062, 53, 13, 22]);
assert(['LINE1', 'LINE149', 'LINE614', 'LINE682', 'LINE772', 'POUR:GROUND'].every(board.isGroundLine), 'a ground line is not ground');
assert(['LINE76', 'LINE109', 'LINE702', 'LINE768', 'LINE1126', 'PLANE:+5V'].every(x => !board.isGroundLine(x)));
for (const [label, trace, off] of [['+5V', 'PLANE:+5V', []], ['AUDIO', 'LINE1126', []], ['GROUND', 'LINE1', ['C163B', 'C165A']]]) {
  const rows = board.pads.filter(p => p.sourceSignal === label && net(p.id) !== trace);
  assert.deepEqual([...new Set(rows.map(p => p.name))].sort(), off, label);
}
const pour = board.traces['POUR:GROUND'];
assert.deepEqual([pour.topCopper.length, pour.bottomCopper.length], [10910, 8590]);

// Pads on another net than their source line: exactly these, and the source is kept.
assert(board.pads.slice(0, source.length).every((p, i) => p.id === source[i]._DOT && p.sourceTraceId === source[i]._LINE && p.sourceSignal === source[i]._SIGNAL));
const changed = source.filter(r => byId.get(r._DOT).traceId !== r._LINE).map(r => r._DOT).sort();
assert.deepEqual(changed, [...qa.movedPads.map(x => x.padId), ...qa.unconnected.flatMap(e => [...e.padIds])].sort());
assert.deepEqual([qa.movedPads.length, qa.unconnected.length, changed.length], [9, 125, 9 + 226]);
assert.deepEqual([at('C163B', 1, 'BOT'), at('C163B', 2, 'BOT')], [['LINE1', 'GROUND'], ['LINE1540', '-5V']]);
assert.deepEqual([at('C165A', 1, 'BOT'), at('C165A', 2, 'BOT')], [['LINE768', 'POWER_GOOD'], ['LINE1', 'GROUND']]);
assert.equal(byId.get(pin('C163B', 2, 'BOT')).signal, '-5V');
for (const e of qa.unconnected) {
  const own = onNet(e.trace).filter(p => !p.layer.startsWith('IN'));
  assert.deepEqual(own.map(p => p.id).sort(), [...e.padIds].sort(), e.trace);
  assert(own.every(p => p.name === 'Via' && p.sourceTraceId === 'LINE1' && p.sourceSignal !== 'GROUND' && board.signalName(p) === 'N/C' && board.isUnconnectedTrace(p.traceId)));
  assert(Object.values(board.traces[e.trace]).every(x => !x.length), e.trace + ' has geometry');
}
assert.match(notes(qa.unconnected.find(e => e.hole).trace), /Not connected \(N\/C\).*clearance around its hole/);
assert.match(notes(qa.unconnected.find(e => !e.hole).trace), /draws no hole for it/);

// No line lights up copper of another net. LINE768 is the only one that the adapter has to trim.
assert.deepEqual(Object.keys(qa.leftOut), ['LINE768']);
for (const [line, trace] of Object.entries(board.traces)) for (const f of m.geometryFields.filter(f => f.endsWith('PadTargets'))) for (const id of trace[f]) {
  if (byId.has(id)) assert.equal(net(id), board.canonicalTraceId(line), line + ' lists ' + id);
}

// Lines joined at a hole, pins that only seem to touch, and notes.
assert.equal(qa.signalJoins.flatMap(x => [...x.lines]).length, 44);
assert.deepEqual([net(pin('U300', 6, 'TOP')), board.canonicalTraceId('LINE271'), board.traces['COPPER:LINE1466'].topCopper.length], ['LINE1466', 'LINE1466', 1]);
assert.deepEqual([at('U600', 18, 'TOP')[1], at('U600', 19, 'TOP')[1], at('U600', 20, 'TOP')[1]], ['A_27', '+5V', 'A_28']);
assert.deepEqual([net(pin('U590', 15, 'TOP')), net(pin('U156', 8, 'TOP')), net(pin('U156', 9, 'TOP'))], ['LINE76', 'LINE109', 'LINE1']);
for (const [trace, text] of [['LINE1', /287 short source lines join GROUND/], ['LINE1', /125 vias that the source records on GROUND/], ['PLANE:+5V', /drawing is a copy of the ground plane/],
  ['LINE1126', /8 parts of this net are joined only inside the board/], ['LINE1540', /Pad 2 of C163B/], ['LINE768', /Pad 1 of C165A.*Joined with LINE351/], ['LINE561', /two separate pieces/]]) assert.match(notes(trace), text, trace);
for (const part of ['CN165', 'CN511', 'MT1', 'MT16']) assert(board.components.some(c => c.id === part), part);
assert(qa.oneSidedPins.some(x => x.component === 'CN752' && x.pins.join() === '63' && x.missing.join() === 'TOP'));
console.log(JSON.stringify({ status: 'PASS', board: ID, pads: board.pads.length, ground: onNet('LINE1').length, supply: onNet('PLANE:+5V').length, unconnected: 226 }));
