'use strict';
// Issue #130 (security audit #127, findings F3 and F4). Simulated DOM in Node: no browser.
// F3: corrupt records in the localStorage/sessionStorage fallback must not stop startup or hide valid records.
// F4: a malformed data-quality URL fragment such as #%E0 must not throw.
// Usage: node docs/testing/storage_corrupt_records_test.js [repository root]

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(process.argv[2] || '.');
const storageSource = fs.readFileSync(path.join(root, 'js/storage.js'), 'utf8');
const bootstrapSource = fs.readFileSync(path.join(root, 'js/bootstrap.js'), 'utf8');
const PREFIX = 'amiga-pcb-prowler:v1:';

// A Web Storage stand-in that keeps keys in insertion order, so "before" and "after" are well defined.
function makeWebStorage(entries) {
  const map = new Map(entries);
  return {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(key); },
    dump() { return new Map(map); }
  };
}

const warnings = [];
function makeWindow(storageName, entries) {
  const webStorage = makeWebStorage(entries);
  const blocked = { get length() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const window = {
    indexedDB: undefined,
    localStorage: storageName === 'localStorage' ? webStorage : blocked,
    sessionStorage: storageName === 'sessionStorage' ? webStorage : blocked,
    console: { warn: (...args) => warnings.push(args.map(String).join(' ')), error: (...args) => { throw new Error('console.error: ' + args.join(' ')); }, log() {} }
  };
  window.window = window;
  return { window, webStorage };
}

function loadStorage(window) {
  const context = vm.createContext(window);
  vm.runInContext(storageSource, context, { filename: 'js/storage.js' });
  return window.PCBStorage;
}

const pref = (key, value) => [PREFIX + 'preferences:' + encodeURIComponent(key), JSON.stringify({ key, value, schemaVersion: 1 })];
const view = (boardId, value) => [PREFIX + 'boardViews:' + encodeURIComponent(boardId), value];

// The corrupt values the issue lists: null, not JSON, an array, a number and a string.
const corruptValues = {
  'null': 'null',
  'non-JSON': '{not json',
  'array': '[1,2,3]',
  'number': '42',
  'string': '"text"'
};
// Records that are objects but not usable preferences.
const unusablePreferences = {
  'no key': JSON.stringify({ value: 'x' }),
  'numeric key': JSON.stringify({ key: 7, value: 'x' })
};

let checks = 0;

async function corruptPreferenceCases(storageName) {
  for (const [label, raw] of Object.entries({ ...corruptValues, ...unusablePreferences })) {
    const entries = [
      pref('theme', 'green'),
      [PREFIX + 'preferences:corrupt-' + encodeURIComponent(label), raw],
      pref('lastBoardId', 'a500-rev8a'),
      ['unrelated-key', 'null']
    ];
    // Corrupt record first, in the middle (above) and last.
    for (const order of [[1, 0, 2, 3], [0, 1, 2, 3], [0, 2, 3, 1]]) {
      const { window } = makeWindow(storageName, order.map(i => entries[i]));
      const storage = loadStorage(window);
      const info = await storage.init();
      assert.equal(info.mode, storageName, label + ': fallback mode');
      const preferences = await storage.getPreferences();
      assert.deepEqual(JSON.parse(JSON.stringify(preferences)), { theme: 'green', lastBoardId: 'a500-rev8a' },
        storageName + ' ' + label + ' at position ' + order.indexOf(1) + ': valid preferences must survive');
      const all = await storage.getAll('preferences');
      assert.ok(all.every(record => record && typeof record === 'object' && !Array.isArray(record)), label + ': getAll returns only objects');
      // getPreference looks a record up by its storage key, so only non-object records need a fallback there.
      if (label in corruptValues) {
        assert.equal(await storage.getPreference('corrupt-' + label, 'fallback'), 'fallback', label + ': getPreference falls back');
        assert.equal(await storage.get('preferences', 'corrupt-' + label), null, label + ': get returns null for a non-object record');
        checks += 2;
      }
      checks += 2;
    }
  }
}

async function corruptBoardViewCases(storageName) {
  for (const [label, raw] of Object.entries(corruptValues)) {
    const { window } = makeWindow(storageName, [view('a600-rev2a', raw), view('a1200-rev1d1', JSON.stringify({ boardId: 'a1200-rev1d1', side: 'BOT' }))]);
    const storage = loadStorage(window);
    await storage.init();
    assert.equal(await storage.getBoardView('a600-rev2a'), null, storageName + ' ' + label + ': corrupt board view reads as null');
    assert.equal((await storage.getBoardView('a1200-rev1d1')).side, 'BOT', label + ': valid board view still reads');
    assert.equal(await storage.getBoardView('a500-rev8a'), null, label + ': missing board view still reads as null');
    const views = await storage.getAll('boardViews');
    assert.deepEqual([...views].map(v => v.boardId), ['a1200-rev1d1'], label + ': board view listing skips the corrupt record');
    checks += 4;
  }
}

// A minimal document for js/bootstrap.js: it reads #status and body.dataset, and appends the board-loader script.
async function bootstrapCase(storageName, entries) {
  const { window } = makeWindow(storageName, entries);
  loadStorage(window);
  const status = { textContent: '' };
  const appended = [];
  window.PCB_BOARD_REGISTRY = [{ id: 'a600-rev2a' }, { id: 'a500-rev8a' }];
  window.location = { search: '', href: 'file:///index.html' };
  window.URLSearchParams = URLSearchParams;
  window.URL = URL;
  window.history = { state: null, replaceState() {} };
  window.document = {
    getElementById: id => id === 'status' ? status : null,
    body: { dataset: {}, appendChild: node => appended.push(node) },
    createElement: tag => ({ tagName: tag })
  };
  // bootstrap.js uses console.error only on failure; make that fail the test with its message.
  window.console.error = (...args) => { throw new Error('Startup failed: ' + args.map(a => a && a.message || String(a)).join(' ')); };
  vm.runInContext(bootstrapSource, vm.createContext(window), { filename: 'js/bootstrap.js' });
  for (let i = 0; i < 20 && !appended.length && !status.textContent; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(status.textContent, '', storageName + ': startup reported an error: ' + status.textContent);
  assert.equal(appended.length, 1, storageName + ': board loader script was not appended');
  assert.equal(appended[0].src, 'js/board-loader.js');
  checks += 3;
  return window;
}

async function bootstrapCases(storageName) {
  // The reported case: a stored null preference stopped the board from loading.
  const window = await bootstrapCase(storageName, [
    [PREFIX + 'preferences:broken', 'null'],
    pref('lastBoardId', 'a500-rev8a'),
    [PREFIX + 'preferences:garbled', '{not json'],
    pref('theme', 'green'),
    view('a500-rev8a', '[1,2]')
  ]);
  assert.equal(window.document.body.dataset.pcbBoard, 'a500-rev8a', 'remembered board survives a corrupt record');
  assert.deepEqual(JSON.parse(JSON.stringify(window.PCB_APP_SETTINGS.preferences)), { lastBoardId: 'a500-rev8a', theme: 'green' });
  assert.equal(window.PCB_APP_SETTINGS.boardView, null, 'corrupt board view falls back to null');
  checks += 3;
  // A corrupt remembered board falls back to the default board.
  const fallbackWindow = await bootstrapCase(storageName, [[PREFIX + 'preferences:lastBoardId', '"a500-rev8a"']]);
  assert.equal(fallbackWindow.document.body.dataset.pcbBoard, 'a600-rev2a');
  checks += 1;
}

async function memoryModeUnchanged() {
  const { window } = makeWindow('memory', []);
  window.localStorage = { setItem() { throw new Error('blocked'); } };
  const storage = loadStorage(window);
  assert.equal((await storage.init()).mode, 'memory');
  await storage.setPreference('theme', 'amber');
  assert.equal((await storage.getPreferences()).theme, 'amber');
  checks += 2;
}

// Valid records written by this version keep the same keys and shape, so existing saved preferences still load.
async function keysUnchanged() {
  const { window, webStorage } = makeWindow('localStorage', []);
  const storage = loadStorage(window);
  await storage.init();
  await storage.setPreference('theme', 'green');
  await storage.setBoardView('a600-rev2a', { side: 'TOP' });
  const keys = [...webStorage.dump().keys()].sort();
  assert.deepEqual(keys, [PREFIX + 'boardViews:a600-rev2a', PREFIX + 'preferences:theme']);
  checks += 1;
}

// F4: js/data-quality.js with a malformed fragment. The report data is a minimal stand-in.
function dataQualityFragment(hash) {
  const report = { innerHTML: '' };
  let scrolled = null;
  const qa = new Proxy({}, { get: (target, name) => name === 'counts' ? new Proxy({}, { get: () => 0 })
    : name === 'e588FingerprintCorrection' ? { correctedDots: [] } : [] });
  const context = vm.createContext({
    QA_DATA: qa,
    location: { hash },
    document: {
      getElementById: id => id === 'report' ? report : (id === 'line-LINE9' ? { scrollIntoView: () => { scrolled = id; } } : null)
    }
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/data-quality.js'), 'utf8'), context, { filename: 'js/data-quality.js' });
  assert.ok(report.innerHTML.length > 0, 'data-quality report was not drawn for ' + hash);
  checks += 1;
  return scrolled;
}

(async () => {
  for (const storageName of ['localStorage', 'sessionStorage']) {
    await corruptPreferenceCases(storageName);
    await corruptBoardViewCases(storageName);
    await bootstrapCases(storageName);
  }
  await memoryModeUnchanged();
  await keysUnchanged();
  assert.equal(dataQualityFragment('#%E0'), null, 'malformed fragment must be ignored');
  assert.equal(dataQualityFragment('#line-LINE9'), 'line-LINE9', 'a valid fragment still scrolls to its line');
  assert.ok(warnings.length > 0, 'corrupt records should be reported as console warnings');
  console.log('Corrupt storage records and malformed fragments (issue #130): PASS (' + checks + ' checks, simulated DOM)');
})().catch(error => {
  console.error('Corrupt storage records test FAILED:', error.stack || error.message);
  process.exitCode = 1;
});
