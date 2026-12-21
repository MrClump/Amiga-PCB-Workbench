'use strict';
// Issue #130: walks the owner's manual test spreadsheet step by step, as worded, in real (headless) browsers,
// on v0.17.02 and on the new version, both opened from disk, and checks each expected result.
// It fills the spreadsheet's Automated columns; it is not part of `npm test`.
//
// Firefox runs checks 1-12; Chromium runs checks 13-18, each in a fresh browser profile.
// In the v0.17.02 columns a pass means the bug (or the unchanged behaviour) was seen, as in the spreadsheet.
//
// Usage, from the repository root:
//   mkdir <release dir> && git archive v0.17.02 | tar -x -C <release dir>
//   node docs/testing/issue_130_manual_sheet_walk.js <release dir> [new version dir, default .] [--browsers=firefox,chromium]

const path = require('node:path');
const { pathToFileURL } = require('node:url');
const playwright = require('playwright');

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
if (!args[0]) { console.error('Usage: node docs/testing/issue_130_manual_sheet_walk.js <release dir> [new version dir]'); process.exit(2); }
const versions = { release: path.resolve(args[0]), branch: path.resolve(args[1] || '.') };
const browsers = (process.argv.find(a => a.startsWith('--browsers=')) || '--browsers=firefox,chromium').split('=')[1].split(',');

// The console lines the spreadsheet gives (S1-S6 on its Setup sheet).
const S1 = "indexedDB.open('amiga-pcb-prowler', 2)";
const S2 = "localStorage.setItem('amiga-pcb-prowler:v1:preferences:broken', 'null')";
const S3 = "localStorage.setItem('amiga-pcb-prowler:v1:preferences:garbled', '{not json')";
const S4 = "localStorage.setItem('amiga-pcb-prowler:v1:boardViews:a600-rev2a', 'null')";
const S5 = "['broken', 'garbled'].forEach(k => localStorage.removeItem('amiga-pcb-prowler:v1:preferences:' + k))";
const S6 = "Object.keys(localStorage).filter(k => k.startsWith('amiga-pcb-prowler:')).forEach(k => localStorage.removeItem(k)); indexedDB.deleteDatabase('amiga-pcb-prowler')";

const A600 = '586 components · 5,844 pads/vias · 660 trace records';
const CD32 = '639 components · 5,913 pads/vias · 739 trace records';
const SETTINGS_ONLY = ' · Settings-only storage';
const NULL_ERROR = {
  firefox: 'Unable to initialise local application storage: can\'t access property "key", record is null',
  chromium: "Unable to initialise local application storage: Cannot read properties of null (reading 'key')"
};
const URI_ERROR = { firefox: 'malformed URI sequence', chromium: 'URI malformed' };
const WARN_NULL = 'Workbench ignored a stored preferences record that is not an object.';
const WARN_UNREADABLE = 'Workbench ignored an unreadable stored preferences record.';
const WARN_LISTING = 'Workbench local preference listing failed.';

