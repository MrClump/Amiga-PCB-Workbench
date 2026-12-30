#!/usr/bin/env node
'use strict';
// Decides whether a GitHub release may be published to the public website (issue #151).
//
//   node scripts/check_public_release.js --tag=<tag> --release=<json file> --source=<folder> [--test-release]
//
// <json file> is GitHub's own record of the release (GET /repos/{owner}/{repo}/releases/tags/{tag}) and
// <folder> is a checkout of the tag. Exits with an error, naming every problem, unless the release can be
// published. --test-release also allows a pre-release, to rehearse a deployment before the site is public.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const TAG = /^v\d+\.\d+(\.\d+)?$/;
const TEST_TAG = /^v\d+\.\d+(\.\d+)?(-[0-9A-Za-z]+(\.[0-9A-Za-z]+)*)?$/;

// Returns the problems; an empty list means the release can be published.
function problemsWith({ tag, release, source, testRelease = false }) {
  if (!(testRelease ? TEST_TAG : TAG).test(tag)) return [`"${tag}" is not a release tag such as v0.19.00`];
  const problems = [];
  if (release.tag_name !== tag) problems.push(`GitHub returned the release ${release.tag_name}, not ${tag}`);
  if (release.draft !== false) problems.push('the release is a draft');
  if (!fs.existsSync(path.join(source, 'scripts/build_online.js'))) {
    problems.push('this release was made before the website build existed, so it cannot be published or rolled back to');
  }
  if (release.prerelease !== false) {
    if (!testRelease) problems.push('it is a pre-release; only an official release goes on the public website');
    return problems;
  }
  // The website links to these ZIPs, by these names. Releases made before the walkthrough have only the first,
  // and can still be rolled back to (issue #353).
  const names = [`Amiga_PCB_Workbench_${tag}.zip`];
  if (fs.existsSync(path.join(source, 'tour-slides/present.js'))) names.push(`Amiga_PCB_Workbench_${tag}_with_walkthrough.zip`);
  for (const name of names) {
    if (!(release.assets || []).some(asset => asset.name === name && asset.state === 'uploaded' && asset.size > 0)) {
      problems.push(`${name} is not attached to the release`);
    }
  }
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(source, 'js/version.js'), 'utf8'), context);
  const version = context.window.APP_VERSION;
  if ('v' + version.release !== tag || version.development) problems.push(`js/version.js says ${version.label}, not ${tag}`);
  return problems;
}

module.exports = { problemsWith };

if (require.main === module) {
  const options = {};
  for (const argument of process.argv.slice(2)) {
    const match = argument.match(/^--(tag|release|source)=(.+)$/);
    if (match) options[match[1]] = match[2];
    else if (argument === '--test-release') options.testRelease = true;
    else { process.stderr.write(`check_public_release: unknown option ${argument}\n`); process.exit(2); }
  }
  try {
    const problems = problemsWith({ ...options, release: JSON.parse(fs.readFileSync(options.release, 'utf8')) });
    if (problems.length) throw new Error(`${options.tag} cannot be published:\n- ${problems.join('\n- ')}`);
    process.stdout.write(`${options.tag} can be published${options.testRelease ? ' (test release allowed)' : ''}\n`);
  } catch (error) {
    process.stderr.write('check_public_release: ' + error.message + '\n');
    process.exitCode = 1;
  }
}
