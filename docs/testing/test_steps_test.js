'use strict';
// The steps of a guided continuity test (js/test-steps.js, issue #283): the order of the pads, undo, moving the held probe
// and what is saved, on a made-up net where the right answer is known. No browser.
const assert = require('assert');
const appScript = require('../../scripts/app_script.js');
const S = appScript('js/test-steps.js').PCBTestSteps;

// a, b, c and d are on the top, 10 apart. T goes through the board, and x and y are on the bottom.
const AT = { a: 0, b: 10, c: 20, d: 30, Ttop: 40, Tbot: 40, x: 50, y: 60 };
const pins = new Map([...'abcd'].map(p => [p, [p]]).concat([['T', ['Ttop', 'Tbot']], ['x', ['x']], ['y', ['y']]]));
const net = { id: 'N', pins, pinOf: new Map([...pins].flatMap(([pin, ids]) => ids.map(id => [id, pin]))) };
let side = 'TOP';
const look = { side: () => side, sideOf: id => ['Tbot', 'x', 'y'].includes(id) ? 'BOT' : 'TOP', box: id => ({ x: AT[id], y: 0 }) };
const begin = (start = 'a') => S.read(net, { start });
// Gives results in order, from whichever pin is held. A string such as 'b' passes, and '!b' fails.
const play = (test, ...steps) => steps.reduce((now, step) => step[0] === '!' ? S.give(now, step.slice(1), 'fail') : S.give(now, step, 'pass'), test);
const marks = test => Object.fromEntries([...test.marks].sort());
const groups = (test, rest) => S.groups(test, rest).map(({ start, good, bad }) => `${start}:${good.join('')}${bad.length ? '!' + bad.join('') : ''}`).sort();
const pad = pin => pins.get(pin)[0];

