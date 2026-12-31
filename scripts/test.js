'use strict';

const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const coreOnly = argv.includes('--core-only');
const browserOnly = argv.includes('--browser-only');
// Only CI passes this: a browser test that fails is run once more, and named as flaky if it then passes (issue #248).
const retryFailed = argv.includes('--retry-failed');
function listOption(name) {
  const found = argv.find(value => value.startsWith('--' + name + '='));
  return found ? found.slice(name.length + 3).split(',').map(value => value.trim()).filter(Boolean) : null;
}
const browsers = listOption('browsers') || ['chromium'];
const onlyTests = listOption('only');
const skipTests = listOption('skip') || [];
// Boards for the tests that go through every board. None named, or none after the =, means all of them.
const onlyBoards = listOption('boards') || [];
const drawing = (listOption('drawing') || ['canvas'])[0];
const jobsOption = listOption('jobs');
const cpuCount = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
const jobs = jobsOption ? Number(jobsOption[0]) : Math.max(1, Math.min(4, cpuCount));
// Core steps use a whole processor each, and some start several processes, so half the CPUs are left free.
const coreJobs = jobsOption ? jobs : Math.max(1, Math.min(4, Math.floor(cpuCount / 2)));
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const onlineOnlyScripts = fs.existsSync(path.join(root, 'online-only'))
  ? fs.readdirSync(path.join(root, 'online-only')).filter(name => name.endsWith('.js')).map(name => 'online-only/' + name)
  : [];
