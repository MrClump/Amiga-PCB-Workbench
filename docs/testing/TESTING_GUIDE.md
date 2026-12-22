# Testing guide — Amiga PCB Workbench

This guide describes the automated test suite and the checks that still require a real browser or manual acceptance. Run commands from the repository root.

## Requirements

- Node.js 22 for the current CI environment.
- Python 3.12 for board-data validation and the A1200 package builder.
- Playwright and its Chromium and Firefox browser binaries for the full suite.

Install the browser-test dependency and browsers for a local development environment. `npm ci` installs the exact Playwright version recorded in `package-lock.json`, checking each download against its recorded hash; CI does the same.

```sh
npm ci
npx playwright install chromium firefox
```

To upgrade Playwright, change its exact version in `package.json`, run `npm install`, and commit both `package.json` and the updated `package-lock.json`.

On a fresh Linux CI machine, use `npx playwright install --with-deps chromium firefox` to install the required system packages as well.

On Windows, if Firefox fails to launch with `browserType.launch: spawn UNKNOWN` (Windows reports "side-by-side configuration is incorrect") while Chromium works, the browsers were probably installed from a packaged app such as the Claude desktop app. Windows redirects that app's writes under `%LOCALAPPDATA%` to a private folder, and Firefox cannot load its `mozglue` library from there. Install the browsers outside `AppData` instead: set the user environment variable `PLAYWRIGHT_BROWSERS_PATH` (for example to `%USERPROFILE%\.ms-playwright`), restart the app or terminal, and run `npx playwright install chromium firefox` again.

## Standard commands

Run the complete automated suite, including storage and P1 browser regressions:

```sh
npm test
```

Run the core suite without launching browsers:

```sh
npm run test:core
```

Run only the cross-browser tests:

```sh
npm run test:browser
```

The full suite returns a non-zero exit code on the first failed check. Successful output is intentionally concise. On failure, the runner prints the failing command's complete standard output and error output.

### Running part of the browser suite

`node scripts/test.js` accepts options that select part of the browser suite. Continuous integration uses them to run the browser tests as parallel jobs. With no options, `npm test` and `npm run test:browser` run every browser test in Chromium only. To run them in both browsers locally, for example before a release, add `--browsers=chromium,firefox`: `npm run test:browser -- --browsers=chromium,firefox`.

| Option | Effect |
|---|---|
| `--core-only` | Run only the core suite, without browsers (`npm run test:core`). |
| `--browser-only` | Run only the browser tests (`npm run test:browser`). |
| `--browsers=<names>` | Run the browser tests in `chromium`, `firefox` or `chromium,firefox`. The default is `chromium`. |
| `--jobs=<n>` | Run up to `n` browser test scripts at once. The default is the smaller of 4 and the number of CPUs; `--jobs=1` runs them one after another. Each script's output is held until it finishes and is printed whole, in the usual order, so output never interleaves. The first failure stops the run with the same exit code as before. |
| `--only=<ids>` / `--skip=<ids>` | Run, or leave out, browser tests by comma-separated ID: `a500`, `storage`, `a1200-p1`, `a1200-line1345`, `a1200-planes`, `cd32-rev3`, `cd32-rev4-1`, `a2000`, `a2000-eatx`, `mirror`, `ui`, `keyboard`, `environment`, `distributions`. |

For example, `node scripts/test.js --browser-only --browsers=firefox --only=a2000` runs the A2000 Remake Rev 1.7 browser test in Firefox. Every browser test script also accepts `--browsers=` directly, for example `node docs/testing/a500_rev8a_browser_test.js . --browsers=chromium`.

### Local browser testing

The full browser suite takes a long time on a development machine, and continuous integration runs all of it, in both browsers, on every pull request that changes more than documentation (`.github/workflows/browser-tests.yml`). Locally:

- Run only the browser tests your change affects, in Chromium: `node scripts/test.js --browser-only --browsers=chromium --only=<ids>`. Run the whole browser suite locally only when the change touches Loupe (`js/app.js`), the board loader, storage, or several boards.
- Chromium is the runner's default. Firefox and the full matrix are covered by CI; run both locally with `--browsers=chromium,firefox` when you need to, for example before a release.
- Start long test runs in the background and keep working on documentation, issue notes or the manual test spreadsheet instead of waiting.
- Pull requests and issue work records still state exactly what ran locally (browsers and test IDs) and that CI ran the full matrix. Do not reduce what CI runs.

## What the suite covers

