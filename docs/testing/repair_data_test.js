'use strict';
// The fingerprint of a net, and the checks that every board must pass for repair records (issue #281). No browser.
const assert = require('assert');
const { loadBoard, netsOf } = require('../../scripts/copper_paths.js');
const { netFingerprint, boardFingerprint } = require('../../scripts/net_fingerprint.js');
const { problems } = require('../../scripts/audit_repair_data.js');

const path = (d, width = 4) => ({ kind: 'path', d, width });
const make = () => ({ padIds: ['click_TOP_1', 'click_TOP_2', 'click_BOT_3'], copper: [
  { id: 'aa', layer: 'TOP', use: 'track', shape: path('M10 20 L30 629.9999999999999') },
  { id: 'bb', layer: 'BOT', use: 'track', shape: path('m10 20a5 5 0 0 1 9 9') },
  { id: 'cc', layer: 'TOP', use: 'pad', shape: { kind: 'circle', x: 10, y: 20, r: 4.59 } },
  { id: 'dd', layer: 'TOP', use: 'pad', shape: { kind: 'polygon', points: [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]] } }] });
const changed = edit => { const net = make(); edit(net); return netFingerprint(net); };
const was = netFingerprint(make());

// A small board that fits the rules, and what is said when one thing about it is wrong.
const board = (edit = () => {}) => {
  const b = {
    manifest: { sides: {}, layerToSide: { TOP: 'TOP', BOT: 'BOT' }, geometryFields: ['topCopper', 'topFlash', 'topSolderMask'] },
    svg: '<svg><path class="draw" id="t1" stroke-width="2" d="M0 0L9 0"></path><circle id="p1" class="pads_click" cx="0" cy="0" r="2"></circle><circle id="p2" class="pads_click" cx="9" cy="0" r="2"></circle></svg>',
    pads: [{ id: 'p1', traceId: 'L1', name: 'U1', pinInfo: '1', layer: 'TOP' }, { id: 'p2', traceId: 'L2', name: 'U2', pinInfo: '1', layer: 'TOP' }],
    traces: { L1: { topCopper: ['t1'], topSolderMask: ['not drawn'] }, L2: { topCopper: [] } },
    components: [{ id: 'U1' }, { id: 'U2' }], canonicalTraceId: id => id === 'L2' ? 'L1' : id, relatedTraceIds: () => ['L1', 'L2'],
  };
  edit(b); return problems(b);
};

const tests = {
  'the same net always has the same fingerprint, whatever order it is listed in'() {
    assert.match(was, /^1-[0-9a-f]{16}$/);
    assert.equal(was, '1-942f06c41c411dda');      // fixed, because records keep it: a change here flags every test ever saved
    assert.equal(changed(n => { n.padIds.reverse(); n.copper.reverse(); }), was);
    assert.equal(changed(n => n.copper.push(n.copper[0])), was);
  },
  'new copper IDs and tiny differences in how a number is written do not change it'() {
    assert.equal(changed(n => { for (const c of n.copper) c.id += 'x'; }), was);
    assert.equal(changed(n => { n.copper[0].shape = path('M10.0 20L30 630'); }), was);
    assert.equal(changed(n => { n.copper[3].shape.points[0] = [-0.0001, 0]; }), was);
  },
  'any change to its pads or copper changes it'() {
    const edits = [n => n.padIds.pop(), n => n.padIds.push('click_TOP_4'), n => { n.padIds[0] = 'click_TOP_9'; }, n => n.copper.pop(),
      n => { n.copper[0].shape = path('M10 20 L30 631'); }, n => { n.copper[0].shape.width = 5; }, n => { n.copper[0].layer = 'BOT'; },
      n => { n.copper[1].shape = path('m10 20a5 5 0 0 0 9 9'); }, n => { n.copper[2].shape.r = 5; }, n => { n.copper[3].use = 'area'; }];
    const all = edits.map(changed);
    assert.equal(new Set([was, ...all]).size, edits.length + 1);
  },
  'the board fingerprint follows its nets, in any order'() {
    assert.equal(boardFingerprint(['a', 'b']), boardFingerprint(['b', 'a']));
    assert.notEqual(boardFingerprint(['a', 'b']), boardFingerprint(['a', 'c']));
  },
  'on a real board, every net has its own, and moving one track changes only its net'() {
    const prints = b => new Map([...netsOf(b)].map(n => [n.id, netFingerprint(n)])), b = loadBoard('a600-rev2a'), before = prints(b);
    assert.equal(new Set(before.values()).size, before.size);
    const target = [...netsOf(b)].find(n => !n.ground && n.tracks.length === 1), id = target.tracks[0].id, [, d] = new RegExp('<path[^>]*id="' + id + '"[^>]*\\sd="([^"]*)"').exec(b.svg) || new RegExp('<path[^>]*\\sd="([^"]*)"[^>]*id="' + id + '"').exec(b.svg);
    const svg = b.svg.replace(new RegExp('<path[^>]*id="' + id + '"[^>]*>'), tag => tag.replace(d, d + ' l1 1')), after = prints({ ...b, svg });
    assert.notEqual(svg, b.svg);
    assert.deepEqual([...before].filter(([net, f]) => after.get(net) !== f).map(([net]) => net), [target.id]);
  },
  'a board that fits the rules has no problems'() { assert.deepEqual(board(), []); },
  'each broken rule is reported'() {
    const cases = [[b => { b.pads[1].id = 'p1'; }, /Pad IDs used more than once: p1/], [b => { b.pads[0].id = ''; }, /Pads with no ID: U1 1/],
      [b => { b.pads[0].layer = 'IN1'; }, /does not list: p1 \(IN1\)/], [b => { b.traces.L1.topCopper.push('gone'); }, /not in the artwork: gone \(L1\)/],
      [b => { b.components[0].id = ''; }, /Components with no ID/], [b => { b.components.push({ id: 'U2' }); }, /Component IDs used more than once: U2/],
      [b => { b.pads[0].traceId = 'L9'; }, /no entry in traces.*: p1/],
      [b => { b.relatedTraceIds = () => ['L1']; }, /relatedTraceIds .*: L1/], [b => { b.canonicalTraceId = id => ({ L1: 'L2', L2: 'L1' })[id]; }, /canonicalTraceId changes/]];
    for (const [edit, expected] of cases) assert(board(edit).some(p => expected.test(p)), String(expected) + ' not in ' + board(edit));
  },
};
for (const [name, run] of Object.entries(tests)) { run(); console.log('PASS ' + name); }
