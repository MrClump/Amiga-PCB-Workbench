#!/usr/bin/env node
// What may be published to the public website (#151). No browser and no network.
// - scripts/check_public_release.js accepts an official release with its ZIP and version, and refuses
//   everything else, including releases made before the website build and pre-releases.
// - The workflow keeps its safety rules: the Cloudflare secrets are only in the publishing job's last
//   step, that job runs no project script, every action is pinned, and Wrangler has one exact version.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { problemsWith } = require('../../scripts/check_public_release');

const root = path.resolve(process.argv[2] || '.');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb-public-release-'));

let folders = 0;
function source({ release = '1.2.3', development = false, onlineBuild = true, walkthrough = false } = {}) {
  const folder = path.join(work, String(++folders));
  for (const name of ['js', 'scripts']) fs.mkdirSync(path.join(folder, name), { recursive: true });
  const version = read('js/version.js').replace(/const APP_VERSION = \{[^}]*\};/, `const APP_VERSION = { release: '${release}', development: ${development} };`);
  fs.writeFileSync(path.join(folder, 'js/version.js'), version);
  if (walkthrough) {
    fs.mkdirSync(path.join(folder, 'tour-slides'));
    fs.writeFileSync(path.join(folder, 'tour-slides/present.js'), '');
  }
  if (onlineBuild) fs.writeFileSync(path.join(folder, 'scripts/build_online.js'), '');
  return folder;
}
const zip = { name: 'Amiga_PCB_Workbench_v1.2.3.zip', state: 'uploaded', size: 10 };
const official = { tag_name: 'v1.2.3', draft: false, prerelease: false, assets: [zip] };
const test1 = { tag_name: 'v1.2.3-test.1', draft: false, prerelease: true, assets: [] };
const check = (changes = {}, from = {}, options = {}) => problemsWith({ tag: 'v1.2.3', release: { ...official, ...changes }, source: source(from), ...options });
const refused = (problems, expected, label) => { assert.equal(problems.length, 1, `${label}: ${problems.join('; ') || 'accepted'}`); assert.match(problems[0], expected, label); };

try {
  assert.deepEqual(check(), []);
  assert.deepEqual(check({}, {}, { testRelease: true }), [], 'an official release is also accepted with the test option');
  refused(check({ tag_name: 'v1.2.2' }), /returned the release v1\.2\.2/, 'another release');
  refused(check({ draft: true }), /draft/, 'draft');
  refused(check({ prerelease: true }), /pre-release/, 'pre-release');
  refused(check({ assets: [] }), /zip is not attached/, 'no ZIP');
  refused(check({ assets: [{ ...zip, name: 'Source.zip' }] }), /zip is not attached/, 'another ZIP');
  refused(check({ assets: [{ ...zip, state: 'starter' }] }), /zip is not attached/, 'unfinished upload');
  // A release with the walkthrough needs both ZIPs (issue #353).
  const second = { ...zip, name: 'Amiga_PCB_Workbench_v1.2.3_with_walkthrough.zip' };
  refused(check({}, { walkthrough: true }), /with_walkthrough\.zip is not attached/, 'no ZIP with the walkthrough');
  assert.deepEqual(check({ assets: [zip, second] }, { walkthrough: true }), []);
  refused(check({}, { onlineBuild: false }), /before the website build existed/, 'release without the online build');
  refused(check({}, { release: '1.2.2' }), /says v1\.2\.2, not v1\.2\.3/, 'wrong version');
  refused(check({}, { development: true }), /says v1\.2\.3\+dev/, 'development build');

  const rehearsal = (options, from) => problemsWith({ tag: test1.tag_name, release: test1, source: source({ development: true, ...from }), ...options });
  assert.deepEqual(rehearsal({ testRelease: true }), [], 'a pre-release is accepted as a test');
  refused(rehearsal({}), /not a release tag/, 'a test tag without the option');
  refused(rehearsal({ testRelease: true }, { onlineBuild: false }), /before the website build/, 'test release without the online build');
  for (const tag of ['main', '1.2.3', 'v1.2.3;id', 'v1.2.3 --x', '../v1.2.3', 'v1.2.3\nx', 'v1.2.3-', '']) {
    for (const testRelease of [false, true]) refused(problemsWith({ tag, release: official, source: '', testRelease }), /not a release tag/, JSON.stringify(tag));
  }
} finally { fs.rmSync(work, { recursive: true, force: true }); }

const workflow = read('.github/workflows/deploy-public-site.yml');
const [beforePublish, publish] = workflow.split('\n  publish:\n');
assert.ok(publish, 'the workflow has a publish job');
assert.doesNotMatch(beforePublish, /secrets\./, 'only the publishing job may use a secret');
const lastStep = publish.slice(publish.lastIndexOf('\n      - name: '));
assert.deepEqual([...publish.matchAll(/secrets\.(\w+)/g)].map(match => match[1]), ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']);
assert.equal((lastStep.match(/secrets\./g) || []).length, 2, 'only the last step may use the secrets');
assert.match(publish, /environment:\n\s+name: public-site\n/);
assert.match(publish, /npm ci --ignore-scripts/);
assert.doesNotMatch(publish, /scripts\/|\bnpx\b/, 'the publishing job runs Wrangler only');
for (const run of workflow.matchAll(/\brun: *(?:[|>]-?)?((?:.*\n)(?:(?: {10,}.*)?\n)*)/g)) assert.doesNotMatch(run[1], /\$\{\{/, 'no expression inside a command: pass it as an environment variable');
for (const [, action] of workflow.matchAll(/uses: (.*)/g)) assert.match(action, /@[0-9a-f]{40} # v\d/, `${action} must be pinned to a commit`);
// Run by hand, it can take the home page from main: those two files and no others, and only when asked.
const [, homepage] = beforePublish.match(/\n      - name: Put main's home page on the release\n((?: {8}.*\n)+)/) || [];
assert.match(homepage || '', /^ {8}if: inputs\.homepage_from_main\n/, 'a release must publish its own home page');
assert.match(homepage, /for file in online-only\/landing\.html online-only\/landing\.css; do\n/);
assert.equal((homepage.match(/\bcp\b/g) || []).length, 1, 'only the home page may come from main');
assert.match(workflow, /^permissions:\n  contents: read\n/m);
assert.equal((workflow.match(/permissions:/g) || []).length, 1, 'no job has more than read access');

const { dependencies } = JSON.parse(read('deploy/wrangler/package.json')), lock = JSON.parse(read('deploy/wrangler/package-lock.json'));
assert.deepEqual(Object.keys(dependencies), ['wrangler']);
// Dependabot may not change npm files under .github/, so it could never update them there.
const updated = [...read('.github/dependabot.yml').matchAll(/package-ecosystem: "(.*)"\n\s+directory: "(.*)"/g)].filter(match => match[1] === 'npm').map(match => match[2]);
assert.deepEqual(updated, ['/', '/deploy/wrangler'], 'Dependabot must watch both npm folders, neither of them under .github/');
assert.match(dependencies.wrangler, /^\d+\.\d+\.\d+$/, 'Wrangler needs one exact version');
assert.equal(lock.packages['node_modules/wrangler'].version, dependencies.wrangler, 'the lockfile must match');
for (const [name, entry] of Object.entries(lock.packages)) if (name) assert.ok(entry.resolved?.startsWith('https://registry.npmjs.org/') && entry.integrity, `${name}: the lockfile must record where it comes from and its hash`);
console.log(`Public website (#151): release check and workflow rules hold; Wrangler ${dependencies.wrangler}`);