// Core steps. `alone` steps run first, one at a time; the rest run side by side, so each must write only
// to a temporary folder of its own. `slow` steps start before the others, to shorten the whole run.
const steps = [
  {
    label: 'JavaScript syntax',
    syntaxFiles: [
      'js/board-registry.js', 'js/board-fingerprints.js', 'docs/testing/board_order_test.js', 'docs/testing/issue_289_manual_sheet_walk.js', 'docs/testing/issue_283_manual_sheet_walk.js',
      'docs/testing/issue_360_manual_sheet_walk.js', 'js/version.js', 'docs/testing/app_version_test.js', 'js/pad-label.js', 'docs/testing/pad_label_test.js', 'js/backup-format.js', 'js/copper-paths.js', 'js/net-fingerprint.js', 'js/continuity.js', 'docs/testing/continuity_test.js', 'js/app-window.js', 'js/backup.js', 'js/verified-copper.js', 'js/test-list.js', 'js/project-history.js', 'docs/testing/test_list_browser_test.js', 'js/test-steps.js', 'docs/testing/test_steps_test.js', 'js/supply-steps.js', 'docs/testing/supply_steps_test.js', 'js/supply-panel.js', 'js/power-points.js', 'js/float-window.js', 'js/test-map.js', 'js/test-marks.js', 'js/test-button.js', 'js/guided-test.js', 'js/projects.js', 'docs/testing/projects_browser_test.js', 'docs/testing/guided_test_browser_test.js', 'docs/testing/guided_supply_browser_test.js', 'docs/testing/show_verified_browser_test.js', 'docs/testing/guided_test_helpers.js', 'docs/testing/backup_format_test.js', 'docs/testing/backup_browser_test.js', 'docs/testing/issue_280_manual_sheet_walk.js', 'js/search-results.js', 'docs/testing/search_results_test.js', 'docs/testing/search_results_browser_test.js', 'docs/testing/issue_302_manual_sheet_walk.js', 'docs/testing/issue_314_manual_sheet_walk.js', 'js/keyboard.js', 'js/walkthrough.js', 'docs/testing/walkthrough_browser_test.js', 'docs/testing/issue_335_manual_sheet_walk.js', 'js/board-menu.js', 'docs/testing/board_menu_browser_test.js', 'docs/testing/issue_293_manual_sheet_walk.js', 'docs/testing/keyboard_shortcuts_test.js', 'docs/testing/keyboard_browser_test.js', 'docs/testing/issue_230_manual_sheet_walk.js', 'docs/testing/issue_231_manual_sheet_walk.js', 'js/storage.js', 'js/bootstrap.js', 'js/board-loader.js', 'js/loupe.js',
      'scripts/capture_readme_screenshots.js', 'scripts/make_sample_backup.js', 'scripts/build_documents.js', 'js/document-readme.js', 'js/document-changelog.js', 'js/data-quality/data-quality-a600-rev2a.js', 'docs/testing/documents_test.js', 'docs/testing/reading_window_browser_test.js', 'docs/testing/issue_164_manual_sheet_walk.js', 'docs/testing/board_loader_smoke_test.js',
      'docs/testing/a1200_rev1d1_package_smoke_test.js', 'js/data-quality/data-quality-a1200-rev1d1.js', 'docs/testing/a1200_rev2b_package_smoke_test.js', 'js/data-quality/data-quality-a1200-rev2b.js', 'docs/testing/a1200_rev2b_browser_test.js', 'docs/testing/a4000d_rev2_package_smoke_test.js', 'js/data-quality/data-quality-a4000d-rev2.js', 'docs/testing/a4000d_rev2_browser_test.js', 'docs/testing/a4000t_rev4_package_smoke_test.js', 'js/data-quality/data-quality-a4000t-rev4.js', 'docs/testing/a4000t_rev4_browser_test.js', 'docs/testing/cd32_rev3_package_smoke_test.js', 'js/data-quality/data-quality-cd32-rev3.js', 'docs/testing/cd32_rev3_browser_test.js',
      'docs/testing/cd32_rev4_1_package_smoke_test.js', 'js/data-quality/data-quality-cd32-rev4-1.js', 'docs/testing/cd32_rev4_1_browser_test.js', 'docs/testing/a500_rev8a_package_smoke_test.js',
      'docs/testing/rendering_performance_regression_harness.js',
      'docs/testing/a1200_large_net_hover_test.js',
      'docs/testing/a1200_p1_expansion_hover_test.js',
      'docs/testing/connector_contacts_test.js', 'docs/testing/rgb_video_port_test.js', 'docs/testing/issue_299_manual_sheet_walk.js', 'docs/testing/port_pins_test.js', 'docs/testing/probe_points_test.js', 'docs/testing/built_in_circuits_test.js', 'docs/testing/issue_371_manual_sheet_walk.js', 'docs/testing/issue_300_manual_sheet_walk.js',
      'scripts/app_script.js', 'scripts/copper_paths.js', 'scripts/check_copper_paths.js', 'scripts/net_fingerprint.js', 'scripts/audit_repair_data.js', 'js/component-parts.js', 'js/repair-records.js', 'js/repair-places.js', 'js/repair-forms.js', 'js/repair-lists.js', 'js/part-marks.js', 'js/ic-pins.js', 'js/ic-panel.js', 'docs/testing/ic_pins_test.js', 'js/report.js', 'js/report-picture.js', 'js/report-window.js', 'docs/testing/report_test.js', 'docs/testing/repair_records_test.js', 'docs/testing/repair_records_browser_test.js', 'docs/testing/component_outlines_test.js', 'docs/testing/copper_paths_test.js', 'docs/testing/repair_data_test.js',
      'docs/testing/a1200_p1_expansion_hover_browser_test.js', 'docs/testing/a1200_line1345_browser_test.js', 'docs/testing/a1200_plane_nets_browser_test.js',
      'docs/testing/storage_regression_browser_test.js', 'docs/testing/a500_rev8a_browser_test.js',
      'docs/testing/a2000_rev6a_package_smoke_test.js', 'js/data-quality/data-quality-a2000-rev6a.js', 'docs/testing/a2000_rev6a_browser_test.js',
      'docs/testing/a2000_eatx_r31_package_smoke_test.js', 'js/data-quality/data-quality-a2000-eatx-r31.js', 'docs/testing/a2000_eatx_r31_browser_test.js',
      'docs/testing/reamiga_4000cr_package_smoke_test.js', 'js/data-quality/data-quality-reamiga-4000cr.js', 'docs/testing/reamiga_4000cr_browser_test.js',
      'docs/testing/bottom_side_mirror_browser_test.js', 'docs/testing/draw2_copper_browser_test.js', 'docs/testing/pointer_anchor_browser_test.js', 'docs/testing/zoom_limits_browser_test.js', 'docs/testing/zoom_to_selection_browser_test.js', 'docs/testing/trace_multi_select_browser_test.js', 'docs/testing/undock_panel_browser_test.js', 'docs/testing/saved_traces_browser_test.js', 'docs/testing/issue_278_manual_sheet_walk.js', 'docs/testing/issue_287_manual_sheet_walk.js', 'docs/testing/issue_268_manual_sheet_walk.js', 'docs/testing/issue_251_manual_sheet_walk.js', 'docs/testing/issue_254_manual_sheet_walk.js', 'docs/testing/issue_250_manual_sheet_walk.js', 'docs/testing/issue_236_manual_sheet_walk.js', 'docs/testing/issue_219_manual_sheet_walk.js', 'docs/testing/issue_197_manual_sheet_walk.js', 'docs/testing/board_address_browser_test.js', 'docs/testing/issue_199_manual_sheet_walk.js', 'docs/testing/issue_98_manual_sheet_walk.js', 'js/canvas-renderer.js', 'js/benchmark.js', 'docs/testing/canvas_renderer_browser_test.js', 'docs/testing/accelerated_rendering_browser_test.js', 'docs/testing/opposite_overlay_browser_test.js', 'docs/testing/issue_58_manual_sheet_walk.js', 'docs/testing/issue_193_manual_sheet_walk.js', 'docs/testing/ui_helpers.js', 'scripts/connectivity_before_view.js', 'scripts/connectivity_ab_report.js',
      'docs/testing/licences_test.js', 'docs/testing/issue_60_manual_sheet_walk.js', 'scripts/package_contents.js', 'scripts/build_release_zip.js', 'scripts/online_build.js', 'scripts/build_online.js', 'scripts/unreleased.js', 'scripts/affects_drawing.js', 'docs/testing/affects_drawing_test.js', 'docs/testing/browser_retry_test.js', 'docs/testing/browser_waits_test.js', 'scripts/nightly_report.js', 'docs/testing/nightly_report_test.js', 'scripts/release_report.js', 'docs/testing/release_report_test.js', 'scripts/choose_development_source.js', 'docs/testing/development_source_test.js', 'docs/testing/issue_206_manual_sheet_walk.js', 'docs/testing/distributions_test.js', 'docs/testing/distributions_browser_test.js', 'docs/testing/package_contents_test.js', 'scripts/check_public_release.js', 'docs/testing/public_release_test.js',
      'docs/testing/source_text_escaping_test.js', 'docs/testing/storage_corrupt_records_test.js', 'docs/testing/issue_130_manual_sheet_walk.js',
      'scripts/build_favicons.js', 'scripts/capture_board_pictures.js', 'scripts/capture_feature_pictures.js', 'docs/testing/favicon_test.js', 'docs/testing/fit_view_margin_test.js', 'docs/testing/issue_137_manual_sheet_walk.js', 'docs/testing/issue_140_manual_sheet_walk.js', 'docs/testing/issue_189_manual_sheet_walk.js', 'docs/testing/issue_93_124_manual_sheet_walk.js', 'docs/testing/issue_191_manual_sheet_walk.js', 'docs/testing/issue_63_manual_sheet_walk.js', 'docs/testing/issue_64_manual_sheet_walk.js', 'docs/testing/issue_149_manual_sheet_walk.js', 'docs/testing/issue_150_manual_sheet_walk.js', 'docs/testing/issue_151_manual_sheet_walk.js', 'docs/testing/issue_166_manual_sheet_walk.js', 'docs/testing/issue_71_manual_sheet_walk.js', 'docs/testing/issue_28_manual_sheet_walk.js', 'docs/testing/issue_31_manual_sheet_walk.js', 'docs/testing/issue_73_manual_sheet_walk.js', 'docs/testing/issue_194_manual_sheet_walk.js', 'docs/testing/issue_214_manual_sheet_walk.js', 'docs/testing/issue_329_manual_sheet_walk.js', 'docs/testing/issue_140_ui_browser_test.js', 'docs/testing/ui_helpers.js', 'js/site-config.js', 'js/environment.js', 'docs/testing/environment_test.js', 'docs/testing/environment_browser_test.js',
      // Read from the folder, which someone hosting their own copy may delete.
      'docs/testing/feedback_worker_test.js',
      'scripts/check_release_commit.js', 'scripts/check_release_zip.js', 'scripts/check_public_site.js', 'docs/testing/release_checks_test.js',
      ...onlineOnlyScripts
    ]
  },
  {
    label: 'Python syntax',
    alone: true, // writes the __pycache__ files that the other Python steps read
    command: python,
    args: ['-m', 'py_compile', 'scripts/build_a1200_rev1d1.py', 'scripts/connector_contacts.py', 'scripts/port_pins.py', 'scripts/probe_points.py', 'scripts/built_in_circuits.py', 'scripts/build_a1200_rev2b.py', 'scripts/build_a4000d_rev2.py', 'scripts/build_a4000t_rev4.py', 'scripts/build_a500_rev8a.py', 'scripts/build_a600_rev2a.py', 'docs/testing/a600_rev2a_builder_test.py', 'scripts/build_cd32_rev3.py', 'scripts/cd32_plane_nets.py', 'scripts/build_cd32_rev4_1.py', 'scripts/build_a2000_rev6a.py', 'scripts/build_a2000_eatx_r31.py', 'scripts/build_reamiga_4000cr.py', 'scripts/extract_a2000_eatx_silk_text.py', 'docs/testing/validate_board_packages.py', 'docs/testing/check_documentation.py', 'docs/testing/verify_svg_data_ids.py', 'docs/testing/validate_board_packages_test.py', 'docs/testing/check_documentation_test.py', 'scripts/check_connectivity.py', 'docs/testing/check_connectivity_test.py', 'scripts/source_archive.py', 'docs/testing/build_dependencies_test.py']
  },
  { label: 'Board order (issue #289)', command: process.execPath, args: ['docs/testing/board_order_test.js', '.'] },
  { label: 'App version (issue #116)', command: process.execPath, args: ['docs/testing/app_version_test.js', '.'] },
  { label: 'Online/offline environment (issue #148)', command: process.execPath, args: ['docs/testing/environment_test.js', '.'] },
  { label: 'Feedback Worker (issue #323)', command: process.execPath, args: ['docs/testing/feedback_worker_test.js', '.'] },
  { label: 'Release checks (issue #317)', command: process.execPath, args: ['docs/testing/release_checks_test.js', '.'] },
  { label: 'Pad tooltip label (issue #59)', command: process.execPath, args: ['docs/testing/pad_label_test.js', '.'] },
  { label: 'Grouped search results (issue #302)', command: process.execPath, args: ['docs/testing/search_results_test.js', '.'] },
  { label: 'Keyboard rules (issues #93 and #124)', command: process.execPath, args: ['docs/testing/keyboard_shortcuts_test.js', '.'] },
  { label: 'README and changelog in the app (issue #164)', command: process.execPath, args: ['docs/testing/documents_test.js', '.'] },
  { label: 'Favicon (issue #137)', command: process.execPath, args: ['docs/testing/favicon_test.js', '.'] },
  { label: 'Fit-view margin (issue #64)', command: process.execPath, args: ['docs/testing/fit_view_margin_test.js', '.'] },
  { label: 'Application ZIP contents (issue #48)', command: process.execPath, args: ['docs/testing/package_contents_test.js', '.'] },
  { label: 'Licences and notices (issue #60)', command: process.execPath, args: ['docs/testing/licences_test.js', '.'] },
  { label: 'Offline and online distributions (issue #149)', command: process.execPath, args: ['docs/testing/distributions_test.js', '.'], slow: true },
  { label: 'Development site: branch shown and workflows (issue #206)', command: process.execPath, args: ['docs/testing/development_source_test.js', '.'] },
  { label: 'Which browser tests a pull request runs (issues #232 and #248)', command: process.execPath, args: ['docs/testing/affects_drawing_test.js', '.'] },
  { label: 'A failed browser test is run once more in CI, and reported (issue #248)', command: process.execPath, args: ['docs/testing/browser_retry_test.js', '.'] },
  { label: 'Waits in the browser tests (issue #248)', command: process.execPath, args: ['docs/testing/browser_waits_test.js', '.'] },
  { label: 'Nightly run: its issue and its permissions (issue #248)', command: process.execPath, args: ['docs/testing/nightly_report_test.js', '.'] },
  { label: 'Public website release check and workflow (issue #151)', command: process.execPath, args: ['docs/testing/public_release_test.js', '.'] },
  { label: 'Source-text escaping (issue #129)', command: process.execPath, args: ['docs/testing/source_text_escaping_test.js', '.'] },
  { label: 'Backup file format (issue #280)', command: process.execPath, args: ['docs/testing/backup_format_test.js', '.'] },
  { label: 'Corrupt stored records (issue #130)', command: process.execPath, args: ['docs/testing/storage_corrupt_records_test.js', '.'] },
  { label: 'Board loader', command: process.execPath, args: ['docs/testing/board_loader_smoke_test.js'] },
  { label: 'A1200 package smoke test', command: process.execPath, args: ['docs/testing/a1200_rev1d1_package_smoke_test.js', '.'] },
  { label: 'A1200 Rev 2B package smoke test', command: process.execPath, args: ['docs/testing/a1200_rev2b_package_smoke_test.js', '.'] },
  { label: 'CD32 Rev 3 package smoke test', command: process.execPath, args: ['docs/testing/cd32_rev3_package_smoke_test.js', '.'] },
  { label: 'CD32 Rev 4.1 package smoke test', command: process.execPath, args: ['docs/testing/cd32_rev4_1_package_smoke_test.js', '.'] },
  { label: 'A500 Rev 8A package smoke test', command: process.execPath, args: ['docs/testing/a500_rev8a_package_smoke_test.js', '.'] },
  { label: 'A2000 Remake Rev 1.7 package smoke test', command: process.execPath, args: ['docs/testing/a2000_rev6a_package_smoke_test.js', '.'] },
  { label: 'ReAmiga 4000CR package smoke test', command: process.execPath, args: ['docs/testing/reamiga_4000cr_package_smoke_test.js', '.'] },
  { label: 'A2000 EATX Rev 3.1 package smoke test', command: process.execPath, args: ['docs/testing/a2000_eatx_r31_package_smoke_test.js', '.'] },
  { label: 'A4000D Rev 2 package smoke test', command: process.execPath, args: ['docs/testing/a4000d_rev2_package_smoke_test.js', '.'] },
  { label: 'A4000T Rev 4 package smoke test', command: process.execPath, args: ['docs/testing/a4000t_rev4_package_smoke_test.js', '.'] },
  { label: 'Rendering regression', command: process.execPath, args: ['docs/testing/rendering_performance_regression_harness.js', '.', '2000'], slow: true },
  { label: 'A1200 large-net hover regression', command: process.execPath, args: ['docs/testing/a1200_large_net_hover_test.js', '.', '2000'], slow: true },
  { label: 'A1200 P1 geometry regression', command: process.execPath, args: ['docs/testing/a1200_p1_expansion_hover_test.js', '.'] },
  { label: 'Generated connector contacts', command: process.execPath, args: ['docs/testing/connector_contacts_test.js', '.'] },
  { label: 'RGB video port pin names', command: process.execPath, args: ['docs/testing/rgb_video_port_test.js'] },
  { label: 'Port pin names (issue #300)', command: process.execPath, args: ['docs/testing/port_pins_test.js'] },
  { label: 'Port pin names are up to date in every adapter', command: python, args: ['scripts/port_pins.py', '--check'] },
  { label: 'Probe points for continuity tests (issue #283)', command: process.execPath, args: ['docs/testing/probe_points_test.js'] },
  { label: 'Probe points are up to date in every adapter', command: python, args: ['scripts/probe_points.py', '--check'] },
  { label: 'Built-in circuits on every board (issue #371)', command: process.execPath, args: ['docs/testing/built_in_circuits_test.js'] },
  { label: 'Built-in circuits are up to date in every adapter', command: python, args: ['scripts/built_in_circuits.py', '--check'] },
  { label: 'Copper paths between pads (issue #281)', command: process.execPath, args: ['docs/testing/copper_paths_test.js'] },
  { label: 'Faults, repairs, components and notes: what they amount to (issue #284)', command: process.execPath, args: ['docs/testing/repair_records_test.js'] },
  { label: 'Project report: what is in it, and that names stay text (issue #284)', command: process.execPath, args: ['docs/testing/report_test.js'] },
  { label: 'Pins of an IC: states, counts and order, on every board (issue #284)', command: process.execPath, args: ['docs/testing/ic_pins_test.js'] },
  { label: 'Component outlines and IDs that two parts share (issue #284)', command: process.execPath, args: ['docs/testing/component_outlines_test.js'] },
  { label: 'Repair data rules and net fingerprints (issue #281)', command: process.execPath, args: ['docs/testing/repair_data_test.js'] },
  { label: 'Steps of a guided continuity test (issue #283)', command: process.execPath, args: ['docs/testing/test_steps_test.js'] },
  { label: 'Steps of a continuity test on ground and the main supplies (issue #283)', command: process.execPath, args: ['docs/testing/supply_steps_test.js'] },
  { label: 'Continuity tests: what is saved, what counts and what turns green (issue #283)', command: process.execPath, args: ['docs/testing/continuity_test.js'] },
  { label: 'Every board fits the rules for repair records (issue #281)', command: process.execPath, args: ['scripts/audit_repair_data.js', '--check'], slow: true },
  { label: 'Registered-board SVG and data validation', command: python, args: ['docs/testing/validate_board_packages.py', '.'] },
  { label: 'Board validator self-tests', command: python, args: ['docs/testing/validate_board_packages_test.py'] },
  { label: 'Connectivity integrity checks (issue #83)', command: python, args: ['scripts/check_connectivity.py', '--check'], slow: true },
  { label: 'Connectivity check self-tests', command: python, args: ['docs/testing/check_connectivity_test.py'] },
  { label: 'Build dependency pin and archive extraction (issue #128)', command: python, args: ['docs/testing/build_dependencies_test.py', '.'] },
  { label: 'A600 Rev 2A builder matches the committed package (issues #98 and #193)', command: python, args: ['docs/testing/a600_rev2a_builder_test.py', '.'] },
  { label: 'Documentation checker self-tests', command: python, args: ['docs/testing/check_documentation_test.py'] },
  { label: 'Documentation consistency', command: python, args: ['docs/testing/check_documentation.py', '.'] }
];

