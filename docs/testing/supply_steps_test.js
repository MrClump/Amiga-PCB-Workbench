'use strict';
// The steps of a guided continuity test on ground and the main supplies (js/supply-steps.js, issue #283): where the probe
// is held, what is tested next, and above all what is never taken for good. On a made-up board where the right answer is
// known. No browser. What the real boards have is in probe_points_test.js.
const assert = require('assert');
const appScript = require('../../scripts/app_script.js');
const window = ['js/net-fingerprint.js', 'js/copper-paths.js', 'js/backup-format.js', 'js/continuity.js', 'js/test-steps.js', 'js/supply-steps.js'].reduce((w, file) => appScript(file, w), {});

// Ground: the verified points MT1, on the left, and MT2, on the right. By MT1 are the chip U1, the capacitor C1, the bead
// FB1 and a via; by MT2 are U2, on the bottom, and R2. Two mounting holes share a name. Supply: it comes in at LF1, by U1
// and C5. Audio: a second ground, tested from the points of the first. Each net has 50 more pads, far away.
const PADS = [
  ['mt1', 'GND', 'MT1', '1', 0, 0], ['mt2', 'GND', 'MT2', '1', 1000, 0], ['h1', 'GND', 'Mounting hole', '', 300, 900], ['h2', 'GND', 'Mounting hole', '', 700, 900],
  ['u1a', 'GND', 'U1', '1', 100, 0], ['u1b', 'GND', 'U1', '2', 110, 0], ['u1c', 'GND', 'U1', '3', 120, 0], ['c1', 'GND', 'C1', '2', 130, 0], ['fb1', 'GND', 'FB1', '1', 105, 10], ['via', 'GND', 'Via', '', 110, 20, '#12'], ['via2', 'GND', 'Via', '', 900, 20, ''],
  ['u2a', 'GND', 'U2', '1', 880, 0, '', 'BOT'], ['u2b', 'GND', 'U2', '2', 890, 0, '', 'BOT'], ['r2', 'GND', 'R2', '1', 870, 0],
  ['lf', '5V', 'LF1', '7', 0, 200], ['s1', '5V', 'U1', '9', 100, 200], ['s2', '5V', 'U1', '10', 110, 200], ['c5', '5V', 'C5', '1', 120, 200, '', 'TOP', 8], ['c6', '5V', 'C6', '1', 300, 200],
  ['a1', 'AUDIO', 'U9', '1', 500, 0], ['a2', 'AUDIO', 'U9', '2', 510, 0], ['a3', 'AUDIO', 'C9', '1', 520, 0],
];
for (const net of ['GND', '5V', 'AUDIO']) for (let i = 0; i < 50; i++) PADS.push([net + i, net, 'P_' + net, String(i + 1), i * 20, 5000]);
const BOX = new Map(PADS.map(([id, , , , x, y, , , size = 5]) => [id, { x, y, width: size, height: size }]));
const board = {
  manifest: { layerToSide: { TOP: 'TOP', BOT: 'BOT' } }, svg: '<svg>' + PADS.map(([id, , , , x, y]) => `<circle id="${id}" class="pads_click" cx="${x}" cy="${y}" r="3"></circle>`).join('') + '</svg>',
  pads: PADS.map(([id, traceId, name, pinInfo, , , value = '', layer = 'TOP']) => ({ id, traceId, name, pinInfo, value, layer })), traces: { GND: {}, '5V': {}, AUDIO: {} }, canonicalTraceId: id => id, relatedTraceIds: id => [id], isGroundLine: id => id === 'GND',
  probePoints: [{ net: 'GND', pads: ['mt1', 'mt2'], verified: true }, { net: '5V', pads: ['lf'], from: 'CN8' }, { net: 'AUDIO', pads: ['mt1', 'mt2'], verified: true, through: ['FB1'] }],
  easyToHold: ({ name }) => /^(Via|FB)/.test(name) ? 'tested' : /^(MT|C|R|Mount)/.test(name),
};
const rules = window.PCBContinuity.create(board), layers = new Map(board.pads.map(p => [p.id, p.layer]));
const S = window.PCBSupplySteps.create({ board, rules, look: { side: () => 'TOP', sideOf: id => layers.get(id), box: id => BOX.get(id) } });
const GND = rules.netOf('mt1'), V5 = rules.netOf('lf'), AUDIO = rules.netOf('a1');

