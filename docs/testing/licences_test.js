#!/usr/bin/env node
// Licences and notices check (#60). Static; no browser. It fails when:
// - LICENSE is not the unmodified GPL-3.0 text, or a copy in licenses/ differs from it;
// - the CC BY-SA 4.0 text is changed or missing, or package.json does not say GPL-3.0-or-later;
// - a registered board is in no shipped NOTICE.txt, or in more than one, has no row in
//   docs/provenance/LICENCES.md, or has a data-quality report without its source and terms;
// - the README lacks the Licences section or the statement about Commodore's original designs.
// It cannot tell whether a stated licence is right: that is checked by a person.
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(process.argv[2] || '.');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');
const GPL3 = '3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986';
const CC_BY_SA = '28a9529c7d0bb4dc51f4bf5c116a3d16ef247a052f7591466768ddf563fd1cf5';

for (const file of ['LICENSE', 'licenses/application/GPL-3.0.txt', 'licenses/a2000-eatx-r31/GPL-3.0.txt']) {
  assert.equal(sha256(read(file)), GPL3, `${file} is not the unmodified GPL-3.0 text`);
}
assert.equal(sha256(read('licenses/commodore-boards/CC-BY-SA-4.0.txt')), CC_BY_SA, 'The CC BY-SA 4.0 text has been changed');
assert.equal(JSON.parse(read('package.json')).license, 'GPL-3.0-or-later', 'package.json: wrong licence');
assert.match(read('licenses/application/NOTICE.txt'), /GPL-3\.0-or-later/);

const context = { window: {} };
vm.runInNewContext(read('js/board-registry.js'), context);
const boards = context.window.PCB_BOARD_REGISTRY.map(board => board.id);
assert.ok(boards.length, 'No registered boards found');

const notices = fs.readdirSync(path.join(root, 'licenses'), { withFileTypes: true }).filter(entry => entry.isDirectory())
  .map(entry => ({ folder: entry.name, text: read(`licenses/${entry.name}/NOTICE.txt`) }));
const table = read('docs/provenance/LICENCES.md');
// What each notice's boards must say in their data-quality reports.
const REPORT_TERMS = {
  'commodore-boards': ['CC BY-SA 4.0', 'Chris (Scrat)', 'benur75', 'licenses/commodore-boards'],
  'a2000-rev6a': ['CC0-1.0', 'Floppie209', 'benur75', 'licenses/a2000-rev6a'],
  'a2000-eatx-r31': ['GPL-3.0', 'jasonsbeer', 'licenses/a2000-eatx-r31'],
  'reamiga-4000cr': ['John Hertell and Róbert Tihanyi', 'AmigaKit is not allowed to sell', 'must stay open', 'licenses/reamiga-4000cr']
};
for (const board of boards) {
  const covering = notices.filter(notice => notice.text.includes(`data/${board}/`)).map(notice => notice.folder);
  assert.equal(covering.length, 1, `${board}: must be in exactly one licenses/*/NOTICE.txt, found ${covering.length}`);
  const row = table.split('\n').find(line => line.startsWith('|') && line.includes(`\`${board}\``));
  assert.ok(row && row.includes(`licenses/${covering[0]}/`), `${board}: no row with its notice in docs/provenance/LICENCES.md`);
  const script = `js/data-quality/data-quality-${board}.js`;
  if (!fs.existsSync(path.join(root, script))) continue;
  const report = read(script), terms = REPORT_TERMS[covering[0]];
  assert.ok(terms, `${covering[0]}: add what its reports must say to REPORT_TERMS`);
  for (const text of ['id="source-and-licence"', ...terms]) assert.ok(report.includes(text), `${script}: its source and licence section lacks ${text}`);
}

const readme = read('README.md');
assert.match(readme, /^## Licences$/m, 'README: no Licences section');
for (const text of ['unofficial project', "do not cover Commodore's original board designs", 'claims no rights in those designs']) {
  assert.ok(readme.includes(text), `README: the statement lacks "${text}"`);
}
for (const { folder } of notices) assert.ok(readme.includes(`licenses/${folder}/`), `README: licenses/${folder}/ is not in the Licences table`);
console.log(`PASS licences and notices (issue #60): ${boards.length} boards, ${notices.length} notices`);
