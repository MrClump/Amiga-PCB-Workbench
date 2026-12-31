'use strict';
// The built-in _RESET circuit on every board (issue #371): its nets are written out again here, from the drawings and
// board data in docs/provenance/RESET_CIRCUITS.md, not read from scripts/built_in_circuits.py. No browser.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadBoard } = require('../../scripts/copper_paths.js');

// Each net in order, by the name the app shows, or for a net without one, by two pins that the drawing joins.
const A1200 = power => [power, '_KB_RESET', 'U5 40 = R116 2', '_RST', 'U5 39 = R117 2', '_HLT', '_RESET'];
const A4000 = ['_FAIL', '_KBRST', '_EHLT', '_RESET', '_FPURST', '_CPURST', '_IORST', '_ERST'];
const CD32 = ['_BUTTON', 'U14 2 = D629 1', '_KB_CLOCK', '_RST', '_HLT', '_RESET'];
const EXPECTED = {
  'a500-rev8a': ['U42 2 = C711 1', 'U42 6 = C712 1', 'U42 3 = R713 1', 'R713 2 = Q711 2', 'Q711 3 = JP1 1', '_KBRESET', '_RST', '_HLT', '_RESET', '_IORESET'],
  'a600-rev2a': ['U14 2 = C611 1', 'U14 6 = C612 1', 'U14 3 = R515 1', 'R515 2 = Q511 1', '_KB_RESET', '_RST', '_HLT', '_RESET'],
  'a1200-rev1d1': [...A1200('_PWR_BAD'), 'P9B 40 = P9B 40', 'CN16 1 = CN16 1'],      // the source has _RESET in three pieces
  'a1200-rev2b': A1200('U49 1 = U13 1'),
  'a2000-eatx-r31': ['_KBCLK', 'U805 1 = C813 1', 'XU1 1 = C814 1', 'U805 7 = C815 1', 'U805 13 = U805 8', '_KBRST', '_RST', '_HLT', '_BRST', '_BUSRST', 'U607 6 = EMI312 1', 'U607 8 = C916 1'],
  'a2000-rev6a': ['_KBCLK', 'U805 1 = C813 1', 'XU1 3 = C814 1', 'U805 7 = C815 1', 'U805 11 = RP802 7', 'U805 13 = U805 8', '_KBRST', '_RST', '_HLT', '_BRST', '_BUSRST', '_DKRST'],
  'a4000d-rev2': A4000,
  'a4000t-rev4': ['POWER_GOOD', ...A4000, '_CENRST'],
  'cd32-rev3': [...CD32.slice(0, 2), 'C629 2 = R629 2', ...CD32.slice(2)],                 // and this net in two
  'cd32-rev4-1': CD32,
  'reamiga-4000cr': A4000,
};
const LIMIT = 12;      // MAX_SELECTIONS in js/loupe.js
assert.equal(Number(/const MAX_SELECTIONS=(\d+)/.exec(fs.readFileSync(path.join(__dirname, '../../js/loupe.js'), 'utf8'))[1]), LIMIT);
assert.deepEqual(Object.keys(EXPECTED).sort(), fs.readdirSync(path.join(__dirname, '../../data')).sort(), 'every board has a reset circuit');

for (const [id, want] of Object.entries(EXPECTED)) {
  const board = loadBoard(id), rows = new Map(board.pads.map(p => [p.id, p])), net = p => board.canonicalTraceId(p.traceId);
  const pin = text => { const found = board.pads.filter(p => p.name + ' ' + /\d+/.exec(p.pinInfo)?.[0] === text); assert(found.length, `${id}: no ${text}`); return net(found[0]); };
  assert.deepEqual([...board.builtInCircuits].map(c => c.name), ['_RESET'], id);
  const { pads } = board.builtInCircuits[0];
  assert.equal(pads.length, want.length, `${id}: ${pads.length} nets`); assert(pads.length <= LIMIT, id);
  const nets = pads.map(pad => net(rows.get(pad)));
  assert.equal(new Set(nets).size, nets.length, `${id}: a net is there twice`);
  want.forEach((name, i) => {
    const pad = rows.get(pads[i]);
    if (name.includes(' = ')) for (const end of name.split(' = ')) assert.equal(pin(end), nets[i], `${id}: ${end} is not on net ${i + 1}`);
    else assert.equal(board.signalName(pad), name, `${id}: net ${i + 1}`);
    assert(['TOP', 'BOT'].includes(pad.layer), `${id}: ${pad.id} cannot be seen from outside`);
    assert(board.svg.includes(`id="${pad.id}"`), `${id}: ${pad.id} is not in the artwork`);
    assert.equal(board.isGroundLine(nets[i]), false, `${id}: net ${i + 1} is ground`);
    assert.doesNotMatch(board.signalName(pad), /^(VCC|\+5V|\+12V)$/, id);
  });
  // A source can have one net in pieces, and all of them belong here. The parallel port's reset pin is a net of its own:
  // it has the same name, but a resistor or filter is between them.
  const names = new Set(pads.map(pad => rows.get(pad).signal).filter(Boolean)), port = new Set(board.pads.filter(p => /^CN(7|350|550)$/.test(p.name)).map(net));
  assert.deepEqual([...new Set(board.pads.filter(p => names.has(p.signal) && !nets.includes(net(p)) && !port.has(net(p))).map(p => p.signal + ' ' + net(p)))], [], `${id}: pieces of a net are missing`);
  console.log(`PASS ${id}: _RESET, ${pads.length} nets`);
}
