#!/usr/bin/env node
// The emailed release report and its watcher (issue #317), against a made-up GitHub and clock. No network.
// It does not show that an email arrives: only a real run of the workflow does.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { LABEL, AUTHOR, PROGRESS, LONGEST_REPORT, MOST, body, limits, start, report, watch, failed } = require('../../scripts/release_report');

const root = path.resolve(process.argv[2] || '.');
const T0 = Date.parse('2027-01-01T10:00:00Z'), MIN = 60000;
const iso = time => new Date(time).toISOString();

// Issues and comments in memory, answering the addresses the script uses.
function github({ assignable = true } = {}) {
  const issues = [], comments = new Map();
  const api = (method, address, input) => {
    const [, number, part] = address.match(/issues(?:\/(\d+))?(\/comments)?/);
    if (method === 'GET' && !number) return issues.filter(issue => issue.state === 'open' && issue.labels.includes(LABEL));
    if (method === 'GET') return part ? comments.get(Number(number)) : issues[number - 1];
    if (method === 'PATCH') return Object.assign(issues[number - 1], input);
    if (part) { comments.get(Number(number)).push({ ...input, user: { login: AUTHOR }, updated_at: iso(T0) }); return {}; }
    const made = { number: issues.length + 1, state: 'open', user: { login: AUTHOR }, ...input, assignees: assignable ? input.assignees.map(login => ({ login })) : [] };
    issues.push(made); comments.set(made.number, []);
    return made;
  };
  const bot = number => comments.get(number).filter(item => item.user.login === AUTHOR).map(item => item.body);
  return { api, issues, comments, bot };
}
const context = hub => ({ api: hub.api, base: 'repos/o/r', owner: 'owner', version: 'v1.2.3', run: { repository: 'o/r', id: '1' }, now: T0 });

// Runs the watcher on a clock that only moves when it sleeps; `at(minute)` happens as that time passes.
async function watched(hub, { at = () => {}, limit = { quiet: 45, total: 120 }, api = hub.api } = {}) {
  let now = T0;
  const ended = await watch({ ...context(hub), api, number: 1, limit, clock: () => now, sleep: async time => { now += time; at((now - T0) / MIN, now); } });
  return { ended, after: (now - T0) / MIN };
}
const progress = (hub, login, time) => {
  const list = hub.comments.get(1), mine = list.find(item => item.user.login === login);
  if (mine) mine.updated_at = iso(time);
  else list.push({ user: { login }, body: PROGRESS + '\nStep', updated_at: iso(time) });
};

