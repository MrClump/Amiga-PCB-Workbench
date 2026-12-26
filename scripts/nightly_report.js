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
// Only job names, the commit and links are written, never test output.

const { spawnSync } = require('node:child_process');

const LABEL = 'nightly-failure';
const AUTHOR = 'github-actions[bot]';
const TITLE = 'Nightly tests failed on main';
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

// What to do, as { create }, or { number, comment, body } where the comment may be null, or null for nothing.
function decide({ failed, jobs, issue, run }) {
  const link = `[run ${run.id}](https://github.com/${run.repository}/actions/runs/${run.id})`;
  if (!issue) return failed ? { create: { title: TITLE, body: description('failing', run, run, jobs) } } : null;
  const found = STATE.exec(issue.body || '');
  // Someone may have edited the description. Then count from now.
  const state = found ? found[1] : 'failing', first = found ? { date: found[2], sha: found[3], id: found[4] } : run;
  if (failed && state === 'failing') return { number: issue.number, comment: null, body: description('failing', first, run, jobs) };
  if (failed) return { number: issue.number, comment: `The nightly tests are failing again, on commit ${run.sha} (${link}). The description lists the jobs.`, body: description('failing', run, run, jobs) };
  if (state === 'passed') return null;
  return { number: issue.number, comment: `Fixed: the nightly tests passed on commit ${run.sha} (${link}). You can close this issue.`, body: description('passed', first, run, jobs) };
}

// Only an open issue that this workflow wrote. The newest, if there are several.
const ownIssue = issues => issues.filter(issue => issue.state === 'open' && !issue.pull_request && issue.user && issue.user.login === AUTHOR)
  .sort((a, b) => b.number - a.number)[0] || null;
// The report's own job has no conclusion yet.
const notPassed = jobs => jobs.filter(job => job.conclusion && !['success', 'skipped', 'neutral'].includes(job.conclusion)).map(job => job.name);
// Any answer but success counts as a failure: a job stopped by its time limit is reported as cancelled.
const hasFailed = results => !results || results.split(',').some(result => result !== 'success');

function gh(args, input) {
  const result = spawnSync('gh', ['api', ...args], { encoding: 'utf8', input: input && JSON.stringify(input), maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`gh api ${args.join(' ')} failed: ${String(result.stderr || (result.error && result.error.message) || '').trim()}`);
  return result.stdout;
}
const send = (method, address, input) => JSON.parse(gh(['--method', method, address, '--input', '-'], input));

module.exports = { LABEL, AUTHOR, TITLE, decide, ownIssue, notPassed, hasFailed };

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
      const issues = JSON.parse(gh([`${base}/issues?state=open&labels=${LABEL}&per_page=100`]));
      const run = { repository, id, sha, date: new Date().toISOString().slice(0, 10) };
      const action = decide({ failed: hasFailed(process.env.RESULTS), jobs: notPassed(jobs), issue: ownIssue(issues), run });
      if (!action) console.log('Nothing to report');
      else if (action.create) {
        const made = send('POST', `${base}/issues`, { ...action.create, labels: [LABEL], assignees: [owner] });
        console.log('Opened issue ' + made.html_url);
        // GitHub leaves out an assignee it does not accept, without an error, and then no email is sent.
        if (!made.assignees.some(person => person.login === owner)) throw new Error('the issue is not assigned to the owner');
      } else {
        // The comment first: if it fails, the description still shows the old state, and the next run tries again.
        if (action.comment) send('POST', `${base}/issues/${action.number}/comments`, { body: action.comment });
        send('PATCH', `${base}/issues/${action.number}`, { body: action.body });
        console.log(`Updated issue ${action.number}${action.comment ? ', with a comment' : ''}`);
      }
    } else throw new Error('use check or report');
  } catch (error) {
    process.stderr.write('nightly_report: ' + error.message + '\n');
    process.exitCode = 1;
  }
}
