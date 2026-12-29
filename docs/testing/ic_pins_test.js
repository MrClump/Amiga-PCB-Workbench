'use strict';
// The pins of an IC (js/ic-pins.js, issue #284): which parts are ICs, how each pin stands by the saved tests, what is counted
// and which pin comes next. On a small made-up board where the right answer is known, and on every board. No browser.
const assert = require('assert');
const appScript = require('../../scripts/app_script.js');
const { loadBoard } = require('../../scripts/copper_paths.js');
const window = ['js/net-fingerprint.js', 'js/copper-paths.js', 'js/continuity.js', 'js/component-parts.js', 'js/ic-pins.js', 'js/board-registry.js'].reduce((w, file) => appScript(file, w), {});
const { PCBContinuity, PCBComponentParts, PCBIcPins } = window;

// U1 has: 1 and 12 on a net with no other part; 2 on a net with R1 and R2; 3 and 4 on one net with R3; 5 alone; 10 on
// ground, 11 on ground too, stored as a pad on each side at two places; 20 on ground, and 21 on a net with R4.
const NETS = { A: ['U1:1', 'U1:12'], B: ['U1:2', 'R1:1', 'R2:1'], C: ['U1:3', 'U1:4', 'R3:1'], D: ['U1:5'], E: ['U1:21', 'R4:1'], GND: ['U1:10', 'U1:11', 'U1:11b', 'U1:20', ...Array.from({ length: 60 }, (_, i) => 'C' + i + ':2')] };
function make(edit = () => {}) {
  const pads = [], art = [], traces = {}; let n = 0;
  for (const [net, own] of Object.entries(NETS)) { traces[net] = {}; for (const id of own) { const [name, pin] = id.split(':'); n++; pads.push({ id, traceId: net, name, pinInfo: pin === '11b' ? 'pin11 (11)' : name === 'U1' ? `${pin} (${{ 2: 'A0', 10: 'GND' }[pin] || pin})` : pin, layer: 'TOP' }); art.push(`<circle id="${id}" class="pads_click" cx="${n * 20}" cy="${n % 7 * 20}" r="5"></circle>`); } }
  const board = { manifest: { layerToSide: { TOP: 'TOP', BOT: 'BOT' } }, svg: `<svg>${art.join('')}</svg>`, pads, traces, components: [], icNames: ['XU9'], canonicalTraceId: id => id, relatedTraceIds: id => [id], isGroundLine: id => id === 'GND', probePoints: [{ net: 'GND', pads: ['C0:2', 'C1:2'], verified: true }] };
  edit(board); return board;
}
const U1 = { id: 'U1', label: 'U1', pads: Object.values(NETS).flat().filter(id => id.startsWith('U1:')) };
const all = [U1, ...['U10', 'U2', 'XU9', 'XU1', 'R1', 'P212'].map(id => ({ id, label: id, pads: [id + ':1'] })), { id: 'U300', label: 'U300', pads: [] }];
const board = make(), rules = PCBContinuity.create(board), P = PCBIcPins.create({ board, rules, parts: { all: () => all } });
let made = 0;
const save = (start, good, bad = [], more = {}, own = rules) => own.results({ start, good, bad }).map(one => ({ id: 't' + ++made, note: '', testedAt: new Date(Date.UTC(2026, 11, 29, 10, made)).toISOString(), withdrawnAt: null, ...one, ...more }));
const read = tests => P.read(U1, rules.review(tests));
const state = (tests, number) => { const { state, passed } = read(tests).pins.find(one => one.number === number); return state + (passed ? ' passed' : ''); };
const counts = tests => { const { total, verified, full, failed, retest, untested } = read(tests); return [total, verified, full, failed, retest, untested]; };

