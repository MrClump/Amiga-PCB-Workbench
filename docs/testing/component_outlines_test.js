'use strict';
// The area to outline for each component, and components that share an ID (issue #284). No browser.
const assert = require('assert');
const { loadBoard, readShapes } = require('../../scripts/copper_paths.js');
const appScript = require('../../scripts/app_script.js');
const { partsOf } = appScript('scripts/component_outlines.js', appScript('js/copper-paths.js')).PCBComponentParts;

const line = (d, cls = 'silk') => `<path class="${cls}" d="${d}" stroke-width="1"/>`;
const dot = ([id, x, y]) => `<circle id="${id}" class="pads_click" cx="${x}" cy="${y}" r="1"/>`;
// Pads as [id, x, y, name, pin, value], all on the top, and what is printed there.
const make = (components, pads, top, bottom = '') => {
  const board = { manifest: { sides: { TOP: { groups: { top: true, bot: false, both: true } }, BOT: { groups: { top: false, bot: true, both: true } } } }, components,
    pads: pads.map(([id, , , name, pinInfo = '1', value = '']) => ({ id, name, pinInfo, value, layer: 'TOP' })),
    svg: `<svg><g id="top">${top}</g><g id="bot">${bottom}</g><g id="both">${pads.map(dot).join('')}</g></svg>` };
  return partsOf(board, readShapes(board.svg).shapes);
};
const U1 = [{ id: 'U1', type: 'IC', value: '74F00' }], pair = [['a', 10, 10, 'U1'], ['b', 20, 10, 'U1', '2']];
const box = (x, y, X, Y) => line(`M${x} ${y}L${X} ${y}`) + line(`M${X} ${y}L${X} ${Y}`) + line(`M${X} ${Y}L${x} ${Y}`) + line(`M${x} ${Y}L${x} ${y}`);

const tests = {
  'a printed outline round a component is used, also when it is drawn as separate lines'() {
    const [part] = make(U1, pair, box(5, 5, 25, 15));
    assert.deepEqual(part.box, [5, 5, 25, 15]); assert.equal(part.printed, true); assert.equal(part.pins, 2); assert.deepEqual(part.pads, ['a', 'b']);
  },
  'the smallest one is used'() { assert.deepEqual(make(U1, pair, box(5, 5, 25, 15) + box(0, 0, 30, 20))[0].box, [5, 5, 25, 15]); },
  'an outline that also has another component in it is not'() {
    const [part] = make([...U1, { id: 'C1' }], [...pair, ['c', 15, 12, 'C1']], box(5, 5, 25, 15));
    assert.deepEqual(part.box, [9, 9, 21, 11]); assert.equal(part.printed, false);
  },
  'nor are lettering, a print on the other side, copper, or one far larger than the pads'() {
    for (const [top, bottom] of [[line('M5 5L25 5L25 15L5 15Z', 'silk filled')], ['', box(5, 5, 25, 15)], [line('M5 5L25 5L25 15L5 15Z', 'draw')], [box(-90, -90, 90, 90)]]) assert.equal(make(U1, pair, top, bottom)[0].printed, false);
    assert.equal(make(U1, pair, box(-90, -90, 90, 90))[0].tooLarge, true);
  },
  'a component with no pads has no area'() { const [part] = make(U1, [], box(5, 5, 25, 15)); assert.equal(part.box, null); assert.equal(part.pins, 0); },
  'two components with one ID are told apart by value, then by place, and never guessed'() {
    const two = (a, b) => [{ id: 'RP1', type: 'pack', value: a }, { id: 'RP1', type: 'pack', value: b }];
    const pads = (a, b, x = 90) => [['a', 10, 10, 'RP1', '1', a], ['b', 10, 20, 'RP1', '2', a], ['c', x, 10, 'RP1', '1', b], ['d', x, 20, 'RP1', '2', b]];
    assert.deepEqual(make(two('1K', '470'), pads('pack 1K', 'pack470'), '').map(p => [p.label, p.pads.join(''), p.apart]), [['RP1 (1K)', 'ab', 'value'], ['RP1 (470)', 'cd', 'value']]);
    assert.deepEqual(make(two('1K', '1K'), pads('pack 1K', 'pack 1K'), '').map(p => [p.label, p.pads.join(''), p.apart]), [['RP1 (1K, left)', 'ab', 'place'], ['RP1 (1K, right)', 'cd', 'place']]);
    assert(make(two('1K', '1K'), pads('pack 1K', 'pack 1K').slice(0, 3), '').every(p => p.apart === null));
  },
  'the four on the Amiga 2000 Remake are told apart'() {
    const board = loadBoard('a2000-rev6a'), parts = partsOf(board, readShapes(board.svg).shapes).filter(p => p.repeated);
    assert.deepEqual(parts.map(p => (p.label + ' ' + p.pads.length).normalize('NFKC')).sort(), ['CN203 (internal video slot) 72', 'CN203 (left audio) 6', 'RP603 (1K Ω, left) 20', 'RP603 (1K Ω, right) 20', 'RP604 (1K Ω) 20', 'RP604 (470 Ω) 20', 'RP900 (1K Ω) 4', 'RP900 (XXK Ω) 20']);
    assert.equal(new Set(parts.flatMap(p => p.pads)).size, 180);
  },
};
for (const [name, run] of Object.entries(tests)) { run(); console.log('PASS ' + name); }