const tests = {
  'the closest pads on the side of the held probe come first, and skipped ones last'() {
    assert.deepEqual(S.queue(begin(), look), ['b', 'c', 'd', 'T', 'x', 'y']);
    assert.deepEqual(S.queue(begin('d'), look), ['c', 'T', 'b', 'a', 'x', 'y']);
    assert.deepEqual(S.queue(S.skip(begin(), 'b'), look), ['c', 'd', 'T', 'x', 'y', 'b']);
    assert.deepEqual(S.queue(S.skip(S.skip(begin(), 'b'), 'c'), look).slice(-2), ['b', 'c']);
    assert.deepEqual(S.queue(begin(), look, new Set(['b', 'x'])), ['c', 'd', 'T', 'y', 'b', 'x'], 'those that a saved test has go after the others');
    assert.deepEqual(S.queue(begin(), look, new Set(['b', 'x']), new Set(['x', 'T'])).slice(0, 2), ['T', 'x'], 'those of a test that is done again go first');
    assert.equal(S.nextPin(S.choose(begin(), 'd'), look), 'd', 'the pad that the user chose');
    assert.equal(S.nextPin(play(begin(), 'b', 'c', 'd', 'T', 'x', '!y'), look), null);
  },
  'the probe can be held on any pad that has passed, and nothing is lost'() {
    const test = S.hold(play(begin(), 'b', '!c'), 'b');
    assert.deepEqual([test.home, test.held, marks(test)], ['a', 'b', { a: 'pass', c: 'fail' }]);
    assert.equal(S.give(test, 'd', 'pass').given.get('d').from, 'b');
    assert.equal(S.hold(test, 'a').held, 'a');
  },
  'a pad that has not passed starts the test again'() {
    for (const pin of ['c', 'd']) { const test = S.hold(play(begin(), 'b', '!c'), pin); assert.deepEqual([test.home, test.held, test.given.size], [pin, pin, 0]); }
  },
  'undo takes back one result and asks for it again'() {
    const test = play(begin(), 'b', 'c'), was = S.takeBack(test, S.last(test));
    assert.deepEqual([S.nextPin(was, look), marks(was), test.given.size], ['c', { b: 'pass' }, 2]);
    assert.equal(S.last(S.takeBack(was, 'b')), undefined);
    assert.equal(S.last(play(begin(), 'b', 'c', 'b')), 'b', 'a pad tested again is the newest');
    assert.equal(S.takeBack(test, 'd'), test, 'nothing to take back');
  },
  'when a pad that others were tested from is taken back or fails, they do not count until it passes again'() {
    const through = play(S.hold(play(begin(), 'b'), 'b'), 'c', '!d'), was = S.takeBack(through, 'b');
    assert.deepEqual([was.held, marks(was)], ['a', { c: 'loose', d: 'loose' }]);
    assert.deepEqual(marks(play(was, 'b')), { b: 'pass', c: 'pass', d: 'fail' }, 'and then they do');
    assert.deepEqual(marks(play(was, '!b')), { b: 'fail', c: 'loose', d: 'loose' });
    assert.deepEqual(S.queue(play(was, '!b'), look).slice(-2), ['c', 'd'], 'they are asked for again');
    assert.deepEqual(marks(play(was, '!b', 'c')), { b: 'fail', c: 'pass', d: 'loose' }, 'from the first pad');
  },
  'a pad on the way back to the first one can be tested again from the held one'() {
    const test = play(S.hold(play(S.hold(play(begin(), 'b'), 'b'), 'c'), 'c'), 'b');
    assert.deepEqual([test.held, marks(test)], ['c', { a: 'pass', b: 'pass' }]);
    const broken = play(S.hold(play(S.hold(play(begin(), 'b'), 'b'), 'c'), 'c'), '!b');
    assert.deepEqual([broken.held, marks(broken)], ['a', { b: 'loose', c: 'loose' }], 'one of the two is wrong, and nothing says which');
  },
  'the held probe moves to the other side only for a pad that needs it, and only to one that has passed'() {
    assert.equal(S.betterHold(begin(), look, 'b'), null); assert.equal(S.betterHold(begin(), look, 'T'), null);
    assert.equal(S.betterHold(begin(), look, 'x'), null, 'none has passed there');
    assert.equal(S.betterHold(play(begin(), 'T'), look, 'y'), 'T'); assert.equal(S.betterHold(play(begin(), '!T'), look, 'y'), null);
    assert.equal(S.betterHold(play(begin(), 'T', 'x', 'b'), look, 'y'), 'x', 'the closest'); assert.equal(S.betterHold(play(begin(), 'x', 'T'), look, 'y'), 'T', 'the last one tested is under the probe already');
    assert.equal(S.betterHold(play(begin(), 'T', 'y'), look, 'y'), null, 'it has its result'); assert.equal(S.betterHold(begin(), look, null), null);
  },
  'starting again clears every result, and goes back to the first pad'() {
    const test = S.restart(S.skip(play(S.hold(play(begin(), 'b'), 'b'), '!c'), 'd'));
    assert.deepEqual([test.home, test.held, test.given.size, marks(test), test.skipped, test.next], ['a', 'a', 0, {}, [], null]);
  },
  'what is saved: one pass, and each fail back to the pad it was tested from'() {
    assert.deepEqual(groups(play(S.hold(play(begin(), 'b'), 'b'), 'c', '!d')), ['a:bc', 'b:!d']);
    assert.deepEqual(groups(begin()), []); assert.deepEqual(groups(play(begin(), '!b')), ['a:!b']);
  },
  'pads that no longer lead to the first one are saved as joined to each other only'() {
    const through = play(S.hold(play(begin(), 'b', 'T'), 'b'), 'c', 'd');
    assert.deepEqual(groups(play(S.takeBack(through, 'b'), '!b')), ['a:!b', 'a:T', 'b:cd']);
    assert.deepEqual(groups(S.takeBack(through, 'b')), ['a:T', 'b:cd']);
  },
  'marking the rest as checked never touches a pad that failed'() { assert.deepEqual(groups(play(begin(), 'b', '!c'), true), ['a:!c', 'a:bdTxy']); },
  'what the project keeps gives the same test when it is read again'() {
    for (const test of [S.choose(play(S.hold(play(begin(), 'b', 'T'), 'T'), 'x', '!d'), 'c'), S.skip(begin(), 'b'), S.takeBack(play(S.hold(play(begin(), 'b'), 'b'), 'c'), 'b')]) {
      const { entry, probe } = JSON.parse(JSON.stringify(S.toKeep(test, '', pad))), again = S.read(net, { entry, probe, start: 'd' });
      assert.deepEqual(again, test); assert.deepEqual([...again.given.keys()], [...test.given.keys()], 'in the same order, for undo');
    }
    assert.deepEqual([S.toKeep(begin(), '', pad).entry, S.toKeep(begin(), '', pad).probe], [null, null]); assert.equal(S.toKeep(begin(), 'Note', pad).entry.note, 'Note');
  },
  'results that do not fit, as in a file that someone has edited, are never a pass'() {
    const odd = S.read(net, { entry: { start: 'a', results: [{ pad: 'b', from: 'c', result: 'pass' }, { pad: 'c', from: 'b', result: 'pass' }, { pad: 'gone', from: 'a', result: 'pass' }, { pad: 'd', from: 'gone', result: 'pass' }, { pad: 'Ttop', from: 'Tbot', result: 'pass' }, { pad: 'a', from: 'b', result: 'fail' }], skipped: ['gone', 'b', 'x', 'x'] }, probe: { held: 'b', next: 'gone' } });
    assert.deepEqual([odd.held, odd.next, marks(odd), odd.skipped], ['a', null, { b: 'loose', c: 'loose' }, ['x']]);
    assert.deepEqual(groups(odd).filter(one => one.startsWith('a:')), []);
  },
};
for (const [name, run] of Object.entries(tests)) { side = 'TOP'; run(); console.log('PASS ' + name); }