let minute = 0;
const pin = (net, id) => rules.startOf(net, id), id = (net, own) => own === null || own === undefined ? null : rules.padsAt(net, own)[0];
// A saved test, one a minute.
const saved = (...list) => rules.review(list.map(([from, pad, result = 'pass']) => ({ id: 't' + ++minute, note: '', name: null, withdrawnAt: null, testedAt: new Date(Date.UTC(2026, 11, 28, 12, minute)).toISOString(), scope: 'connection', result, padIds: [from, pad], traceId: null, netFingerprint: rules.netOf(pad).fingerprint })));
const open = (net, start, rows = [], more = {}) => S.read(net, { start, saved: rows, ...more });
// Gives results to whatever is asked for: 'p' and 'x', or the ID of a pad to go to first.
const play = (test, ...steps) => steps.reduce((now, step) => step === 'p' || step === 'x' ? S.give(now, S.nextPin(now), step === 'p' ? 'pass' : 'fail') : S.choose(now, pin(now.net, step)), test);
const at = test => [id(test.net, test.held), id(test.net, S.nextPin(test)), test.proved];
const marks = test => Object.fromEntries([...test.marks].map(([own, mark]) => [id(test.net, own), mark]).sort());
const past = test => Object.fromEntries([...test.past].map(([own, mark]) => [id(test.net, own), mark]).sort());
const groups = test => S.groups(test).map(({ start, good, bad }) => `${id(test.net, start)}:${good.map(own => id(test.net, own)).join(',')}${bad.length ? '!' + bad.map(own => id(test.net, own)) : ''}`).sort();
const points = test => test.verified.map(own => id(test.net, own)).sort();
const holds = test => test.verified.filter(own => S.canHold(test, own)).map(own => id(test.net, own)).sort();

