'use strict';
// Where the probes go on ground and 5 V in a guided test, on every board (issue #283). The points are written out again
// here, as the owner gave them, not read from scripts/probe_points.py. No browser.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadBoard, netsOf } = require('../../scripts/copper_paths.js');

const PLANE = 50;      // a net with more pins than this is tested one part at a time
const range = (prefix, ...numbers) => numbers.map(n => prefix + n);
const upTo = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const EXPECTED = {
  'a500-rev8a': { ground: range('MT', 1, 2, 4, 5, 6, 7), supply: 'LF1 7' },
  'a600-rev2a': { ground: ['MT5', 'MT6', 'MT7', '#4137'], supply: 'LF1 7' },
  'a1200-rev1d1': { ground: ['MT5', 'MT7', '#5753'], supply: 'LF1 7' },
  'a1200-rev2b': { ground: ['MT5', 'MT7'], supply: 'LF1 7' },
  'a2000-eatx-r31': { ground: range('H', ...upTo(1, 7), ...upTo(9, 12)), supply: 'CN1 4' },
  'a2000-rev6a': { ground: ['#0994', '#0169', '#0120'], supply: 'CN400 2' },
  'a4000d-rev2': { ground: range('MT', ...upTo(1, 9)), supply: 'CN160 6' },
  'a4000t-rev4': { ground: range('MT', ...upTo(1, 16)), supply: 'CN160 2' },
  'cd32-rev3': { ground: ['MT2', 'MT3', '#5183'], supply: 'SW1 4', audio: true },
  'cd32-rev4-1': { ground: ['MT1', 'MT2', 'MT3'], supply: 'SW1 4', audio: true },
  'reamiga-4000cr': { ground: ['Mounting hole'], supply: 'CN160 6' },
};
const BEADS = ['FB301', 'FB301A', 'FB301B'];
const label = p => p.name === 'Via' ? p.value : p.name;
const pinNumber = p => /\d+/.exec(p.pinInfo)[0];
const sorted = list => [...new Set(list)].sort();

assert.deepEqual(sorted(Object.keys(EXPECTED)), sorted(fs.readdirSync(path.join(__dirname, '../../data'))), 'every board has probe points');
for (const [id, want] of Object.entries(EXPECTED)) {
  const board = loadBoard(id), rows = new Map(board.pads.map(p => [p.id, p])), [ground, supply, audio, ...more] = board.probePoints;
  const nets = [...netsOf(board)], net = wanted => nets.find(n => n.id === wanted);
  assert.equal(more.length, 0);
  for (const point of board.probePoints) {
    assert(point.pads.length, `${id}: no pads for ${point.net}`);
    for (const pad of point.pads) assert(['TOP', 'BOT'].includes(rows.get(pad).layer), `${id}: ${pad} cannot be reached with a probe`);
    assert(net(point.net), `${id}: ${point.net} is not a net that can be tested`);
  }
  // Ground: exactly the owner's points, all on the main ground.
  assert.deepEqual(sorted(ground.pads.map(p => label(rows.get(p)))), sorted(want.ground), id);
  assert.equal(ground.verified, true); assert.equal(board.isGroundLine(ground.net), true, id);
  for (const pad of ground.pads) assert.equal(board.canonicalTraceId(rows.get(pad).traceId), ground.net, `${id}: ${pad} is not on ground`);
  // 5 V: one pin, never verified from the start, on the net that the board calls 5 V.
  assert.deepEqual(sorted(supply.pads.map(p => rows.get(p).name + ' ' + pinNumber(rows.get(p)))), [want.supply], id);
  assert(!supply.verified, id); assert.equal(board.isGroundLine(supply.net), false, id);
  assert.match(board.signalName(rows.get(supply.pads[0])), /^(VCC|\+5V)$/, id);
  for (const pad of supply.pads) assert.equal(board.canonicalTraceId(rows.get(pad).traceId), supply.net, id);
  assert.equal(supply.from, /^(LF1|SW1)/.test(want.supply) ? 'CN8' : null, id);
  if (supply.from) assert(board.pads.some(p => p.name === supply.from), id);
  // CD32 audio ground: the same points, and beads that do have one end on each ground.
  assert.equal(!!audio, !!want.audio, id);
  if (audio) {
    assert.deepEqual([...audio.pads], [...ground.pads]); assert.equal(audio.verified, true); assert.deepEqual([...audio.through], BEADS);
    for (const bead of BEADS) assert.deepEqual(sorted(board.pads.filter(p => p.name === bead).map(p => board.canonicalTraceId(p.traceId))), sorted([ground.net, audio.net]), `${id}: ${bead}`);
  }
  // Every net that is tested one part at a time has somewhere to start.
  const large = nets.filter(n => new Set(n.terminals.map(t => t.key)).size > PLANE).map(n => n.id);
  assert.deepEqual(sorted(large), sorted(board.probePoints.map(p => p.net)), id);
  // What is easy to hold: the owner's points are. A via or a bead is once it has passed. Packs, chips and connectors are not.
  for (const pad of ground.pads) assert(board.easyToHold(rows.get(pad)), `${id}: ${pad}`);
  const held = sorted(board.pads.filter(p => board.easyToHold(p)).map(p => p.name));
  assert(held.includes('Via') || !board.pads.some(p => p.name === 'Via'), id);
  assert.deepEqual(held.filter(name => /^(RP|RN|CN|U|Q|D|SW)\d|^LF\d+$/.test(name)), [], id);
  assert.deepEqual(board.pads.filter(p => p.name !== 'Via' && board.easyToHold(p) && /filter|pack|varicap|variable/i.test(p.value)), [], id);
  const beads = board.pads.filter(p => /^FB\d/.test(p.name) || /bead/i.test(p.value));
  assert(beads.length && beads.every(p => board.easyToHold(p) === 'tested'), id + ': beads');
  assert(board.pads.every(p => p.name !== 'Via' || board.easyToHold(p) === 'tested'), id + ': vias');
  assert(held.filter(name => /^C\d/.test(name)).length > 20 && held.filter(name => /^R\d/.test(name)).length > 20, id);
  console.log(`PASS ${id}: ${want.ground.length > 3 ? want.ground.length + ' ground points' : want.ground.join(', ')}; 5 V at ${want.supply.replace(' ', ' pin ')}${audio ? '; audio ground' : ''}`);
}
