'use strict';
// The rules for continuity tests (js/continuity.js, issue #283): what a finished test is saved as, which saved tests still
// count, and what turns green. On a small made-up board where the right answer is known, and on real boards. No browser.
const assert = require('assert');
const appScript = require('../../scripts/app_script.js');
const { loadBoard } = require('../../scripts/copper_paths.js');
const window = ['js/net-fingerprint.js', 'js/copper-paths.js', 'js/backup-format.js', 'js/continuity.js'].reduce((w, file) => appScript(file, w), {});
const { PCBContinuity, PCBBackupFormat: F } = window;

// Net L1: a - b - c in a line on the top, each joined by one track. c is a pin through the board, with a pad on each side,
// and d is joined to it on the bottom by two tracks, which make a loop. e has no copper to it. Net L2: x - y.
const circle = (id, x, y, cls = 'pads_click') => `<circle id="${id}" class="${cls}" cx="${x}" cy="${y}" r="5"></circle>`;
const line = (id, d) => `<path class="draw" id="${id}" stroke-width="2" d="${d}"></path>`;
const PADS = { a: [0, 0], b: [100, 0], cT: [200, 0], cB: [200, 0], d: [300, 0], e: [400, 0], x: [0, 200], y: [100, 200] };
const layerOf = id => id === 'cB' || id === 'd' ? 'BOT' : 'TOP';
function makeBoard(edit = () => {}) {
  const b = {
    manifest: { layerToSide: { TOP: 'TOP', BOT: 'BOT' } },
    svg: '<svg>' + line('ab', 'M0 0L130 0') + line('bc', 'M100 0L200 0') + line('cd', 'M200 0L300 0') + line('cd2', 'M200 0L250 50L300 0') + line('xy', 'M0 200L100 200')
      + '<circle class="hole" cx="200" cy="0" r="2"></circle>' + Object.entries(PADS).map(([id, [x, y]]) => circle(id, x, y)).join('') + '</svg>',
    pads: [...Object.keys(PADS).map(id => ({ id, traceId: 'xy'.includes(id) ? 'L2' : 'L1', name: 'U_' + id[0], pinInfo: '1', layer: layerOf(id) })), { id: 'lone', traceId: 'L3', name: 'U9', pinInfo: '1', layer: 'TOP' }],
    traces: { L1: { topCopper: ['ab', 'bc'], bottomCopper: ['cd', 'cd2'] }, L2: { topCopper: ['xy'] }, L3: {} },
    canonicalTraceId: id => id, relatedTraceIds: id => [id], isGroundLine: () => false,
  };
  edit(b); return b;
}
const C = PCBContinuity.create(makeBoard());
let made = 0;
// The tests that a finished guided test becomes, as they are kept.
const save = (start, good, bad, minute, more = {}) => C.results({ start, good, bad }).map(one => ({ id: 't' + ++made, note: '', testedAt: `2026-12-28T10:${String(minute).padStart(2, '0')}:00.000Z`, withdrawnAt: null, ...one, ...more }));
const states = tests => C.review(tests).map(row => row.state + (row.shown ? '' : ' hidden'));
const tracks = (green, layer) => (green.layers.get(layer)?.tracks || []).map(t => [t.a, t.b, t.width]);