const tests = {
  'a component, a via, and each mounting hole with the same name are a part each'() {
    const name = pad => S.partName(GND, S.partOf(GND, pin(GND, pad)));
    assert.deepEqual(['u1a', 'u1c', 'h1', 'h2', 'via', 'via2'].map(name), ['U1', 'U1', 'Mounting hole', 'Mounting hole (2)', 'Via #12 by FB1', 'Via by U2']);
    assert.deepEqual([S.ownName(GND, pin(GND, 'u1a')), S.ownName(GND, pin(GND, 'h2')), S.ownName(AUDIO, pin(AUDIO, 'mt1'))], [null, 'Mounting hole (2)', null]);
  },
  'on ground the closest verified point is held at once, with nothing to prove'() {
    assert.deepEqual(at(open(GND, 'u1b')), ['mt1', 'u1a', true]); assert.deepEqual(at(open(GND, 'c1')), ['mt1', 'c1', true]); assert.deepEqual(at(open(GND, 'r2')), ['mt2', 'r2', true]);
    assert.deepEqual(at(open(GND, 'mt1')), ['mt2', 'mt1', true], 'a verified point can be tested too, from another one');
    assert.deepEqual(at(open(GND, null)), ['mt1', null, true], 'with no part chosen there is nothing to touch');
  },
  'on a supply the held pad is proved first, against the point where it comes in'() {
    const test = open(V5, 's1'); assert.deepEqual(at(test), ['c5', 'lf', false], 'the largest of those close by');
    const proved = play(test, 'p'); assert.deepEqual([at(proved), id(V5, proved.given.keys().next().value), id(V5, [...proved.given.values()][0].from)], [['c5', 's2', true], 'c5', 'lf'], 'the result is that of the held pad');
    assert.deepEqual(groups(play(proved, 'p', 'x')), ['c5:!s1', 'c5:s2', 'lf:c5']);
  },
  'a held pad that fails proves nothing, and another one is offered'() {
    const test = play(open(V5, 's1'), 'x'); assert.deepEqual([at(test), test.failed, groups(test)], [['c5', null, false], true, ['lf:!c5']]);
    assert.deepEqual(S.suggest(test).map(own => id(V5, own)), ['c5', 'c6'], 'the failed one stays in the list of pads to hold'); assert.deepEqual(at(S.hold(test, pin(V5, 'c6'))), ['c6', 'lf', false], 'which is proved first too');
  },
  'on ground only the points of the board are ever suggested, whatever has passed'() {
    let test = play(open(GND, 'c1'), 'p', 'u1b'); assert.deepEqual(at(test), ['mt1', 'u1b', true], 'C1 has passed and is closer, but the probe stays on MT1');
    test = play(test, 'p', 'p', 'p', 'fb1', 'p', 'via', 'p'); assert.deepEqual([id(GND, test.held), points(test), S.suggest(test), holds(test)], ['mt1', ['mt1', 'mt2'], [], []]);
    assert.deepEqual(at(play(test, 'r2')), ['mt2', 'r2', true], 'the closest point to the next part'); assert.deepEqual(groups(test), ['mt1:c1', 'mt1:fb1', 'mt1:u1b,u1a,u1c', 'mt1:via']);
    assert.deepEqual(at(S.hold(test, pin(GND, 'c1'))).slice(0, 1), ['c1'], 'the user can still pick another pad'); assert.equal(id(GND, play(S.hold(test, pin(GND, 'c1')), 'u1a').held), 'mt1', 'for that part only');
  },
  'on a supply the probe goes to the closest verified pad for each new part'() {
    const test = play(open(V5, 's1'), 'p', 'c6', 'p'); assert.equal(id(V5, test.held), 'c5', 'it stays there for that part'); assert.equal(id(V5, play(test, '5V49').held), 'c6');
    assert.deepEqual(holds(play(test, 's2')), ['c6']);
  },
  'a chip is never offered to hold, and a via or a bead only once it has passed'() {
    const test = play(open(GND, 'fb1'), 'p', 'via', 'p', 'u1a', 'p', 'c1', 'p', 'r2'); assert.deepEqual(['c1', 'fb1', 'via', 'u1a', 'via2'].map(own => S.canRest(test, pin(GND, own))), [true, true, true, false, false]);
    assert.equal(S.canRest(open(GND, 'u1a'), pin(GND, 'via')), false); assert.equal(S.canRest(play(open(GND, 'via'), 'x'), pin(GND, 'via')), false);
    assert(!S.suggest(open(V5, 's1')).some(own => own === V5.pinOf.get('lf')), 'nor is the power input');
  },
  'a verified point that fails is not used any more, and nor is what was tested from it'() {
    let test = play(open(GND, 'u1a'), 'p', 'mt1'); assert.equal(id(GND, test.held), 'mt2'); test = play(test, 'x');
    assert.deepEqual([marks(test), points(test), groups(test)], [{ mt1: 'fail', u1a: 'loose' }, ['mt2'], ['mt2:!mt1']]);
    assert.deepEqual(at(open(GND, 'u1a', saved(['mt2', 'mt1', 'fail']))), ['mt2', 'u1c', true], 'also when that is saved');
    assert.deepEqual(at(open(GND, 'u1a', saved(['mt2', 'mt1', 'fail'], ['mt2', 'mt1']))), ['mt1', 'u1a', true], 'until it passes again');
  },
  'when every verified point has failed, nothing is proved'() {
    const test = open(GND, 'u1a', saved(['mt2', 'mt1', 'fail'], ['mt1', 'mt2', 'fail'])); assert.deepEqual([test.proved, test.base, S.nextPin(test), test.verified], [false, null, null, []]);
    const shown = S.setInput(test, pin(GND, 'h1')); assert.deepEqual([id(GND, S.nextPin(shown)), shown.proved], ['h1', false], 'until the user says where it comes in');
    assert.equal(play(shown, 'p').proved, true);
  },
  'a slipped probe: the held pad is tested again, and its results do not count until it passes'() {
    const test = S.checkHeld(play(open(GND, 'u1a'), 'x', 'x')); assert.deepEqual([at(test), marks(test), S.groups(test), S.waiting(test)], [['mt1', 'mt2', false], { u1a: 'loose', u1b: 'loose' }, [], 2]);
    assert.deepEqual([at(play(test, 'p')), marks(play(test, 'p')), S.waiting(play(test, 'p'))], [['mt1', 'u1c', true], { u1a: 'fail', u1b: 'fail' }, 0]);
    const bad = play(test, 'x'); assert.deepEqual([bad.failed, groups(bad), S.waiting(bad)], [true, ['mt2:!mt1'], 0], 'or are left out if it fails');
    const own = S.checkHeld(play(open(V5, 's1'), 'p', 'x', 'x')); assert.deepEqual([at(own), marks(own)], [['c5', 'lf', false], { s1: 'loose', s2: 'loose' }]);
  },
  'a pad with an old saved fail that is tested again: its results wait for it'() {
    const again = S.checkHeld(play(S.read(V5, { start: 's1', saved: saved(['lf', 'c5', 'fail']), probe: { held: 'c5', part: 's1' } }), 'p', 'x', 'x'));
    assert.deepEqual([at(again), S.waiting(again), S.groups(again)], [['c5', 'lf', false], 2, []]); assert.deepEqual([S.waiting(play(again, 'p')), S.waiting(play(again, 'x'))], [0, 0]);
  },
  'undo takes back one result, with the probe where it was for it'() {
    let test = play(open(GND, 'c1'), 'p', 'u1a', 'p', 'r2', 'p'); assert.equal(id(GND, S.last(test)), 'r2'); test = S.takeBack(test, S.last(test)); assert.deepEqual(at(test), ['mt2', 'r2', true]);
    test = S.takeBack(test, S.last(test)); assert.deepEqual([at(test), test.given.size], [['mt1', 'u1a', true], 1]);
    test = S.takeBack(play(S.hold(test, pin(GND, 'c1')), 'p'), pin(GND, 'c1')); assert.deepEqual([at(test), marks(test)], [['c1', 'mt1', false], { u1a: 'loose' }], 'and the held pad is proved again');
    assert.deepEqual([at(S.takeBack(play(open(V5, 's1'), 'p', 'p'), pin(V5, 'c5'))), marks(S.takeBack(play(open(V5, 's1'), 'p', 'p'), pin(V5, 'c5')))], [['c5', 'lf', false], { s2: 'loose' }], 'also of the held pad');
  },
  'saved results are shown, not asked for again unless the user wants to'() {
    const rows = saved(['mt1', 'u1a'], ['mt1', 'u1b', 'fail']), test = open(GND, 'u1a', rows); assert.deepEqual([past(test), id(GND, S.nextPin(test))], [{ u1a: 'pass', u1b: 'fail' }, 'u1c']);
    const there = S.choose(test, pin(GND, 'u1b')); assert.deepEqual([id(GND, S.seen(there)), S.nextPin(there)], ['u1b', null]);
    const again = S.testAgain(there, [pin(GND, 'u1b')]); assert.deepEqual([S.seen(again), id(GND, S.nextPin(again))], [null, 'u1b']); assert.deepEqual(groups(play(again, 'p')), ['mt1:u1b']);
    const all = saved(['mt1', 'u1a'], ['mt1', 'u1b'], ['mt1', 'u1c']); assert.equal(id(GND, S.nextPin(S.begin(open(GND, 'u1a', all), pin(GND, 'u1a')))), 'u1a', 'a part that is done is tested again when the test is opened on it');
    assert.equal(id(GND, S.seen(S.begin(open(GND, 'u1a', all), pin(GND, 'u1a'), true))), 'u1a', 'or shows the result of the pad that was clicked');
  },
  'a saved pass that no longer leads to a verified point is asked for again'() {
    const test = open(V5, 's1', saved(['lf', 'c5'], ['c5', 's1'], ['lf', 'c5', 'fail'])); assert.deepEqual([past(test), id(V5, test.held), test.proved], [{}, 'c6', false]);
    assert.deepEqual([past(play(test, 'p')), id(V5, S.nextPin(play(test, 'p')))], [{ c5: 'fail' }, 's2']);
  },
  'audio ground is tested from the points of the main ground'() {
    const test = open(AUDIO, 'a1'); assert.deepEqual([at(test), groups(play(test, 'p', 'x'))], [['mt2', 'a2', true], ['mt2:!a1', 'mt2:a2']]);
    const passed = play(test, 'a3', 'p', 'a1'); assert.deepEqual([points(passed), id(AUDIO, passed.held)], [['mt1', 'mt2'], 'mt2'], 'and only from those'); assert.equal(S.hold(passed, pin(AUDIO, 'a3')).proved, true, 'unless the user picks a pad of its own that has passed');
  },
  'a pad that the user chose to hold stays for the next part only'() {
    const chosen = S.read(GND, { probe: { net: 'mt1', held: 'mt2', next: null, part: null, input: null, doubt: null, fixed: true }, saved: [] }); assert.deepEqual([id(GND, chosen.held), chosen.part], ['mt2', null]);
    const test = play(chosen, 'u1a'); assert.deepEqual([at(test), test.fixed], [['mt2', 'u1a', true], false]); assert.equal(id(GND, play(test, 'c1').held), 'mt1');
  },
  'starting again goes back to the first part, and tests its pads although a saved test has them'() {
    const test = play(open(GND, 'u1a'), 'p', 'c1', 'p'), fresh = S.restart(test); assert.deepEqual([at(fresh), fresh.given.size, fresh.part], [['mt1', 'u1a', true], 0, 'part:U1']);
    const begun = open(V5, 's1'), supply = S.restart(play(begun, 'p', 'x')); assert.deepEqual([at(supply), supply.proved], [at(begun), false], 'the held pad is checked first again');
  },
  'moving the probe does not change the pad to touch'() {
    const test = play(open(GND, 'u1c'), 'u1c'), moved = S.hold(test, pin(GND, 'mt2')); assert.deepEqual([at(test), at(moved)], [['mt1', 'u1c', true], ['mt2', 'u1c', true]]);
  },
  'what the project keeps gives the same test when it is read again'() {
    const pad = net => own => id(net, own);
    for (const [test, start, rows] of [[play(open(V5, 's1'), 'p', 'x', 's1'), 'c6', []], [S.checkHeld(play(open(GND, 'u1a'), 'x')), 'r2', []], [S.skip(open(GND, 'u1a'), pin(GND, 'u1a')), 'r2', []], [play(open(AUDIO, 'a1'), 'p'), 'a1', []]]) {
      const { entry, place, probe } = JSON.parse(JSON.stringify(S.toKeep(test, '', pad(test.net)))), again = S.read(test.net, { entry, probe, start, saved: rows }); assert.deepEqual(probe, place);
      for (const what of [at, marks, groups, one => one.part, one => one.skipped, one => one.doubt, S.last]) assert.deepEqual(what(again), what(test));
    }
    assert.equal(S.toKeep(open(GND, 'u1a'), '', pad(GND)).probe, null, 'nothing is kept before there is a result');
    assert.deepEqual(S.toKeep(S.setInput(open(V5, 's1'), pin(V5, 'c6')), '', pad(V5)).probe, { net: 'lf', held: null, next: null, part: null, input: 'c6', doubt: null, fixed: false }, 'but for where the supply comes in');
  },
  'results that do not fit, as in a file that someone has edited, prove nothing'() {
    const loop = [['c5', 'c6'], ['c6', 'c5'], ['gone', 's1'], ['s1', 'gone'], ['mt1', 's2'], ['s2', 's2']].map(([from, pad]) => ({ pad, from, result: 'pass' }));
    const test = S.read(V5, { entry: { start: 'lf', results: loop, skipped: ['gone'] }, probe: { held: 'mt1', part: 'gone', next: 'gone', input: 'mt1', doubt: 'gone', fixed: true }, start: 's1', saved: [] });
    assert.deepEqual([test.proved, groups(test), id(V5, test.home), [...test.sure].map(own => id(V5, own))], [false, [], 'lf', ['lf']]);
  },
};
for (const [name, run] of Object.entries(tests)) { try { run(); } catch (error) { error.message = name + ': ' + error.message; throw error; } console.log('PASS ' + name); }
