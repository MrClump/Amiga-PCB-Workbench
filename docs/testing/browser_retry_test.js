#!/usr/bin/env node
// In CI, scripts/test.js runs a browser test that fails once more, and reports one that then passes as
// flaky (#248). Small stand-in tests are used here: no browser and no network.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(process.argv[2] || '.');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-retry-'));

// Each stand-in fails its first `failures` runs, with an error that would be markup or a command if it were not escaped.
const ERROR = 'Error: 100% <img src=x onerror=alert(1)> & </pre>';
const standIn = path.join(folder, 'stand_in.js');
fs.writeFileSync(standIn, `
const fs = require('node:fs'), [count, failures] = process.argv.slice(2);
fs.appendFileSync(count, 'x');
const tries = fs.readFileSync(count, 'utf8').length;
console.log('output of try ' + tries);
if (tries <= Number(failures)) { console.error('  throw new Error(code)\\n\\u001b[31m' + ${JSON.stringify(ERROR)} + '\\u001b[39m\\n    at try ' + tries); process.exit(3); }
`);

let runs = 0;
function run(tests, options, { github = true, limit = 2 } = {}) {
  const base = path.join(folder, 'run-' + (++runs)), summary = base + '-summary.md';
  const items = Object.entries(tests).map(([label, failures]) => ({ label, command: process.execPath, args: [standIn, base + '-' + label, String(failures)] }));
  const env = { ...process.env, GITHUB_ACTIONS: github ? 'true' : '', GITHUB_STEP_SUMMARY: github ? summary : '' };
  const code = `require(${JSON.stringify(path.join(root, 'scripts/test.js'))}).runConcurrently(${JSON.stringify(items)}, ${limit}, ${JSON.stringify({ announce: true, ...options })})
    .then(flaky => console.log('RETURNED ' + JSON.stringify(flaky)))`;
  const result = spawnSync(process.execPath, ['-e', code], { cwd: root, encoding: 'utf8', env });
  return {
    status: result.status, out: result.stdout, err: result.stderr,
    summary: fs.existsSync(summary) ? fs.readFileSync(summary, 'utf8') : '',
    tries: label => fs.existsSync(base + '-' + label) ? fs.readFileSync(base + '-' + label, 'utf8').length : 0
  };
}
const warnings = result => result.out.split('\n').filter(line => line.startsWith('::'));

try {
  // Fails once, then passes: the run passes and names the test.
  let result = run({ steady: 0, sometimes: 1 }, { retry: true });
  assert.equal(result.status, 0, result.err);
  assert.deepEqual([result.tries('steady'), result.tries('sometimes')], [1, 2]);
  assert.match(result.out, /RETURNED \["sometimes"\]/);
  assert.match(result.out, /^PASS steady$/m);
  assert.match(result.out, /^PASS sometimes \(FLAKY: /m);
  assert.match(result.out, /START sometimes \(second try\)/);
  assert.match(result.err, /FAIL sometimes \(first try; running it once more\)\noutput of try 1\n/, 'the first failure is in the log');
  assert.deepEqual(warnings(result), ['::warning title=Flaky browser test::sometimes failed, then passed on the second try. First error: ' + ERROR.replace('%', '%25')]);
  assert.match(result.summary, /<strong>sometimes<\/strong> failed, then passed/);
  assert.ok(result.summary.includes('Error: 100% &lt;img src=x onerror=alert(1)&gt; &amp; &lt;/pre&gt;\n    at try 1</pre>'), result.summary);
  assert.match(result.summary, /\n\n<pre>/, 'without an empty line first, GitHub reads part of the output as Markdown');
  assert.doesNotMatch(result.summary, /<img|\x1b|steady/);

  // Fails twice: the run fails with the test's exit code, and it is not called flaky or run a third time.
  result = run({ broken: 9 }, { retry: true });
  assert.deepEqual([result.status, result.tries('broken'), warnings(result), result.summary], [3, 2, [], '']);
  assert.match(result.err, /^FAIL broken\noutput of try 2$/m);
  assert.doesNotMatch(result.out, /PASS|RETURNED/);

  // A flaky test is still reported when another test fails the run.
  result = run({ sometimes: 1, broken: 9 }, { retry: true }, { limit: 1 });
  assert.deepEqual([result.status, warnings(result).length], [3, 1]);
  assert.match(result.summary, /<strong>sometimes</);

  // Without the option, the first failure fails the run, as on a contributor's own computer.
  result = run({ sometimes: 1 }, {});
  assert.deepEqual([result.status, result.tries('sometimes'), warnings(result), result.summary], [3, 1, [], '']);

  // Away from GitHub there is no warning command and no summary to write.
  result = run({ sometimes: 1 }, { retry: true }, { github: false });
  assert.deepEqual([result.status, warnings(result), result.summary], [0, [], '']);
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}

// --- Where it is used ---
const uses = [];
for (const name of fs.readdirSync(path.join(root, '.github/workflows'))) {
  for (const line of read('.github/workflows/' + name).split('\n')) {
    if (!/^\s*(?:- )?run: .*(?:scripts\/test\.js|npm (?:test|run test))/.test(line)) continue;
    const retried = line.includes('--retry-failed');
    assert.equal(retried, name === 'browser-tests.yml', name + ': ' + line.trim());
    if (retried) uses.push(line);
  }
}
assert.equal(uses.length, 1, 'the browser and svg-* jobs share one step');
assert.match(read('.github/workflows/browser-tests.yml'), /\n {4}steps: \*browser-test-steps\n/);
assert.ok(!read('package.json').includes('--retry-failed'), 'only CI retries');
assert.match(read('scripts/test.js'), /runConcurrently\(items, jobs, \{ announce: true, retry: retryFailed \}\)/, 'only the browser tests are retried');

console.log('Browser test retry (#248): one second try in CI only; flaky tests are named with their first error; two failures still fail');
