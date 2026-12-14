# Project context — Amiga PCB Prowler OTG

This document is the current technical handover and source-of-truth summary for the application as implemented on the repository's `main` branch. Check the live branch and tests before relying on any remembered state.

## Current repository state

- Repository: `MrClump/Amiga-PCB-Prowler-OTG`.
- Development line: `main`; make changes on a named branch and submit a pull request.
- Audited baseline: merge commit `eed833ae6f48c4aa6a748c6bd063d1025d49a541` (PR20, A1200 P1 hover fix).
- Last numbered application release documented: `v0.14.15`. Main contains subsequent unreleased work; do not describe the current main branch as only the v0.14.15 release.
- Exactly two board packages are currently registered: Amiga 600 Rev 2A and Amiga 1200 Rev 1D.1.
- Amiga 600 Rev 1.5 is explicitly out of scope. Do not mix its artwork or data with Rev 2A.

## What the application is

An offline, browser-based SVG PCB inspection and connectivity viewer. Users open `index.html` locally; the application uses bundled classic scripts and board data. It does not require a web server, external runtime service, network access, ES modules, `fetch()` or workers.

The viewer uses SVG rather than Canvas/WebGL because individual pads and copper geometry need stable DOM identities for hit testing and net highlighting.

## Implemented board packages

### Amiga 600 Rev 2A — `data/a600-rev2a/`

- Board SVG artwork, canonical pad/via records, trace geometry, component index and QA data.
- A600 adapter translates source fields into the shared board contract.
- Board-specific conventions: LINE1 and LINE129 are aliases for GROUND and share companion geometry; signal labels are normalised in the adapter.
- Data-quality warnings include source-data limitations such as one-sided via records, single-pad/no-track cases, orphan overlay targets and shared geometry conflicts.
- Data-quality report: `data-quality.html`.
- The A600 board manifest currently labels this package `A600 REV 2A · v0.14.15`.

### Amiga 1200 Rev 1D.1 — `data/a1200-rev1d1/`

- Board SVG artwork, source-derived pad/via records, trace geometry, component index and QA data.
- A1200 adapter maps source SQL records into the shared contract.
- Board-specific convention: LINE1 is GROUND, including records whose per-pad signal labels may say VIDEO or audio. This does not alter the A600 LINE1/LINE129 rule.
- QA data reports missing source LINE rows, nets without copper geometry, incomplete/orphan pad-array records and pad records without SVG click targets. Missing geometry is reported, not fabricated.
- Data-quality report: `data-quality-a1200-rev1d1.html`.
- The A1200 manifest does not currently expose the same numbered version label as the A600 package.

### Connector terminology — do not confuse these

- **CN15 is the A1200 PCMCIA connector.** The large-net hover/performance regression test exercises CN15, including its high-fanout GROUND net. It is not the trapdoor expansion connector.
- **P1 is the A1200 150-pin trapdoor expansion connector.** Its contacts are not represented as ordinary COMPONENT/FULL_SET pad records in the pinned source database; they are represented by copper paths in the SVG.
- The P1 adapter declares a narrow geometry signature (X=1984 to X=2054, Y pitch 10, from Y=762.4 to 1522.4, tolerance 0.05). The shared engine permits hover preview only for matching paths mapped to a trace. Ordinary copper-track hover remains disabled.
- The pinned P1 source-artwork audit records 140 matching paths (67 top, 73 bottom), 75 distinct contact positions and 128 distinct nets; two contact positions have no copper path on either side. See `docs/provenance/A1200_REV1D1_SOURCE.md`.

## Architecture and loading sequence

`index.html` is the common shell. It loads `js/board-registry.js`, `js/storage.js` and `js/bootstrap.js`.

1. Bootstrap initialises storage and resolves the requested/remembered board. A fresh installation defaults to `a600-rev2a`; the URL may request a registered board with `?board=a1200-rev1d1`.
2. `js/board-loader.js` validates the board ID and sequentially loads the selected package's six classic scripts:
   - `board.js` — SVG markup
   - `pads.js` — pad/via records
   - `traces.js` — trace-to-geometry records
   - `components.js` — component index
   - `qa.js` — source-data diagnostics
   - `adapter.js` — publishes `window.PCB_BOARD`
3. `js/app.js` consumes the canonical `PCB_BOARD` contract and renders the interactive viewer.

The adapter contract supplies a manifest, SVG, components, pads, traces, QA data and board-specific methods such as `canonicalTraceId`, `relatedTraceIds`, `isGroundLine`, `signalName` and `traceWarnings`. Board-specific source conventions and SVG identifiers belong in adapters, not generic engine conditionals.

Board switching currently saves state and reloads the page. It is not a live in-place package swap. The reload clears transient search and hover state and avoids carrying trace identities between unrelated revisions.

## Implemented viewer behaviour

