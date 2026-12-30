#!/usr/bin/env node
'use strict';
// The emailed release report, and the watcher for a release that goes silent (issue #317), for
// .github/workflows/release-report.yml.
//
// The workflow runs these, with the inputs in the environment:
//   node scripts/release_report.js start    opens the issue "Release report: VERSION", assigned to the owner
//   node scripts/release_report.js watch    waits, and comments if the release goes silent or runs too long
//   node scripts/release_report.js report   comments with REPORT and marks the release OUTCOME
//   node scripts/release_report.js failed   comments that the watcher itself failed
//
// GitHub emails the owner when the issue is opened and on each comment made by its own bot. Editing a
// comment sends nothing, so whatever runs the release records its progress by editing one comment of its
// own on that issue, which starts with PROGRESS below. The watcher takes the time of that edit as the last
// sign of life. It only reports: it never merges, publishes or rolls back.
// The issue is public. Nothing private may go in a report.

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const LABEL = 'release-report';
const AUTHOR = 'github-actions[bot]';
const PROGRESS = '<!-- release-progress -->';
const VERSION = /^v\d+\.\d+(\.\d+)?$/;
const STATE = /^<!-- release: (running|finished|stopped); version: (v\d+\.\d+(?:\.\d+)?); started: ([0-9T:.-]+Z) -->/;
const OUTCOMES = ['finished', 'stopped'];
// Minutes without progress, and minutes in all, before the watcher writes. The most that may be asked for is
// below the watch job's time limit in the workflow.
const QUIET = 45, TOTAL = 120, MOST = 150;
const LOOK_EVERY = 3, MOST_ERRORS = 5;
const LONGEST_REPORT = 60000;

const title = version => `Release report: ${version}`;
const minutes = milliseconds => Math.floor(milliseconds / 60000);
// A name after @ would send that person an email from the bot.
const quiet = text => String(text).replace(/@(?=\w)/g, '@\u200b');
const runLink = ({ repository, id }) => `[this run](https://github.com/${repository}/actions/runs/${id})`;

function body(state, version, started) {
  return [
    `<!-- release: ${state}; version: ${version}; started: ${started} -->`,
    state === 'running' ? `**The release of ${version} is running.** Progress is in a comment below, which is edited without sending email.`
      : state === 'finished' ? `**The release of ${version} finished.** The report is in a comment below. You can close this issue after reading it.`
        : `**The release of ${version} stopped before it finished.** The report below says why. You can close this issue after reading it.`
  ].join('\n');
}

function limits(quietText, totalText) {
  const read = (text, standard, name) => {
    if (!text) return standard;
    if (!/^\d{1,3}$/.test(text) || Number(text) < 1 || Number(text) > MOST) throw new Error(`${name} must be a number of minutes from 1 to ${MOST}`);
    return Number(text);
  };
  return { quiet: read(quietText, QUIET, 'quiet_minutes'), total: read(totalText, TOTAL, 'total_minutes') };
}

// `api(method, address, input)` calls GitHub's REST API and returns what it answers.
// Only an issue this workflow opened counts: anyone can open one that looks like it in a public repository.
function findIssue(api, base, version) {
  return api('GET', `${base}/issues?state=open&labels=${LABEL}&per_page=100`)
    .filter(issue => !issue.pull_request && issue.user && issue.user.login === AUTHOR)
    .map(issue => ({ ...issue, release: STATE.exec(issue.body || '') }))
    .filter(issue => issue.release && (!version || issue.release[2] === version))
    .sort((a, b) => b.number - a.number)[0] || null;
}

function open(api, base, owner, version, state, now) {
  const made = api('POST', `${base}/issues`, { title: title(version), body: body(state, version, new Date(now).toISOString()), labels: [LABEL], assignees: [owner] });
  // GitHub leaves out an assignee it does not accept, without an error, and then no email is sent.
  if (!made.assignees.some(person => person.login === owner)) throw new Error('the issue is not assigned to the owner');
  return made;
}
const comment = (api, base, number, text) => api('POST', `${base}/issues/${number}/comments`, { body: text });

function start({ api, base, owner, version, now }) {
  const other = findIssue(api, base);
  if (other && other.release[1] === 'running') throw new Error(`issue #${other.number} says that a release is still running; close it first`);
  return open(api, base, owner, version, 'running', now).number;
}

function report({ api, base, owner, version, outcome, text, run, now }) {
  if (!OUTCOMES.includes(outcome)) throw new Error('outcome must be finished or stopped');
  if (!text || !text.trim()) throw new Error('give the report');
  if (text.length > LONGEST_REPORT) throw new Error(`the report is longer than ${LONGEST_REPORT} characters`);
  // A release that stopped before its issue was opened still has to reach the owner.
  const issue = findIssue(api, base, version) || open(api, base, owner, version, 'running', now);
  const started = (STATE.exec(issue.body || '') || [])[3] || new Date(now).toISOString();
  // The comment first: it is what is emailed.
  comment(api, base, issue.number, `**${outcome === 'finished' ? 'Finished' : 'Stopped'}: ${version}** (${runLink(run)})\n\n${quiet(text)}`);
  api('PATCH', `${base}/issues/${issue.number}`, { body: body(outcome, version, started) });
  return issue.number;
}

