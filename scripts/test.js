'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const coreOnly = argv.includes('--core-only');
const browserOnly = argv.includes('--browser-only');
function listOption(name) {
  const found = argv.find(value => value.startsWith('--' + name + '='));
  return found ? found.slice(name.length + 3).split(',').map(value => value.trim()).filter(Boolean) : null;
}
const browsers = listOption('browsers') || ['chromium', 'firefox'];
const onlyTests = listOption('only');
const skipTests = listOption('skip') || [];
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const steps = [
  {
    label: 'JavaScript syntax',
    command: process.execPath,
    args: ['--check', 'js/board-registry.js'],
    extra: [
      'js/storage.js', 'js/bootstrap.js', 'js/board-loader.js', 'js/app.js',
      'docs/testing/board_loader_smoke_test.js',
      'docs/testing/a1200_rev1d1_package_smoke_test.js', 'js/data-quality-a1200.js', 'docs/testing/cd32_rev3_package_smoke_test.js', 'js/data-quality-cd32-rev3.js', 'docs/testing/cd32_rev3_browser_test.js',
      'docs/testing/cd32_rev4_1_package_smoke_test.js', 'js/data-quality-cd32-rev4-1.js', 'docs/testing/cd32_rev4_1_browser_test.js', 'docs/testing/a500_rev8a_package_smoke_test.js',
      'docs/testing/rendering_performance_regression_harness.js',
      'docs/testing/a1200_large_net_hover_test.js',
      'docs/testing/a1200_p1_expansion_hover_test.js',
      'docs/testing/a1200_p1_expansion_hover_browser_test.js', 'docs/testing/a1200_line1345_browser_test.js', 'docs/testing/a1200_plane_nets_browser_test.js',
      'docs/testing/storage_regression_browser_test.js', 'docs/testing/a500_rev8a_browser_test.js',
      'docs/testing/a2000_rev6a_package_smoke_test.js', 'js/data-quality-a2000-rev6a.js', 'docs/testing/a2000_rev6a_browser_test.js',
      'docs/testing/bottom_side_mirror_browser_test.js'
    ]
  },
  {
    label: 'Python syntax',
    command: python,
    args: ['-m', 'py_compile', 'scripts/build_a1200_rev1d1.py', 'scripts/build_a500_rev8a.py', 'scripts/build_cd32_rev3.py', 'scripts/cd32_plane_nets.py', 'scripts/build_cd32_rev4_1.py', 'scripts/build_a2000_rev6a.py', 'docs/testing/validate_board_packages.py', 'docs/testing/check_documentation.py', 'docs/testing/verify_svg_data_ids.py', 'docs/testing/validate_board_packages_test.py', 'docs/testing/check_documentation_test.py']
  },
  { label: 'Board loader', command: process.execPath, args: ['docs/testing/board_loader_smoke_test.js'] },
  { label: 'A1200 package smoke test', command: process.execPath, args: ['docs/testing/a1200_rev1d1_package_smoke_test.js', '.'] },
  { label: 'CD32 Rev 3 package smoke test', command: process.execPath, args: ['docs/testing/cd32_rev3_package_smoke_test.js', '.'] },
  { label: 'CD32 Rev 4.1 package smoke test', command: process.execPath, args: ['docs/testing/cd32_rev4_1_package_smoke_test.js', '.'] },
  { label: 'A500 Rev 8A package smoke test', command: process.execPath, args: ['docs/testing/a500_rev8a_package_smoke_test.js', '.'] },
  { label: 'A2000 Remake Rev 1.7 package smoke test', command: process.execPath, args: ['docs/testing/a2000_rev6a_package_smoke_test.js', '.'] },
  { label: 'Rendering regression', command: process.execPath, args: ['docs/testing/rendering_performance_regression_harness.js', '.', '2000'] },
  { label: 'A1200 large-net hover regression', command: process.execPath, args: ['docs/testing/a1200_large_net_hover_test.js', '.', '2000'] },
  { label: 'A1200 P1 geometry regression', command: process.execPath, args: ['docs/testing/a1200_p1_expansion_hover_test.js', '.'] },
  { label: 'Registered-board SVG and data validation', command: python, args: ['docs/testing/validate_board_packages.py', '.'] },
  { label: 'Board validator self-tests', command: python, args: ['docs/testing/validate_board_packages_test.py'] },
  { label: 'Documentation checker self-tests', command: python, args: ['docs/testing/check_documentation_test.py'] },
  { label: 'Documentation consistency', command: python, args: ['docs/testing/check_documentation.py', '.'] }
];

