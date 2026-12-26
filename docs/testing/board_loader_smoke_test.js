'use strict';
const fs = require('fs');
const vm = require('vm');
const loader = fs.readFileSync('js/board-loader.js', 'utf8');
function assert(condition, message) { if (!condition) throw new Error(message); }
function run(boardId, failAt = null) {
  const appended = [];
  const status = { textContent: 'Loading board data…' };
  const body = {
    dataset: { pcbBoard: boardId },
    appendChild(script) {
      appended.push(script.src);
      if (script.src === failAt) script.onerror?.();
      else script.onload?.();
    }
  };
  const errors = [];
  const document = {
    body,
    getElementById(id) { return id === 'status' ? status : null; },
    createElement(tag) {
      assert(tag === 'script', `unexpected element type: ${tag}`);
      return { src: '', onload: null, onerror: null };
    }
  };
  const context = vm.createContext({ document, console: { error: message => errors.push(message) } });
  vm.runInContext(loader, context, { filename: 'js/board-loader.js' });
  return { appended, status, errors };
}

const valid = run('test-board-r2a');
const expected = [
  'data/test-board-r2a/board.js',
  'data/test-board-r2a/pads.js',
  'data/test-board-r2a/traces.js',
  'data/test-board-r2a/components.js',
  'data/test-board-r2a/qa.js',
  'data/test-board-r2a/adapter.js',
  'js/loupe.js'
];
assert(JSON.stringify(valid.appended) === JSON.stringify(expected), 'board package files were not loaded in standard order before loupe.js');
assert(valid.errors.length === 0, 'valid board ID unexpectedly produced an error');

const invalid = run('../outside');
assert(invalid.appended.length === 0, 'invalid board ID caused a script to be loaded');
assert(invalid.status.textContent.includes('selected board package'), 'invalid board ID did not report a useful error');

const failed = run('test-board-r2a', 'data/test-board-r2a/traces.js');
assert(failed.appended.length === 3, 'loader continued after a failed package script');
assert(failed.status.textContent.includes('data/test-board-r2a/traces.js'), 'failed package path was not reported');

console.log(JSON.stringify({
  boardLoader: 'PASS',
  packageLoadOrder: expected,
  invalidBoardIdRejected: true,
  missingFileStopsStartup: true,
  status: 'PASS'
}, null, 2));
