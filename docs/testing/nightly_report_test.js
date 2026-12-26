#!/usr/bin/env node
// The nightly run (#248). No browser and no network.
// - scripts/nightly_report.js opens one issue when a problem starts, changes only its description while it
//   lasts, and comments once when it is fixed or comes back.
// - A run that passed but took far too long is reported the same way, in an issue of its own.
// - nightly.yml runs both test workflows in full, and only its report job can write, and only issues.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { LABEL, TIME_LABEL, TIME_LIMIT, AUTHOR, TITLE, TIME_TITLE, decide, decideTime, ownIssue, notPassed, jobTimes, hasFailed } = require('../../scripts/nightly_report');

const root = path.resolve(process.argv[2] || '.');
const night = number => ({ repository: 'Owner/Project', id: String(100 + number), sha: String(number).repeat(40), date: '2027-01-0' + number });
const jobs = ['Browser / Browser tests (firefox, others)'];

// --- What is reported, over a run of nights ---
assert.equal(decide({ failed: false, jobs: [], issue: null, run: night(1) }), null, 'a pass with no issue says nothing');
const opened = decide({ failed: true, jobs, issue: null, run: night(1) });
assert.deepEqual(Object.keys(opened), ['create']);
assert.equal(opened.create.title, TITLE);
assert.match(opened.create.body, /^- `Browser \/ Browser tests \(firefox, others\)`$/m);