(async () => {
  // --- Starting ---
  let hub = github();
  assert.equal(start(context(hub)), 1);
  assert.equal(hub.issues[0].title, 'Release report: v1.2.3');
  assert.deepEqual(hub.issues[0].assignees, [{ login: 'owner' }]);
  assert.throws(() => start(context(hub)), /#1 says that a release is still running/);
  assert.throws(() => start(context(github({ assignable: false }))), /not assigned to the owner/);
  // Someone else's look-alike does not stop a release.
  hub = github();
  hub.issues.push({ number: 1, state: 'open', labels: [LABEL], user: { login: 'someone' }, body: body('running', 'v1.2.3', iso(T0)) });
  assert.equal(start(context(hub)), 2);

  // --- The report ---
  hub = github(); start(context(hub));
  report({ ...context(hub), outcome: 'stopped', text: 'CI failed, thank @someone' });
  assert.match(hub.bot(1)[0], /^\*\*Stopped: v1\.2\.3\*\*/);
  assert.ok(hub.bot(1)[0].includes('@\u200bsomeone'), 'nobody else is emailed');
  assert.match(hub.issues[0].body, /^<!-- release: stopped; version: v1\.2\.3; started: 2027-01-01T10:00:00\.000Z -->/);
  assert.equal(start(context(hub)), 2, 'a release that ended does not stop the next');
  hub = github();
  report({ ...context(hub), outcome: 'finished', text: 'Done' });
  assert.equal(hub.issues.length, 1, 'a report with no issue opens one');
  assert.match(hub.issues[0].body, /^<!-- release: finished;/);
  assert.throws(() => report({ ...context(hub), outcome: 'fine', text: 'x' }), /finished or stopped/);
  assert.throws(() => report({ ...context(hub), outcome: 'finished', text: ' ' }), /give the report/);
  assert.throws(() => report({ ...context(hub), outcome: 'finished', text: 'x'.repeat(LONGEST_REPORT + 1) }), /longer than/);

  // --- The watcher ---
  const fresh = () => { const made = github(); start(context(made)); return made; };
  hub = fresh();
  let result = await watched(hub, { at: minute => { if (minute === 9) report({ ...context(hub), outcome: 'finished', text: 'Done' }); } });
  assert.deepEqual(result, { ended: 'finished', after: 9 });
  assert.equal(hub.bot(1).length, 1, 'only the report');

  // Silent from the start: one warning at 45 minutes, and one when time is up.
  hub = fresh();
  result = await watched(hub);
  assert.deepEqual(result, { ended: 'too long', after: 120 });
  assert.equal(hub.bot(1).length, 2);
  assert.match(hub.bot(1)[0], /no progress for 45 minutes/);
  assert.match(hub.bot(1)[1], /not finished after 120 minutes/);

  // Steady progress: no warning about silence. A stranger's comment is not progress.
  hub = fresh();
  await watched(hub, { at: (minute, now) => { if (minute % 30 === 0) progress(hub, 'owner', now); } });
  assert.equal(hub.bot(1).length, 1);
  hub = fresh();
  await watched(hub, { at: (minute, now) => progress(hub, 'someone', now) });
  assert.match(hub.bot(1)[0], /gone silent/);

  // Silent, then progress, then silent again: a warning for each.
  hub = fresh();
  await watched(hub, { at: (minute, now) => { if (minute === 60) progress(hub, 'owner', now); } });
  assert.equal(hub.bot(1).filter(text => text.includes('gone silent')).length, 2);

  hub = fresh();
  assert.equal((await watched(hub, { at: minute => { if (minute === 3) hub.issues[0].state = 'closed'; } })).ended, 'closed');

  // A passing fault is ridden out; a lasting one fails the job, which is then reported.
  hub = fresh();
  let calls = 0;
  const flaky = (...args) => { if (++calls <= 4) throw new Error('unavailable'); return hub.api(...args); };
  assert.equal((await watched(hub, { api: flaky })).ended, 'too long');
  await assert.rejects(watched(fresh(), { api: () => { throw new Error('unavailable'); } }), /unavailable/);
  hub = fresh();
  failed(context(hub));
  assert.match(hub.bot(1)[0], /watcher failed or was cancelled/);
  report({ ...context(hub), outcome: 'finished', text: 'Done' });
  failed(context(hub));
  assert.equal(hub.bot(1).length, 2, 'nothing more once the release has ended');

  assert.deepEqual(limits('', undefined), { quiet: 45, total: 120 });
  assert.deepEqual(limits('2', '6'), { quiet: 2, total: 6 });
  for (const wrong of ['0', String(MOST + 1), '1.5', '5; id']) assert.throws(() => limits(wrong), /quiet_minutes/);

  // --- The workflow ---
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/release-report.yml'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(workflow, /^permissions:\n  contents: read\n/m);
  assert.doesNotMatch(workflow, /secrets\.|contents: write|pull-requests:|actions: write/);
  assert.ok(Number(workflow.match(/timeout-minutes: (1\d\d)/)[1]) > MOST, 'the watch job outlasts the longest wait');
  for (const run of workflow.matchAll(/\brun: (.*)/g)) assert.doesNotMatch(run[1], /\$\{\{|^[|>]/, 'inputs go to the script in the environment, never into a command');
  for (const [, action] of workflow.matchAll(/uses: (.*)/g)) assert.match(action, /@[0-9a-f]{40} # v\d/, `${action} must be pinned to a commit`);

  console.log('Release report (#317): the issue, the report and the watcher follow their rules');
})().catch(error => { console.error(error); process.exitCode = 1; });