// A board with large nets: ground, g0 to g59, with g0 and g1 as verified points; a supply, s0 to s59, that comes in at s0;
// and a second ground, u0 to u59, that is tested from the points of the first. Ground has a via with both sides and an
// inner layer, one with one side only, and one in the pad g5.
const B = PCBContinuity.create((() => {
  const pads = [], art = [], add = (id, traceId, name, layer, x, y) => { pads.push({ id, traceId, name, pinInfo: id, layer }); art.push(circle(id, x, y)); };
  ['g', 's', 'u'].forEach((letter, row) => { for (let i = 0; i < 60; i++) add(letter + i, { g: 'GND', s: '5V', u: 'AUDIO' }[letter], 'C_' + letter + i, 'TOP', i * 20, row * 100); });
  add('vT', 'GND', 'Via', 'TOP', 0, 50); add('vI', 'GND', 'Via', 'IN1', 0, 50); add('vB', 'GND', 'Via', 'BOT', 0, 50); add('v1', 'GND', 'Via', 'TOP', 40, 50); add('vP', 'GND', 'Via', 'TOP', 100, 0);
  return { manifest: { layerToSide: { TOP: 'TOP', BOT: 'BOT' } }, svg: '<svg>' + art.join('') + '</svg>', pads, traces: { GND: {}, '5V': {}, AUDIO: {} }, canonicalTraceId: id => id, relatedTraceIds: id => [id], isGroundLine: id => id === 'GND',
    probePoints: [{ net: 'GND', pads: ['g0', 'g1'], verified: true }, { net: '5V', pads: ['s0'], from: 'CN8' }, { net: 'AUDIO', pads: ['g0', 'g1'], verified: true, through: ['FB1'] }] };
})());
const stamp = minute => `2026-12-28T12:${String(minute).padStart(2, '0')}:00.000Z`;
// Saved tests from [held, touched, result], one a minute.
const kept = (list, minute = 0) => list.map(([from, pad, result = 'pass'], i) => ({ id: 'k' + minute + '_' + i, note: '', name: null, withdrawnAt: null, testedAt: stamp(minute + i), scope: 'connection', result, padIds: [from, pad], traceId: null, netFingerprint: B.netOf(pad).fingerprint }));
const names = (net, pins) => [...pins].map(pin => B.padsAt(net, pin)[0]).sort();
function stand(pad, saved, unsaved = [], options = {}) {
  const net = B.netOf(pad), pin = id => net.pinOf.get(id), { marks, sure } = B.standing(net, B.review(kept(saved)), unsaved.map(([from, to, result = 'pass']) => ({ pin: pin(to), from: pin(from), result })), options);
  const some = want => names(net, [...marks].filter(([, one]) => want(one)).map(([own]) => own));
  return { sure: names(net, sure), bad: some(one => one.result === 'fail' && one.counts), again: some(one => !one.counts) };
}