| Check | What it verifies | Execution type |
|---|---|---|
| JavaScript/Python syntax | Shared application, test and builder syntax | Static/runtime syntax |
| App version check (`docs/testing/app_version_test.js`) | `js/version.js` names the latest `CHANGELOG.md` release, its development flag is on exactly while the Unreleased section has entries, it writes `v<release>` or `v<release>+dev`, the tooltip and the development class into `#appVersion`, and `index.html` loads it before the bootstrap ([#116](https://github.com/MrClump/Amiga-PCB-Workbench/issues/116)) | Simulated DOM |
| Online/offline environment (`docs/testing/environment_test.js`) | `js/environment.js` with `js/site-config.js` gives `ONLINE` only for an approved `http`/`https` origin and `OFFLINE` for every other origin and every uncertain case; the flag and list cannot be changed; no other script or page names an approved origin; nothing in `js/` or any page refers to `online-only/` and the ZIP list takes nothing from it; `index.html` loads the configuration and environment first; every script in `online-only/` follows the naming, comment and flag-check conventions and is named in the loader's list, skipped if the folder has been removed; the development site is one of the approved origins or `null`, and no core script uses it ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)) | Node VM and static |
| Offline and online distributions (`docs/testing/distributions_test.js`) | Builds the ZIP and the online output from `HEAD`, twice each, and gets identical results. The ZIP holds exactly the package list; the online output is the same files plus the scripts in `online-only/`, its not-found page and `_headers`, and `sitemap.xml`, with no file over 25 MiB; only the pages differ, by the website's policy and, in `index.html`, the filled slot and the search engine tags. With `--noindex` every page asks to be left out of search results; the public build and the ZIP never do ([#182](https://github.com/MrClump/Amiga-PCB-Workbench/issues/182)). Missing, repeated and filled slots, website-only files in the list, an oversized file and an existing output each fail and leave nothing behind. Every HTML page has the approved security policy. Uncommitted changes are not in the outputs, so commit first; the slot and policy are also checked in the working copy ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)) | Static and command runs |
| Public website release check and workflow (`docs/testing/public_release_test.js`) | `scripts/check_public_release.js` accepts an official release with its ZIP and matching version, and refuses drafts, pre-releases, releases without the online build and malformed tags. In `deploy-public-site.yml` only the last step of the publishing job uses the Cloudflare secrets, that job runs no project script and every action is pinned; Wrangler has one exact version and a complete lockfile. It performs no deployment ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)) | Node VM and static |
| Pad tooltip label (`docs/testing/pad_label_test.js`) | `js/pad-label.js` gives the pin function, or a capacitor's, resistor's or diode's value with polarity for diodes and electrolytic or tantalum capacitors, on fixed examples from the board sources and on every component pad of every registered board ([#59](https://github.com/MrClump/Amiga-PCB-Workbench/issues/59)) | Node VM |
| Keyboard rules (`docs/testing/keyboard_shortcuts_test.js`) | `js/keyboard.js`: each shortcut key gives its action; no shortcut in a text box, search box or drop-down, or with Ctrl, Alt or Cmd; Space is left to a focused button, checkbox or link, other keys are not; a held key repeats only zoom; ↓/↑ stop at the ends of the results and Enter picks the highlighted result or the only one; every key shown in the shortcuts list maps to its action; Loupe and `index.html` use the shared list and rules ([#93](https://github.com/MrClump/Amiga-PCB-Workbench/issues/93), [#124](https://github.com/MrClump/Amiga-PCB-Workbench/issues/124)) | Simulated (Node vm, no DOM) |
| Favicon (`docs/testing/favicon_test.js`) | `index.html` and every data-quality page link the SVG favicon, the 32 × 32 PNG and the Apple touch icon in their `<head>` by relative paths that exist; `assets/favicon.svg` holds only `<svg>` and `<path>` elements, with no scripts, event handlers, links or external references, and has its `viewBox`; the PNGs have the sizes their links declare ([#137](https://github.com/MrClump/Amiga-PCB-Workbench/issues/137)) | Static |
| Fit-view margin (`docs/testing/fit_view_margin_test.js`) | Every registered board: where the package declares a source outline (`viewportClip`), the fit `viewBox` is the outline's bounding box plus the same margin on all four sides (50 units; 40 on the A2000 Remake, whose outline is 46 units below the top of the source frame; the A1200's earlier crop is 50.4 on the right), lies inside the source frame rect, and centres the Bottom-view mirror axis on the outline; each board's `viewBoxRevision` is the one recorded in the check, so a changed fit view needs the bump that discards stale saved views. The A500 Rev 8A, which has no source outline, keeps its whole source frame ([#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64)) | Simulated (Node vm, no DOM) |
| Application ZIP contents (`docs/testing/package_contents_test.js`) | Every entry in `package-contents.txt` matches a file; every file the app loads or links is in the list: the references in the packaged HTML pages, file paths quoted in `js/` and `css/`, the six package files the loader loads for each registered board and each adapter's data-quality page; `assets/`, `css/`, `js/` and `data/`, which the list includes whole, hold only runtime file types; every relative link or image in the packaged `README.md` and `CHANGELOG.md` points to a packaged file, and neither shows an image from the web ([#122](https://github.com/MrClump/Amiga-PCB-Workbench/issues/122)); and no `docs/`, `scripts/`, `.github/` or archive file would be packaged. Also checks the list matcher and the checker on synthetic repositories ([#48](https://github.com/MrClump/Amiga-PCB-Workbench/issues/48)) | Static |
| Source-text escaping (`docs/testing/source_text_escaping_test.js`) | Every `traceWarnings` item on every registered board is one `<li>` holding only `<strong>` markup. Markup injected into each source field the adapters use (plane labels, stray-pad lines, components, pins and Locator2 nets on both CD32 boards; labels, the Locator2-filled line, label conflicts and the `LINE1345` catch-all on the A1200; a conflicting line on the A600) comes out escaped and creates no element. Each of the five data-quality pages, with markup appended to every string and data-ID key in its QA data and set into the values the audit found unescaped, produces only the elements it produces with clean data ([#129](https://github.com/MrClump/Amiga-PCB-Workbench/issues/129)) | Simulated DOM (Node VM) |
| Corrupt stored records (`docs/testing/storage_corrupt_records_test.js`) | In the localStorage and sessionStorage fallbacks, a stored `null`, non-JSON, array, number or string record, placed first, in the middle or last, does not stop `getPreferences()` or hide the valid records around it; records with no string `key` are left out of the preferences; a corrupt board view reads as `null`; `js/bootstrap.js` starts, keeps the remembered board and appends the board loader; keys written are unchanged. `js/data-quality.js` ignores the malformed fragment `#%E0` and still scrolls to a valid one ([#130](https://github.com/MrClump/Amiga-PCB-Workbench/issues/130)) | Simulated DOM (Node VM) |
| Board-loader smoke test | Package load order, invalid board IDs and missing-file handling | Simulated DOM |
| A1200 package smoke test | A1200 adapter, source QA, SVG and geometry expectations, and the #82 `LINE1345` catch-all: exactly the 19 Locator2 GND vias join `LINE1`, the 6 Locator2 VCC vias join `PLANE:VCC`, each of the other 82 has its own empty `NULL_PAD:` trace and is an isolated endpoint, with the catch-all QA entry, the Locator2 evidence and the warnings; and the #81 plane groups: `PLANE:VCC` (172 lines, 585 pads), `PLANE:VCC_FB401` (3 lines, 43 pads) and `PLANE:+12V` (4 lines, 53 pads), their members, names, panel notes and QA, C216 pin 1 and U49 pin 2 in `PLANE:VCC`, the FB401A/B inputs on main VCC and outputs on the separate group, `LINE510` and `LINE127` kept out with a note, and GROUND, VPP, -12V and an ordinary signal unchanged | Node VM |
| Rendering regression | Loupe interactions and rendering performance guardrails | Simulated DOM |
| A1200 large-net hover | CN15/large-net hover regression | Simulated DOM |
| A1200 P1 geometry | Source geometry and contact mapping | Static data test |
| Registered-board SVG/data validation | Every registered board's package, SVG XML, duplicate IDs, pad references, trace geometry references, outline and side-group IDs, and that the SVG holds no active or external content: `<script>`, `<foreignObject>`, `<use>`, `<style>`, `<iframe>`, `<object>` or `<embed>` elements, `on…` or `href` attributes, or `javascript:` or `url(` references (#129). It also reports pad-to-LINE integrity: pads that a LINE's pad-target arrays list while the pad's own record names a different line, after the board's `PAD_LINE_INTEGRITY` aliases and null lines. The validator only reports it; the connectivity integrity check below fails an undeclared mismatch (#56, #83). | Python/XML |
| Connectivity integrity checks (`scripts/check_connectivity.py --check`) | Every registered board, before (the source passed straight through) and after (its adapter): pad/LINE assignment mismatches, catch-all lines, plane-net fragmentation by source label and against the committed Locator2 snapshots, null-line label groups, an empty `LINE1`, and lines that mix Locator2 nets. Fails on an undeclared catch-all line or pad/LINE mismatch, an allowance that matches nothing, or a stale report in `docs/audits/connectivity/`. Boards without a snapshot run source-only (#83). See [Adding a board](../development/ADDING_A_BOARD.md#connectivity-integrity-checks). | Python + Node VM |
| Connectivity check self-tests | A synthetic board: undeclared catch-all and mismatch fail, declared ones pass with A/B probe pads and expected counts, label fragmentation only reports, stale and malformed allowances are rejected | Python + Node VM |
| Board validator self-tests | Valid package acceptance, duplicate SVG ID detection, SVG active-content rejection, missing geometry rejection, QA-backed exceptions, and pad-to-LINE mismatch, alias and null-line reporting | Python unit tests |
| CD32 Rev 3 package smoke test | Record counts, connector geometry, clip, and the #56 connectivity: source lines kept as `sourceTraceId`, 170 unique-target pads, the five plane nets (membership, grouping through `relatedTraceIds`, ground only for `PLANE:GND`, attached copper counts, no copper in two nets), the `LINE142` label guard, Locator2 split lines (only the stray-pad lines join AUDIO: `LINE445` on Rev 4.1, `LINE185` and `LINE837` on Rev 3) and match tolerance, and the reported pads (U2 pin 15, C2B pin 2, C6A pins 1 and 2) | Node VM |
| CD32 Rev 3 interaction and board-switch regression | Every mapped expansion-connector finger on both sides; U2 pin 15 highlights `LINE299` copper, C2B pin 2 and other VCC copper; C6A pin 1 is VCC and pin 2 GND; a click on GND copper selects the whole ground net; isolated LINE0 endpoints; board-switch state | Real Chromium and Firefox |
| CD32 Rev 4.1 package smoke test | Record counts, connector geometry, clip, out-of-bounds artwork, and the #89 connectivity: source lines kept as `sourceTraceId`, 38 unique-target pads (the #89 section A cases), the four plane nets (membership, grouping, ground only for `PLANE:GND`), the `LINE65` guard that keeps Locator2's GND net 234 and R238 pin 1 separate, Locator2 split lines (only the stray-pad lines join AUDIO: `LINE445` on Rev 4.1, `LINE185` and `LINE837` on Rev 3) and match tolerance, the #89 section B pads, attached copper (counts, no copper in two nets, the U2 pin 15 tracks on VCC, net 234 copper kept out of GND) and connector finger counts from source and from Locator2 | Node VM |
| CD32 Rev 4.1 interaction and board-switch regression | Every mapped expansion-connector finger on both sides; U2 pin 15 selects copper from every VCC fragment and its own attached tracks to C2B pin 2; FB301B pin 2 selects AUDIO with its stray-pad note; C18A pin 2 highlights `LINE94`; C6A pin 1 is VCC and pin 2 GND with U2 pin 82; R238 pin 1 stays on `LINE65`; a click on GND copper selects the whole ground net; isolated LINE0 endpoints; board-switch state | Real Chromium and Firefox |
| Documentation consistency | Local Markdown links, absolute links to this repository's `main` branch (checked against the checkout, not the network), required docs, registered package files and testing-guide commands | Static documentation check |
| Build dependency pin and archive extraction (`docs/testing/build_dependencies_test.py`) | `requirements-build.txt` pins py7zr exactly, to a version clear of every GitHub advisory with a fixed release; advisories without one are recorded in [`BUILD_DEPENDENCIES.md`](../development/BUILD_DEPENDENCIES.md); every workflow installs py7zr only through `requirements-build.txt`; no file names another py7zr version; every builder extracts through `scripts/source_archive.py`. With py7zr installed it also runs that helper on hostile archives built on the fly (extra file, `../` path, wrong name, oversized entry, symbolic link) and checks each is refused without writing outside the destination. Without the pinned py7zr that part is skipped with a notice, except under CI, where it fails ([#128](https://github.com/MrClump/Amiga-PCB-Workbench/issues/128)) | Python |
| Documentation checker self-tests | Detection of broken local links, missing package files and missing testing-guide command targets | Python unit tests |
| Storage regression | IndexedDB schema/indexes, preferences, per-board views, indexed operations and reduced-storage fallbacks. With IndexedDB disabled and corrupt records seeded in localStorage (a `null`, a non-JSON and an array preference, and a `null` board view), the real app loads the remembered board with the valid preferences kept, and `data-quality.html#%E0` loads with no page error ([#130](https://github.com/MrClump/Amiga-PCB-Workbench/issues/130)) | Real Chromium and Firefox |
| P1 hover regression | Real hover behaviour on both PCB sides | Real Chromium and Firefox |
| A1200 `LINE1345` catch-all regression | Selecting isolated `LINE1345` via #11877 selects only that via and shows the catch-all note; a second isolated via (#11891) is not merged with it; the U6A pin 14 (`LINE468`) control is unchanged; via #11869 selects GROUND with all 19 joined vias and the joined-via note (#82) | Real Chromium and Firefox |
| A1200 inner-layer plane nets regression | U49 pin 2 (top) and C216 pin 1 (bottom) each select exactly the pads of `PLANE:VCC`; FB401A pin 2 selects only `PLANE:VCC_FB401`; P9A pin 40 selects `PLANE:+12V`; CN12 pin 1 (`LINE510`) stays on its own with the label-guard note; U6A pin 14 (`LINE468`) and GROUND are unchanged (#81). Records the time each selection takes | Real Chromium and Firefox |
| A500 Rev 8A board-switch regression | A500 package loads in Chromium and Firefox; saved side/selection restore per board; transient hover/search state clears on switching | Real Chromium and Firefox |
| A2000 Remake Rev 1.7 (`a2000-rev6a`) package smoke test | Source checksums, the recorded SVG closing-tag correction, record counts, isolated blank-LINE endpoints, LINE1 ground convention, duplicate and truncated component records, audited source exceptions, connector coverage and the source-outline clip | Node VM |
| Mirrored bottom-side view regression | For every registered board with a `mirrored` side: the artwork is flipped on that side only; a pad there is drawn at its mirrored position, is the topmost hit-test target and activates hover; search centring, wheel-zoom anchoring and drag-pan follow the pointer; switching sides keeps a selected pad at the same place on screen, or the view centre fixed when nothing is selected, and keeps a fitted view fitted; a reload restores the side and view. For every registered board and each side (issue #63): nothing inside a hidden side group is drawn and the side in view is, the A2000 Remake draws its 6,755 top silk elements in the Top view only, and with Show opposite on a selected net's ghosts on the hidden side are drawn. For every registered board, each side, and a 1500 × 1000 and a 900 × 1200 window (issue #64): the board-colour backdrop is clipped to the manifest fit viewBox, and after Fit the band of board colour round the outline is the same width, within 1 pixel, on all four sides. It does not judge whether silkscreen text reads correctly | Real Chromium and Firefox |
| A2000 Remake Rev 1.7 (`a2000-rev6a`) connector-hover and board-switch regression | Every connector pad (1,290 per side) on both PCB sides is the topmost element at its centre and, through a pointer event dispatched in the page, activates the app's hover code, shows its details and clears. A real pointer hover covers a sample: the first, middle and last pad of each connector, every isolated pad and one ground pad per connector; isolated endpoints, ground, clip, off-canvas artwork, per-board state and the data-quality page | Real Chromium and Firefox |
| A2000 EATX Rev 3.1 (`a2000-eatx-r31`) package smoke test (`docs/testing/a2000_eatx_r31_package_smoke_test.js`) | Identity, credit, GPL-3.0 text and notice; source checksums and counts; the four views and what each draws; every pad and geometry reference, and that it is on the layer its field names; ground and power areas; isolated pads; the bridged-jumper notes; the text shown for pins and values; `board.js` under 12 MiB | Node VM |
| A2000 EATX Rev 3.1 regression (`docs/testing/a2000_eatx_r31_browser_test.js`, ID `a2000-eatx`) | The side control steps through four views, each with its own icon and only its own layer drawn. Every connector pad on every layer (1,182 Top, 1,177 on each inner layer, 1,179 Bottom) is topmost at its centre and activates the app's hover code; a real pointer hovers the first and last pad of each connector. Clicking a plane selects its net; **Show opposite** ghosts the right layers; isolated pads, the bridged-jumper note, saved state across a board switch and the data-quality page (#166) | Real Chromium and Firefox |
| Keyboard navigation and shortcuts regression (`docs/testing/keyboard_browser_test.js`, ID `keyboard`) | On the CD32 Rev 3, opened from disk: ↓/↑ move a highlighted search result while the cursor stays in the search box, stop at the ends and scroll a long list; Enter picks the highlighted result or the only result as a click does, and does nothing with several results and none highlighted, on "No matching…" or with the results closed; after a pick the cursor leaves the search box and the text stays. Space, F, + (and =), −, Esc, / and ? each work; Space does not scroll the page; letters and Space typed in the search box only type; F does nothing with a drop-down focused or Alt held; on a focused button F still works and Space presses only that button; Esc that closes the Settings menu or the shortcuts panel does not clear the selection. The Keyboard shortcuts panel opens from Settings and from ?, lists every key, ignores board keys, closes with Esc, its close button or a click outside and returns focus. Tooltips name their keys and accessible names are unchanged ([#93](https://github.com/MrClump/Amiga-PCB-Workbench/issues/93), [#124](https://github.com/MrClump/Amiga-PCB-Workbench/issues/124)) | Real Chromium and Firefox |
| Online/offline environment real-browser regression (`docs/testing/environment_browser_test.js`, ID `environment`) | Playwright answers every `http`/`https` request with files from disk, so nothing reaches the network and the application needs no override. As served only, `index.html` gets the online loader in its slot, as the online build does, and the loader's list gets a fixture script. Each approved origin is `ONLINE` and the fixture runs once; other origins, `localhost`, `index.html` from disk, URL parameters, stored values and a sandboxed frame are `OFFLINE` and never request the fixture; page script cannot change the flag or list; a missing `online-only/` leaves the board loading, and a missing or malformed configuration gives `OFFLINE` ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)) | Real Chromium and Firefox |
| Offline and online distributions real-browser regression (`docs/testing/distributions_browser_test.js`, ID `distributions`) | Builds both from `HEAD` and opens the results, not the repository. The extracted ZIP, from disk with the network off: all boards and the five data-quality pages load with no page error, policy violation or network request, and inline styles in the artwork apply. The online output: `ONLINE` at each approved address with the loader requested once, `OFFLINE` at `localhost` with nothing more loaded. The development notice is in the Settings menu at the development address and nowhere else ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)). The **Report an issue** link is there at every approved address and not at `localhost` ([#183](https://github.com/MrClump/Amiga-PCB-Workbench/issues/183)). The release links and analytics notice are there at the public address only. Every item in the menu can be reached on a phone, upright and sideways; a stand-in for Cloudflare's analytics script runs under the website's policy, is refused by the offline one, and the app works when it is blocked ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)). The addresses come from `js/site-config.js`, and `developmentOrigin` and `webAnalyticsOrigin` may be `null` ([#152](https://github.com/MrClump/Amiga-PCB-Workbench/issues/152)). The same steps (select, search, side, zoom, board, colour, reload) give the same results in both. The policy blocks an external script, image and `fetch`, and an inline script ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)) | Real Chromium and Firefox |

The registered-board validator reads board IDs from `js/board-registry.js`. It does not hard-code the current A600/A1200 list. Board-specific QA remains board-specific: only omissions explicitly identified by a board's QA data are treated as documented exceptions.

### Manual test spreadsheet walks

Some issues have a script that walks the owner's manual test spreadsheet step by step, as worded, in headless Chromium (the owner checks Firefox themself, and CI runs both engines), on the latest release and the new version opened from disk. It checks each expected result and fills the spreadsheet's Automated columns. These scripts are not part of `npm test`. The Issue #140 walk is also run by the PR CI workflow in both supported browser engines.

- `docs/testing/issue_130_manual_sheet_walk.js` ([#130](https://github.com/MrClump/Amiga-PCB-Workbench/issues/130)): `node docs/testing/issue_130_manual_sheet_walk.js <v0.17.02 dir> [new version dir]`, after `git archive v0.17.02 | tar -x -C <v0.17.02 dir>`.
- `docs/testing/issue_137_manual_sheet_walk.js` ([#137](https://github.com/MrClump/Amiga-PCB-Workbench/issues/137)): `node docs/testing/issue_137_manual_sheet_walk.js <v0.17.02 dir> [new version dir]`, set up the same way. A headless browser has no tab strip, so it checks that each page names the icons and that each icon file loads; whether the tab shows the icon is left to the owner. 
- `docs/testing/issue_140_manual_sheet_walk.js` ([#140](https://github.com/MrClump/Amiga-PCB-Workbench/issues/140)): `node docs/testing/issue_140_manual_sheet_walk.js <v0.17.02 dir> [new version dir]`; it checks the UI changes in Firefox and Chromium on both versions opened from disk. With `--current-only` it walks one version, `[new version dir]`, and needs no copy of v0.17.02; CI runs it this way.
- `docs/testing/issue_93_124_manual_sheet_walk.js` ([#93](https://github.com/MrClump/Amiga-PCB-Workbench/issues/93), [#124](https://github.com/MrClump/Amiga-PCB-Workbench/issues/124)): `node docs/testing/issue_93_124_manual_sheet_walk.js <v0.17.02 dir> [new version dir]`; it walks the search-navigation and keyboard-shortcut checks on the A600 (and one on the A500) in headless Chromium. Each check carries its own sheet wording, and `--json=<file>` writes it out with the results. `--control` puts the release in the new version's slot.
- `docs/testing/issue_149_manual_sheet_walk.js` ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)): `node docs/testing/issue_149_manual_sheet_walk.js <v0.18.00 dir> <extracted new ZIP>`; it walks both in headless Chromium, from disk with the network off. `--json=<file>` and `--control` work as above.
- `docs/testing/issue_150_manual_sheet_walk.js` ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)): `node docs/testing/issue_150_manual_sheet_walk.js <before dir> <online output> <extracted new ZIP>`, after `git archive ee173b4 | tar -x -C <before dir>`; it walks the development site before and after the change in headless Chromium, served from the folders. With `--live` it walks the real website instead of `<online output>`, so it uses the network. `--json=<file>` and `--control` work as above.
- `docs/testing/issue_151_manual_sheet_walk.js` ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)): `node docs/testing/issue_151_manual_sheet_walk.js <extracted ZIP>`; it compares the live public website with the offline app of the same release in headless Chromium, so it uses the network and the ZIP must be the release that the website is serving. It blocks the analytics script, so a run is not counted as a visit. `--json=<file>` and `--control` work as above.
- `docs/testing/issue_166_manual_sheet_walk.js` ([#166](https://github.com/MrClump/Amiga-PCB-Workbench/issues/166)): `node docs/testing/issue_166_manual_sheet_walk.js <v0.19.00 dir> <new version dir>`, after `git archive v0.19.00 | tar -x -C <v0.19.00 dir>`; it walks the A2000 EATX checks from disk with the network off, in headless Chromium, and compares pictures of the other six boards between the two versions. `--json=<file>` and `--control` work as above.

## Board package build

The board builders need one Python package, py7zr, pinned in `requirements-build.txt`. Every builder extracts its SQL dump through `scripts/source_archive.py`, which refuses an archive that holds anything but that one regular file or whose dump is over 32 MiB. [`BUILD_DEPENDENCIES.md`](../development/BUILD_DEPENDENCIES.md) records the pinned version, the advisories it was checked against, an accepted risk and how to upgrade.

The A1200 Rev 1D.1 package is generated from its pinned source archive. To rebuild it:

```sh
python -m pip install -r requirements-build.txt
python scripts/build_a1200_rev1d1.py
node docs/testing/a1200_rev1d1_package_smoke_test.js .
```

The A500 Rev 8A builder uses the owner-supplied archive committed unchanged at `docs/provenance/A500_REV8A.7z`. Install the pinned build dependency with `python -m pip install -r requirements-build.txt`, then run `python scripts/build_a500_rev8a.py`. For an extracted SQL dump, use `python scripts/build_a500_rev8a.py --sql /path/to/A500_REV8A.sql`. Both inputs are checked against the recorded SHA-256. The builder writes the six package scripts under `data/a500-rev8a/`; board registration and package validation are separate steps. The A500 smoke test is `node docs/testing/a500_rev8a_package_smoke_test.js .`. Its real-browser board-switch regression is `node docs/testing/a500_rev8a_browser_test.js .` and is included in `npm test` and `npm run test:browser`.

The A2000 Remake Rev 1.7 builder uses the owner-supplied archive committed unchanged at `docs/provenance/A2000_REV6A.7z`. Install the pinned build dependency with `python -m pip install -r requirements-build.txt`, then run `python scripts/build_a2000_rev6a.py`, or `python scripts/build_a2000_rev6a.py --sql /path/to/A2000_REV6A.sql` for an extracted dump. Both inputs are checked against the recorded SHA-256, and the builder stops if the source differs from its audited counts and exceptions. The smoke test is `node docs/testing/a2000_rev6a_package_smoke_test.js .`. The real-browser regression is `node docs/testing/a2000_rev6a_browser_test.js .`; it takes about two minutes per browser, and it accepts `--browsers=chromium` or `--browsers=firefox` to run one engine. CI rebuilds the A2000 package and fails if the committed package differs from the rebuild.

The A2000 EATX Rev 3.1 builder reads the KiCad board file committed at `docs/provenance/A2000_EATX_R31.7z`. Install the pinned build dependency, then run `python scripts/build_a2000_eatx_r31.py`. It does not need KiCad: the silkscreen letter shapes were exported once, as [its provenance note](../provenance/A2000_EATX_R31_SOURCE.md#silkscreen-lettering) explains.

## Continuous integration

Two workflows run on pull requests to `main` and on every push to `main`. Together they run everything `npm test -- --browsers=chromium,firefox` runs.

`.github/workflows/ci.yml` runs on every pull request, in one job with no browsers installed:

- **Package build and core suite:** rebuilds the A500 package and checks it matches the committed one, runs the A500 smoke test, rebuilds the A2000 package and checks it matches the committed one, runs the A2000 smoke test, does the same for the A2000 EATX, then runs `npm test -- --core-only`.

`.github/workflows/browser-tests.yml` runs the browser tests in parallel jobs, each installing only its own browser:

- **Browser tests (chromium, a2000)** and **(firefox, a2000):** the A2000 Remake Rev 1.7 browser test.
- **Browser tests (firefox, cd32):** the CD32 Rev 3 and Rev 4.1 browser tests, the slowest of the rest in Firefox.
- **Browser tests (chromium, others)** and **(firefox, others):** every browser test that browser's other jobs do not run. A new test joins these without a workflow change.
- **Interface walk (chromium)** and **(firefox):** the [#140](https://github.com/MrClump/Amiga-PCB-Workbench/issues/140) sheet walk on the version under test (`--current-only`). It does not walk v0.17.02, a published release that cannot change.

The **Browser tests** jobs rebuild the A500 package, which `ci.yml` checks matches the committed one.

The A1200 and CD32 board-build workflows (`build-a1200-rev1d1.yml`, `build-cd32-rev3.yml` and `build-cd32-rev4-1.yml`) run on pull requests to `main` and can also be run by hand. Each rebuilds its board's package and fails if the rebuild differs from the committed files, then runs the board's smoke test. They do not repeat the core suite or any browser test, because the two workflows above run them.

`.github/workflows/deploy-development-site.yml` is not a test. It publishes the development site on every push to `main`; see [online/offline configuration](../development/ONLINE_OFFLINE_CONFIGURATION.md#publishing-the-development-site). Neither is `.github/workflows/deploy-public-site.yml`, which publishes each official release to the public site; see [publishing the public site](../development/ONLINE_OFFLINE_CONFIGURATION.md#publishing-the-public-site).

**Documentation-only pull requests** run `ci.yml` alone, which includes the documentation checks. The browser tests and board builds are skipped when every changed file is Markdown outside `docs/provenance/`; any other changed file runs them all. Pushes to `main` always run both `ci.yml` and `browser-tests.yml`.

**Every job stops after 15 minutes** (`timeout-minutes`) and is reported as failed or cancelled. Jobs normally take under 4 minutes, so one that reaches the limit is usually stuck, for example installing a browser: check which step it stopped in, then rerun it. Give any new job a limit too.

**Outdated runs are cancelled:** a new push to a pull request cancels that pull request's unfinished runs. Runs on `main` are never cancelled.

No workflow commits or pushes. A rebuild that differs from the committed package fails CI: rerun the builder locally, review the change and commit it in the pull request. The comparison is exact, so on Windows check line endings first: with `core.autocrlf` set, a checkout has CRLF line endings, while the A2000 builder always writes LF.

## Simulated, browser and manual checks

These categories are not interchangeable:

- **Static checks** validate syntax, package references, SVG structure and documentation.
- **Simulated-DOM tests** execute application logic against a controlled DOM model. They are useful regression tests but do not measure browser layout, paint, hit-testing or actual device performance.
- **Real-browser tests** launch Chromium and Firefox through Playwright. They verify the specific interactions named above, not every browser/device combination.
- **Connectivity A/B screenshot reports** (`node scripts/connectivity_ab_report.js <board-id>`) are real-browser evidence for a board's connectivity fixes: they compare highlighted-pad counts and screenshots before and after. They are run by hand for a board, not by `npm test`, and they support the owner's manual A/B confirmation without replacing it.
- **Manual acceptance** is still required for visual board accuracy, both-side artwork, zoom/pan/clipping, representative pad/net selections, board switching, viewport usability and offline use on the target desktop/tablet devices. Record the browser/device, result and evidence in the relevant board issue.

A passing automated suite does not complete a board issue's manual acceptance checklist.

For every change the owner can see in the app, the contributor also makes a manual test spreadsheet for the owner to fill in, comparing the latest release with the new version. See "Manual test spreadsheet for the owner" in the [AI development guide](../AI_DEVELOPMENT_GUIDE.md).

## Failure handling and reporting

1. Run the failing command directly to reproduce it.
2. Preserve the full assertion, error message, stack trace and relevant diagnostics.
3. Identify whether the failure is in shared application code, a board-specific adapter/source limitation, a test harness or the CI environment.
4. Do not change source-derived PCB data or relax an assertion merely to obtain a pass. Establish whether the test expectation or the underlying data is wrong first.
5. Report the exact command, result and any checks not run. Do not describe simulated-DOM results as real-browser results.

Keep successful output concise, but retain detailed diagnostics for failures. Do not reduce test coverage, iteration counts or regression checks to save time or context.

## Historical reports

Historical test reports and acceptance records are retained as evidence. They are archives, not routine test inputs. Open them only when investigating the specific behaviour or historical decision they document.
