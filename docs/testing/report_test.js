'use strict';
// The report of a repair project (issue #284): what is in the file, what is left out, and that a name or a note can never
// become HTML in it. No browser.
const assert = require('assert');
const fs = require('fs');
const appScript = require('../../scripts/app_script.js');
const window = {};
for (const file of ['backup-format', 'repair-records', 'report', 'board-registry']) appScript(`js/${file}.js`, window);
const R = window.PCBReport, day = (at, time) => at.slice(0, 10) + (time ? ', ' + at.slice(11, 16) : '');
const at = n => new Date(Date.UTC(2026, 11, 20, 10, n)).toISOString();
const HOSTILE = '</td></table><script>alert(1)</script><img src=x onerror=alert(1)>"\'`&amp;';
const U1 = { id: 'U1', pads: ['p1'] }, refs = { pads: [], nets: [], components: [] };
const entry = (id, type, n, details, note = '', own = refs) => ({ id, type, createdAt: at(n), refs: own, note, details: { updates: null, withdrawn: false, ...details } });

function made({ text = 'plain', chosen = {}, history, tests, name = text, ics } = {}) {
  history = history || [
    entry('f1', 'fault', 1, { kind: 'Open circuit', where: text, open: true }, text), entry('f2', 'fault', 2, { kind: 'Lifted pad', where: 'U7', open: true }),
    entry('r1', 'repair', 3, { kind: 'Wire link', where: text, fixes: 'f1' }, text), entry('c1', 'component', 4, { label: text, condition: 'Bad', fitted: 'Replaced' }, text, { ...refs, components: [U1] }),
    entry('n1', 'note', 5, {}, text), entry('n2', 'note', 6, { updates: 'n1', withdrawn: true }, text), entry('n3', 'note', 7, {}, 'kept note ' + text)];
  tests = tests || [
    { at: at(8), name: text, what: text, result: 'pass', retest: false, remark: '', note: text, withdrawnAt: null }, { at: at(9), name: 'B', what: 'U1 pin 1 to U2 pin 1', result: 'fail', retest: false, remark: '', note: '', withdrawnAt: null },
    { at: at(10), name: 'C', what: 'Whole net, 3 pads', result: 'pass', retest: true, remark: '', note: '', withdrawnAt: null }, { at: at(11), name: 'Taken back', what: 'x', result: 'pass', retest: false, remark: '', note: '', withdrawnAt: at(12) }];
  ics = ics || [{ name: text, total: 14, verified: 12, full: 7, failed: ['4 (' + text + ')', '5'], untested: 1, retest: 0, at: at(13) }, { name: 'U9', total: 2, verified: 2, full: 2, failed: [], untested: 0, retest: 0, at: at(14) }];
  const of = { ics, name, board: 'Amiga 600', credit: 'Artwork: someone', createdAt: at(0), madeAt: at(20), version: 'v9.9', counts: { verified: 1, failed: 1, retest: 1 }, tests, events: [{ at: at(0), text: 'Project created' }], records: window.PCBRepairRecords.current(history), lines: window.PCBRepairRecords.lines(history) };
  const all = Object.fromEntries(Object.keys(R.SECTIONS).map(one => [one, true]));
  return R.toHtml(R.build(of, { ...all, ...chosen }, day), `${name}: repair report`, { TOP: 'data:image/png;base64,AA', BOT: 'data:image/png;base64,BB' });
}
const words = html => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, '|').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/[|\s]*\|[|\s]*/g, '|');
const tags = html => [...html.matchAll(/<\/?([a-z0-9]+)/gi)].map(m => m[1].toLowerCase());

