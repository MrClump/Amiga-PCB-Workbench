#!/usr/bin/env node
// What the development site shows (#206). No browser and no network.
// - scripts/choose_development_source.js chooses the labelled pull request, or main; it ignores forks,
//   takes the most recently labelled of several, and refuses an answer that could not be used safely.
// - The two workflows keep their safety rules: the one that runs from a pull request is given nothing, the
//   one that publishes always uses main's scripts and never the event that started it, and both use one label.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { LABEL, chooseSource } = require('../../scripts/choose_development_source');

const root = path.resolve(process.argv[2] || '.');
const repository = 'Owner/Project';
const sha = digit => String(digit).repeat(40);
const pull = (number, changes = {}) => ({
  number, state: 'open', labels: [{ name: 'bug' }, { name: LABEL }],
  head: { sha: sha(number), ref: 'fix/' + number, repo: { full_name: repository } }, ...changes
});
const head = (number, changes) => ({ head: { ...pull(number).head, ...changes } });
const noEvents = () => { throw new Error('the events are only needed to choose between several'); };
const choose = (pulls, eventsOf = noEvents) => chooseSource({ repository, pulls, eventsOf });

// --- The choice ---
const main = { commit: null, source: 'main', ignored: [] };
assert.deepEqual(choose([]), main, 'no pull request');
assert.deepEqual(choose([pull(1, { labels: [] }), pull(2, { labels: [{ name: 'Test on dev site' }, { name: LABEL + 's' }] })]), main, 'another label');
assert.deepEqual(choose([pull(1, { state: 'closed' })]), main, 'closed');
assert.deepEqual(choose([pull(1, { labels: [] }), pull(2)]), { commit: sha(2), source: 'pull request #2, branch fix/2', ignored: [] });

// A fork, which may use any branch name, and a fork that has been deleted.
const forks = [pull(3, head(3, { ref: 'main', repo: { full_name: 'Other/Project' } })), pull(4, head(4, { repo: null }))];
assert.deepEqual(choose(forks), { ...main, ignored: [3, 4] }, 'forks');
assert.deepEqual(choose([...forks, pull(5)]), { commit: sha(5), source: 'pull request #5, branch fix/5', ignored: [3, 4] }, 'forks beside our own');

// Several: the last time each was given this label counts, not other events or other labels.
const event = (name, time, label = LABEL) => ({ event: name, created_at: `2026-12-24T0${time}:00:00Z`, ...(label ? { label: { name: label } } : {}) });
const events = {
  1: [event('labeled', 1), event('unlabeled', 2), event('labeled', 5)],
  2: [event('labeled', 4), event('labeled', 8, 'bug'), event('unlabeled', 9, 'bug'), event('assigned', 9, null)]
};
for (const pulls of [[pull(1), pull(2)], [pull(2), pull(1)]]) assert.equal(choose(pulls, number => events[number]).commit, sha(1), 'the most recently labelled');
for (const pulls of [[pull(1), pull(2)], [pull(2), pull(1)]]) assert.equal(choose(pulls, () => [event('labeled', 1)]).commit, sha(2), 'a tie does not depend on the order');

// Answers that could not be used safely.
for (const bad of [undefined, '', 'main', sha(1).slice(1), sha(1) + '\nsource=x', '--upload-pack=x']) assert.throws(() => choose([pull(1, head(1, { sha: bad }))]), /no usable commit/);
for (const bad of [undefined, '', 'a\nsource=main', 'a\rb', 'a\u007f']) assert.throws(() => choose([pull(1, head(1, { ref: bad }))]), /unusable branch name/);

// The command refuses anything but a repository's name, before it contacts anyone.
const script = path.join(root, 'scripts/choose_development_source.js');
for (const args of [[], ['--repository=nonsense'], ['--repository=a/b/c'], ['--repository=a/b?x'], ['--repository=a/b', 'more']]) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  assert.deepEqual([result.status, result.stdout], [1, ''], args.join(' '));
  assert.match(result.stderr, /use --repository=/);
}

// --- The workflows ---
const workflow = name => fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8').replace(/\r\n/g, '\n');
const code = text => text.split('\n').filter(line => !/^\s*#/.test(line)).join('\n');
const notice = code(workflow('development-site-label.yml')), deploy = code(workflow('deploy-development-site.yml'));

assert.match(notice, /^permissions: \{\}$/m, 'the workflow that runs from a pull request must have no permissions');
assert.equal(notice.match(/permissions:/g).length, 1);
assert.doesNotMatch(notice, /uses:|secrets|github\.token|environment:|pull_request_target|\$\{\{/, 'it must use no action, secret or environment, and put nothing from the event in a command');
assert.deepEqual(notice.match(/^on:\n {2}pull_request:\n {4}types:\n((?: {6}- \w+\n)+)/m)[1].match(/\w+/g).sort(), ['closed', 'labeled', 'reopened', 'synchronize', 'unlabeled']);
const named = [...notice.matchAll(/'([^']*dev site[^']*)'/g)].map(match => match[1]);
assert.deepEqual(named, [LABEL, LABEL], 'the workflow and the script must use the same label');

const name = notice.match(/^name: (.+)$/m)[1];
assert.match(deploy, new RegExp(`^  workflow_run:\\n    workflows:\\n      - ${name}\\n    types:\\n      - completed\\n`, 'm'), 'the publishing workflow must wait for the other by its exact name');
assert.doesNotMatch(deploy, /pull_request_target|^ {2}pull_request:|secrets/m);
const [build, publish] = deploy.split(/^ {2}publish:$/m);
assert.match(build, /github\.ref == 'refs\/heads\/main' &&/);
assert.match(build, /^ {10}ref: main$/m, 'only main is checked out');
assert.equal(build.match(/actions\/checkout@/g).length, 1);
assert.match(build, /persist-credentials: false/);
assert.doesNotMatch(build, /git (?:checkout|switch|merge|reset|worktree)|write/, 'the branch is read with Git and never checked out, and the job can write nothing');
assert.deepEqual([...build.matchAll(/^ {6}([\w-]+): read$/gm)].map(match => match[1]), ['contents', 'issues', 'pull-requests']);
assert.doesNotMatch(publish, /run:|checkout/, 'the publishing job must run no code from the repository');
assert.match(publish, /environment:\n {6}name: github-pages\n/);
// Only whether the other workflow finished may be taken from the event, and never inside a command.
assert.deepEqual([...new Set(deploy.match(/github\.event\.[\w.]+/g))], ['github.event.workflow_run.conclusion']);
for (const command of [...deploy.matchAll(/^( +)run: (?:\|\n((?:\1 {2}.*\n?)+)|(.*))/gm)].map(match => match[2] || match[3])) assert.doesNotMatch(command, /\$\{\{/, 'values reach a command through env');
for (const [, action] of deploy.matchAll(/uses: (\S+)/g)) assert.match(action, /@[0-9a-f]{40}$/, 'every action is pinned');

console.log(`Development site (#206): the choice of branch and the rules of both workflows hold; label "${LABEL}"`);
