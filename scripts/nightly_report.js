#!/usr/bin/env node
'use strict';
// Tells the owner about a failed nightly run, for .github/workflows/nightly.yml (issue #248).
//
//   node scripts/nightly_report.js check    prints skip=true if this commit has already passed a nightly run
//   node scripts/nightly_report.js report   opens or updates the nightly-failure issue; RESULTS holds the
//                                           results of the test workflows, separated by commas
//
// The owner has GitHub's emails about failed runs turned off, so the issue is assigned to them:
//   a failure with no open issue          opens one (GitHub sends an email)
//   another failure                       changes the description only (no email)
//   a pass                                adds one comment (email); the owner closes the issue
//   a failure after that, still open      adds one comment (email)
// A run that passed, but took more than TIME_LIMIT machine minutes, is reported the same way in an issue of
// its own, with the label test-time. It does not fail the run or block a release.
// Only job names, their times, the commit and links are written, never test output.

const { spawnSync } = require('node:child_process');

const LABEL = 'nightly-failure';
const AUTHOR = 'github-actions[bot]';
const TITLE = 'Nightly tests failed on main';
// Machine minutes for all the jobs together, about twice what they took in December 2026. Times vary, so this
// is meant to be far above normal. Change it only with the owner's approval.
const TIME_LIMIT = 200;
const TIME_LABEL = 'test-time';
const TIME_TITLE = 'The nightly tests take much longer than they did';
const STATE = /^<!-- nightly: (failing|passed); since: (\d{4}-\d\d-\d\d); commit: ([0-9a-f]{40}); run: (\d+) -->/;