function execute(label, command, args) {
  report(label, spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }));
}

// Compiles each script without running it, all in this process: starting Node once per file took longer
// than every check but the slowest. The app's scripts are classic scripts, which is how they are compiled.
function checkSyntax(step) {
  const files = [...new Set(step.syntaxFiles)];
  for (const file of files) {
    let error = null;
    try { new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file }); } catch (e) { error = e; }
    if (error) report(step.label + ' — ' + file, { status: 1, error });
  }
  process.stdout.write('PASS ' + step.label + ' (' + files.length + ' files)\n');
}

// Prints PASS, or FAIL with the command's complete output and exits, exactly as the sequential runner always has.
function report(label, result) {
  const status = print(label, result);
  if (status) process.exit(status);
}

// Prints the result and returns the exit code it calls for.
function print(label, result) {
  if (result.error || result.status !== 0) {
    process.stderr.write('\nFAIL ' + label + '\n');
    if (result.stdout) process.stderr.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.error) process.stderr.write(result.error.stack || String(result.error));
    return result.status || 1;
  }
  process.stdout.write('PASS ' + label + (result.flaky ? ' (FLAKY: failed, then passed on the second try)' : '') + '\n');
  if (label === 'Registered-board SVG and data validation') reportPadLineIntegrity(result.stdout);
  return 0;
}