function execute(label, command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (result.error || result.status !== 0) {
    process.stderr.write('\nFAIL ' + label + '\n');
    if (result.stdout) process.stderr.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.error) process.stderr.write(result.error.stack || String(result.error));
    process.exit(result.status || 1);
  }
  process.stdout.write('PASS ' + label + '\n');
  if (label === 'Registered-board SVG and data validation') reportPadLineIntegrity(result.stdout);
}

// Pad-to-LINE integrity is reported, not enforced: it describes source disagreements (issue #56).
function reportPadLineIntegrity(stdout) {
  let report;
  try { report = JSON.parse(stdout); } catch { return; }
  for (const board of report.boards || []) {
    const check = board.padLineIntegrity;
    if (!check) continue;
    process.stdout.write('  ' + board.board + ' pad-to-LINE integrity: ' + check.assignmentMismatches + ' assignment mismatch(es), ' +
      check.nullCopperTargetConflicts + ' null-copper target conflict(s)\n');
  }
}

// Real-browser regressions. Each script takes --browsers=chromium,firefox (default: both).
// CI runs them in parallel jobs with --browser-only, --browsers= and --only=/--skip= (see .github/workflows/ci.yml).
const browserTests = [
  { id: 'a500', label: 'A500 Rev 8A real-browser board-switch regression', file: 'docs/testing/a500_rev8a_browser_test.js' },
  { id: 'storage', label: 'Storage regression', file: 'docs/testing/storage_regression_browser_test.js' },
  { id: 'a1200-p1', label: 'P1 real-browser hover regression', file: 'docs/testing/a1200_p1_expansion_hover_browser_test.js' },
  { id: 'a1200-line1345', label: 'A1200 LINE1345 catch-all real-browser regression', file: 'docs/testing/a1200_line1345_browser_test.js' },
  { id: 'a1200-planes', label: 'A1200 inner-layer plane nets real-browser regression', file: 'docs/testing/a1200_plane_nets_browser_test.js' },
  { id: 'cd32-rev3', label: 'CD32 Rev 3 real-browser interaction and board-switch regression', file: 'docs/testing/cd32_rev3_browser_test.js' },
  { id: 'cd32-rev4-1', label: 'CD32 Rev 4.1 real-browser interaction and board-switch regression', file: 'docs/testing/cd32_rev4_1_browser_test.js' },
  { id: 'a2000', label: 'A2000 Remake Rev 1.7 real-browser connector hover and board-switch regression', file: 'docs/testing/a2000_rev6a_browser_test.js' },
  { id: 'mirror', label: 'Mirrored bottom-side view regression, all boards', file: 'docs/testing/bottom_side_mirror_browser_test.js' }
];
const browserNames = { chromium: 'Chromium', firefox: 'Firefox' };

function checkOptions() {
  const fail = message => { process.stderr.write(message + '\n'); process.exit(2); };
  if (coreOnly && browserOnly) fail('--core-only and --browser-only cannot be combined.');
  if (!browsers.length) fail('--browsers= needs at least one browser.');
  for (const name of browsers) if (!browserNames[name]) fail('Unknown browser: ' + name);
  const ids = new Set(browserTests.map(test => test.id));
  for (const id of (onlyTests || []).concat(skipTests)) if (!ids.has(id)) fail('Unknown browser test: ' + id + ' (known: ' + [...ids].join(', ') + ')');
}

function main() {
  checkOptions();
  if (!browserOnly) {
    for (const step of steps) {
      execute(step.label, step.command, step.args);
      for (const file of step.extra || []) execute(step.label + ' — ' + file, step.command, ['--check', file]);
    }
  }
  if (!coreOnly) {
    const selected = browserTests.filter(test => (!onlyTests || onlyTests.includes(test.id)) && !skipTests.includes(test.id));
    if (!selected.length) { process.stderr.write('No browser tests selected.\n'); process.exit(2); }
    const browserLabel = browsers.map(name => browserNames[name]).join(' and ');
    for (const test of selected) {
      execute(test.label + ' — ' + browserLabel, process.execPath, [test.file, '.', '--browsers=' + browsers.join(',')]);
    }
  }
  const partial = onlyTests || skipTests.length || browsers.length < 2;
  const kind = coreOnly ? 'Core' : browserOnly ? 'Browser' : 'Full';
  process.stdout.write('\n' + kind + ' test suite' + (partial && !coreOnly ? ' (selected part)' : '') + ': PASS\n');
}

try {
  main();
} catch (error) {
  process.stderr.write((error.stack || String(error)) + '\n');
  process.exit(1);
}
