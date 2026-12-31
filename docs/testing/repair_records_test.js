'use strict';
// Faults, repairs, components and notes: what is accepted from a file or the store, what they amount to, and their lines in
// the history (issue #284). No browser.
const assert = require('assert');
const appScript = require('../../scripts/app_script.js');
const F = appScript('js/backup-format.js').PCBBackupFormat, R = appScript('js/repair-records.js').PCBRepairRecords;

const alike = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const at = n => new Date(Date.UTC(2026, 11, 20, 10, n)).toISOString();
const U1 = { id: 'U1', pads: ['p1', 'p2'] };
const fault = (id, n, more = {}, own = {}) => ({ id, type: 'fault', createdAt: at(n), refs: {}, note: '', ...own, details: { kind: 'Open circuit', where: 'U1 pin 1', open: true, ...more } });
const repair = (id, n, more = {}) => ({ id, type: 'repair', createdAt: at(n), refs: {}, note: '', details: { kind: 'Wire link', where: 'here', ...more } });
const part = (id, n, condition, more = {}, ref = U1) => ({ id, type: 'component', createdAt: at(n), refs: { components: [ref] }, note: '', details: { label: ref.id, condition, fitted: 'Original', ...more } });
const note = (id, n, text, more = {}) => ({ id, type: 'note', createdAt: at(n), refs: {}, note: text, details: more });
// The history as it comes back from a file, or null if the project is refused.
const project = history => ({ kind: F.REPAIR_PROJECT, schemaVersion: F.PROJECT_VERSION, id: 'p', boardId: 'b', name: 'P', savedTraceIds: [], history, tests: [], createdAt: at(0), updatedAt: at(0) });
const clean = history => F.review([JSON.parse(JSON.stringify(project(history)))], [], [{ id: 'b' }])[0].item?.history ?? null;
const now = history => { const c = clean(history); assert(c, 'the history was refused'); return R.current(c); };
const said = history => R.lines(clean(history)).map(l => [l.kind, l.name || l.text, l.extra, l.sub].filter(Boolean).join(' / '));

