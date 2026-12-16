'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const coreOnly = process.argv.includes('--core-only');
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const steps = [
  {
    label: 'JavaScript syntax',
    command: process.execPath,
    args: ['--check', 'js/board-registry.js'],
    extra: [
      'js/storage.js', 'js/bootstrap.js', 'js/board-loader.js', 'js/app.js',
      'docs/testing/board_loader_smoke_test.js',
      'docs/testing/a1200_rev1d1_package_smoke_test.js', 'docs/testing/cd32_rev3_package_smoke_test.js', 'js/data-quality-cd32-rev3.js', 'docs/testing/cd32_rev3_browser_test.js',
      'docs/testing/cd32_rev4_1_package_smoke_test.js', 'js/data-quality-cd32-rev4-1.js', 'docs/testing/cd32_rev4_1_browser_test.js', 'docs/testing/a500_rev8a_package_smoke_test.js',
      'docs/testing/rendering_performance_regression_harness.js',
      'docs/testing/a1200_large_net_hover_test.js',
      'docs/testing/a1200_p1_expansion_hover_test.js',
      'docs/testing/a1200_p1_expansion_hover_browser_test.js',
      'docs/testing/storage_regression_browser_test.js', 'docs/testing/a500_rev8a_browser_test.js',
      'docs/testing/a2000_rev6a_package_smoke_test.js', 'js/data-quality-a2000-rev6a.js', 'docs/testing/a2000_rev6a_browser_test.js',
      'docs/testing/bottom_side_mirror_browser_test.js'
    ]
  },
  {
    label: 'Python syntax',
    command: python,
    args: ['-m', 'py_compile', 'scripts/build_a1200_rev1d1.py', 'scripts/build_a500_rev8a.py', 'scripts/build_cd32_rev3.py', 'scripts/build_cd32_rev4_1.py', 'scripts/build_a2000_rev6a.py', 'docs/testing/validate_board_packages.py', 'docs/testing/check_documentation.py', 'docs/testing/verify_svg_data_ids.py', 'docs/testing/validate_board_packages_test.py', 'docs/testing/check_documentation_test.py']
  },
  { label: 'Board loader', command: process.execPath, args: ['docs/testing/board_loader_smoke_test.js'] },
  { label: 'A1200 package smoke test', command: process.execPath, args: ['docs/testing/a1200_rev1d1_package_smoke_test.js', '.'] },
  { label: 'CD32 Rev 3 package smoke test', command: process.execPath, args: ['docs/testing/cd32_rev3_package_smoke_test.js', '.'] },
  { label: 'CD32 Rev 4.1 package smoke test', command: process.execPath, args: ['docs/testing/cd32_rev4_1_package_smoke_test.js', '.'] },
  { label: 'A500 Rev 8A package smoke test', command: process.execPath, args: ['docs/testing/a500_rev8a_package_smoke_test.js', '.'] },
  { label: 'A2000 Rev 6A package smoke test', command: process.execPath, args: ['docs/testing/a2000_rev6a_package_smoke_test.js', '.'] },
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
}

function main() {
  for (const step of steps) {
    execute(step.label, step.command, step.args);
    for (const file of step.extra || []) execute(step.label + ' — ' + file, step.command, ['--check', file]);
  }
  if (!coreOnly) {
    execute('A500 Rev 8A real-browser board-switch regression — Chromium and Firefox', process.execPath,
      ['docs/testing/a500_rev8a_browser_test.js', '.']);
    execute('Storage regression — Chromium and Firefox', process.execPath,
      ['docs/testing/storage_regression_browser_test.js', '.', '--browsers=chromium,firefox']);
    execute('P1 real-browser hover regression — Chromium and Firefox', process.execPath,
      ['docs/testing/a1200_p1_expansion_hover_browser_test.js', '.']);
    execute('CD32 Rev 3 real-browser interaction and board-switch regression — Chromium and Firefox', process.execPath,
      ['docs/testing/cd32_rev3_browser_test.js', '.']);
    execute('CD32 Rev 4.1 real-browser interaction and board-switch regression — Chromium and Firefox', process.execPath,
      ['docs/testing/cd32_rev4_1_browser_test.js', '.']);
    execute('A2000 Rev 6A real-browser connector hover and board-switch regression — Chromium and Firefox', process.execPath,
      ['docs/testing/a2000_rev6a_browser_test.js', '.']);
    execute('Mirrored bottom-side view regression, all boards — Chromium and Firefox', process.execPath,
      ['docs/testing/bottom_side_mirror_browser_test.js', '.']);
  }
  process.stdout.write('\n' + (coreOnly ? 'Core' : 'Full') + ' test suite: PASS\n');
}

try {
  main();
} catch (error) {
  process.stderr.write((error.stack || String(error)) + '\n');
  process.exit(1);
}