- Select a component pad or selectable copper object to lock/highlight its connected net.
- Hover component pads for a temporary net preview; component-pad tooltips show reference and pin number. Tooltips are hidden for vias and touch input.
- P1 is the narrowly scoped exception for pad-shaped copper-path hover on the A1200.
- Search pad/component designators, values, pin information, signal labels and trace IDs.
- Show connected component pads and vias for a selected net; connected-pad list clicks centre the chosen pad without changing zoom and switch side when required.
- Clear a locked selection by clicking the selected net again or using the clear button.
- Switch top/bottom artwork according to the selected board manifest.
- Optional opposite-side highlighting is off by default. Reverse-side ground geometry receives a muted amber treatment.
- Green, black and white PCB palettes; the drawing-area backdrop remains black.
- Fit, toolbar zoom, pointer-centred wheel zoom, mouse drag-pan and two-finger touch pinch zoom.
- Board artwork is clipped to a manifest-defined PCB perimeter where configured.
- Large hover nets are applied in cancellable animation-frame batches. The hovered pad is highlighted immediately; stale pending batches are cancelled when the pointer moves.
- Wheel, drag and pinch viewBox updates are coalesced through `requestAnimationFrame`. During movement, expensive glow filters and origin pulse are temporarily suppressed and restored after 140 ms idle.

## Browser storage: what is and is not implemented

`js/storage.js` owns browser persistence. IndexedDB database `amiga-pcb-prowler` has these stores:

| Store | Current status |
|---|---|
| `preferences` | Used for shared UI preferences and last-used board |
| `boardViews` | Used for per-board viewBox, side, viewBox revision and last selected pad |
| `projects` | Schema/store reserved; no project-management UI |
| `projectEvents` | Schema/store reserved; no activity/history UI |
| `verifiedTraces` | Schema/store reserved; no trace-verification workflow |
| `attachments` | Schema/store reserved; no attachment workflow |

If IndexedDB is unavailable, the service falls back in order to localStorage, sessionStorage, then in-memory state. Reduced modes persist only preferences and board views; structured project/verification/attachment data requires IndexedDB. Browser storage support on `file://` varies by browser and is capability-detected.

Do not claim that the application currently supports saved diagnostic projects, repair logs, verified traces, attachment management, cloud sync or backup/export. Those are future capabilities, not implemented features.

## Tests and evidence

Relevant retained tests include:

- `docs/testing/board_loader_smoke_test.js` — sequential package loading, invalid board ID rejection and stop-on-missing-script behaviour.
- `docs/testing/rendering_performance_regression_harness.js` — deterministic simulated-DOM interaction regression harness, including a 2,000-round mode and exhaustive net/geometry checks. This is not a real-browser performance benchmark.
- `docs/testing/a1200_large_net_hover_test.js` — simulated-DOM regression coverage for pad hover, batching/cancellation, CN15 PCMCIA large-net behaviour and other engine interactions.
- `docs/testing/a1200_p1_expansion_hover_test.js` — P1 source-geometry signature validation.
- `docs/testing/a1200_p1_expansion_hover_browser_test.js` — Playwright browser test for P1 top- and bottom-side hover in Chromium and Firefox.
- `.github/workflows/validate-a1200-hover.yml` — PR/manual Node 22 workflow for the A1200 package smoke test and CN15 PCMCIA large-net hover regression.
- `.github/workflows/validate-a1200-p1-hover.yml` — PR/manual workflow installing Node 22, Playwright, Chromium and Firefox; runs syntax checks, the CN15 PCMCIA large-net test, P1 geometry validation, real-browser P1 tests and the shared 2,000-round harness.
- `.github/workflows/build-a1200-rev1d1.yml` — builds the pinned A1200 source package and runs package, loader, rendering and SVG-reference checks.

Useful commands from the repository root:

```sh
node --check js/app.js
node --check js/board-loader.js
node docs/testing/board_loader_smoke_test.js
node docs/testing/rendering_performance_regression_harness.js . 2000
node docs/testing/a1200_large_net_hover_test.js .
node docs/testing/a1200_p1_expansion_hover_test.js .
python docs/testing/verify_svg_data_ids.py .
```

The Playwright test additionally requires Playwright and its Chromium/Firefox browser binaries. See the GitHub Actions workflow for the CI installation and invocation. Always report exactly which tests were run. A simulated-DOM pass is not equivalent to browser testing; browser testing is not a substitute for the user's desktop/tablet acceptance testing.

## Known limitations and cautions

- Only A600 Rev 2A and A1200 Rev 1D.1 are currently registered.
- Adding a board requires a complete, verified package, adapter, registry entry, appropriate provenance/QA documentation and tests. The architecture supports this; the process is not automatic.
- Board switching reloads the page.
- The storage schema is ahead of the UI; project-related stores are unused.
- There is no universal board-package validator. Existing SVG/data verification scripts are dataset-specific.
- Connectivity highlighting follows the imported source dataset. It does not independently prove electrical continuity on a physical board.
- Source-data warnings are not proof of a physical fault. Verify critical connections against revision-appropriate schematics and physical measurements.
- The rendering harness simulates DOM behaviour; it does not measure actual frame rate or GPU performance.
- Do not replace SVG with Canvas/WebGL or alter the resting visual appearance without an explicit request and a separate experimental branch.

## Development and Git workflow

- Treat GitHub `main` as the adopted development line.
- Do not edit `main` directly. Create a named branch from current `main`, make a coherent change, run relevant tests and open a reviewable pull request.
- Keep experiments and unaccepted changes on separate branches. Do not merge a PR unless the user explicitly approves.
- Never rewrite or delete release tags. Do not amend commits already shared.
- Update `CHANGELOG.md` for adopted application changes and keep `README.md`, this file and architecture docs accurate.
- Use the repository's GitHub state as the source of truth; do not rely on old chat summaries or stale branch maps.
- Before working, inspect the current branch, latest `main` SHA, open PRs/issues and relevant files.