const issue = { number: 7, body: opened.create.body };
const step = (failed, number, names = jobs) => {
  const action = decide({ failed, jobs: failed ? names : [], issue, run: night(number) });
  if (action) { assert.equal(action.number, 7); issue.body = action.body.replace(/\n/g, '\r\n'); } // GitHub may return CRLF
  return action;
};
let action = step(true, 2, ['Core / Package build and core suite']);
assert.equal(action.comment, null, 'a second failed night sends no email');
assert.match(action.body, /\*\*Started:\*\* 2027-01-01, on commit 1{40} /, 'the first failure is kept');
assert.match(action.body, /\*\*Last failure:\*\* 2027-01-02, on commit 2{40} /);
assert.match(action.body, /`Core \/ /);
assert.doesNotMatch(action.body, /firefox/, 'only the last failure\'s jobs are listed');
action = step(false, 3);
assert.match(action.comment, /^Fixed: .* 3{40} /);
assert.match(action.body, /last nightly run passed/);
assert.equal(step(false, 4), null, 'the fix is reported once');
action = step(true, 5);
assert.match(action.comment, /failing again/, 'a problem that comes back is a new one');
assert.match(action.body, /\*\*Started:\*\* 2027-01-05/);
assert.equal(step(true, 6).comment, null);

// A description that someone edited still works.
assert.equal(decide({ failed: true, jobs, issue: { number: 7, body: null }, run: night(1) }).comment, null);
assert.match(decide({ failed: false, jobs: [], issue: { number: 7, body: 'edited' }, run: night(1) }).comment, /^Fixed/);
// Nothing sends a mention, and a name cannot leave its code quotes or start a line.
const odd = decide({ failed: true, jobs: ['a`b\n# c @someone'], issue: null, run: night(1) }).create.body;
assert.ok(odd.includes('\n- `a b # c @someone`\n'), odd);
assert.match(decide({ failed: true, jobs: [], issue: null, run: night(1) }).create.body, /None could be named/);

// --- The time taken ---
const took = (...minutes) => minutes.map((value, index) => ({ name: 'Job ' + index, minutes: value }));
assert.equal(decideTime({ times: took(TIME_LIMIT - 1, 1), issue: null, run: night(1) }), null, 'the limit itself is allowed');
const slow = decideTime({ times: took(3, TIME_LIMIT, 1, 2, 4, 5), issue: null, run: night(1) });
assert.equal(slow.create.title, TIME_TITLE);
assert.notEqual(TIME_LABEL, LABEL, 'slow tests must not block a release');
assert.ok(slow.create.body.includes(`${TIME_LIMIT + 15} machine minutes`) && slow.create.body.includes(`The limit is ${TIME_LIMIT}.`), slow.create.body);
assert.deepEqual([...slow.create.body.matchAll(/^- `(Job \d)`: [\d.]+ minutes$/gm)].map(match => match[1]), ['Job 1', 'Job 5', 'Job 4', 'Job 0', 'Job 3'], 'the five slowest, slowest first');
const timeIssue = { number: 8, body: slow.create.body };
const timeStep = (minutes, number) => { const next = decideTime({ times: took(minutes), issue: timeIssue, run: night(number) }); if (next) timeIssue.body = next.body; return next; };
assert.equal(timeStep(TIME_LIMIT + 1, 2).comment, null, 'a second slow night sends no email');
assert.match(timeIssue.body, /First over the limit:\*\* 2027-01-01/);
assert.match(timeStep(TIME_LIMIT, 3).comment, /^Back within the limit: /);
assert.equal(timeStep(1, 4), null, 'it is reported once');
assert.match(timeStep(TIME_LIMIT + 1, 5).comment, /^Over the limit again: /);
assert.deepEqual(jobTimes([
  { name: 'a', conclusion: 'success', started_at: '2027-01-01T03:00:00Z', completed_at: '2027-01-01T03:01:30Z' },
  { name: 'b', conclusion: 'skipped', started_at: '2027-01-01T03:00:00Z', completed_at: '2027-01-01T03:09:00Z' },
  { name: 'c', conclusion: null, started_at: '2027-01-01T03:00:00Z', completed_at: null },
  { name: 'd', conclusion: 'success', started_at: '2027-01-01T03:00:01Z', completed_at: '2027-01-01T03:00:00Z' }
]), [{ name: 'a', minutes: 1.5 }, { name: 'd', minutes: 0 }]);

// --- Reading GitHub's answers ---
const listed = (number, changes) => ({ number, state: 'open', user: { login: AUTHOR }, ...changes });
assert.equal(ownIssue([]), null);
assert.equal(ownIssue([listed(1, { user: { login: 'someone' } }), listed(2, { state: 'closed' }), listed(3, { pull_request: {} })]), null);
assert.equal(ownIssue([listed(4), listed(6), listed(5)]).number, 6);
assert.deepEqual(notPassed([['a', 'success'], ['b', 'failure'], ['c', 'skipped'], ['d', 'cancelled'], ['e', null], ['f', 'timed_out']]
  .map(([name, conclusion]) => ({ name, conclusion }))), ['b', 'd', 'f']);
assert.equal(hasFailed('success,success'), false);
for (const results of [undefined, '', 'success,', 'success,failure', 'cancelled,success', 'skipped,success']) assert.equal(hasFailed(results), true, String(results));

// Outside the workflow, or with an unknown command, it does nothing and fails.
const env = { ...process.env, GITHUB_REPOSITORY: 'Owner/Project', GITHUB_RUN_ID: '1', GITHUB_SHA: 'a'.repeat(40) };
for (const [args, changes] of [[['report'], { GITHUB_SHA: '' }], [['check'], { GITHUB_REPOSITORY: 'x' }], [[], {}]]) {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/nightly_report.js'), ...args], { cwd: root, encoding: 'utf8', env: { ...env, ...changes } });
  assert.deepEqual([result.status, result.stdout], [1, ''], result.stderr);
}

// --- The workflows ---
const code = name => fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8').replace(/\r\n/g, '\n').split('\n').filter(line => !/^\s*#/.test(line)).join('\n');
const nightly = code('nightly.yml');
const parts = Object.fromEntries(nightly.slice(nightly.indexOf('\njobs:\n') + 7).split(/^ {2}(?=[\w-]+:$)/m).filter(text => text.trim()).map(text => [text.slice(0, text.indexOf(':')), text]));
assert.deepEqual(Object.keys(parts), ['check', 'browser', 'core', 'report']);
assert.match(nightly, /^on:\n {2}schedule:\n {4}- cron: '\d+ \d+ \* \* \*'\n {2}workflow_dispatch:\n/m);
assert.match(nightly, /^permissions:\n {2}contents: read\n/m);
const permissions = text => [...text.match(/^ {4}permissions:\n((?: {6}.*\n)+)/m)[1].matchAll(/([\w-]+: \w+)/g)].map(match => match[1]);
assert.deepEqual(permissions(parts.check), ['contents: read', 'actions: read']);
assert.deepEqual(permissions(parts.browser), ['contents: read']);
assert.deepEqual(permissions(parts.core), ['contents: read']);
assert.deepEqual(permissions(parts.report), ['contents: read', 'actions: read', 'issues: write']);
assert.equal(nightly.match(/: write/g).length, 1, 'only the report can write');
assert.doesNotMatch(nightly, /secrets/);
const unlessSkipped = "!cancelled() && needs.check.outputs.skip != 'true'";
for (const [job, file] of [['browser', 'browser-tests.yml'], ['core', 'ci.yml']]) {
  assert.ok(parts[job].includes(`\n    if: \${{ ${unlessSkipped} }}\n`), job);
  assert.ok(parts[job].includes(`\n    uses: ./.github/workflows/${file}`), job);
  assert.doesNotMatch(parts[job], /secrets|with:/);
  const called = code(file);
  assert.match(called, /^ {2}workflow_call:$/m, file);
  // Jobs of a full run get longer, so that a second try fits. A job without the condition runs on pull requests only.
  assert.ok(called.includes("\n    timeout-minutes: ${{ github.event_name == 'pull_request' && 15 || 30 }}\n"), file);
  // In a called workflow github.workflow is the caller's name, so a group made from it would be shared and cancel.
  assert.ok(called.includes(`\n  group: ${file.replace('.yml', '')}-\${{ github.event_name == 'pull_request' && github.ref || github.run_id }}\n`), file);
}
assert.ok(parts.report.includes(`\n    needs: [check, browser, core]\n    if: \${{ ${unlessSkipped} && github.ref == 'refs/heads/main' }}\n`));
assert.match(parts.report, /RESULTS: \$\{\{ needs\.browser\.result \}\},\$\{\{ needs\.core\.result \}\}\n/);
for (const [, command] of nightly.matchAll(/ run: (.*)/g)) assert.doesNotMatch(command, /\$\{\{/, 'values reach a command through env');
for (const [, action] of nightly.matchAll(/uses: (actions\/\S+)/g)) assert.match(action, /@[0-9a-f]{40}$/, 'every action is pinned');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
for (const file of ['CLAUDE.md', 'docs/testing/TESTING_GUIDE.md']) assert.ok(read(file).includes(LABEL), file + ' names the label');
assert.ok(read('docs/testing/TESTING_GUIDE.md').includes('`' + TIME_LABEL + '`') && read('docs/testing/TESTING_GUIDE.md').includes(TIME_LIMIT + ' machine minutes'), 'the guide gives the time limit');

console.log(`Nightly run (#248): the issue's rules and the workflow's permissions hold; label "${LABEL}"`);
