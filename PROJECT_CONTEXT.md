# Project context — Amiga PCB Workbench

This is the short technical handover for contributors. It records the current project boundaries and points to the detailed reference documents. Check live GitHub state before every task; this file is not a substitute for inspecting the code being changed.

## Project at a glance

- Repository: `MrClump/Amiga-PCB-Workbench`; `main` is the adopted development line.
- Current published release and development status: see [`STATUS.md`](STATUS.md). v0.17.02 (plane-net and connectivity fixes, pad tooltip function or value, app version in the header, six boards) is the latest published release. Do not duplicate release numbers or commit SHAs here; check the live branch and tag before each task.
- Offline browser-based SVG PCB inspection and connectivity viewer. Users open `index.html` locally, straight from disk; the app uses bundled classic scripts and data, with no runtime network dependency. The requirements every change must meet are in [Application requirements](docs/AI_DEVELOPMENT_GUIDE.md#application-requirements).
- Six registered boards: Amiga 2000 Remake Rev 1.7 (`data/a2000-rev6a/`), Amiga 500 Rev 8A (`data/a500-rev8a/`), Amiga 600 Rev 2A (`data/a600-rev2a/`), Amiga 1200 Rev 1D.1 (`data/a1200-rev1d1/`), CD32 Rev 3 (`data/cd32-rev3/`) and CD32 Rev 4.1 (`data/cd32-rev4-1/`). A600 Rev 1.5 is out of scope.
- **Scope:** the project covers Commodore Amiga boards. The Amiga 2000 Remake Rev 1.7 is a community re-creation of a Commodore board (Floppie209's re-trace of the B2000 Rev 6.2, CC0-1.0), kept deliberately (Issue [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)). Adding any other non-Commodore board needs an explicit decision by the owner. Each board's source must be credited in the README attribution line, and each board must appear in the README overview diagram, `docs/architecture/how-it-fits-together.svg` (see [Adding a board](docs/development/ADDING_A_BOARD.md)).
- CD32 Rev 3 and CD32 Rev 4.1 are integrated on `main`; their board-specific source audits, connector mappings and regression coverage are documented in the corresponding provenance and testing files. CD32 Rev 4.1 was merged in PR [#43](https://github.com/MrClump/Amiga-PCB-Workbench/pull/43).
- Amiga 2000 Remake Rev 1.7 is integrated on `main` (Issue [#29](https://github.com/MrClump/Amiga-PCB-Workbench/issues/29), PR [#62](https://github.com/MrClump/Amiga-PCB-Workbench/pull/62)); it was first released in v0.17.00, labelled Amiga 2000 Rev 6A, and relabelled in Issue [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80). Its internal ID `a2000-rev6a`, folder and file names are historical and are kept because saved preferences, tests and CI use them; its owner-supplied source archive, reproducible builder, QA findings and limitations are documented in `docs/provenance/A2000_REV6A_SOURCE.md`.
- A500 Rev 8A is integrated on `main` (PR [#50](https://github.com/MrClump/Amiga-PCB-Workbench/pull/50)); its owner-supplied source archive, reproducible builder, QA findings and limitations are documented in `docs/provenance/A500_REV8A_SOURCE.md`.
- Preserve original PCB source material and provenance. Do not replace, regenerate or alter source archives, board artwork or connectivity data unless the task explicitly requires it.

## Critical board facts

- **CN15 is the A1200 PCMCIA connector.** The large-net hover regression test covers CN15 and its high-fanout GROUND net.
- **P1 is the A1200 150-pin trapdoor expansion connector.** Its contacts are represented by copper paths in the SVG, not ordinary COMPONENT/FULL_SET pad records. The adapter has a narrowly scoped geometry signature to allow hover preview on matching paths; ordinary copper-track hover remains disabled.
- **CD32 Rev 3 upper-right expansion connector:** its fingers are also copper paths rather than ordinary pad click-target records. The adapter uses a vertical-finger geometry signature and maps each path back to its source LINE/net. The documented mapping is 80 fingers on each PCB side.
- **CD32 Rev 4.1 upper-right expansion connector:** the source maps 79 top-copper fingers and 80 bottom-copper fingers. The adapter only enables hover for mapped paths matching the documented vertical-finger geometry; the unequal counts are preserved as a source limitation. Automated builder validation and Playwright browser tests cover every mapped finger on both sides in Chromium and Firefox.
- **A500 Rev 8A:** source `LINE1` is GROUND. The source contains 5,875 pad/via records and 491 LINE records; 39 pad IDs have no SVG target, 154 SVG click targets have no FULL_SET record, 77 geometry IDs are shared across LINE records, and 37 pad-bearing lines have no copper strokes. The SVG has no separately identified physical board perimeter, so no viewport clip or P1B connector hover geometry is inferred. See [A500 Rev 8A provenance](docs/provenance/A500_REV8A_SOURCE.md).
- **CD32 Rev 3 LINE0 and plane nets (issue #56):** the board has four copper layers, but the source captured only the outer two. The adapter keeps each pad's source line as `sourceTraceId`. LINE0 pads that exactly one copper-bearing LINE lists follow that LINE (170). Five virtual plane nets (`PLANE:GND`, `PLANE:VCC`, `PLANE:+AV`, `PLANE:+VID`, `PLANE:AUDIO`) join the LINE fragments of each power net through `canonicalTraceId`/`relatedTraceIds`, and `PLANE:GND` is ground. VCC and +AV membership comes from source labels checked against Locator2; GND, +VID and AUDIO membership comes from a committed Locator2 snapshot, used with its owner's permission, because no source label identifies them. The other 42 LINE0 endpoints stay isolated. The inner-layer copper is not drawn. See [CD32 Rev 3 provenance](docs/provenance/cd32-rev3.md#inner-layer-plane-nets-issue-56). CD32 Rev 4.1 has the same root cause and is tracked separately in #89.
- **CD32 Rev 4.1 LINE0 and plane nets (issue #89):** the same approach as CD32 Rev 3, using the shared `scripts/cd32_plane_nets.py`. 38 LINE0 pads follow the one LINE that lists them. Four plane nets (`PLANE:GND`, `PLANE:VCC`, `PLANE:+AV`, `PLANE:AUDIO`) join the fragments, and `PLANE:GND` is ground. GND and VCC membership comes from the source labels `GROUND` and `VCC`, checked against Locator2; +AV and AUDIO membership comes from a committed Locator2 snapshot. Locator2's separate small GND net 234 (R238 pin 1, `LINE65`) is kept out of `PLANE:GND`. The other 41 LINE0 endpoints stay isolated. On both CD32 boards, copper paths that no LINE lists (mostly the outer-layer GND pour) are attached to a plane net where Locator2's copper of that net covers them and nothing they touch disagrees. See [CD32 Rev 4.1 provenance](docs/provenance/cd32-rev4-1.md#inner-layer-plane-nets-issues-56-and-89).
- **CD32 Rev 4.1 LINE0/LINE1 convention:** the upstream README describes LINE0 as null copper and LINE1 as ground. The imported dump assigns 1,002 pad/via endpoints to LINE0 but supplies no copper geometry for them; the adapter isolates every LINE0 endpoint separately and does not treat source labels such as GROUND or VCC as connectivity. LINE1 has no pad records or geometry, so the adapter does not infer a CD32 ground net. See [CD32 Rev 4.1 provenance and data audit](docs/provenance/cd32-rev4-1.md).
- **A2000 Remake Rev 1.7 (`a2000-rev6a`):** source `LINE1` is GROUND; every GND-labelled pad is on LINE1. 160 pad records have no LINE; each is isolated as its own `NO_LINE:<pad>` endpoint, and no connectivity is inferred. All 31 connectors, including the Zorro II, CPU and ISA slots, are through-hole FULL_SET pad records on both sides (1,290 per side), and the board has no card-edge fingers, so no copper-finger hover geometry is declared. The SVG omits its closing `</g></svg>`, which the builder appends as a packaging-only correction. The viewport clip follows the source outline path. See [A2000 Rev 6A provenance](docs/provenance/A2000_REV6A_SOURCE.md).
- A600-specific source convention: LINE1 and LINE129 are ground aliases with companion geometry.
- A1200-specific source convention: LINE1 is GROUND, including records whose per-pad labels may say VIDEO or audio. Do not apply this rule to A600 or CD32.
- **A1200 LINE1345 catch-all (issue #82):** the source `LINE1345` row is empty, and its 107 records are vias that Locator2 places on about 70 different nets. It is not a net. The adapter keeps `LINE1345` as `sourceTraceId` and declares it in `PAD_LINE_INTEGRITY.nullCopperLines`. The 19 vias that the committed Locator2 snapshot places on GND (the Locator2 net holding 927 of LINE1's 931 matched pads) join `LINE1`, GROUND; the builder works this out with the shared matcher `scripts/cd32_plane_nets.py`. The 6 that it places on main VCC join `PLANE:VCC` (issue #81). Each of the other 82 has its own `NULL_PAD:<pad id>` trace with empty geometry and is an isolated endpoint. See [A1200 provenance](docs/provenance/A1200_REV1D1_SOURCE.md#source-catch-all-line-line1345-issue-82).
- **A1200 inner-layer plane nets (issue #81):** the board has four copper layers; the source has only the outer two, so VCC and +12V were split into LINE fragments. Three virtual plane nets join them through `canonicalTraceId`/`relatedTraceIds`: `PLANE:VCC` (172 lines and the 6 `LINE1345` VCC vias), `PLANE:VCC_FB401` ("VCC (after FB401)", 3 lines) and `PLANE:+12V` (4 lines). VCC and +12V membership comes from the source labels, checked against the committed Locator2 snapshot; Locator2 decides only the unlabelled `LINE157`, the catch-all vias and the FB401A/B output side, which shares the VCC label but is a separate net. `LINE510` and `LINE127` are labelled VCC but Locator2 puts them on other small nets, so they stay out. `isGroundLine` is still `LINE1`. The inner-layer copper is not drawn. See [A1200 provenance](docs/provenance/A1200_REV1D1_SOURCE.md#inner-layer-plane-nets-issue-81).
- Imported connectivity and QA warnings describe the source dataset; they do not prove physical continuity or a physical fault. Missing source geometry must be reported, not fabricated.

For connector geometry, source-database details and board-specific QA evidence, read the relevant board adapter and provenance note: `docs/provenance/A1200_REV1D1_SOURCE.md`, `docs/provenance/cd32-rev3.md`, `docs/provenance/cd32-rev4-1.md`, `docs/provenance/A500_REV8A_SOURCE.md` and `docs/provenance/A2000_REV6A_SOURCE.md`.

## Edge-connector hover: mandatory check for every new board

Do not assume an edge connector will hover-highlight just because its fingers are visible or clickable. Some source datasets represent connector fingers as SVG copper paths, not normal `FULL_SET`/pad click-target records. In that case, pad click selection can work while hover preview is absent or only works over part of the connector.

When adding a board:

1. Inspect the actual SVG and source geometry/net tables for every edge connector. Determine whether fingers are ordinary pad targets or copper paths, and identify the source LINE/net mapping for each finger.
2. If fingers are copper paths, follow the narrow, board-specific `hoverablePadGeometry` approach used by A1200 P1 and the CD32 adapters. Match only the documented finger geometry and resolve each matched SVG path through the board's source geometry-to-LINE mapping. Do not enable general copper-track hover.
3. Verify the geometry bounds against the entire connector, not just one convenient finger. A wrong start/end coordinate can make one section hover correctly while the remaining fingers silently fail.
4. Test every mapped finger on both PCB sides in a real browser. Assert hover activation and clearing for each mapped finger, and retain the existing A1200 P1 and CD32 regression coverage. A single representative-finger test is insufficient. This applies to fingers matched by board-specific geometry (`hoverablePadGeometry`), where each finger depends on its own geometry match. Connectors made of ordinary pad records, such as the A2000 Rev 6A connectors, all use the same engine hover code. For those, check every pad in the page (topmost at its centre, plus a dispatched pointer event that must activate hover, show its details and clear), and make real pointer hovers on a sample: the first, middle and last pad of each connector plus every special case (isolated, ground). The owner approved this in issue #75.
5. Include manual inspection of both sides in the board issue's acceptance table.

**CD32 Rev 3 lesson:** its first implementation used an incorrect horizontal range, so only part of the connector hovered. The corrected range covers 80 mapped fingers per side. **CD32 Rev 4.1 is a distinct source mapping:** 79 top and 80 bottom fingers, tested individually by its browser regression. Never copy geometry bounds or counts from one revision to another without inspecting that revision's source.

## Code map and architecture boundary

- `index.html`: common application shell.
- `js/board-registry.js`, `js/bootstrap.js`, `js/board-loader.js`: board selection and sequential package loading.
- `js/storage.js`: browser persistence service.
- `js/pad-label.js`: the pad tooltip text, shared by every board: designation, pin and the pin function, or a capacitor's, resistor's or diode's value (with polarity for polarised parts), all from the pad's own source record (issue #59).
- `js/version.js`: the app version shown beside the logo (`v<release>`, or `v<release>+dev` while `CHANGELOG.md` has Unreleased entries); see the release process.
- `js/app.js`: Loupe, the shared SVG viewer and interaction engine.
- `data/<board-id>/`: board artwork, source-derived records, QA and board-specific adapter.

Loupe consumes the canonical `window.PCB_BOARD` adapter contract. Keep board-specific source conventions and SVG identifiers in the relevant adapter, not Loupe conditionals. The application remains offline, classic-script based and SVG driven. Board switching saves state and reloads the page; it is not an in-place package swap.

Detailed loading sequence, adapter contract, SVG requirements and rendering design are in [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).

## Implemented behaviour and boundaries

The viewer supports pad/net selection and highlighting, pad hover preview, component/net search, connected-pad lists, top/bottom side switching (the bottom side is shown flipped side to side, as the turned-over board looks on the bench), optional opposite-side highlighting (off by default), PCB palettes, fit/zoom/pan, touch pinch zoom, whole-application fullscreen, and a compact Settings menu. The connection details panel combines the selected connection and connected pads, and retains collapse and resizing (including vertical resizing on narrow screens). Large-net hover and viewport updates are batched to reduce interaction overhead.

Browser persistence currently covers shared preferences and per-board view state. IndexedDB also contains reserved stores for projects, project events, verified traces and attachments, but there is no corresponding UI or workflow. Fallback storage supports only preferences and board views. Do not describe project management, trace verification, attachments, cloud sync or backup as implemented.

See [STORAGE_ARCHITECTURE.md](docs/architecture/STORAGE_ARCHITECTURE.md) before changing persistence.

## Tests

Use the common test runner from the repository root:

```sh
npm install --no-save playwright
npx playwright install chromium firefox
npm test
```

Use `npm run test:core` to run syntax, simulated-DOM, board-package, multi-board SVG/data and documentation checks without launching browsers. Use `npm run test:browser` for the Playwright storage and board interaction regressions; it runs them in Chromium only by default, and `npm run test:browser -- --browsers=chromium,firefox` runs both browsers. The full `npm test` command runs both categories. CI runs the browser tests in Chromium and Firefox on every pull request.

Read [the testing guide](docs/testing/TESTING_GUIDE.md) for setup, coverage, test limitations and manual acceptance requirements. The registered-board validator discovers packages from `js/board-registry.js`; board-specific source-data omissions remain documented in each board's QA data.

**Connectivity integrity checks (issue #83):** `npm run test:core` runs `python3 scripts/check_connectivity.py --check`. For every registered board it checks the source passed straight through and the adapter's result for pad/LINE assignment mismatches, catch-all lines, power/ground fragmentation and lines that mix nets, and compares them with a committed Locator2 snapshot where the board has one (the A2000 Remake runs source-only). An undeclared catch-all line or pad/LINE mismatch fails. Fragmentation and mixed lines only report. Allowances live in each board's builder, which writes them into the adapter's `CONNECTIVITY_ALLOWANCES` line. The per-board reports are committed in [`docs/audits/connectivity/`](docs/audits/connectivity/README.md). When a fix changes connectivity, `node scripts/connectivity_ab_report.js <board-id>` produces the before/after screenshot report for the owner's manual A/B confirmation. See [Adding a board](docs/development/ADDING_A_BOARD.md#connectivity-integrity-checks).

The rendering and large-net harnesses use a simulated DOM; they are not real-browser performance measurements. Playwright tests run in Chromium and Firefox and cover the storage service, A1200 P1 hover, the A1200 `LINE1345` isolated vias, the A1200 VCC and +12V plane nets, CD32 Rev 3 expansion-connector hover, CD32 Rev 4.1 board interactions, A2000 Rev 6A connector hover on both sides, A500 Rev 8A board switching, saved side/selection restoration and transient-state clearing, and the mirrored bottom-side view on every board. Browser automation does not replace manual desktop/tablet acceptance.

## Task-specific references

- Loupe (`js/app.js`), loader or board-package contract: [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).
- Browser persistence: [STORAGE_ARCHITECTURE.md](docs/architecture/STORAGE_ARCHITECTURE.md).
- Board source or connectivity data: the relevant adapter, [A600 provenance](docs/provenance/SOURCE_DATA_PROVENANCE.md), [A1200 provenance](docs/provenance/A1200_REV1D1_SOURCE.md), [CD32 Rev 3 provenance](docs/provenance/cd32-rev3.md) and [CD32 Rev 4.1 provenance](docs/provenance/cd32-rev4-1.md), [A500 Rev 8A provenance](docs/provenance/A500_REV8A_SOURCE.md), [A2000 Rev 6A provenance](docs/provenance/A2000_REV6A_SOURCE.md), build scripts and data-validation tests. The [Locator2 audit](docs/audits/locator2/README.md) compares the board data with a second source. The [connectivity integrity checks](docs/audits/connectivity/README.md) report each board's source connectivity problems before and after its adapter.
- Browser interaction or regression: relevant test files, CI workflow and [manual acceptance checklist](docs/testing/A1200_MULTIBOARD_MANUAL_ACCEPTANCE.md); CD32 Rev 4.1-specific browser coverage is in `docs/testing/cd32_rev4_1_browser_test.js`.
- Git branching, pull requests and releases: [GIT_WORKFLOW.md](docs/development/GIT_WORKFLOW.md) and [RELEASE_PROCESS.md](docs/development/RELEASE_PROCESS.md).
- Planned online and offline versions, hosting and deployment (proposals, not implemented): [online and offline architecture specification](docs/architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md) and [implementation roadmap](docs/development/ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md).
- Historical archive/release reconstruction: [archive inventory](docs/history/ARCHIVE_INVENTORY.csv), [reconstruction notes](docs/history/RECONSTRUCTION_NOTES.md) and [version history](docs/history/VERSION_HISTORY.md).

## Non-negotiable working rules

- Inspect current `main`, open PRs/issues and relevant files before starting. Old chat summaries and branch maps may be stale.
- Work on a named branch from current `main`; do not commit directly to `main`.
- Preserve existing UI, PCB artwork and connectivity data unless explicitly asked to change them.
- Keep the application offline: it must work when `index.html` is opened from disk, with no server or network. Do not add runtime network dependencies. Classic scripts and SVG artwork are how it does this today; moving away from either needs the user's prior approval.
- Meet the [application requirements](docs/AI_DEVELOPMENT_GUIDE.md#application-requirements), including the enhancement label check and a security assessment for every change.
- Keep changes focused, run relevant tests, update documentation when implementation facts change, and open a reviewable PR.
- Never merge without the user's explicit approval. Never rewrite shared commits or delete/move release tags.