async function walk(browserName, version, root) {
  const browser = await playwright[browserName].launch({ headless: true });
  const engine = browserName + ' ' + browser.version();
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
  let msgs = [];
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') msgs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => msgs.push('pageerror: ' + e.message));
  const index = pathToFileURL(path.join(root, 'index.html')).href;
  const dq = pathToFileURL(path.join(root, 'data-quality.html')).href;
  const results = [];
  const bug = version === 'release';

  const settle = async () => {
    await page.waitForFunction(() => /components|Unable/.test(document.getElementById('status')?.textContent || ''), null, { timeout: 60000 });
    await page.waitForTimeout(800);
  };
  const state = () => page.evaluate(() => ({
    board: window.PCB_BOARD?.manifest?.id || null,
    status: document.getElementById('status')?.textContent || '',
    colour: document.getElementById('pcbColour')?.value,
    side: document.getElementById('layer_bot')?.getAttribute('visibility') === 'visible' ? 'Bottom' : 'Top',
    viewBox: document.getElementById('pcbSvg')?.getAttribute('viewBox') || null,
    // The board's fit view: the whole source canvas on v0.17.02, the outline plus a margin since #64.
    fitViewBox: (v => v ? [v.x, v.y, v.width, v.height].join(' ') : null)(window.PCB_BOARD?.manifest?.viewBox)
  }));
  const f5 = async () => { await page.reload(); await settle(); };
  const paste = async (...lines) => { for (const line of lines) { await page.evaluate(line); await page.waitForTimeout(500); } };
  const chooseBoard = async id => { await page.locator('#boardSelect').selectOption(id); await page.waitForTimeout(500); await page.waitForLoadState('load'); await settle(); };
  const has = text => msgs.some(m => m.includes(text));
  const record = (check, conditions, evidence) => {
    const failed = Object.entries(conditions).filter(([, ok]) => !ok).map(([name]) => name);
    results.push({ check, engine, version, result: failed.length ? 'Fail' : 'Pass', failed, evidence, console: msgs });
    msgs = [];
  };
  const bottomAndZoom = async () => {
    await page.locator('#back').click();
    await page.locator('#zoomIn').click();
    await page.locator('#zoomIn').click();
    await page.waitForTimeout(800);
  };

  if (browserName === 'firefox') {
    await page.goto(index); await settle();
    let s = await state(); const fitted = s.viewBox;
    record(1, { 'A600 loaded': s.board === 'a600-rev2a', 'status reads the counts only': s.status === A600 }, s);

    await page.locator('#pcbColour').selectOption('black'); await bottomAndZoom(); await f5();
    s = await state(); const zoomed = s.viewBox;
    record(2, { 'colour Black': s.colour === 'black', 'Bottom side': s.side === 'Bottom', 'still zoomed in': zoomed !== fitted }, s);

    await chooseBoard('a1200-rev1d1'); const a1200 = await state();
    await chooseBoard('a600-rev2a'); s = await state();
    record(3, { 'A1200 loaded': a1200.board === 'a1200-rev1d1', 'A1200 Top': a1200.side === 'Top', 'A1200 Black': a1200.colour === 'black',
      'A600 Bottom': s.side === 'Bottom', 'A600 still zoomed': s.viewBox === zoomed, 'A600 Black': s.colour === 'black' }, { a1200, a600: s });

    await paste(S1); await f5(); s = await state();
    record(4, { 'status ends Settings-only storage': s.status.endsWith(SETTINGS_ONLY) }, s);

    await page.locator('#pcbColour').selectOption('black'); await page.waitForTimeout(500); await f5(); s = await state();
    record(5, { 'colour Black': s.colour === 'black', 'status ends Settings-only storage': s.status.endsWith(SETTINGS_ONLY) }, s);
  } else {
    await page.goto(index); await settle();
    await paste(S1); await f5();
    await page.locator('#pcbColour').selectOption('black'); await page.waitForTimeout(500); await f5();
    const s = await state();
    record(13, { 'status ends Settings-only storage': s.status.endsWith(SETTINGS_ONLY), 'colour Black': s.colour === 'black' }, s);
  }
  const n = browserName === 'firefox' ? { null: 6, garbled: 7, view: 8, uri: 10, clean: 12 } : { null: 14, garbled: 15, view: 16, uri: 17, clean: 18 };

  await paste(S2); await f5(); let s = await state();
  record(n.null, bug
    ? { 'no board drawn': s.board === null, 'status shows the startup error': s.status === NULL_ERROR[browserName] }
    : { 'A600 loaded': s.board === 'a600-rev2a', 'colour Black': s.colour === 'black', 'status ends Settings-only storage': s.status.endsWith(SETTINGS_ONLY), 'warning logged': has(WARN_NULL) }, s);

  await paste(S5, S3); await f5(); s = await state();
  record(n.garbled, bug
    ? { 'board loads': s.board === 'a600-rev2a', '"listing failed" warning': has(WARN_LISTING) }
    : { 'board loads': s.board === 'a600-rev2a', 'colour Black': s.colour === 'black', '"ignored an unreadable" warning': has(WARN_UNREADABLE), 'no "listing failed" warning': !has(WARN_LISTING) }, s);

  await bottomAndZoom(); await paste(S5, S4); await f5(); s = await state();
  record(n.view, { 'A600 loaded': s.board === 'a600-rev2a', 'Top side': s.side === 'Top', 'whole board': s.viewBox === s.fitViewBox, 'colour Black': s.colour === 'black', 'no error in status': !s.status.includes('Unable') }, s);

  if (browserName === 'firefox') {
    await chooseBoard('cd32-rev4-1'); const cd32 = await state();
    await chooseBoard('a600-rev2a'); s = await state();
    record(9, { 'CD32 status': cd32.status === CD32 + SETTINGS_ONLY, 'CD32 Black': cd32.colour === 'black',
      'A600 Settings-only': s.status.endsWith(SETTINGS_ONLY), 'A600 Black': s.colour === 'black' }, { cd32, a600: s });
  }

  // "Click Data quality report, add #%E0 to the address, press Enter, then F5."
  await page.goto(dq); await page.waitForTimeout(800); msgs = [];
  await page.goto(dq + '#%E0'); await page.reload(); await page.waitForTimeout(1500);
  const shown = await page.evaluate(() => document.getElementById('report')?.textContent.includes('Dataset totals'));
  const uriError = msgs.some(m => m.includes(URI_ERROR[browserName]));
  record(n.uri, bug ? { 'report shown': shown, 'URIError in console': uriError } : { 'report shown': shown, 'no console error': !msgs.some(m => m.startsWith('error') || m.startsWith('pageerror')) }, { shown });

  if (browserName === 'firefox') {
    await page.goto(dq + '#line-LINE9'); await page.reload(); await page.waitForTimeout(1500);
    const row = await page.evaluate(() => { const e = document.getElementById('line-LINE9'); const r = e?.getBoundingClientRect(); return e && { text: e.textContent, top: Math.round(r.top) }; });
    record(11, { 'LINE9 row found': Boolean(row), 'LINE9 row is U13 pin 2 (PD7)': Boolean(row?.text.includes('U13') && row.text.includes('2 (PD7)')), 'row at top of window': Boolean(row && Math.abs(row.top) <= 2) }, row);
  }

  await page.goto(index); await settle(); msgs = [];
  await paste(S6); await page.waitForTimeout(500); await f5(); s = await state();
  record(n.clean, { 'A600 loaded': s.board === 'a600-rev2a', 'colour Green': s.colour === 'green', 'Top side': s.side === 'Top', 'whole board': s.viewBox === s.fitViewBox, 'status reads the counts only': s.status === A600 }, s);

  await browser.close();
  return results;
}

(async () => {
  const all = [];
  for (const browserName of browsers) for (const [version, root] of Object.entries(versions)) all.push(...await walk(browserName, version, root));
  all.sort((a, b) => a.check - b.check || a.version.localeCompare(b.version));
  for (const r of all) console.log(`check ${String(r.check).padStart(2)}  ${r.version.padEnd(7)}  ${r.engine.padEnd(18)}  ${r.result}${r.failed.length ? '  failed: ' + r.failed.join('; ') : ''}`);
  if (process.argv.includes('--json')) console.log(JSON.stringify(all, null, 1));
  const failed = all.filter(r => r.result === 'Fail').length;
  console.log(`\n${all.length} results, ${failed} failed`);
  if (failed) process.exitCode = 1;
})().catch(error => { console.error('Walk FAILED:', error.stack || error.message); process.exitCode = 1; });
