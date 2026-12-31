'use strict';
// The built-in circuits on every board (issues #371 and #373). The nets of _RESET are written out again here, from the
// drawings and board data in docs/provenance/RESET_CIRCUITS.md, not read from scripts/built_in_circuits.py. Those of
// the others (docs/provenance/BUILT_IN_CIRCUITS.md) are the net names that the owner approved, so a pin that moves to another net fails. No browser.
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
// Each circuit after _RESET, in the order of the menu, by the net names the app shows.
const OTHERS = {
  'a1200-rev1d1': {
    'Clocks': ['N$25529', 'N$25534', '28MHZ', 'SCLK', '14MHZ', 'N$1320', 'N$12750', 'CPUCLK', 'CCK', 'CCKQ', 'N$25324', 'CCK_A'],
    'RED': ['N$23924', 'AR', 'RED'],
    'GREEN': ['N$25060', 'AG', 'GREEN'],
    'BLUE': ['N$25061', 'AB', 'BLUE'],
    '_HSYNC': ['_HSYNC', '_HSYNC'],
    '_VSYNC': ['_VSYNC', '_VSYNC'],
    '_CSYNC': ['_CSYNC', '_CSYNC_B', '_CSYNC'],
    'Keyboard': ['_KB_CLOCK', '_KB_DATA', '_KB_RESET'],
    'Audio left': ['ILEFT', 'N$7405', 'N$7404', 'N$7403', 'N$13090', 'AUDOUT', 'LEFT', 'N$15572', '_LED'],
    'Audio right': ['IRIGHT', 'N$7413', 'N$7400', 'N$7340', 'N$13088', 'N$7339', 'RIGHT', 'N$15565', 'N$15565', '_LED'],
  },
  'a1200-rev2b': {
    'Clocks': ['N$36062', 'N$34995', '28MHZ', 'SCLK', '14MHZ', '7MHZ', '_CDAC', 'CPUCLK', 'CCK', 'CCKQ', 'N$39568', 'N$25324'],
    'RED': ['N$38134', 'AR', 'RED'],
    'GREEN': ['N$38136', 'AG', 'GREEN'],
    'BLUE': ['N$38135', 'AB', 'BLUE'],
    '_HSYNC': ['_HSYNC', '_HSYNC'],
    '_VSYNC': ['_VSYNC', '_VSYNC'],
    '_CSYNC': ['_CSYNC', '_CSYNC_B', '_CSYNC'],
    'Keyboard': ['_KB_CLOCK', '_KB_DATA', '_KB_RESET'],
    'Audio left': ['ILEFT', 'N$36751', 'N$36750', 'N$36755', 'N$36738', 'AUDOUT', 'LEFT', 'N$36735', '_LED'],
    'Audio right': ['IRIGHT', 'N$36745', 'N$36748', 'N$36741', 'N$36758', 'N$36728', 'RIGHT', 'N$36752', 'N$36752', '_LED'],
  },
  'a2000-eatx-r31': {
    'Clocks': ['Net-(X1-OUT)', 'Net-(U109-I0d)', 'Net-(U109-Zc)', 'AgnusCLK', '7M', '_CDAC', 'C1', 'C3'],
    'RED': ['/Video/RED', 'Net-(CN202-Pad1)'],
    'GREEN': ['/Video/GREEN', 'Net-(CN202-Pad2)'],
    'BLUE': ['/Video/BLUE', 'Net-(CN202-Pad3)'],
    '_HSYNC': ['_HSYNC', 'Net-(J9004-A)', 'Net-(J9004-C)', 'Net-(EMI206-Pad1)', 'Net-(CN202-Pad13)'],
    '_VSYNC': ['_VSYNC', 'Net-(R203A1-Pad2)', 'Net-(EMI207-Pad1)', 'Net-(CN202-Pad14)'],
    '_CSYNC': ['_CSYNC', '/Video/_COMPSYNC'],
    'Keyboard': ['Net-(C260-Pad1)', '_KBCLK', '/Floppy and Parallel/_KBDATA', 'Net-(RN300-R3)', '_KBRST'],
    'Audio left': ['Net-(U200-LEFT)', 'RAWLEFT', 'Net-(C241-Pad2)', 'Net-(Q200-S)', 'Net-(U204A--)', 'AUDOUT', 'FLTLEFT', '_LED'],
    'Audio right': ['Net-(U200-RIGHT)', 'RAWRIGHT', 'Net-(C231-Pad2)', 'Net-(Q201-S)', 'Net-(U204B-+)', 'Net-(C233-Pad2)', 'FLTRIGHT', '_LED'],
  },
  'a2000-rev6a': {
    'Clocks': ['28M', '7M', '_CDAC', 'C1', 'C3'],
    'RED': ['RED'],
    'GREEN': ['GREEN'],
    'BLUE': ['BLUE'],
    '_HSYNC': ['_HSYNC'],
    '_VSYNC': ['_VSYNC'],
    '_CSYNC': ['_CSYNC', '_CSYNC'],
    'Keyboard': ['_KBCLK', '_KBDATA', '_KBRST'],
    'Audio left': ['LEFT', 'RAWLEFT', 'N$098', 'N$100', 'N$099', 'AUDOUT', 'FLTLEFT', '_LED'],
    'Audio right': ['RIGHT', 'RAWRIGHT', 'N$104', 'N$106', 'N$105', 'N$108', 'FLTRIGHT', '_LED'],
  },
  'a4000d-rev2': {
    'Clocks': ['N$48979', 'N$48980', 'C28M', 'C28P', 'SCLK', 'C14O', '7M', '_CDAC', 'C1', 'C3'],
    'CPU clock': ['N$38059', 'N$38058', 'N$41026', 'N$41029', 'N$38057', 'N$50563', 'CPUCLKA', 'CPUCLKB', 'N$50573', 'N$50574', 'CLK90A', 'CLK90B'],
    'RED': ['ARED', 'RED'],
    'GREEN': ['AGREEN', 'GREEN'],
    'BLUE': ['ABLUE', 'BLUE'],
    '_HSYNC': ['_HSYNC', '_HSYNC'],
    '_VSYNC': ['_VSYNC', '_VSYNC'],
    '_CSYNC': ['_CSYNC', 'N$55806', '_BCSYNC', '_CSYNC'],
    'Keyboard': ['N$46021', 'N$53427', '_KBCLK', 'N$46020', '_KBDAT', '_KBRST'],
    'Audio left': ['N$1586', 'RAWLEFT', 'N$1542', 'N$1584', 'N$54095', 'N$54109', 'N$32439', 'AUDOUT', 'FLTLEFT', 'N$54461', '_LED'],
    'Audio right': ['N$1533', 'RAWRIGHT', 'N$1525', 'N$1555', 'N$54111', 'N$54087', 'N$55100', 'N$55099', 'FLTRIGHT', 'N$54779', '_LED'],
  },
  'a4000t-rev4': {
    'Clocks': ['N$48979', 'N$66459', 'C28M', 'C28P', 'SCLK', 'C14O', '7M', '_CDAC', 'C1', 'C3'],
    'CPU clock': ['N$62250', 'NCR_CLK', 'N$62149', 'N$67961', 'N$69742', 'CPUCLKA', 'CPUCLKB', 'CPUCLKC', 'N$67960', 'N$62239', 'CLK90A', 'CLK90B'],
    'RED': ['ARED'],
    'GREEN': ['AGREEN'],
    'BLUE': ['ABLUE'],
    '_HSYNC': ['_HSYNC'],
    '_VSYNC': ['_VSYNC'],
    '_CSYNC': ['_CSYNC', 'N$59338', '_BCSYNC'],
    'Keyboard': ['N$68485', 'N$61865', '_KBCLK', 'N$68484', '_KBDAT', '_KBRST'],
    'Audio left': ['PAULA_L', 'RAWLEFT', 'FLTLEFT', '_LED'],
    'Audio right': ['PAULA_R', 'RAWRIGHT', 'FLTRIGHT', '_LED'],
  },
  'a500-rev8a': {
    'Clocks': ['N$9802', 'N$9801', 'N$9807', 'N$9808', '7MHZ', '7MHZ_A', '_CDAC', 'CCK', 'CCKQ'],
    'RED': ['N$7511', 'RED'],
    'GREEN': ['N$7535', 'GREEN'],
    'BLUE': ['N$7554', 'BLUE'],
    '_HSYNC': ['_HSYNC', '_HSYNC'],
    '_VSYNC': ['_VSYNC', '_VSYNC'],
    '_CSYNC': ['_CSYNC', 'N$7628', 'N$7537', '_CSYNC'],
    'Keyboard': ['N$12383', '_KBCLOCK', 'N$12382', '_KBDATA', '_KBRESET'],
    'Audio left': ['LEFT', 'N$7375', 'N$7405', 'N$7404', 'N$7403', 'N$7402', 'N$7417', 'N$7321', 'N$7310', '_LED'],
    'Audio right': ['RIGHT', 'N$7414', 'N$7413', 'N$7400', 'N$7340', 'N$7386', 'N$7339', 'N$7338', 'N$7319', '_LED'],
  },
  'a600-rev2a': {
    'Clocks': ['N$9802', 'N$13941', 'N$9807', 'N$13945', '14MHZ', '7MHZ', '7MHZ_A', '_CDAC', 'CCK', 'CCKQ', 'CCK_A', 'CCKQ_A'],
    'RED': ['N$18466', 'N$18536', 'N$18585', 'AR', 'RED'],
    'GREEN': ['N$18568', 'N$18567', 'N$18522', 'AG', 'GREEN'],
    'BLUE': ['N$18489', 'N$18562', 'N$18520', 'AB', 'BLUE'],
    '_HSYNC': ['_HSYNC', '_HSYNC'],
    '_VSYNC': ['_VSYNC', '_VSYNC'],
    '_CSYNC': ['_CSYNC', '_CSYNC_B', '_CSYNC'],
    'Keyboard': ['_KB_CLOCK', '_KB_DATA', '_KB_RESET'],
    'Audio left': ['LEFT', 'N$7405', 'N$7404', 'N$7403', 'N$13090', 'AUDOUT', 'N$15570', 'N$15572', 'N$15572', 'N$15572', '_LED'],
    'Audio right': ['RIGHT', 'N$7413', 'N$7400', 'N$7340', 'N$13088', 'N$7339', 'N$15567', 'N$15565', 'N$15565', 'N$15565', '_LED'],
  },
  'cd32-rev3': {
    'Clocks': ['N$21463', 'N$5042', 'N$5028', 'N$9404', '28MHZ', 'SCLK', '14MHZ', 'N$16190', 'N$16198', 'CPUCLK', 'CCK', 'CCKQ'],
    'RED': ['N$15001', 'AR', 'AR_EXT', 'N$4602'],
    'GREEN': ['N$15004', 'AG', 'AG_EXT', 'N$4603'],
    'BLUE': ['N$15000', 'AB', 'AB_EXT', 'N$4604'],
    '_HSYNC': ['_HSYNC'],
    '_VSYNC': ['_VSYNC'],
    '_CSYNC': ['_CSYNC'],
    'Keyboard': ['KBCLOCK', '_KB_CLOCK', '_KBDATA', '_KB_DATA'],
    'Audio left': ['ILEFT', 'A_LEFT', 'N$7634', 'N$15241', 'N$7649', 'N$19823', 'N$19808', 'N$17285', 'N$7620', 'N$21028', 'N$21027', '_LED'],
    'Audio right': ['IRIGHT', 'A_RIGHT', 'N$7632', 'N$15242', 'N$15804', 'N$19825', 'N$19809', 'N$17284', 'N$7611', 'N$21021', 'N$21022', '_LED'],
  },
  'cd32-rev4-1': {
    'Clocks': ['N$21463', 'N$5042', 'N$5028', 'N$9404', '28MHZ', 'SCLK', '14MHZ', 'N$16190', 'N$16198', 'CPUCLK', 'CCK', 'CCKQ'],
    'RED': ['N$15001', 'AR', 'AR_EXT', 'N$4602', 'B_AR', 'N$22696', 'N$22307'],
    'GREEN': ['N$15004', 'AG', 'AG_EXT', 'N$4603', 'B_AG', 'N$22694', 'N$22020'],
    'BLUE': ['N$15000', 'AB', 'AB_EXT', 'N$4604', 'B_AB', 'N$22692', 'N$22010'],
    '_HSYNC': ['_HSYNC'],
    '_VSYNC': ['_VSYNC'],
    '_CSYNC': ['_CSYNC', '_B_CSYNC', 'N$22040', 'N$22029'],
    'Keyboard': ['KBCLOCK', '_KB_CLOCK', '_KBDATA', '_KB_DATA'],
    'Audio left': ['ILEFT', 'A_LEFT', 'N$7634', 'N$15241', 'N$7649', 'N$19823', 'N$19808', 'N$17285', 'N$7620', 'N$21028', 'N$21027', '_LED'],
    'Audio right': ['IRIGHT', 'A_RIGHT', 'N$7632', 'N$15242', 'N$15804', 'N$19825', 'N$19809', 'N$17284', 'N$7611', 'N$21021', 'N$21022', '_LED'],
  },
  'reamiga-4000cr': {
    'Clocks': ['OSC_154 (28M)', '28M', 'C28M', 'C28O', 'SCLK', 'C14O', '7M', '_CDAC', 'C1', 'C3'],
    'CPU clock': ['OSC_104 (50M)', 'Unlabelled source net', 'Unlabelled source net', 'A12', 'Unlabelled source net', 'CLK90_SOURCE', 'CPUCLKA', 'CPUCLKB', 'Unlabelled source net', 'CPUCLK_SOURCE', 'CLK90A', 'CLK90B'],
    'RED': ['ARED', 'RED'],
    'GREEN': ['AGREEN', 'GREEN'],
    'BLUE': ['ABLUE', 'BLUE'],
    '_HSYNC': ['_HSYNC', '_HSYNC', '_HSYNC'],
    '_VSYNC': ['_VSYNC', '_VSYNC', '_VSYNC'],
    '_CSYNC': ['_CSYNC', 'Unlabelled source net', '_BCSYNC', '_CSYNC'],
    'Keyboard': ['_KBDAT', '_KBDAT', '_KBCLK', 'Unlabelled source net', '_KBDAT', '_KBRST'],
    'Audio left': ['LEFT', 'RAWLEFT', 'Unlabelled source net', 'Unlabelled source net', 'Unlabelled source net', 'Unlabelled source net', 'Unlabelled source net', 'Unlabelled source net', 'FLTLEFT', 'Unlabelled source net', '_LED'],
    'Audio right': ['RIGHT', 'RAWRIGHT', 'Unlabelled source net', 'Unlabelled source net', 'Unlabelled source net', 'Unlabelled source net', 'Unlabelled source net', 'Unlabelled source net', 'FLTRIGHT', 'Unlabelled source net', '_LED'],
  },
};
const LIMIT = 12;      // MAX_SELECTIONS in js/loupe.js
assert.equal(Number(/const MAX_SELECTIONS=(\d+)/.exec(fs.readFileSync(path.join(__dirname, '../../js/loupe.js'), 'utf8'))[1]), LIMIT);
assert.deepEqual(Object.keys(EXPECTED).sort(), fs.readdirSync(path.join(__dirname, '../../data')).sort(), 'every board has a reset circuit');
assert.deepEqual(Object.keys(OTHERS).sort(), Object.keys(EXPECTED).sort());