const tests = {
  'an IC is a part with pads that is named U, or that the board lists'() { assert.deepEqual(Array.from(P.all(), one => one.id), ['U1', 'U2', 'U10', 'XU9']); },
  'a transistor and a diode package with three pins or more are treated as ICs'() {
    // D1 is a through-hole diode: two pins, with a pad on each side.
    const of = { D1: ['1', '1', '2', '2'], D2: ['1', '2', '3'], D3: ['1', '2', '3', '4'], Q1: ['1', '2', '3'], QA: ['1'] }, pads = Object.entries(of).flatMap(([name, pins]) => pins.map((pin, n) => ({ id: name + n, name, pinInfo: pin })));
    const own = PCBIcPins.create({ board: { pads }, rules, parts: { all: () => Object.keys(of).map(id => ({ id, label: id, pads: pads.filter(p => p.name === id).map(p => p.id) })) } });
    assert.deepEqual(Array.from(own.all(), one => one.id), ['D2', 'D3', 'Q1']);
  },
  'the number and the name of a pin'() {
    assert.deepEqual(['5 (I3)', 'pin53 (53)', '7', '1 (/OE)', '', 'A1 (D(0))'].map(text => Object.values(PCBIcPins.readPin(text))), [['5', 'I3'], ['53', ''], ['7', ''], ['1', '/OE'], ['', ''], ['A1', 'D(0)']]);
  },
  'pins with nothing to test to are not counted, and say what they are joined to'() {
    const { pins } = read([]); assert.deepEqual(pins.map(one => one.number).join(), '1,2,3,4,5,10,11,12,20,21'); assert.deepEqual(pins.filter(one => one.state === 'none').map(one => [one.number, one.joined.join()]), [['1', '12'], ['5', ''], ['12', '1']]);
    assert.deepEqual(counts([]), [7, 0, 0, 0, 0, 7]);
  },
  'two pads with one number are one pin'() { const pin = read([]).pins.find(one => one.number === '11'); assert.deepEqual(Array.from(pin.pads), ['U1:11', 'U1:11b']); assert.equal(state(save('C0:2', ['U1:11b']), '11'), 'full'); },
  'part of a net, and then all of it'() {
    const one = save('U1:2', ['R1:1']); assert.equal(state(one, '2'), 'part'); assert.deepEqual(counts(one), [7, 1, 0, 0, 0, 6]);
    assert.equal(state(save('R2:1', ['U1:2']), '2'), 'part', 'from the other end too'); assert.equal(state([...one, ...save('U1:2', ['R1:1', 'R2:1'])], '2'), 'full');
    assert.equal(state(save('R1:1', ['R2:1']), '2'), 'untested', 'a test on its net without the pin');
  },
  'a pass between two pins of the IC counts for neither'() {
    const own = save('U1:3', ['U1:4']); assert.deepEqual([state(own, '3'), state(own, '4')], ['untested', 'untested']);
    const both = [...own, ...save('U1:3', ['R3:1'])]; assert.deepEqual([state(both, '3'), state(both, '4')], ['part', 'untested'], 'and each pin of one net counts by itself');
    assert.equal(state(save('U1:3', ['U1:4', 'R3:1']), '4'), 'full');
    const ground = save('C0:2', ['U1:10']); assert.equal(state([...ground, ...save('U1:10', ['U1:20'])], '20'), 'untested', 'on ground too');
  },
  'a fail, until a later pass'() {
    const bad = save('U1:2', [], ['R1:1']); assert.equal(state(bad, '2'), 'fail'); assert.deepEqual(counts(bad), [7, 0, 0, 1, 0, 6]); assert.equal(state([...bad, ...save('U1:2', ['R1:1'])], '2'), 'part');
    const ground = save('C0:2', [], ['U1:10']); assert.deepEqual([state(ground, '10'), state(ground, '20')], ['fail', 'untested']); assert.equal(state([...ground, ...save('C1:2', ['U1:10'])], '10'), 'full');
    assert.equal(state(save('U1:2', [], ['R1:1'], { withdrawnAt: '2026-12-30T00:00:00.000Z' }), '2'), 'untested', 'one that was taken back');
  },
  'one pass on ground is enough'() { const own = save('C0:2', ['U1:10', 'U1:20']); assert.deepEqual(['10', '11', '20'].map(n => state(own, n)), ['full', 'untested', 'full']); assert.deepEqual(counts(own), [7, 2, 2, 0, 0, 5]); },
  'a pin to test again is still counted if it had passed'() {
    const old = { netFingerprint: 'old' }, pass = save('U1:2', ['R1:1'], [], old), bad = save('U1:21', [], ['R4:1'], old), ground = save('C0:2', ['U1:10'], [], old);
    assert.deepEqual([state(pass, '2'), state(bad, '21'), state(ground, '10')], ['retest passed', 'retest', 'retest passed']); assert.deepEqual(counts([...pass, ...bad, ...ground]), [7, 2, 0, 0, 1, 4]);
    assert.equal(state([...pass, ...save('U1:2', ['R1:1'])], '2'), 'part', 'until it is tested again'); assert.equal(state(save('U1:3', ['U1:4'], [], old), '3'), 'untested');
  },
  'ground and supply come first, then the rest by number, those skipped, and those to test again'() {
    const next = (own, skipped) => P.next(read(own), skipped)?.number ?? null, ground = save('C0:2', ['U1:10', 'U1:11', 'U1:20']);
    assert.deepEqual([next([]), next([], ['10']), next(ground), next(ground, ['2']), next(ground, ['2', '3', '4', '21'])], ['10', '11', '2', '3', '2']);
    const most = [...ground, ...save('U1:3', ['U1:4', 'R3:1']), ...save('U1:21', [], ['R4:1'])]; assert.equal(next(most), '2', 'a failed pin has its result');
    const old = save('U1:2', ['R1:1'], [], { netFingerprint: 'old' }); assert.equal(next([...old]), '10'); assert.equal(next([...most, ...old]), '2'); assert.equal(next([...most, ...save('U1:2', ['R1:1'])]), null);
  },
  'the pads to fill in, and the results that can be cleared'() {
    const ic = { ic: 'U1' }, own = [...save('U1:2', ['R1:1'], [], ic), ...save('U1:21', [], ['R4:1'], ic), ...save('C0:2', ['U1:11'], [], ic)], other = [...save('U1:3', ['R3:1']), ...save('R1:1', ['U1:2'], [], { ic: 'R1' })], rows = rules.review([...own, ...other]);
    assert.deepEqual(Array.from(P.padsOf(P.read(U1, rows)), one => one.id + ' ' + one.result).sort(), ['U1:11 pass', 'U1:11b pass', 'U1:2 pass', 'U1:21 fail', 'U1:3 pass']);
    assert.deepEqual(Array.from(P.madeFor(U1, rows), one => one.id).sort(), own.map(one => one.id).sort(), 'not a test of its net, or one made for another part'); assert.equal(P.madeFor({ id: 'U1', pads: ['X1:1'] }, rows).length, 0, 'another part with the same ID');
    // U7 is on the other end of the test of pin 2, which another test also covers, and U8 of the one of pin 21 only.
    const near = PCBIcPins.create({ board, rules, parts: { all: () => [U1, { id: 'U7', label: 'U7', pads: ['R1:1'] }, { id: 'U8', label: 'U8', pads: ['R4:1'] }, { id: 'U9', label: 'U9', pads: ['R3:1'] }] } });
    assert.deepEqual(Array.from(near.othersChanged(U1, rows, rules.review(other)), one => one.part.id + ' ' + one.pins), ['U8 1'], 'the other ICs that lose a result'); assert.equal(near.othersChanged(U1, rows, rows).length, 0, 'no change, no other IC');
    const listed = tests => Array.from(near.tested(rules.review(tests)), one => [one.part.id, one.info.verified, one.info.failed].join(' '));
    assert.deepEqual(listed([...own, ...other]), ['U1 3 1', 'U7 1 0', 'U8 0 1', 'U9 1 0'], 'the IC that was tested, and those where every pin has a result');
    // Tests of its nets alone: only once every pin that can be tested has a result.
    const nets = [...save('U1:2', ['R1:1', 'R2:1']), ...save('U1:3', ['U1:4', 'R3:1']), ...save('U1:21', [], ['R4:1']), ...save('C0:2', ['U1:10', 'U1:11'])], last = save('C0:2', ['U1:20']);
    assert(!listed(nets).some(one => one.startsWith('U1 ')), 'pin 20 has no result'); assert(listed([...nets, ...last]).includes('U1 6 1'), 'every pin has one'); assert.equal(Array.from(near.tested(rules.review([...nets, ...last])))[0].at, last[0].testedAt, 'with the date of the last one');
    assert(!listed([...nets, ...last.map(one => ({ ...one, withdrawnAt: one.testedAt }))]).some(one => one.startsWith('U1 ')), 'a withdrawn one does not count');
    assert.deepEqual(['2', '3', '11', '21'].map(n => state(other, n)), ['part', 'part', 'untested', 'untested'], 'what stays');
  },
  'pins that need the other side of the board come together, after the others'() {
    // R1 and R2 are on the bottom, so pin 2 can only be tested from there. With R2 on the top it can stay where it is.
    const order = low => { const own = make(({ pads }) => { for (const pad of pads) if (low.includes(pad.id)) pad.layer = 'BOT'; }), rules = PCBContinuity.create(own), ics = PCBIcPins.create({ board: own, rules, parts: { all: () => all } }); const { pins } = ics.read(U1, []), out = [], skip = []; for (let i = 0; i < 7; i++) { const { number } = ics.next({ pins: pins.filter(one => !out.includes(one.number)) }, skip); out.push(number); } return out.join(); };
    assert.deepEqual([order([]), order(['R1:1', 'R2:1']), order(['R1:1'])], ['10,11,20,2,3,4,21', '10,11,20,3,4,21,2', '10,11,20,2,3,4,21']);
  },
  'the diode packages of every board'() { const found = []; for (const { id } of window.PCB_BOARD_REGISTRY) { const own = loadBoard(id); for (const part of PCBIcPins.create({ board: own, rules, parts: PCBComponentParts.create(own) }).all()) if (/^D/.test(part.id)) found.push(id + ' ' + part.id); }
    assert.deepEqual(found, ['a1200-rev1d1 D215A', 'a1200-rev2b D215A', 'a2000-eatx-r31 D800', 'a4000d-rev2 D507', 'cd32-rev3 D215A', 'cd32-rev4-1 D215A', ...['D177', 'D178', 'D180', 'D181', 'D300', 'D507'].map(one => 'reamiga-4000cr ' + one)]); },
  'every board: its ICs, and that each pin can be counted'() {
    for (const { id } of window.PCB_BOARD_REGISTRY) {
      const own = loadBoard(id), rules = PCBContinuity.create(own), parts = PCBComponentParts.create(own), ics = PCBIcPins.create({ board: own, rules, parts }), began = Date.now();
      for (const name of own.icNames || []) assert(ics.all().some(part => part.id === name), `${id}: ${name} is not a part with pads`);
      assert(ics.all().every(part => !/null/i.test(part.detail)), `${id}: a part that is called null`);
      let total = 0; for (const part of ics.all()) { const found = ics.read(part, []); total += found.total; assert.equal(new Set(found.pins.map(one => one.number)).size, found.pins.length, `${id} ${part.id}: a pin is there twice`); assert(found.pins.every(one => !one.supply || one.net.points), `${id} ${part.id}: a supply pin with no point to test it from`); }
      assert(ics.all().length > 30 && total > 500, id); console.log(`  ${id}: ${ics.all().length} ICs, ${total} pins to test, ${Date.now() - began} ms`);
    }
  },
};
for (const [name, run] of Object.entries(tests)) { run(); console.log('PASS ' + name); }
