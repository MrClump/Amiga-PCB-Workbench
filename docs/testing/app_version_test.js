#!/usr/bin/env node
// App version check (#116). Simulated DOM; no browser.
// - js/version.js names the latest release in CHANGELOG.md.
// - Its development flag is on exactly while CHANGELOG.md's "Unreleased" section has entries.
// - index.html loads js/version.js before bootstrap and has the #appVersion element beside the logo.
// - The script writes the label, tooltip and development class into that element.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.resolve(process.argv[2] || '.');

// Returns { latestRelease, unreleasedHasEntries } from CHANGELOG.md text.
function readChangelog(text) {
  const lines = text.split(/\r?\n/);
  const unreleasedAt = lines.findIndex(line => /^## Unreleased\s*$/.test(line));
  const releaseAt = lines.findIndex(line => /^## v\d+\.\d+(\.\d+)?\b/.test(line));
  if (releaseAt < 0) throw new Error('CHANGELOG.md has no "## v<version>" release heading');
  const latestRelease = lines[releaseAt].match(/^## v(\d+\.\d+(?:\.\d+)?)/)[1];
  let unreleasedHasEntries = false;
  if (unreleasedAt >= 0) {
    if (unreleasedAt > releaseAt) throw new Error('CHANGELOG.md: "## Unreleased" must come before the latest release');
    unreleasedHasEntries = lines.slice(unreleasedAt + 1, releaseAt).some(line => /^\s*[-*]\s+\S/.test(line));
  }
  return { latestRelease, unreleasedHasEntries };
}

// Runs js/version.js against a minimal simulated document; returns the window object and the element.
function runVersionScript(source, withElement) {
  const classes = new Set();
  const element = {
    textContent: '', title: '',
    classList: { toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); }, contains: name => classes.has(name) }
  };
  const document = { getElementById: id => (withElement && id === 'appVersion' ? element : null) };
  const context = { window: {}, document };
  vm.runInNewContext(source, context, { filename: 'js/version.js' });
  return { appVersion: context.window.APP_VERSION, element };
}

function selfTests() {
  const base = '# Changelog\n\n## Unreleased\n\n';
  assert.deepStrictEqual(readChangelog(base + '### Fixes\n- A fix.\n\n## v0.17.01 — Name\n- Old.\n'),
    { latestRelease: '0.17.01', unreleasedHasEntries: true });
  assert.deepStrictEqual(readChangelog(base + '## v0.18.00 — Name\n- New.\n'),
    { latestRelease: '0.18.00', unreleasedHasEntries: false });
  assert.deepStrictEqual(readChangelog('# Changelog\n\n## v0.18.00 — Name\n- New.\n'),
    { latestRelease: '0.18.00', unreleasedHasEntries: false });
  assert.throws(() => readChangelog('# Changelog\n\n## Unreleased\n- x\n'), /no "## v<version>"/);
}

function main() {
  selfTests();

  const source = fs.readFileSync(path.join(root, 'js/version.js'), 'utf8');
  const changelog = readChangelog(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'));
  const { appVersion, element } = runVersionScript(source, true);

  assert(appVersion && typeof appVersion.release === 'string', 'js/version.js does not set window.APP_VERSION.release');
  assert.strictEqual(appVersion.release, changelog.latestRelease,
    `js/version.js release ${appVersion.release} does not match the latest CHANGELOG.md release v${changelog.latestRelease}`);
  assert.strictEqual(appVersion.development, changelog.unreleasedHasEntries,
    changelog.unreleasedHasEntries
      ? 'CHANGELOG.md has Unreleased entries, so js/version.js must set development: true'
      : 'CHANGELOG.md has no Unreleased entries, so js/version.js must set development: false for the release');

  const expectedLabel = 'v' + appVersion.release + (appVersion.development ? '+dev' : '');
  assert.strictEqual(appVersion.label, expectedLabel, 'APP_VERSION.label is wrong');
  assert.strictEqual(element.textContent, expectedLabel, 'The #appVersion element was not given the label');
  assert.strictEqual(element.classList.contains('development'), appVersion.development, 'The development class is wrong');
  assert(appVersion.development
    ? element.title === 'Development build: includes changes made after v' + appVersion.release
    : element.title === 'Amiga PCB Workbench v' + appVersion.release, 'The tooltip is wrong: ' + element.title);
  assert.doesNotThrow(() => runVersionScript(source, false), 'js/version.js must tolerate a page without #appVersion');

  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert(/<div class="header-brand">[^]*?id="appLogo"[^]*?<span class="app-version" id="appVersion"><\/span><\/div>/.test(html),
    'index.html: #appVersion must follow the logo inside .header-brand');
  const versionAt = html.indexOf('<script src="js/version.js"></script>');
  const bootstrapAt = html.indexOf('<script src="js/bootstrap.js"></script>');
  assert(versionAt >= 0 && versionAt < bootstrapAt, 'index.html must load js/version.js before js/bootstrap.js');

  console.log(`App version check PASS: ${expectedLabel} (latest release v${changelog.latestRelease}, ` +
    `Unreleased ${changelog.unreleasedHasEntries ? 'has entries' : 'is empty'})`);
}

main();