// The last sign of life: the newest edit of the owner's progress comment, or the start.
function lastProgress(comments, owner, started) {
  return Math.max(started, ...comments.filter(item => item.user && item.user.login === owner && String(item.body).startsWith(PROGRESS)).map(item => Date.parse(item.updated_at)));
}

async function watch({ api, base, owner, number, limit, clock, sleep, log = () => {} }) {
  let errors = 0, warnedFor = null;
  const began = clock();
  for (;;) {
    try {
      const issue = api('GET', `${base}/issues/${number}`);
      const found = STATE.exec(issue.body || '');
      if (issue.state !== 'open') return 'closed';
      if (found && found[1] !== 'running') return found[1];
      const comments = api('GET', `${base}/issues/${number}/comments?per_page=100`);
      const started = found ? Date.parse(found[3]) : began, now = clock(), last = lastProgress(comments, owner, started);
      errors = 0;
      if (now - started >= limit.total * 60000) {
        comment(api, base, number, `**The release has not finished after ${minutes(now - started)} minutes.** The last progress was ${minutes(now - last)} minutes ago. Look at the laptop: the Claude app may be closed or waiting for an answer. Check what is already public before doing anything. The watcher has now ended.`);
        return 'too long';
      }
      // Once for each silence: progress after a warning allows another.
      if (now - last >= limit.quiet * 60000 && warnedFor !== last) {
        comment(api, base, number, `**The release has gone silent: no progress for ${minutes(now - last)} minutes.** The laptop may be asleep or offline, the Claude app closed, a usage limit reached, or a permission prompt waiting. Check what is already public before doing anything.`);
        warnedFor = last;
      }
    } catch (error) {
      log('Could not look: ' + error.message);
      if (++errors >= MOST_ERRORS) throw error;
    }
    await sleep(Math.min(LOOK_EVERY, limit.quiet) * 60000);
  }
}

function failed({ api, base, owner, version, run, now }) {
  const issue = findIssue(api, base, version);
  // A release that has already ended needs no warning.
  if (issue && issue.release[1] !== 'running') return issue.number;
  const number = (issue || open(api, base, owner, version, 'running', now)).number;
  comment(api, base, number, `**The release watcher failed or was cancelled** (${runLink(run)}). Nothing will now warn you if the release of ${version} goes silent.`);
  return number;
}

function gh(method, address, input) {
  const result = spawnSync('gh', ['api', '--method', method, address, ...(input ? ['--input', '-'] : [])], { encoding: 'utf8', input: input && JSON.stringify(input), maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`gh api ${address} failed: ${String(result.stderr || (result.error && result.error.message) || '').trim()}`);
  return JSON.parse(result.stdout);
}

module.exports = { LABEL, AUTHOR, PROGRESS, QUIET, TOTAL, MOST, LONGEST_REPORT, body, limits, findIssue, start, report, watch, failed };

if (require.main === module) {
  (async () => {
    const { GITHUB_REPOSITORY: repository = '', GITHUB_REPOSITORY_OWNER: owner, GITHUB_RUN_ID: id, GITHUB_OUTPUT: output,
      VERSION: version, OUTCOME: outcome, REPORT: text, ISSUE: number, QUIET_MINUTES: quietText, TOTAL_MINUTES: totalText } = process.env;
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !/^\d+$/.test(id || '') || !owner) throw new Error('run this from release-report.yml');
    if (!VERSION.test(version || '')) throw new Error('version must be like v1.2.3');
    const context = { api: gh, base: `repos/${repository}`, owner, version, run: { repository, id }, now: Date.now() };
    const mode = process.argv[2];
    if (mode === 'start') {
      limits(quietText, totalText); // Refuse a bad limit before anything is opened.
      const made = start(context);
      fs.appendFileSync(output, `issue=${made}\n`);
      console.log(`Opened issue ${made}`);
    } else if (mode === 'watch') {
      if (!/^\d+$/.test(number || '')) throw new Error('no issue to watch');
      const ended = await watch({ ...context, number: Number(number), limit: limits(quietText, totalText), clock: Date.now, sleep: time => new Promise(done => setTimeout(done, time)), log: console.log });
      console.log('The watcher ended: ' + ended);
    } else if (mode === 'report') console.log(`Reported on issue ${report({ ...context, outcome, text })}`);
    else if (mode === 'failed') console.log(`Reported the failure on issue ${failed(context)}`);
    else throw new Error('use start, watch, report or failed');
  })().catch(error => {
    process.stderr.write('release_report: ' + error.message + '\n');
    process.exitCode = 1;
  });
}