const tests = {
  'records survive a file, with only the fields that belong to them'() {
    const history = [fault('f', 1, {}, { refs: { pads: ['p1'], nets: [{ id: 'N1', pad: 'p1' }], components: [U1] }, note: 'two\nlines' }), repair('r', 2, { fixes: 'f' }), part('c', 3, 'Bad'), note('n', 4, 'text')];
    const back = clean(history.map(one => ({ ...one, extra: 1, details: { ...one.details, extra: 1 } })));
    alike(back[0], { id: 'f', type: 'fault', createdAt: at(1), refs: { pads: ['p1'], nets: [{ id: 'N1', pad: 'p1' }], components: [U1] }, details: { kind: 'Open circuit', where: 'U1 pin 1', open: true, updates: null, withdrawn: false }, note: 'two\nlines' });
    alike(clean(back), JSON.parse(JSON.stringify(back)));
    const text = F.write([{ ...project(back) }], { appVersion: '1', exportedAt: at(9) });
    alike(clean(F.read(text).items[0].history), JSON.parse(JSON.stringify(back)));
  },
  'a project with a record that does not fit is refused'() {
    for (const bad of [fault('f', 1, { kind: 'Sabotage' }), fault('f', 1, { open: 'yes' }), fault('f', 1, { updates: 'f' }), fault('f', 1, { updates: '<b>' }), fault('f', 1, { withdrawn: 1 }), fault('f', 1, {}, { refs: { pads: ['p', 'p'] } }), fault('f', 1, {}, { refs: { nets: ['x'] } }), fault('f', 1, {}, { refs: { components: [{ id: 5 }] } }), { ...fault('f', 1), details: null },
      repair('r', 1, { kind: '' }), repair('r', 1, { fixes: {} }), part('c', 1, 'Great'), part('c', 1, 'Bad', { fitted: 'Lost' }), part('c', 1, 'Bad', { label: '' }), { ...part('c', 1, 'Bad'), refs: {} }, note('n', 1, ''), note('n', 1, 5)]) assert.equal(clean([bad]), null, JSON.stringify(bad));
  },
  'text is cut to its limit and loses hidden characters'() {
    const [one] = clean([fault('f', 1, { where: 'a\u202Eb\nc' + 'x'.repeat(500) }, { note: 'y'.repeat(5000) })]);
    assert.equal(one.details.where.length, F.LIMITS.where); assert(one.details.where.startsWith('ab cx')); assert.equal(one.note.length, F.LIMITS.note);
  },
  'an older version of the app refuses a project that has records'() { assert.equal(F.PROJECT_VERSION, 3); },
  'a change is shown in place of what it changes, and the first date is kept'() {
    const { faults: [one], notes } = now([fault('f', 1), fault('f2', 5, { updates: 'f', kind: 'Lifted pad' }, { note: 'new' }), note('n', 2, 'old'), note('n2', 3, 'later', { updates: 'n' })]);
    assert.deepEqual([one.id, one.kind, one.note, one.at, one.changedAt, one.open], ['f', 'Lifted pad', 'new', at(1), at(5), true]); assert.deepEqual(notes.map(n => n.note), ['later']);
  },
  'a repair fixes its fault, until the repair is withdrawn or the fault is opened again'() {
    const base = [fault('f', 1), repair('r', 2, { fixes: 'f' })], state = history => { const [f] = now(history).faults; return [f.open, f.fixedAt, f.fixedBy]; };
    assert.deepEqual(state(base), [false, at(2), 'r']);
    assert.deepEqual(state([...base, repair('r2', 3, { updates: 'r', fixes: 'f', withdrawn: true })]), [true, null, null]);
    assert.deepEqual(state([...base, repair('r2', 3, { updates: 'r', fixes: null })]), [true, null, null]);
    assert.deepEqual(state([...base, repair('r2', 3, { updates: 'r', fixes: 'f', where: 'there' })]), [false, at(2), 'r']);
    assert.deepEqual(state([...base, fault('f2', 3, { updates: 'f' })]), [true, null, null]);
    assert.deepEqual(state([...base, fault('f2', 3, { updates: 'f' }), repair('q', 4, { fixes: 'f' })]), [false, at(4), 'q']);
    assert.deepEqual(state([fault('f', 1), fault('f2', 3, { updates: 'f', open: false })]), [false, at(3), null]);
    // A change that does not say whether it is open leaves that as it was.
    const changed = [...base, fault('f2', 3, { updates: 'f', open: null })];
    assert.deepEqual(state(changed), [false, at(2), 'r']); assert.deepEqual(state([...changed, repair('r2', 4, { updates: 'r', fixes: 'f', withdrawn: true })]), [true, null, null]);
    assert.deepEqual(state([fault('f', 1), fault('f2', 3, { updates: 'f', open: false }), fault('f3', 4, { updates: 'f', open: null })]), [false, at(3), null]);
    assert.deepEqual(state([...base, fault('f2', 3, { updates: 'f', open: false })]), [false, at(2), 'r']);
  },
  'the latest entry of a component counts, and two parts with one ID are kept apart'() {
    const left = { id: 'CN1', pads: ['l1', 'l2'] }, right = { id: 'CN1', pads: ['r1'] };
    const { components } = now([part('a', 1, 'Suspect'), part('b', 2, 'Good', { fitted: 'Replaced', updates: 'a' }), part('c', 3, 'Bad', {}, left), part('d', 4, 'Good', {}, right), part('e', 5, 'Suspect', {}, { id: 'CN1', pads: ['l2'] })]);
    assert.deepEqual(components.map(c => [c.label, c.condition, c.fitted]), [['CN1', 'Suspect', 'Original'], ['CN1', 'Good', 'Original'], ['U1', 'Good', 'Replaced']]);
    assert.deepEqual(now([part('a', 1, 'Bad'), part('b', 2, 'Not checked')]).components, []);
  },
  'a withdrawn record leaves the lists and stays in the history, and cannot be changed after that'() {
    const history = [note('n', 1, 'oops'), note('n2', 2, 'oops', { updates: 'n', withdrawn: true }), note('n3', 3, 'late', { updates: 'n' })];
    assert.deepEqual(now(history).notes, []);
    assert.deepEqual(R.lines(clean(history)).map(l => [l.text, l.withdrawnAt]), [['oops', at(2)]]);
  },
  'the history says what happened'() {
    assert.deepEqual(said([fault('f', 1), repair('r', 2, { fixes: 'f' }), fault('g', 3, { updates: 'f', open: false }), fault('h', 4, { updates: 'f' }), fault('i', 5, { updates: 'f', open: false }), fault('j', 5, { updates: 'f', open: null }), part('c', 6, 'Bad'), part('d', 7, 'Good', { fitted: 'Replaced' }), note('n', 8, 'text')]),
      ['fault / Open circuit / U1 pin 1', 'repair / Wire link / Fixed open circuit / here', 'fault / Open circuit / Changed / U1 pin 1', 'fault / Open circuit / Open again / U1 pin 1', 'repair / Open circuit / Fixed / U1 pin 1', 'fault / Open circuit / Changed / U1 pin 1', 'component / U1 / Bad', 'component / U1 / Good / Replaced', 'note / text']);
  },
  'an entry that changes one that is not there, or of another type, stands by itself'() {
    const all = now([fault('f', 1, { updates: 'gone' }), note('n', 2, 'text', { updates: 'f' })]); assert.equal(all.faults.length, 1); assert.equal(all.notes.length, 1);
  },
  'the names of components, pads and nets are recognised in the words of the user'() {
    const board = require('../../scripts/copper_paths.js').loadBoard('a600-rev2a'), window = {};
    for (const file of ['copper-paths', 'net-fingerprint', 'continuity', 'component-parts', 'repair-places']) appScript(`js/${file}.js`, window);
    const parts = window.PCBComponentParts.create(board), rules = window.PCBContinuity.create(board), rows = new Map(board.pads.map(p => [p.id, p])), signal = id => String(rows.get(id).signal || rows.get(id).traceId || '');
    const P = window.PCBRepairPlaces.create({ parts, rules, pads: board.pads, padName: id => `${rows.get(id).name} pin ${rows.get(id).pinInfo}`, titleOf: id => signal(id).replace(/^\w{4}$/, name => name[0] + ',' + name.slice(1)) });
    const ids = text => { const { pads, nets, components } = P.read(text); return [components.map(c => c.id), nets.length, pads.map(id => rows.get(id).name)]; };
    assert.deepEqual(ids('U2'), [['U2'], 0, []]); assert.deepEqual(ids(' u2 ,U5'), [['U2', 'U5'], 0, []]); assert.deepEqual(ids('U2, U2, behind the case, U5 to u7'), [['U2', 'U5', 'U7'], 0, []]);
    assert.deepEqual(ids('nothing here to see'), [[], 0, []]); assert.deepEqual(ids(''), [[], 0, []]);
    // Each name that is suggested is recognised as itself, also those with a comma in them.
    const all = P.suggest(''), comma = all.filter(one => one.name.includes(',')); assert(all.length > 1000 && comma.length > 0, 'no name has a comma');
    for (const { name, ref } of [...comma, ...all.filter((_, n) => n % 25 === 0)]) alike(P.read('U5, ' + name), { pads: [], nets: [], ...ref, components: [...P.read('U5').components, ...(name === 'U5' ? [] : ref.components || [])] });
    const net = all.find(one => one.ref.nets && !/[, ]/.test(one.name)), pad = all.filter(one => one.ref.pads && !one.name.includes(','));
    assert.deepEqual(P.read(`${net.name}: ${pad[0].name} to ${pad[9].name}`).pads, [pad[0].ref.pads[0], pad[9].ref.pads[0]]);
    assert.equal(P.suggest('U5, u2')[0].name, 'U2'); assert.equal(P.complete('U5, u2', 'U2'), 'U5, U2'); assert.equal(P.complete('u2', 'U2'), 'U2');
    assert.equal(P.add('', 'U2'), 'U2'); assert.equal(P.add('U5', 'U2'), 'U5, U2'); assert.equal(P.add('U5 to', 'U2'), 'U5 to U2');
  },
  'what speaks against a good component: a failed pin, and an open fault on it or on one of its pads'() {
    const own = (open, refs) => [{ open, refs: { components: [], pads: [], nets: [], ...refs } }];
    assert.equal(R.faultOn(own(true, { components: [U1] }), U1), true); assert.equal(R.faultOn(own(true, { pads: ['p2'] }), U1), true);
    assert.equal(R.faultOn(own(false, { components: [U1] }), U1), false); assert.equal(R.faultOn(own(true, { components: [{ id: 'U1', pads: ['q1'] }] }), U1), false);
    assert.equal(R.faultOn(own(true, { nets: [{ id: 'N1', pad: 'p1' }] }), U1), false);
    alike([[0, false], [1, false], [2, true], [0, true]].map(([failed, fault]) => R.against({ failed, fault })), ['', '1 pin failed', '2 pins failed, open fault', 'open fault']);
  },
};
for (const [name, run] of Object.entries(tests)) { run(); console.log('PASS ' + name); }
