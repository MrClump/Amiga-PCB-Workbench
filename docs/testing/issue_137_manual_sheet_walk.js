'use strict';
// Issue #137: walks the owner's manual test spreadsheet for the favicon, as worded, in real (headless) browsers,
// on v0.17.02 and on the new version, both opened from disk, and checks each expected result.
// It fills the spreadsheet's Automated columns; it is not part of `npm test`.
//
// A headless browser has no tab strip, so it cannot show which icon a tab displays. What it can prove is that
// each page names the icons in its <head> and that every named icon file loads and decodes from disk at the
// expected size. Seeing the Boing Ball on the tab is left to the owner's own checks in the spreadsheet.
// In the v0.17.02 columns a pass means the release behaviour (no favicon) was seen, as in the spreadsheet.
//
// Usage, from the repository root:
//   mkdir <release dir> && git archive v0.17.02 | tar -x -C <release dir>
//   node docs/testing/issue_137_manual_sheet_walk.js <release dir> [new version dir, default .] [--browsers=firefox,chromium]

const path = require('node:path');
const { pathToFileURL } = require('node:url');
const playwright = require('playwright');

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
if (!args[0]) { console.error('Usage: node docs/testing/issue_137_manual_sheet_walk.js <release dir> [new version dir]'); process.exit(2); }
const versions = { release: path.resolve(args[0]), branch: path.resolve(args[1] || '.') };
const browsers = (process.argv.find(a => a.startsWith('--browsers=')) || '--browsers=firefox,chromium').split('=')[1].split(',');

// What the new version's pages must name and load: rel, file and decoded size.
const ICONS = [
  { rel: 'icon', file: 'assets/favicon-32.png', size: '32x32' },
  { rel: 'icon', file: 'assets/favicon.svg', size: '1254x1254' },
  { rel: 'apple-touch-icon', file: 'assets/apple-touch-icon.png', size: '180x180' }
];
// The console line the spreadsheet gives for checks 1-6, and what it must list on each version.
const LINE = `[...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map(l => l.getAttribute('href'))`;
const LISTED = { release: [], branch: ICONS.map(i => i.file) };
const A600_STATUS = '586 components · 5,844 pads/vias · 660 trace records';

// Check rows as the spreadsheet numbers them. board: the Board menu entry; report: open its Data quality report.
const CHECKS = [
  { id: 1, board: 'a600-rev2a', report: false, what: 'App tab (index.html)' },
  { id: 2, board: 'a600-rev2a', report: true, what: 'A600 Rev 2A data quality report' },
  { id: 3, board: 'a1200-rev1d1', report: true, what: 'A1200 Rev 1D.1 data quality report' },
  { id: 4, board: 'cd32-rev3', report: true, what: 'CD32 Rev 3 data quality report' },
  { id: 5, board: 'cd32-rev4-1', report: true, what: 'CD32 Rev 4.1 data quality report' },
  { id: 6, board: 'a2000-rev6a', report: true, what: 'A2000 Remake Rev 1.7 data quality report' }
];

// Lists the page's icon links and loads each one as an image, as the browser would for the tab.
function iconsOf(page) {
  return page.evaluate(async () => {
    const links = [...document.head.querySelectorAll('link')].filter(l => /\b(icon|apple-touch-icon)\b/i.test(l.rel));
    const out = [];
    for (const link of links) {
      const image = new Image();
      image.src = link.href;
      let size = 'failed to load';
      try { await image.decode(); size = image.naturalWidth + 'x' + image.naturalHeight; } catch (e) { /* recorded as failed */ }
      out.push({ rel: link.rel, file: link.getAttribute('href'), size });
    }
    return out;
  });
}

// Pass: the console line lists what the spreadsheet expects, and (new version) every icon also loads at its size.
function judge(version, listed, icons) {
  const listedOk = JSON.stringify(listed) === JSON.stringify(LISTED[version]);
  const loadedOk = version === 'release' ? icons.length === 0 : JSON.stringify(icons) === JSON.stringify(ICONS);
  const detail = 'console line: ' + JSON.stringify(listed) + (icons.length ? ' | loaded: ' + icons.map(i => i.file + ' ' + i.size).join('; ') : '');
  return { pass: listedOk && loadedOk, detail };
}

async function walk(browserName, version, root) {
  const browser = await playwright[browserName].launch({ headless: true });
  const engine = browserName + ' ' + browser.version();
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const settle = () => page.waitForFunction(() => /components|Unable/.test(document.getElementById('status')?.textContent || ''), null, { timeout: 60000 });
  const results = [];

  await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
  await settle();
  for (const check of CHECKS) {
    if (await page.locator('#boardSelect').inputValue() !== check.board) {
      await Promise.all([page.waitForEvent('load'), page.selectOption('#boardSelect', check.board)]);
      await settle();
    }
    let target = page;
    if (check.report) {
      [target] = await Promise.all([context.waitForEvent('page'), page.click('#qualityReportLink')]);
      await target.waitForLoadState('load');
    }
    results.push({ id: check.id, what: check.what, ...judge(version, await target.evaluate(LINE), await iconsOf(target)) });
    if (target !== page) await target.close();
  }

  // Check 7, control: the A600 board still loads as in the release.
  await Promise.all([page.waitForEvent('load'), page.selectOption('#boardSelect', 'a600-rev2a')]);
  await settle();
  const status = await page.locator('#status').textContent();
  results.push({ id: 7, what: 'A600 board loads (control)', pass: status.startsWith(A600_STATUS) && errors.length === 0, detail: status + (errors.length ? ' | ' + errors.join(' | ') : '') });

  await browser.close();
  return { engine, results };
}

(async () => {
  let failures = 0;
  for (const browserName of browsers) {
    for (const [version, root] of Object.entries(versions)) {
      const { engine, results } = await walk(browserName, version, root);
      console.log('\n' + engine + ' — ' + version + ' (' + root + ')');
      for (const r of results) {
        console.log('  ' + (r.pass ? 'PASS' : 'FAIL') + '  ' + r.id + '. ' + r.what + ' — ' + r.detail);
        if (!r.pass) failures++;
      }
    }
  }
  console.log('\n' + (failures ? failures + ' check(s) failed' : 'All checks passed'));
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