// Names come from the workflow files. Anything that could end the code quotes is still taken out.
const code = text => '`' + String(text).replace(/[`\s]+/g, ' ').trim().slice(0, 200) + '`';

// `run` is { repository, id, sha, date }.
function description(state, first, run, jobs) {
  const link = id => `[run ${id}](https://github.com/${run.repository}/actions/runs/${id})`;
  return [
    `<!-- nightly: ${state}; since: ${first.date}; commit: ${first.sha}; run: ${first.id} -->`,
    state === 'passed'
      ? `**The last nightly run passed**, on ${run.date}, on commit ${run.sha} (${link(run.id)}). You can close this issue.`
      : '**The nightly tests are failing on `main`.**',
    '',
    `- **Started:** ${first.date}, on commit ${first.sha} (${link(first.id)})`,
    ...(state === 'passed' ? [] : [
      `- **Last failure:** ${run.date}, on commit ${run.sha} (${link(run.id)})`,
      '',
      'Jobs that did not pass in the last failure:',
      '',
      ...(jobs.length ? jobs.map(name => '- ' + code(name)) : ['- None could be named. Look at the run.'])
    ]),
    '',
    'This description is updated each night without an email. A comment is added when a night passes. A release waits until this is fixed, or until the owner accepts it as a known issue. See [Nightly run](https://github.com/' + run.repository + '/blob/main/docs/testing/TESTING_GUIDE.md#nightly-run).'
  ].join('\n');
}

// `times` is [{ name, minutes }].
function timeDescription(state, first, run, times) {
  const link = id => `[run ${id}](https://github.com/${run.repository}/actions/runs/${id})`;
  const slowest = [...times].sort((a, b) => b.minutes - a.minutes).slice(0, 5);
  return [
    `<!-- nightly: ${state}; since: ${first.date}; commit: ${first.sha}; run: ${first.id} -->`,
    state === 'passed'
      ? `**The nightly tests are back within the limit.** You can close this issue.`
      : '**The nightly tests passed, but took much longer than they used to.**',
    '',
    `- **Last run:** ${total(times)} machine minutes, on ${run.date}, on commit ${run.sha} (${link(run.id)}). The limit is ${TIME_LIMIT}.`,
    `- **First over the limit:** ${first.date}, on commit ${first.sha} (${link(first.id)})`,
    '',
    'The slowest jobs in the last run:',
    '',
    ...slowest.map(({ name, minutes }) => `- ${code(name)}: ${minutes.toFixed(1)} minutes`),
    '',
    'This does not block a release. The same tests can make a pull request slower to wait for. This description is updated each night without an email. See [Nightly run](https://github.com/' + run.repository + '/blob/main/docs/testing/TESTING_GUIDE.md#nightly-run).'
  ].join('\n');
}

// What to do, as { create }, or { number, comment, body } where the comment may be null, or null for nothing.
function decide({ failed, jobs, issue, run }) {
  return follow({
    bad: failed, issue, run, title: TITLE, describe: (state, first) => description(state, first, run, jobs),
    again: link => `The nightly tests are failing again, on commit ${run.sha} (${link}). The description lists the jobs.`,
    fixed: link => `Fixed: the nightly tests passed on commit ${run.sha} (${link}). You can close this issue.`
  });
}
// The same for the time taken. Only for a run that passed: the times of a failed one say little.
function decideTime({ times, issue, run }) {
  const minutes = total(times);
  return follow({
    bad: minutes > TIME_LIMIT, issue, run, title: TIME_TITLE, describe: (state, first) => timeDescription(state, first, run, times),
    again: link => `Over the limit again: ${minutes} machine minutes on commit ${run.sha} (${link}).`,
    fixed: link => `Back within the limit: ${minutes} machine minutes on commit ${run.sha} (${link}). You can close this issue.`
  });
}
function follow({ bad, issue, run, title, describe, again, fixed }) {
  const link = `[run ${run.id}](https://github.com/${run.repository}/actions/runs/${run.id})`;
  if (!issue) return bad ? { create: { title, body: describe('failing', run) } } : null;
  const found = STATE.exec(issue.body || '');
  // Someone may have edited the description. Then count from now.
  const state = found ? found[1] : 'failing', first = found ? { date: found[2], sha: found[3], id: found[4] } : run;
  if (bad && state === 'failing') return { number: issue.number, comment: null, body: describe('failing', first) };
  if (bad) return { number: issue.number, comment: again(link), body: describe('failing', run) };
  if (state === 'passed') return null;
  return { number: issue.number, comment: fixed(link), body: describe('passed', first) };
}

// Only an open issue that this workflow wrote. The newest, if there are several.
const ownIssue = issues => issues.filter(issue => issue.state === 'open' && !issue.pull_request && issue.user && issue.user.login === AUTHOR)
  .sort((a, b) => b.number - a.number)[0] || null;
// The report's own job has no conclusion yet.
const notPassed = jobs => jobs.filter(job => job.conclusion && !['success', 'skipped', 'neutral'].includes(job.conclusion)).map(job => job.name);
// How long each finished job ran, without the time it waited for a machine. Skipped jobs took none.
const jobTimes = jobs => jobs.filter(job => job.started_at && job.completed_at && job.conclusion !== 'skipped')
  .map(job => ({ name: job.name, minutes: Math.max(0, Date.parse(job.completed_at) - Date.parse(job.started_at)) / 60000 }));
const total = times => Math.round(times.reduce((sum, { minutes }) => sum + minutes, 0));
// Any answer but success counts as a failure: a job stopped by its time limit is reported as cancelled.
const hasFailed = results => !results || results.split(',').some(result => result !== 'success');

function gh(args, input) {
  const result = spawnSync('gh', ['api', ...args], { encoding: 'utf8', input: input && JSON.stringify(input), maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`gh api ${args.join(' ')} failed: ${String(result.stderr || (result.error && result.error.message) || '').trim()}`);
  return result.stdout;
}
const send = (method, address, input) => JSON.parse(gh(['--method', method, address, '--input', '-'], input));

// Carries out what decide() or decideTime() answered.
function act(action, label, base, owner) {
  if (!action) return console.log('Nothing to report for ' + label);
  if (action.create) {
    const made = send('POST', `${base}/issues`, { ...action.create, labels: [label], assignees: [owner] });
    console.log('Opened issue ' + made.html_url);
    // GitHub leaves out an assignee it does not accept, without an error, and then no email is sent.
    if (!made.assignees.some(person => person.login === owner)) throw new Error('the issue is not assigned to the owner');
    return;
  }
  // The comment first: if it fails, the description still shows the old state, and the next run tries again.
  if (action.comment) send('POST', `${base}/issues/${action.number}/comments`, { body: action.comment });
  send('PATCH', `${base}/issues/${action.number}`, { body: action.body });
  console.log(`Updated issue ${action.number}${action.comment ? ', with a comment' : ''}`);
}

module.exports = { LABEL, TIME_LABEL, TIME_LIMIT, AUTHOR, TITLE, TIME_TITLE, decide, decideTime, ownIssue, notPassed, jobTimes, hasFailed };

if (require.main === module) {
  try {
    const { GITHUB_REPOSITORY: repository = '', GITHUB_REPOSITORY_OWNER: owner, GITHUB_RUN_ID: id, GITHUB_SHA: sha } = process.env;
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !/^\d+$/.test(id || '') || !/^[0-9a-f]{40}$/.test(sha || '')) throw new Error('run this from nightly.yml');
    const base = `repos/${repository}`, mode = process.argv[2];
    if (mode === 'check') {
      const { total_count: passed } = JSON.parse(gh([`${base}/actions/workflows/nightly.yml/runs?branch=main&status=success&head_sha=${sha}&per_page=1`]));
      process.stdout.write(`skip=${passed > 0}\n`);
    } else if (mode === 'report') {
      const jobs = JSON.parse(gh(['--paginate', '--slurp', `${base}/actions/runs/${id}/jobs?filter=latest&per_page=100`])).flatMap(page => page.jobs);
      const issue = label => ownIssue(JSON.parse(gh([`${base}/issues?state=open&labels=${label}&per_page=100`])));
      const run = { repository, id, sha, date: new Date().toISOString().slice(0, 10) };
      const failed = hasFailed(process.env.RESULTS), times = jobTimes(jobs);
      console.log(`${total(times)} machine minutes, of ${TIME_LIMIT}`);
      act(decide({ failed, jobs: notPassed(jobs), issue: issue(LABEL), run }), LABEL, base, owner);
      if (!failed) act(decideTime({ times, issue: issue(TIME_LABEL), run }), TIME_LABEL, base, owner);
    } else throw new Error('use check or report');
  } catch (error) {
    process.stderr.write('nightly_report: ' + error.message + '\n');
    process.exitCode = 1;
  }
}