const tests = {
  'a pin through the board is one pin with two pads, and a pad with nothing to test has no net'() {
    const net = C.netOf('cB');
    assert.equal(net.id, 'L1'); assert.equal(net.pins.size, 5); assert.equal(net.pinOf.get('cB'), net.pinOf.get('cT'));
    for (const id of ['lone', 'none', '__proto__']) assert.equal(C.netOf(id), null);
  },
  'every pad good is the whole net, whichever side of a pin was touched'() {
    const [one, ...rest] = save('a', ['b', 'cB', 'd', 'e'], [], 0);
    assert.deepEqual(rest, []); assert.deepEqual([one.scope, one.result, one.traceId, one.padIds], ['net', 'pass', 'L1', ['a', 'b', 'cB', 'd', 'e']]);
    assert.equal(save('a', ['b', 'cT', 'cB', 'd'], [], 0)[0].scope, 'connection', 'both sides of one pin are not two pins');
  },
  'the good pads are one pass, and each bad one is a fail of its own back to the first pad'() {
    const got = save('b', ['a', 'cT'], ['d', 'e'], 0);
    assert.deepEqual(got.map(t => [t.scope, t.result, t.padIds]), [['connection', 'pass', ['b', 'a', 'cT']], ['connection', 'fail', ['b', 'd']], ['connection', 'fail', ['b', 'e']]]);
    assert.deepEqual(save('b', [], ['a'], 0).map(t => t.result), ['fail'], 'nothing good is no pass');
    assert.deepEqual([save('b', [], [], 0), save('b', ['x', 'none', 'b'], [], 0), save('lone', ['a'], [], 0)], [[], [], []], 'pads of another net, or no net, are not saved');
    assert.deepEqual(save('a', ['cT'], ['cB'], 0).map(t => t.result), ['fail'], 'one pin that was both good and bad is bad');
  },
  'what is saved fits the backup file'() {
    const own = save('b', ['a'], ['d'], 0), item = { kind: F.REPAIR_PROJECT, schemaVersion: F.PROJECT_VERSION, id: 'p', boardId: 'm', name: 'P', savedTraceIds: [], history: [], tests: own };
    const [row] = F.review([item], [], [{ id: 'm' }]);
    assert.equal(row.state, 'new'); assert.deepEqual(states(row.item.tests), ['pass', 'fail']);
  },
  'the latest test of the same pads decides'() {
    const pass = m => save('a', ['b'], [], m), fail = m => save('b', [], ['a'], m);
    assert.deepEqual(states([...pass(0), ...fail(1)]), ['pass hidden', 'fail']);
    assert.deepEqual(states([...pass(2), ...fail(1)]), ['fail hidden', 'pass'], 'by their time, not their place in the list');
    assert.deepEqual(states([...pass(0), ...pass(1)]), ['pass hidden', 'pass']);
    assert.deepEqual(states([...pass(0), ...save('b', ['cT'], [], 1)]), ['pass', 'pass'], 'other pads change nothing');
  },
  'a later fail stops a whole net, and a pass that had both its pads, but no other'() {
    const whole = save('a', ['b', 'cT', 'd', 'e'], [], 0), fail = save('cB', [], ['d'], 5);
    assert.deepEqual(states([...whole, ...fail]), ['pass hidden', 'fail']);
    assert.deepEqual(states([...save('a', ['cT', 'd'], [], 0), ...save('a', ['b'], [], 1), ...fail]), ['pass hidden', 'pass', 'fail']);
    assert.deepEqual(states([...whole, ...fail, ...save('cT', ['d'], [], 6)]), ['pass hidden', 'fail hidden', 'pass'], 'testing the failed pads again does not bring the whole net back');
    assert.deepEqual(states([...whole, ...save('x', [], ['y'], 5)]), ['pass', 'fail'], 'another net does not matter');
    assert.deepEqual(states([...fail, ...save('a', ['b', 'cT', 'd', 'e'], [], 6)]), ['fail hidden', 'pass'], 'a later whole net has the failed pads in it');
  },
  'a withdrawn test, and one to do again, are not shown and change no other test'() {
    const pass = save('a', ['b'], [], 0), fail = more => save('a', [], ['b'], 1, more);
    assert.deepEqual(states([...pass, ...fail({ withdrawnAt: '2026-12-28T11:00:00.000Z' })]), ['pass', 'withdrawn hidden']);
    assert.deepEqual(states([...pass, ...fail({ netFingerprint: '1-0000000000000000' })]), ['pass', 'retest hidden']);
  },
  'a change to the net asks for a retest of its tests only'() {
    const all = [...save('a', ['b'], [], 0), ...save('x', ['y'], [], 1)];
    const later = PCBContinuity.create(makeBoard(b => { b.svg = b.svg.replace('M100 0L200 0', 'M100 0L200 1'); }));
    assert.deepEqual(later.review(all).map(row => row.state), ['retest', 'pass']); assert.deepEqual(later.count(later.review(all)), { verified: 1, failed: 0, retest: 1 });
  },
  'a test to do again is done once all its pads have a later result'() {
    const old = { netFingerprint: '1-0000000000000000' }, [first] = save('a', ['b', 'cT'], [], 0, old), due = list => C.review(list)[0].due;
    assert.equal(due([first]), true); assert.equal(due([first, ...save('a', ['b'], [], 1)]), true, 'one pad is left');
    assert.equal(due([first, ...save('a', ['b'], ['cT'], 1)]), false, 'a fail is a result too');
    assert.equal(due([first, ...save('a', ['b', 'cT'], [], 1, old)]), true, 'not by a test that has to be done again itself');
    assert.equal(due([first, ...save('a', ['b', 'cT'], [], 1, { withdrawnAt: '2026-12-28T11:00:00.000Z' })]), true, 'nor by a withdrawn one');
    const after = C.review([first, ...save('a', ['b', 'cT'], [], 1)]); assert.equal(C.count(after).retest, 0); assert.equal(C.status(after, 'L1').retest, false);
    assert.equal(due([{ ...first, padIds: ['a', 'gone'] }, ...save('a', ['b', 'cT', 'd', 'e'], [], 1)]), true, 'one whose pads have gone can only be withdrawn');
  },
  'a test from a file whose pads do not fit is never shown as verified'() {
    const [good] = save('a', ['b'], [], 0);
    for (const wrong of [{ padIds: ['a', 'x'] }, { padIds: ['a', 'gone'] }, { padIds: ['cT', 'cB'] }, { scope: 'net' }]) assert.deepEqual(states([{ ...good, ...wrong }]), ['retest hidden'], JSON.stringify(wrong));
  },
  'how a net stands'() {
    const whole = save('a', ['b', 'cT', 'd', 'e'], [], 0), fail = save('a', [], ['d'], 1), at = (list, net = 'L1') => C.status(C.review(list), net);
    assert.deepEqual(at([]), { tested: false, whole: false, part: false, failed: false, retest: false });
    assert.deepEqual(at(whole), { tested: true, whole: true, part: true, failed: false, retest: false });
    assert.deepEqual(at([...whole, ...fail]), { tested: true, whole: false, part: false, failed: true, retest: false });
    assert.equal(at(whole, 'L2').tested, false); assert.equal(at(save('a', ['b'], [], 0, { withdrawnAt: '2026-12-28T11:00:00.000Z' })).tested, false);
  },
  'one word for a net: a fail before a retest, and that before a pass'() {
    const pass = save('a', ['b'], [], 0), fail = save('a', [], ['d'], 1), old = save('a', ['cT'], [], 2, { netFingerprint: '1-0000000000000000' }), at = (list, net = 'L1') => C.resultOf(C.review(list), net);
    assert.deepEqual([at([]), at(pass, 'L2'), at(pass), at([...pass, ...old]), at([...pass, ...fail, ...old])], [null, null, 'pass', 'retest', 'fail']);
    assert.equal(at(save('a', ['b'], [], 0, { withdrawnAt: '2026-12-28T11:00:00.000Z' })), null);
  },
  'a certain route is green, and only the part of a track that is on it'() {
    const green = C.verified(save('a', ['b'], [], 0)[0]);
    assert.equal(Math.max(...tracks(green, 'TOP').flatMap(t => [t[0][0], t[1][0]])), 100, 'the track carries on to 130, past the pad');
    assert.deepEqual([green.unsure, green.gap, green.pads], [[], false, ['a', 'b']]); assert.equal(green.layers.has('BOT'), false);
    assert.deepEqual(C.verified(save('a', ['cB'], [], 0)[0]).pads, ['a', 'cT', 'cB'], 'both sides of a pin are marked');
  },
  'with a loop or a gap only the pads are green, and it says which'() {
    const loop = C.verified(save('cT', ['d'], [], 0)[0]); assert.deepEqual([loop.layers.size, loop.unsure], [0, [{ from: 'cT', to: 'd', why: 'loop' }]]);
    const gap = C.verified(save('a', ['b', 'e'], [], 0)[0]); assert.deepEqual(gap.unsure, [{ from: 'a', to: 'e', why: 'not drawn' }]); assert.ok(tracks(gap, 'TOP').length, 'the certain part is still green');
    assert.deepEqual(gap.pads, ['a', 'b', 'e']);
  },
  'a whole net is all its copper, loops as well, and says if there is a gap'() {
    const green = C.verified(save('a', ['b', 'cT', 'd', 'e'], [], 0)[0]);
    assert.deepEqual([green.gap, green.unsure, green.pads.length], [true, [], 6]); assert.ok(tracks(green, 'BOT').length >= 3); assert.ok(tracks(green, 'TOP').some(t => Math.max(t[0][0], t[1][0]) === 130));
    assert.equal(C.verified(save('x', ['y'], [], 0)[0]).gap, false);
  },
  'a fail turns nothing green'() { assert.equal(C.verified(save('a', [], ['b'], 0)[0]), null); },
  'a large net has its vias and its starting points, and a small one has neither'() {
    const net = B.netOf('g3');
    assert.deepEqual([net.large, net.pins.size, net.vias.size], [true, 60, 2]);
    assert.equal(net.pinOf.get('vT'), net.pinOf.get('vB'), 'both sides of a via are one'); assert.equal(net.pinOf.has('vI'), false, 'a probe cannot reach an inner layer');
    assert.equal(net.pinOf.get('vP'), net.pinOf.get('g5'), 'a via in a pad is that pad');
    assert.deepEqual([names(net, net.points.pins), net.points.verified], [['g0', 'g1'], true]);
    assert.deepEqual([C.netOf('a').large, C.netOf('a').vias.size, C.netOf('a').points], [false, 0, null]);
  },
  'verified points need no test, and what passes from them can be relied on in turn'() {
    assert.deepEqual(stand('g3', []), { sure: ['g0', 'g1'], bad: [], again: [] });
    assert.deepEqual(stand('g3', [['g0', 'g3'], ['g3', 'vT']]), { sure: ['g0', 'g1', 'g3', 'vT'], bad: [], again: [] });
    assert.deepEqual(stand('g3', [['g7', 'g8'], ['g8', 'g7']]), { sure: ['g0', 'g1'], bad: [], again: ['g7', 'g8'] }, 'two that only lead to each other lead nowhere');
  },
  'when a pad fails, all that was tested only from it stops counting until it passes again'() {
    const some = [['g0', 'g3'], ['g3', 'g4'], ['g4', 'g6'], ['g3', 'g7'], ['g1', 'g7']], fail = [...some, ['g1', 'g3', 'fail']];
    assert.deepEqual(stand('g3', fail), { sure: ['g0', 'g1', 'g7'], bad: ['g3'], again: ['g4', 'g6'] }, 'g7 passed from another pad as well');
    assert.deepEqual(stand('g3', [...fail, ['g1', 'g3']]).again, []);
  },
  'a verified point that fails is not relied on, nor is what was tested only from it'() {
    const tests = [['g0', 'g3'], ['g1', 'g0', 'fail']];
    assert.deepEqual(stand('g3', tests), { sure: ['g1'], bad: ['g0'], again: ['g3'] });
    assert.deepEqual(stand('g3', [...tests, ['g1', 'g0']]), { sure: ['g0', 'g1', 'g3'], bad: [], again: [] });
    assert.deepEqual(stand('g3', [['g0', 'g3']], [], { doubt: B.netOf('g0').pinOf.get('g0') }).sure, ['g1'], 'nor is one that is to be tested again');
  },
  'a supply counts from its input only'() {
    assert.deepEqual(stand('s3', [['s5', 's6']]), { sure: ['s0'], bad: [], again: ['s6'] });
    assert.deepEqual(stand('s3', [['s5', 's6'], ['s0', 's5']]), { sure: ['s0', 's5', 's6'], bad: [], again: [] });
    assert.deepEqual(stand('s3', [['s0', 's5'], ['s9', 's6']], [], { input: B.netOf('s9').pinOf.get('s9') }).sure, ['s6', 's9'], 'the user can say that it is another pad');
  },
  'results that are not saved count in the same way, but a fail only from a pad to rely on'() {
    assert.deepEqual(stand('g3', [['g0', 'g3']], [['g3', 'g4'], ['g4', 'g6', 'fail']]), { sure: ['g0', 'g1', 'g3', 'g4'], bad: ['g6'], again: [] });
    assert.deepEqual(stand('g3', [], [['g9', 'g4'], ['g9', 'g6', 'fail']]), { sure: ['g0', 'g1'], bad: [], again: ['g4', 'g6'] });
  },
  'a second ground is tested from the points of the first'() {
    const net = B.netOf('u2'), [one, ...rest] = B.results({ net, start: 'g0', good: ['u2', 'u3'] });
    assert.deepEqual([rest.length, one.traceId, one.padIds], [0, 'AUDIO', ['g0', 'u2', 'u3']]);
    assert.deepEqual(stand('u2', [['g0', 'u2'], ['u2', 'u3']]), { sure: ['g0', 'g1', 'u2', 'u3'], bad: [], again: [] });
    assert.deepEqual(stand('u2', [['g0', 'u2'], ['g1', 'g0', 'fail']]), { sure: ['g1'], bad: [], again: ['u2'] }, 'a point that failed on the main ground is not relied on here');
    assert.deepEqual(B.review(kept([['g3', 'u2'], ['u2', 'g0']])).map(row => row.state), ['retest', 'retest'], 'only from a point that the board gives, and never to one');
    assert.deepEqual(B.verified(kept([['g0', 'u2']])[0]).pads, ['u2']);
  },
  'on a large net a test is shown while one of its pads counts by it, and only its pads are green'() {
    const shown = list => B.review(kept(list)).map(row => row.shown), all = [...Array(59)].map((_, i) => 'g' + (i + 1));
    assert.deepEqual(shown([['g0', 'g3'], ['g0', 'g4'], ['g1', 'g3']]), [false, true, true]);
    assert.deepEqual(shown([['g0', 'g3'], ['g3', 'g4'], ['g0', 'g3', 'fail']]), [false, false, true]);
    const [whole] = B.results({ start: 'g0', good: all }), tests = kept([]).concat({ id: 'w', note: '', withdrawnAt: null, testedAt: stamp(0), ...whole });
    assert.equal(whole.scope, 'net', 'the vias are not needed'); assert.equal(B.status(B.review(tests), 'GND').whole, true);
    assert.equal(B.status(B.review([...tests, ...kept([['g0', 'g9', 'fail']], 5)]), 'GND').whole, false);
    const green = B.verified(whole); assert.deepEqual([green.layers.size, green.pads.length], [0, 60]);
  },
  'on real boards, every pin good is the whole net, and one of them bad is not'() {
    for (const id of ['a600-rev2a', 'cd32-rev3']) {
      const board = loadBoard(id), real = PCBContinuity.create(board), done = new Set();
      for (const pad of board.pads) {
        const net = real.netOf(pad.id); if (!net || done.has(net.id)) continue; done.add(net.id);
        // A large net is tested from one of the board's points, which on the CD32's audio ground are on the main ground.
        const root = net.large ? net.points.pins[0] : [...net.pins.keys()][0], start = real.padsAt(net, root)[0];
        const others = [...net.pins].filter(([pin]) => pin !== root).map(([, ids]) => ids[0]), stamp = list => list.map((one, i) => ({ id: 't' + i, note: '', testedAt: '2026-12-28T10:00:00.000Z', withdrawnAt: null, ...one }));
        const [whole] = stamp(real.results({ net, start, good: others })), broken = stamp(real.results({ net, start, good: others.slice(1), bad: others.slice(0, 1) }));
        assert.equal(whole.scope, 'net', id + ' ' + net.id); assert.deepEqual(real.review([whole]).map(r => [r.state, r.shown]), [['pass', true]], id + ' ' + net.id);
        assert.ok(broken.every(t => t.scope === 'connection')); assert.ok(real.review(broken).every(r => r.shown), id + ' ' + net.id + ': tests saved together do not cancel each other');
        if (net.pins.size <= 12) { const part = real.verified({ ...whole, scope: 'connection' }); assert.ok(part.unsure.every(u => net.pinOf.has(u.from) && net.pinOf.has(u.to)) && part.pads.length >= net.pins.size); }
      }
      assert.ok(done.size > 400, id + ': ' + done.size);
    }
  },
};
for (const [name, run] of Object.entries(tests)) { run(); console.log('PASS ' + name); }
