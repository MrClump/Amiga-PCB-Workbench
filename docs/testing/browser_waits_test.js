#!/usr/bin/env node
// Waits in the browser tests (#248). No browser and no network: it reads the tests and times nothing.
// - A fixed wait needs a reason, in a comment that starts "fixed wait:" on its line or the line above.
// - waitForFunction() must not be given an async function, because it then ends at once (#257).
// It cannot see every mistake, such as an ordinary function that returns a promise. The rules are in
// docs/testing/TESTING_GUIDE.md, "Waiting in browser tests".
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(process.argv[2] || '.');
const REASON = /\/[/*].*\bfixed wait: \S/, COMMENT = /^\s*(?:\/\/|\*|\/\*)/;

// The lines with a fixed wait, and those of them without a reason, counted from 1.
function fixedWaits(text) {
  const lines = text.split(/\r?\n/), waits = [], bad = [];
  lines.forEach((line, index) => {
    if (COMMENT.test(line) || !/\bwaitForTimeout\s*\(/.test(line)) return;
    waits.push(index + 1);
    const above = lines[index - 1] || '';
    if (!REASON.test(line) && !(COMMENT.test(above) && REASON.test(above))) bad.push(index + 1);
  });
  return { waits, bad };
}
const asyncWaits = text => [...text.matchAll(/\bwaitForFunction\s*\(\s*async\b/g)].map(match => text.slice(0, match.index).split('\n').length);

// --- The check finds the mistakes, and only them ---
const wait = 'await page.waitForTimeout(500);';
assert.deepEqual(fixedWaits(`a();\n${wait}`).bad, [2]);
assert.deepEqual(fixedWaits(`// It needs a moment.\n${wait}`).bad, [2], 'a comment that gives no reason in this form');
assert.deepEqual(fixedWaits(`// fixed wait:\n${wait}`).bad, [2], 'an empty reason');
assert.deepEqual(fixedWaits(`// fixed wait: nothing may happen\n\n${wait}`).bad, [3], 'the reason must be next to it');
assert.deepEqual(fixedWaits(`${wait} // fixed wait: one\n${wait}`).bad, [2], 'a reason beside one wait is not a reason for the next');
assert.deepEqual(fixedWaits(`// fixed wait: nothing may happen\r\n${wait}\r\n${wait} // fixed wait: again`), { waits: [2, 3], bad: [] });
assert.deepEqual(fixedWaits('// not with waitForTimeout(500)').waits, []);
const asked = 'page.waitForFunction(';
assert.deepEqual(asyncWaits(`a();\n${asked}async () => false)`), [2]);
assert.deepEqual(asyncWaits(`${asked}\n  async id => false, 1)`), [1]);
assert.deepEqual(asyncWaits(`${asked}() => ready)`), []);

// --- The tests ---
const folder = path.join(root, 'docs/testing'), names = fs.readdirSync(folder).filter(name => name.endsWith('.js') && name !== path.basename(__filename));
const read = name => fs.readFileSync(path.join(folder, name), 'utf8');
const problems = [];
let count = 0;
// The manual sheet walks are left out of the first check: CI runs only one of them.
for (const name of names.filter(name => name.endsWith('_browser_test.js') || name === 'ui_helpers.js')) {
  const { waits, bad } = fixedWaits(read(name));
  count += waits.length;
  for (const line of bad) problems.push(`docs/testing/${name}:${line}: a fixed wait without a reason. Wait for the event itself, or say why time is what matters in a "fixed wait:" comment`);
}
for (const name of names) for (const line of asyncWaits(read(name))) problems.push(`docs/testing/${name}:${line}: waitForFunction() does not wait for an async function. Use page.evaluate()`);
assert.ok(names.includes('ui_helpers.js') && count > 0, 'the browser tests were not found');
assert.deepEqual(problems, [], '\n' + problems.join('\n') + '\nSee "Waiting in browser tests" in docs/testing/TESTING_GUIDE.md');

console.log(`Waits in the browser tests (#248): ${count} fixed waits, each with a reason, and no async function given to waitForFunction()`);