const tests = {
  'a hostile name or note is only ever text'() {
    const plain = made(), hostile = made({ text: HOSTILE });
    assert.deepEqual(tags(hostile), tags(plain), 'the text has added or closed an element');
    const allowed = new Set(['html', 'head', 'meta', 'title', 'style', 'body', 'article', 'h1', 'h2', 'h3', 'p', 'br', 'span', 'b', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img']);
    assert.deepEqual(tags(hostile).filter(tag => !allowed.has(tag)), []);
    assert(words(hostile).split(HOSTILE).length > 12, 'and the text is still there to read');
    // Every attribute is one of the report's own.
    for (const [, name, value] of hostile.replace(/<style>[\s\S]*?<\/style>/, '').matchAll(/<[a-z0-9]+[^>]*?\s([a-z-]+)="([^"]*)"/gi)) assert(!/^on/i.test(name) && !value.includes('alert'), name + '=' + value);
  },
  'the file blocks scripts and the network, and links to nothing'() {
    const html = made(), policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
    assert.equal(policy, "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
    assert(html.indexOf('Content-Security-Policy') < html.indexOf('<title>'), 'the policy comes before anything it applies to');
    assert(!/<script|<link|<a |href=|url\(|@import|https?:/i.test(html)); assert.deepEqual([...html.matchAll(/src="([^",]+)/g)].map(m => m[1]), ['data:image/png;base64', 'data:image/png;base64']);
  },
  'what each section says'() {
    const text = words(made());
    for (const part of ['ICs tested pin by pin|IC|Pins verified|Failed pins|Still to test|Last test|plain|12 of 14, 7 on the whole net|4 (plain), 5|1 untested|2026-12-20,|10:13|U9|2 of 2, all on the whole net|None|None|2026-12-20,|10:14|', '1|test passed|1|failed|1|to retest|1|open fault|1|fixed', 'Open faults|Fault|Where|Found|Note|Lifted pad|U7|2026-12-20,|10:02|', 'Repairs|Date|Repair|Done to|Note|2026-12-20,|10:03|Wire link|Fixed open circuit|plain|plain|', '|plain|Bad|Replaced|2026-12-20,|10:04|plain|',
      'B|U1 pin 1 to U2 pin 1|FAIL|', 'C|Whole net, 3 pads|Retest|', 'Notes|2026-12-20,|10:07|kept note plain|History', 'Test withdrawn: Taken back, x|', 'Note withdrawn: plain|', 'Repair (fixed open circuit): Wire link, plain|', 'Component (bad): plain, Replaced|', 'Project created|', 'Artwork: someone', 'The app does not measure anything', 'Amiga PCB Workbench v9.9', 'cannot be imported']) assert(text.includes(part), part + '\n' + text);
    assert(!/Taken back/.test(text.slice(text.indexOf('Continuity tests'), text.indexOf('Notes|'))), 'a withdrawn test is only in the history');
    const history = [...text.slice(text.indexOf('History|')).matchAll(/10:(\d\d)/g)].map(m => +m[1]); assert.deepEqual(history, [...history].sort((a, b) => b - a), 'the newest first');
  },
  'a section that is not wanted is left out'() {
    const heads = { faults: 'Open faults', parts: 'Components checked', tests: 'Continuity tests', notes: 'Notes', history: 'History', pictures: 'Verified copper' };
    for (const [name, head] of Object.entries(heads)) { const html = made({ chosen: { [name]: false } }); for (const [other, own] of Object.entries(heads)) assert.equal(new RegExp('<h2>' + own).test(html), other !== name, name + ' ' + own); assert.equal(/<img/.test(html), name !== 'pictures'); }
  },
  'an empty project makes a report too'() { const text = words(made({ history: [], tests: [], ics: [] })); assert.equal(text.split('None.').length, 6); assert(!text.includes('ICs tested'), 'no table of ICs without any'); assert(text.includes('0|open faults')); },
  'the file is named after the project'() {
    assert.deepEqual(['No green on screen', '../../<b>x</b>:*?', '\u202e...', 'Amiga \u00c9t\u00e9', 'x'.repeat(200)].map(name => R.fileName(name).length > 70 ? 'long' : R.fileName(name)), ['no-green-on-screen-report.html', 'b-x-b-report.html', 'repair-report.html', 'amiga-\u00e9t\u00e9-report.html', 'long'].map((n, i) => i === 4 ? R.fileName('x'.repeat(200)).length > 70 ? 'long' : 'x'.repeat(60) + '-report.html' : n));
  },
  'every board says whose artwork its pictures are, as the licence table does'() {
    const table = fs.readFileSync('docs/provenance/LICENCES.md', 'utf8');
    assert.deepEqual(Object.keys(window.PCB_BOARD_CREDITS).sort(), window.PCB_BOARD_REGISTRY.map(b => b.id).sort().slice());
    for (const { id } of window.PCB_BOARD_REGISTRY) { const row = table.split(/\r?\n/).find(line => line.includes('`' + id + '`')), first = row.split('|')[3].trim().split(/,|\s\(| and /)[0]; assert(window.PCB_BOARD_CREDITS[id].includes(first), id + ': ' + first); }
  },
};
for (const [name, run] of Object.entries(tests)) { run(); console.log('PASS ' + name); }