// Runs a command without blocking, buffering its output so concurrent scripts never interleave.
function executeAsync(command, args, children) {
  return new Promise(resolve => {
    const child = spawn(command, args, { cwd: root });
    children.add(child);
    const out = [], err = [];
    child.stdout.on('data', chunk => out.push(chunk));
    child.stderr.on('data', chunk => err.push(chunk));
    let error = null;
    child.on('error', e => { error = e; });
    child.on('close', code => {
      children.delete(child);
      resolve({ status: error ? null : code, error, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') });
    });
  });
}

// Runs test scripts, up to `limit` at a time, starting `slow` ones first. Results print in the given order,
// each one whole once it and every test before it has finished. The first failure in that order stops the
// run: other running scripts are stopped, or with `finishRunning` left to finish, so that they remove
// their temporary folders. With `announce`, each test's name and time are printed as it starts and ends,
// so that the log of a job stopped at its time limit names the test that was still running (issue #227).
// With `retry`, a test that fails is run once more, and only a second failure counts. Returns the labels of
// the tests that needed it.
async function runConcurrently(items, limit, { finishRunning = false, announce = false, retry = false } = {}) {
  const queue = items.map((item, index) => index).sort((a, b) => Boolean(items[b].slow) - Boolean(items[a].slow));
  const results = new Array(items.length), children = new Set(), flaky = [];
  let next = 0, printed = 0, failed = 0;
  const flush = () => {
    while (!failed && printed < items.length && results[printed]) {
      const result = results[printed];
      failed = print(items[printed].label, result);
      if (failed && !finishRunning) {
        for (const child of children) child.kill();
        process.exit(failed);
      }
      printed++;
    }
  };
  const worker = async () => {
    while (!failed && next < queue.length) {
      const index = queue[next++], { label } = items[index];
      const run = async name => {
        const started = Date.now();
        if (announce) progress('START ' + name);
        const result = await executeAsync(items[index].command, items[index].args, children);
        if (announce) progress('END   ' + name + ' — ' + duration(Date.now() - started));
        return result;
      };
      let result = await run(label);
      if (retry && !failed && (result.error || result.status !== 0)) {
        // Printed now, not in its turn, so that the first error is in the log even if the job is then stopped.
        print(label + ' (first try; running it once more)', result);
        const first = result;
        result = await run(label + ' (second try)');
        if (!result.error && result.status === 0) {
          result.flaky = true;
          flaky.push(label);
          reportFlaky(label, first);
        }
      }
      results[index] = result;
      flush();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failed) process.exit(failed);
  return flaky;
}

// Names a flaky test where it is easy to see in GitHub: a warning on the run, and its first error in the
// run's summary. Test output is escaped, so that it can only ever be shown as text.
function reportFlaky(label, first) {
  // Playwright colours parts of its messages.
  const output = (first.stderr.trim() || (first.error && String(first.error.stack || first.error)) || first.stdout.trim() || 'It printed nothing.').replace(/\x1b\[[\d;]*m/g, '');
  const lines = output.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  // Node can print the line of code that threw first, and it may say "new Error(", so the message must start the line.
  const error = (lines.find(line => /^\w*Error\b|FAIL/.test(line)) || lines[0]).slice(0, 300);
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = (label + ' failed, then passed on the second try. First error: ' + error).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    process.stdout.write('::warning title=Flaky browser test::' + message + '\n');
  }
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  const text = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const shown = output.length > 5000 ? output.slice(0, 5000) + '\n… (the rest is in the log)' : output;
  // The empty line before <pre> matters: without it, GitHub reads what follows an empty line in the output as Markdown.
  try {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '<h3>Flaky browser test</h3>\n<p><strong>' + text(label) +
      '</strong> failed, then passed on the second try. Its first error:</p>\n\n<pre>' + text(shown) + '</pre>\n\n');
  } catch (e) { process.stderr.write('Could not write the run summary: ' + e.message + '\n'); }
}

const duration = ms => { const seconds = Math.round(ms / 1000); return seconds < 60 ? seconds + ' s' : Math.floor(seconds / 60) + ' min ' + seconds % 60 + ' s'; };
const progress = text => process.stdout.write(new Date().toISOString().slice(11, 19) + ' ' + text + '\n');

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

// Real-browser regressions. The runner's default is Chromium only; pass --browsers=chromium,firefox for both.
// Each script also takes --browsers= directly (a script run on its own defaults to both).
// --drawing=svg runs the tests with "Accelerated rendering" off, so the board is live SVG (issue #189).
// `board` is the board a test is about; `allBoards` marks a test that goes through every board, or those in --boards=.
// scripts/affects_drawing.js uses both to choose what a pull request runs (issue #248).
// CI runs them in parallel jobs with --browser-only, --retry-failed, --browsers= and --only=/--skip= (see .github/workflows/browser-tests.yml).
const browserTests = [
  { id: 'a500', label: 'A500 Rev 8A real-browser board-switch regression', file: 'docs/testing/a500_rev8a_browser_test.js', board: 'a500-rev8a' },
  { id: 'storage', label: 'Storage regression', file: 'docs/testing/storage_regression_browser_test.js' },
  { id: 'a1200-p1', label: 'P1 real-browser hover regression', file: 'docs/testing/a1200_p1_expansion_hover_browser_test.js', board: 'a1200-rev1d1' },
  { id: 'a1200-line1345', label: 'A1200 LINE1345 catch-all real-browser regression', file: 'docs/testing/a1200_line1345_browser_test.js', board: 'a1200-rev1d1' },
  { id: 'a1200-planes', label: 'A1200 inner-layer plane nets real-browser regression', file: 'docs/testing/a1200_plane_nets_browser_test.js', board: 'a1200-rev1d1' },
  { id: 'a1200-rev2b', label: 'A1200 Rev 2B real-browser trapdoor connector, corrected nets and board-switch regression', file: 'docs/testing/a1200_rev2b_browser_test.js', board: 'a1200-rev2b' },
  { id: 'a4000d', label: 'A4000D Rev 2 real-browser plane nets, unconnected pins, connector hover and board-switch regression', file: 'docs/testing/a4000d_rev2_browser_test.js', board: 'a4000d-rev2' },
  { id: 'a4000t', label: 'A4000T Rev 4 real-browser layer views, plane nets, connector hover and board-switch regression', file: 'docs/testing/a4000t_rev4_browser_test.js', board: 'a4000t-rev4' },
  { id: 'cd32-rev3', label: 'CD32 Rev 3 real-browser interaction and board-switch regression', file: 'docs/testing/cd32_rev3_browser_test.js', board: 'cd32-rev3' },
  { id: 'cd32-rev4-1', label: 'CD32 Rev 4.1 real-browser interaction and board-switch regression', file: 'docs/testing/cd32_rev4_1_browser_test.js', board: 'cd32-rev4-1' },
  { id: 'a2000', label: 'A2000 Remake Rev 1.7 real-browser connector hover and board-switch regression', file: 'docs/testing/a2000_rev6a_browser_test.js', board: 'a2000-rev6a' },
  { id: 'a2000-eatx', label: 'A2000 EATX Rev 3.1 real-browser layer views, connector hover and board-switch regression', file: 'docs/testing/a2000_eatx_r31_browser_test.js', board: 'a2000-eatx-r31' },
  { id: 'reamiga', label: 'ReAmiga 4000CR real-browser layer views, connector hover, planes, source notes and board-switch regression', file: 'docs/testing/reamiga_4000cr_browser_test.js', board: 'reamiga-4000cr' },
  { id: 'mirror', label: 'Mirrored bottom-side view regression, all boards', file: 'docs/testing/bottom_side_mirror_browser_test.js', allBoards: true },
  { id: 'draw2', label: 'Inner-layer draw2 copper stays hidden, all boards (issue #71)', file: 'docs/testing/draw2_copper_browser_test.js', allBoards: true },
  { id: 'pointer', label: 'Zoom and drag follow the pointer, all boards (issue #73)', file: 'docs/testing/pointer_anchor_browser_test.js', allBoards: true },
  { id: 'limits', label: 'Zoom-out limit and zoom kept on resizing, all boards (issue #197)', file: 'docs/testing/zoom_limits_browser_test.js', allBoards: true },
  { id: 'zoom-selection', label: 'Middle click and long press zoom to the connection, all boards (issue #219)', file: 'docs/testing/zoom_to_selection_browser_test.js', allBoards: true },
  { id: 'multi-select', label: 'Selecting several traces (issue #236)', file: 'docs/testing/trace_multi_select_browser_test.js' },
  { id: 'undock', label: 'Undocking the connection panel (issue #251)', file: 'docs/testing/undock_panel_browser_test.js' },
  { id: 'walkthrough', label: 'Take the tour: the walkthrough page and the ways into it (issue #335)', file: 'docs/testing/walkthrough_browser_test.js' },
  { id: 'saved-traces', label: 'Saving selected traces (issue #278)', file: 'docs/testing/saved_traces_browser_test.js' },
  { id: 'backup', label: 'Back up, transfer and delete saved data (issue #280)', file: 'docs/testing/backup_browser_test.js' },
  { id: 'projects', label: 'Repair projects (issue #282)', file: 'docs/testing/projects_browser_test.js' },
  { id: 'guided-test', label: 'Guided continuity test (issue #283)', file: 'docs/testing/guided_test_browser_test.js' },
  { id: 'show-verified', label: 'Show verified: tested copper in green (issue #283)', file: 'docs/testing/show_verified_browser_test.js' },
  { id: 'test-list', label: 'List of tests, history and retests (issue #283)', file: 'docs/testing/test_list_browser_test.js' },
  { id: 'repair-records', label: 'Faults, repairs, components and notes (issue #284)', file: 'docs/testing/repair_records_browser_test.js' },
  { id: 'guided-supply', label: 'Guided continuity test on ground and the main supplies, all boards (issue #283)', file: 'docs/testing/guided_supply_browser_test.js', allBoards: true },
  { id: 'address', label: 'Board selector with a board in the address (issue #199)', file: 'docs/testing/board_address_browser_test.js' },
  { id: 'board-menu', label: 'Board menu as a grid of pictures (issue #293)', file: 'docs/testing/board_menu_browser_test.js' },
  // Every board drawn both ways takes minutes, so it is in parts that can run at the same time.
  ...[1, 2, 3, 4].map(part => ({ id: 'canvas-' + part, label: 'Canvas and SVG drawing compared, part ' + part + ' of 4 (issue #189)', file: 'docs/testing/canvas_renderer_browser_test.js', args: ['--part=' + part + '/4'], allBoards: true })),
  { id: 'rendering', label: 'Accelerated rendering setting (issue #189)', file: 'docs/testing/accelerated_rendering_browser_test.js' },
  { id: 'overlay', label: 'Opposite Transparency overlay, all boards (issue #58)', file: 'docs/testing/opposite_overlay_browser_test.js', allBoards: true },
  { id: 'ui', label: 'Issue #140 interface and responsive-layout regression', file: 'docs/testing/issue_140_ui_browser_test.js' },
  { id: 'keyboard', label: 'Keyboard navigation and shortcuts regression (issues #93 and #124)', file: 'docs/testing/keyboard_browser_test.js' },
  { id: 'search', label: 'Grouped search results with a side chosen for each pin (issue #302)', file: 'docs/testing/search_results_browser_test.js' },
  { id: 'reading', label: 'Data-quality report, README and changelog window regression (issue #164)', file: 'docs/testing/reading_window_browser_test.js' },
  { id: 'environment', label: 'Online/offline environment real-browser regression (issue #148)', file: 'docs/testing/environment_browser_test.js' },
  { id: 'distributions', label: 'Offline and online distributions real-browser regression (issue #149)', file: 'docs/testing/distributions_browser_test.js' }
];
const browserNames = { chromium: 'Chromium', firefox: 'Firefox' };

function checkOptions() {
  const fail = message => { process.stderr.write(message + '\n'); process.exit(2); };
  if (coreOnly && browserOnly) fail('--core-only and --browser-only cannot be combined.');
  if (!browsers.length) fail('--browsers= needs at least one browser.');
  if (!Number.isInteger(jobs) || jobs < 1) fail('--jobs= needs a whole number of 1 or more.');
  if (!['canvas', 'svg'].includes(drawing)) fail('--drawing= is canvas or svg.');
  for (const name of browsers) if (!browserNames[name]) fail('Unknown browser: ' + name);
  if (onlyBoards.length) {
    global.window = {};
    require(path.join(root, 'js/board-registry.js'));
    const known = window.PCB_BOARD_REGISTRY.map(board => board.id);
    for (const id of onlyBoards) if (!known.includes(id)) fail('Unknown board: ' + id + ' (known: ' + known.join(', ') + ')');
  }
  const ids = new Set(browserTests.map(test => test.id));
  for (const id of (onlyTests || []).concat(skipTests)) if (!ids.has(id)) fail('Unknown browser test: ' + id + ' (known: ' + [...ids].join(', ') + ')');
}

async function main() {
  checkOptions();
  let flaky = [];
  if (!browserOnly) {
    const commands = steps.filter(step => !step.syntaxFiles);
    for (const step of steps.filter(step => step.syntaxFiles)) checkSyntax(step);
    for (const step of commands.filter(step => step.alone)) execute(step.label, step.command, step.args);
    await runConcurrently(commands.filter(step => !step.alone), coreJobs, { finishRunning: true });
  }
  if (!coreOnly) {
    const selected = browserTests.filter(test => (!onlyTests || onlyTests.includes(test.id)) && !skipTests.includes(test.id));
    if (!selected.length) { process.stderr.write('No browser tests selected.\n'); process.exit(2); }
    const browserLabel = browsers.map(name => browserNames[name]).join(' and ') + (drawing === 'svg' ? ', drawn as SVG' : '');
    const items = selected.map(test => ({
      label: test.label + ' — ' + browserLabel,
      command: process.execPath,
      args: [test.file, '.', '--browsers=' + browsers.join(','), ...(test.args || []), ...(test.allBoards && onlyBoards.length ? ['--boards=' + onlyBoards.join(',')] : []), ...(drawing === 'svg' ? ['--drawing=svg'] : [])]
    }));
    flaky = await runConcurrently(items, jobs, { announce: true, retry: retryFailed });
  }
  const partial = onlyTests || skipTests.length || onlyBoards.length || browsers.length < 2;
  const kind = coreOnly ? 'Core' : browserOnly ? 'Browser' : 'Full';
  process.stdout.write('\n' + kind + ' test suite' + (partial && !coreOnly ? ' (selected part)' : '') + ': PASS\n');
  if (flaky.length) process.stdout.write('FLAKY, passed only on the second try:\n- ' + flaky.join('\n- ') + '\n');
}

module.exports = { runConcurrently, browserTests };

if (require.main === module) {
  main().catch(error => {
    process.stderr.write((error.stack || String(error)) + '\n');
    process.exit(1);
  });
}
