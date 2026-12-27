'use strict';
// The path rule of issue #281 on small made-up layouts, where the right answer is known. No browser.
const assert = require('assert');
const { analyseNet, judge, certainRoute, wholeNet, readPath } = require('../../scripts/copper_paths.js');

const pad = (id, x, y, layer = 'TOP') => ({ id, layer, kind: 'circle', x, y, r: 5 });
const track = (id, points, layer = 'TOP', width = 2) => ({ id, layer, width, lines: [points] });
const area = (id, x0, y0, x1, y1) => ({ id, layer: 'TOP', kind: 'polygon', area: true, rings: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
function net(tracks, blobs, through = [], pins = blobs.filter(b => !b.area && !b.via)) {
  return analyseNet({ tracks, blobs, through, terminals: pins.map(blob => ({ key: blob.id, blob })) });
}
const tests = {
  'a track between two pads is certain, and uses the whole track'() {
    const n = net([track('t', [[0, 0], [50, 0], [100, 40]])], [pad('A', 0, 0), pad('B', 100, 40)]);
    assert.equal(judge(n, 'A', 'B'), 'certain');
    assert.equal(certainRoute(n, 'A', 'B').partial, false);
  },
  'pads with no copper between them are not drawn'() {
    const n = net([track('t', [[0, 0], [50, 0]])], [pad('A', 0, 0), pad('B', 100, 0)]);
    assert.equal(judge(n, 'A', 'B'), 'not drawn');
  },
  'a track that stops just short of a pad does not reach it'() {
    const n = net([track('t', [[0, 0], [93, 0]])], [pad('A', 0, 0), pad('B', 100, 0)]);
    assert.equal(judge(n, 'A', 'B'), 'not drawn');
    assert.equal(judge(net([track('t', [[0, 0], [95, 0]])], [pad('A', 0, 0), pad('B', 100, 0)]), 'A', 'B'), 'certain');
  },
  'two routes are a loop'() {
    const n = net([track('t', [[0, 0], [100, 0]]), track('u', [[0, 0], [0, 50], [100, 50], [100, 0]])], [pad('A', 0, 0), pad('B', 100, 0)]);
    assert.equal(judge(n, 'A', 'B'), 'loop');
    assert.equal(certainRoute(n, 'A', 'B'), null);
  },
  'a loop elsewhere on the net does not spoil a certain route'() {
    const n = net([track('t', [[0, 0], [100, 0]]), track('u', [[200, 0], [200, 50], [250, 50], [250, 0], [200, 0]]), track('v', [[100, 0], [200, 0]])],
      [pad('A', 0, 0), pad('B', 100, 0), pad('C', 250, 50)]);
    assert.equal(judge(n, 'A', 'B'), 'certain');
    assert.equal(judge(n, 'A', 'C'), 'loop');
  },
  'a branch is certain, and leaves out the other arm'() {
    const n = net([track('t', [[0, 0], [100, 0]]), track('u', [[50, 0], [50, 60]])], [pad('A', 0, 0), pad('B', 100, 0), pad('C', 50, 60)]);
    assert.equal(judge(n, 'A', 'C'), 'certain');
    const route = certainRoute(n, 'A', 'C');
    assert.deepEqual([...new Set(route.links.map(l => l.s.track.id))].sort(), ['t', 'u']);
    assert.equal(route.partial, true);           // only half of t
    assert.equal(certainRoute(n, 'A', 'B').partial, false);
  },
  'one track through three pads is used in part'() {
    const n = net([track('t', [[0, 0], [200, 0]])], [pad('A', 0, 0), pad('B', 100, 0), pad('C', 200, 0)]);
    assert.equal(certainRoute(n, 'A', 'B').partial, true);
    assert.equal(certainRoute(n, 'A', 'C').partial, false);
  },
  'three tracks meeting at a point are not a loop'() {
    const n = net([track('t', [[0, 0], [50, 0]]), track('u', [[50, 0], [100, 0]]), track('v', [[50, 0], [50, 50]])], [pad('A', 0, 0), pad('B', 100, 0), pad('C', 50, 50)]);
    for (const [a, b] of ['AB', 'AC', 'BC']) assert.equal(judge(n, a, b), 'certain');
  },
  'the same track drawn twice is not a loop'() {
    const n = net([track('t', [[0, 0], [100, 0]]), track('u', [[0, 0], [100, 0]]), track('v', [[20, 0], [60, 0]])], [pad('A', 0, 0), pad('B', 100, 0)]);
    assert.equal(judge(n, 'A', 'B'), 'certain');
  },
  'a corner piece between wide tracks stays part of the route'() {
    const n = net([track('t', [[0, 0], [50, 0], [54.4, -4], [80, -30]], 'TOP', 4), track('u', [[50, 0], [54.4, -4]], 'TOP', 4), track('v', [[54.4, -4], [60, -9.6]], 'TOP', 4)], [pad('A', 0, 0), pad('B', 80, -30)]);
    const route = certainRoute(n, 'A', 'B');
    const covered = x => [...route.links, ...route.inside].some(({ s, t0, t1 }) => { const p = [t0, t1].map(t => s.a[0] + (s.b[0] - s.a[0]) * t); return Math.min(...p) <= x && x <= Math.max(...p); });
    for (let x = 6; x <= 74; x += 0.5) assert(covered(x), 'gap at ' + x);
  },
  'a plated hole joins layers, and tracks crossing on different layers do not touch'() {
    const top = { ...pad('V1', 100, 0), via: true }, bottom = { ...pad('V2', 100, 0, 'BOT'), via: true };
    const make = through => net([track('t', [[0, 0], [100, 0]]), track('u', [[100, 0], [100, 50], [50, 50], [50, -50]], 'BOT')],
      [pad('A', 0, 0), pad('B', 50, -50, 'BOT'), top, bottom], through ? [[top, bottom]] : []);
    assert.equal(judge(make(true), 'A', 'B'), 'certain');
    assert.equal(judge(make(false), 'A', 'B'), 'not drawn');
  },
  'crossing tracks on one layer touch'() {
    const n = net([track('t', [[0, 0], [100, 0]]), track('u', [[50, -50], [50, 50]])], [pad('A', 0, 0), pad('B', 50, 50)]);
    assert.equal(judge(n, 'A', 'B'), 'certain');
  },
  'a filled area joins pads, but its route is never certain'() {
    const n = net([track('t', [[0, 0], [100, 0]])], [pad('A', 0, 0), pad('B', 160, 20), area('Z', 90, -20, 200, 60)]);
    assert.equal(judge(n, 'A', 'B'), 'area');
  },
  'a large filled area gives the same answer as a small one'() {
    const ring = []; for (let i = 0; i <= 200; i++) ring.push([145 + 55 * Math.cos(i * Math.PI / 100), 20 + 40 * Math.sin(i * Math.PI / 100)]);
    const n = net([track('t', [[0, 0], [100, 10]])], [pad('A', 0, 0), pad('B', 160, 20), pad('C', 0, 200), { ...area('Z', 0, 0, 1, 1), rings: [ring] }]);
    assert.equal(judge(n, 'A', 'B'), 'area');
    assert.equal(judge(n, 'A', 'C'), 'not drawn');
  },
  'a whole net leaves out copper that reaches none of its pads'() {
    // One shape drawn for two nets, as the source of a bus does: only the first line belongs to these pads.
    const bus = { ...track('t', []), lines: [[[0, 0], [100, 0]], [[0, 20], [100, 20]]] };
    const whole = wholeNet(net([bus], [pad('A', 0, 0), pad('B', 100, 0)]));
    assert.deepEqual(whole.links.map(l => l.s.a[1]), [0]);
    assert.equal(whole.pieces, 1);
  },
  'a whole net keeps its loops and both sides of a gap, and counts the pieces'() {
    const loop = wholeNet(net([track('t', [[0, 0], [100, 0]]), track('u', [[0, 0], [0, 50], [100, 50], [100, 0]])], [pad('A', 0, 0), pad('B', 100, 0)]));
    assert.deepEqual([...new Set(loop.links.map(l => l.s.track.id))].sort(), ['t', 'u']);
    const gap = wholeNet(net([track('t', [[0, 0], [40, 0]]), track('u', [[60, 0], [100, 0]])], [pad('A', 0, 0), pad('B', 100, 0)]));
    assert.equal(gap.links.length, 2);
    assert.equal(gap.pieces, 2);
  },
  'a malformed path is read up to its fault, and reported'() {
    let faults = 0;
    assert.deepEqual(readPath('m10 10 5 0 7v3', () => faults++), [[[10, 10], [15, 10]]]);
    assert.equal(faults, 1);
    assert.throws(() => readPath('m10 10 5 0 7v3'));
  },
  'relative paths and arcs are read'() {
    assert.deepEqual(readPath('m10 10h5v-5l1 1z')[0], [[10, 10], [15, 10], [15, 5], [16, 6], [10, 10]]);
    const arc = readPath('M0 0a10 10 0 0 1 20 0')[0];
    assert.deepEqual(arc.at(-1), [20, 0]);
    assert(arc.some(([x, y]) => Math.abs(x - 10) < 1e-6 && Math.abs(y + 10) < 1e-6));
    assert.throws(() => readPath('M0 0C1 1 2 2 3 3'));
  },
};
for (const [name, run] of Object.entries(tests)) { run(); console.log('PASS ' + name); }
