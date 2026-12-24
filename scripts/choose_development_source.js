#!/usr/bin/env node
'use strict';
// Decides what the development site shows (issue #206): the branch of the open pull request that has the
// label below, or main if there is none. If several have it, the most recently labelled one is shown.
//
//   node scripts/choose_development_source.js --repository=<owner/name>
//
// Run it in a checkout of main. It asks GitHub, through the gh command, and prints two lines for a
// workflow's outputs: commit=<sha> and source=<words for the site's note>. Notes go to standard error.
// It exits with an error if GitHub's answer cannot be read, so the site already published stays in place.

const { spawnSync } = require('node:child_process');

// The same label is named in .github/workflows/development-site-label.yml.
const LABEL = 'test on dev site';
const COMMIT = /^[0-9a-f]{40}$/;

// `pulls` is GitHub's list of open pull requests; `eventsOf(number)` returns one's issue events, and is
// only called to choose between several. Returns { commit, source, ignored }, with a null commit for main.
function chooseSource({ repository, pulls, eventsOf }) {
  const labelled = pulls.filter(pull => pull.state === 'open' && pull.labels.some(label => label.name === LABEL));
  // A fork's branch is someone else's code, so the label does nothing there. `repo` is null for a deleted fork.
  const own = labelled.filter(pull => pull.head.repo && pull.head.repo.full_name === repository);
  const ignored = labelled.filter(pull => !own.includes(pull)).map(pull => pull.number);
  if (!own.length) return { commit: null, source: 'main', ignored };
  let chosen = own[0];
  if (own.length > 1) {
    const labelledAt = pull => Math.max(...eventsOf(pull.number)
      .filter(event => event.event === 'labeled' && event.label && event.label.name === LABEL)
      .map(event => Date.parse(event.created_at)));
    const times = new Map(own.map(pull => [pull, labelledAt(pull)]));
    // Pull request numbers settle a tie, so the choice never depends on the order of GitHub's list.
    chosen = [...own].sort((a, b) => times.get(b) - times.get(a) || b.number - a.number)[0];
  }
  const { sha, ref } = chosen.head;
  if (!COMMIT.test(sha)) throw new Error(`pull request #${chosen.number} has no usable commit: ${sha}`);
  // Git allows no control characters in a branch name; one here could add a line to the workflow's outputs.
  if (typeof ref !== 'string' || !ref || /[\u0000-\u001f\u007f]/.test(ref)) throw new Error(`pull request #${chosen.number} has an unusable branch name`);
  return { commit: sha, source: `pull request #${chosen.number}, branch ${ref}`, ignored };
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed: ${String(result.stderr || (result.error && result.error.message) || '').trim()}`);
  return result.stdout;
}
// Every page of a list. --slurp wraps the pages in one array.
const list = address => JSON.parse(run('gh', ['api', '--paginate', '--slurp', address])).flat();

module.exports = { LABEL, chooseSource };

if (require.main === module) {
  try {
    const match = process.argv.length === 3 && process.argv[2].match(/^--repository=([\w.-]+\/[\w.-]+)$/);
    if (!match) throw new Error('use --repository=<owner/name>');
    const repository = match[1];
    const { commit, source, ignored } = chooseSource({
      repository,
      pulls: list(`repos/${repository}/pulls?state=open&per_page=100`),
      eventsOf: number => list(`repos/${repository}/issues/${number}/events?per_page=100`)
    });
    if (ignored.length) process.stderr.write(`Ignored, because the branch is in another repository: ${ignored.map(number => '#' + number).join(', ')}\n`);
    process.stdout.write(`commit=${commit || run('git', ['rev-parse', 'HEAD']).trim()}\nsource=${source}\n`);
  } catch (error) {
    process.stderr.write('choose_development_source: ' + error.message + '\n');
    process.exitCode = 1;
  }
}