for (const [id, want] of Object.entries(EXPECTED)) {
  const board = loadBoard(id), rows = new Map(board.pads.map(p => [p.id, p])), net = p => board.canonicalTraceId(p.traceId);
  const pin = text => { const found = board.pads.filter(p => p.name + ' ' + /\d+/.exec(p.pinInfo)?.[0] === text); assert(found.length, `${id}: no ${text}`); return net(found[0]); };
  assert.deepEqual([...board.builtInCircuits].map(c => c.name), ['_RESET', ...Object.keys(OTHERS[id])], id);
  // What holds for every circuit: at most twelve nets, none twice, none ground or a supply, on pads that can be seen.
  const netsOf = ({ name, pads }) => {
    assert(pads.length && pads.length <= LIMIT, `${id} ${name}: ${pads.length} nets`);
    const all = pads.map(pad => net(rows.get(pad)));
    assert.equal(new Set(all).size, all.length, `${id} ${name}: a net is there twice`);
    pads.forEach((padId, i) => {
      const pad = rows.get(padId);
      assert(['TOP', 'BOT'].includes(pad.layer), `${id} ${name}: ${pad.id} cannot be seen from outside`);
      assert(board.svg.includes(`id="${pad.id}"`), `${id} ${name}: ${pad.id} is not in the artwork`);
      assert.equal(board.isGroundLine(all[i]), false, `${id} ${name}: net ${i + 1} is ground`);
      assert.doesNotMatch(board.signalName(pad), /^(VCC|\+5V|\+12V|-12V)$/, `${id} ${name}`);
    });
    return all;
  };
  for (const circuit of board.builtInCircuits.slice(1)) {
    netsOf(circuit);
    assert.deepEqual([...circuit.pads].map(pad => board.signalName(rows.get(pad))), OTHERS[id][circuit.name], `${id}: ${circuit.name}`);
  }
  const { pads } = board.builtInCircuits[0];
  assert.equal(pads.length, want.length, `${id}: ${pads.length} nets`);
  const nets = netsOf(board.builtInCircuits[0]);
  want.forEach((name, i) => {
    const pad = rows.get(pads[i]);
    if (name.includes(' = ')) for (const end of name.split(' = ')) assert.equal(pin(end), nets[i], `${id}: ${end} is not on net ${i + 1}`);
    else assert.equal(board.signalName(pad), name, `${id}: net ${i + 1}`);
  });
  // A source can have one net in pieces, and all of them belong here. The parallel port's reset pin is a net of its own:
  // it has the same name, but a resistor or filter is between them.
  const names = new Set(pads.map(pad => rows.get(pad).signal).filter(Boolean)), port = new Set(board.pads.filter(p => /^CN(7|350|550)$/.test(p.name)).map(net));
  assert.deepEqual([...new Set(board.pads.filter(p => names.has(p.signal) && !nets.includes(net(p)) && !port.has(net(p))).map(p => p.signal + ' ' + net(p)))], [], `${id}: pieces of a net are missing`);
  console.log(`PASS ${id}: ${board.builtInCircuits.length} circuits`);
}
