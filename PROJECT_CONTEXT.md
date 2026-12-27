# Project context — Amiga PCB Workbench

This is the short technical handover for contributors. It records the current project boundaries and points to the detailed reference documents. It is not a substitute for inspecting the code being changed.

## Project at a glance

- Repository: `MrClump/Amiga-PCB-Workbench`; `main` is the adopted development line.
- Current release and project status: [`STATUS.md`](STATUS.md). Do not duplicate release numbers or commit SHAs here.
- Offline browser-based SVG PCB inspection and connectivity viewer. Users open `index.html` locally, straight from disk; the app uses bundled classic scripts and data, with no runtime network dependency. The requirements every change must meet are in [Application requirements](docs/AI_DEVELOPMENT_GUIDE.md#application-requirements).
- Eleven registered boards: Amiga 2000 Remake Rev 1.7 (`data/a2000-rev6a/`), Amiga 2000 EATX Rev 3.1 (`data/a2000-eatx-r31/`), Amiga 500 Rev 8A (`data/a500-rev8a/`), Amiga 600 Rev 2A (`data/a600-rev2a/`), Amiga 1200 Rev 1D.1 (`data/a1200-rev1d1/`), Amiga 1200 Rev 2B (`data/a1200-rev2b/`), Amiga 4000D Rev 2 (`data/a4000d-rev2/`), Amiga 4000T Rev 4 (`data/a4000t-rev4/`), CD32 Rev 3 (`data/cd32-rev3/`), CD32 Rev 4.1 (`data/cd32-rev4-1/`) and ReAmiga 4000CR (`data/reamiga-4000cr/`). A600 Rev 1.5 is out of scope.
- **Scope:** the project covers Commodore Amiga boards. The Amiga 2000 Remake Rev 1.7 is a community re-creation of a Commodore board (Floppie209's re-trace of the B2000 Rev 6.2, CC0-1.0), kept deliberately (Issue [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)). The Amiga 2000 EATX Rev 3.1 is jasonsbeer's own open-source design (GPL-3.0), added at the owner's request ([#166](https://github.com/MrClump/Amiga-PCB-Workbench/issues/166)). The ReAmiga 4000CR is John Hertell and Róbert Tihanyi's own design, under their own terms, also added at the owner's request ([#287](https://github.com/MrClump/Amiga-PCB-Workbench/issues/287)). These two and the Amiga 4000T Rev 4 are the only boards with inner copper views. Adding any other non-Commodore board needs an explicit decision by the owner. Each board's licence must be recorded before it is merged, its source must be credited in the README attribution line, and each board must appear in the README overview diagram, `assets/readme/how-it-fits-together.svg` (see [Adding a board](docs/development/ADDING_A_BOARD.md)).

## Board facts and edge-connector hover

Board-specific source conventions, plane nets, connector geometry and the mandatory edge-connector hover check for every new board are in [Adding a board](docs/development/ADDING_A_BOARD.md#board-facts). Read them for any board, adapter or connectivity work.

## Code map and architecture boundary

- `index.html`: common application shell.
- `js/site-config.js`, `js/environment.js`: the approved online origins and the single ONLINE/OFFLINE flag, `window.PCB_ENVIRONMENT`, loaded before every other script (issue #148).
- `online-only/`: online-only scripts, left out of the offline ZIP; the loader, which only the online build's copy of `index.html` loads, the development site's notice (issue #150), which also names the branch shown (issue #206), the public site's release links, analytics notice and not-found page (issue #151), both sites' **Report an issue** link (issue #183) and their new version message (issue #191), both sites' seasonal snow, and the landing page with its board pictures (issue #268). Conventions in [online/offline configuration](docs/development/ONLINE_OFFLINE_CONFIGURATION.md).
- `scripts/build_release_zip.js`, `scripts/build_online.js`: build the offline ZIP and the online output from a commit; their shared rules are in `scripts/online_build.js` (issue #149). The online build also makes the landing page the home page and gives each board [an address of its own](docs/development/ONLINE_OFFLINE_CONFIGURATION.md#the-landing-page-and-board-addresses), `board/<id>/` (issue #268), and adds what [search engines](docs/development/ONLINE_OFFLINE_CONFIGURATION.md#search-engines) are told (issue #182). `.github/workflows/deploy-development-site.yml` publishes the online output from `main` to the development site (issue #150), or from the branch of a pull request labelled `test on dev site`, which `scripts/choose_development_source.js` looks up (issue #206). `deploy-public-site.yml` publishes a release's to the public site, after `scripts/check_public_release.js` accepts it (issue #151). `index.html` carries a [content security policy](docs/architecture/ARCHITECTURE.md#content-security-policy).
- `js/board-registry.js`, `js/bootstrap.js`, `js/board-loader.js`: board selection and sequential package loading.
- `js/storage.js`: browser persistence service.
- `js/pad-label.js`: the pad tooltip text, shared by every board: designation, pin and the pin function, or a capacitor's, resistor's or diode's value (with polarity for polarised parts), all from the pad's own source record (issue #59).
- `js/keyboard.js`: the keyboard rules, shared by every board: the one list of board shortcuts (Space, F, +, −, Esc, /, ?) that the tooltips and the Keyboard shortcuts panel are built from, which shortcut a key press asks for given the focused control, and the search-result arrow and Enter rules (issues #93 and #124). It also has the list of touch controls (issue #230).
- `js/version.js`: the app version shown beside the logo (`v<release>`, or `v<release>+dev` while `CHANGELOG.md` has Unreleased entries); see the release process.
- `scripts/build_documents.js`: writes `js/document-readme.js` and `js/document-changelog.js`, the README and changelog as the app shows them. Run it after changing `README.md` or `CHANGELOG.md` (issue #164).
- `js/loupe.js`: Loupe, the shared viewer and interaction engine.
- `js/canvas-renderer.js`: draws the board's SVG with Canvas 2D, for speed. The browser draws the SVG itself when **Accelerated rendering** is off in Settings, or if Canvas fails (issue #189).
- `js/benchmark.js`: times the ways of drawing on the user's own device. Loaded only when the address has `?benchmark` (issue #189).
- `data/<board-id>/`: board artwork, source-derived records, QA and board-specific adapter.

Loupe consumes the canonical `window.PCB_BOARD` adapter contract. Keep board-specific source conventions and SVG identifiers in the relevant adapter, not Loupe conditionals. The application remains offline, classic-script based and driven by SVG artwork. Board switching saves state and reloads the page; it is not an in-place package swap.

Detailed loading sequence, adapter contract, SVG requirements and rendering design are in [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).

## Implemented behaviour and boundaries

The viewer supports pad/net selection and highlighting, of up to twelve nets at once, pad hover preview, component/net search with keyboard navigation of the results, keyboard shortcuts with a Keyboard shortcuts panel, connected-pad lists, top/bottom side switching, with inner copper layers where a board has them (the bottom side is shown flipped side to side, as the turned-over board looks on the bench), optional opposite-side highlighting (off by default), which can also show the inner layers of a board that has them, **Opposite Transparency**, which draws the whole opposite layer over the side in view (off by default, saved for each board, Canvas drawing only, issue #58), PCB palettes, fit/zoom/pan, touch pinch zoom, whole-application fullscreen, and a compact Settings menu. The data-quality report, README and changelog open in a window over the app. A set of selected traces can be saved under a name and brought back later, from the bookmark icon in the connection details panel's title bar ([#278](https://github.com/MrClump/Amiga-PCB-Workbench/issues/278)). The connection details panel combines the selected connection and connected pads, and retains collapse and resizing (including vertical resizing on narrow screens). It can be undocked to float over the board and be moved; the cards of kept traces stop short of it ([#251](https://github.com/MrClump/Amiga-PCB-Workbench/issues/251)). Large-net hover and viewport updates are batched to reduce interaction overhead.

Browser persistence currently covers shared preferences, per-board view state and saved sets of traces, which are in the `projects` store. IndexedDB also contains reserved stores for project events, verified traces and attachments, but there is no corresponding UI or workflow. Fallback storage supports only preferences and board views. Do not describe project management, trace verification, attachments, cloud sync or backup as implemented.

See [STORAGE_ARCHITECTURE.md](docs/architecture/STORAGE_ARCHITECTURE.md) before changing persistence.

## Tests

`npm run test:core` runs syntax, simulated-DOM, board-package, multi-board SVG/data, connectivity integrity (`scripts/check_connectivity.py --check`) and documentation checks without browsers. `npm run test:browser` runs the Playwright regressions in Chromium by default; add `-- --browsers=chromium,firefox` for both. `npm test` runs both; first run `npm ci`, which installs the Playwright version pinned in `package-lock.json`, and `npx playwright install chromium firefox`. CI runs the core suite on every pull request, and the browser tests in Chromium and Firefox on every one that changes more than documentation. A pull request uses [fewer boards, and fewer of the tests with **Accelerated rendering** off](docs/testing/TESTING_GUIDE.md#what-a-pull-request-runs), than `main`, where everything always runs. A [nightly run](docs/testing/TESTING_GUIDE.md#nightly-run) repeats everything on `main` and reports a failure through an issue. Locally, run only the checks that cover the change; see [Local testing](docs/testing/TESTING_GUIDE.md#local-testing).

The rendering and large-net harnesses use a simulated DOM, not real-browser measurements, and browser automation does not replace manual desktop/tablet acceptance. What each test covers is in [the testing guide](docs/testing/TESTING_GUIDE.md); the connectivity checks and A/B report are in [Adding a board](docs/development/ADDING_A_BOARD.md#connectivity-integrity-checks).

## Task-specific references

- Loupe (`js/loupe.js`), loader or board-package contract: [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).
- Browser persistence: [STORAGE_ARCHITECTURE.md](docs/architecture/STORAGE_ARCHITECTURE.md).
- Board source or connectivity data: the relevant adapter, [A600 provenance](docs/provenance/SOURCE_DATA_PROVENANCE.md), [A1200 Rev 1D.1 provenance](docs/provenance/A1200_REV1D1_SOURCE.md), [A1200 Rev 2B provenance](docs/provenance/A1200_REV2B_SOURCE.md), [A4000D Rev 2 provenance](docs/provenance/A4000D_REV2_SOURCE.md), [A4000T Rev 4 provenance](docs/provenance/A4000T_REV4_SOURCE.md), [CD32 Rev 3 provenance](docs/provenance/cd32-rev3.md) and [CD32 Rev 4.1 provenance](docs/provenance/cd32-rev4-1.md), [A500 Rev 8A provenance](docs/provenance/A500_REV8A_SOURCE.md), [A2000 Rev 6A provenance](docs/provenance/A2000_REV6A_SOURCE.md), [A2000 EATX Rev 3.1 provenance](docs/provenance/A2000_EATX_R31_SOURCE.md), [ReAmiga 4000CR provenance](docs/provenance/REAMIGA_4000CR_SOURCE.md), build scripts and data-validation tests. The [Locator2 audit](docs/audits/locator2/README.md) compares the board data with a second source. The [connectivity integrity checks](docs/audits/connectivity/README.md) report each board's source connectivity problems before and after its adapter.
- Browser interaction or regression: relevant test files, CI workflow and [manual acceptance checklist](docs/testing/A1200_MULTIBOARD_MANUAL_ACCEPTANCE.md); CD32 Rev 4.1-specific browser coverage is in `docs/testing/cd32_rev4_1_browser_test.js`.
- Git branching, pull requests and releases: [GIT_WORKFLOW.md](docs/development/GIT_WORKFLOW.md) and [RELEASE_PROCESS.md](docs/development/RELEASE_PROCESS.md).
- Online and offline versions, hosting and deployment, all implemented and live since v0.19.00: [online/offline configuration](docs/development/ONLINE_OFFLINE_CONFIGURATION.md), including self-hosting; the [acceptance report](docs/testing/ONLINE_OFFLINE_ACCEPTANCE.md); [online and offline architecture specification](docs/architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md) and [implementation roadmap](docs/development/ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md).
- Licences of the code, board data and source files, and the evidence for each: [licence table](docs/provenance/LICENCES.md). The notices that ship with the app are in `licenses/`.
- Historical archive/release reconstruction: [archive inventory](docs/history/ARCHIVE_INVENTORY.csv), [reconstruction notes](docs/history/RECONSTRUCTION_NOTES.md) and [version history](docs/history/VERSION_HISTORY.md).

## Working rules

The working rules are in [`CLAUDE.md`](CLAUDE.md); the [application requirements](docs/AI_DEVELOPMENT_GUIDE.md#application-requirements) apply to every change.
