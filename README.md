# Amiga PCB Workbench

An offline, browser-based Amiga PCB inspection tool for component, pad and electrical-net tracing. The current release contains six bundled boards: **Amiga 500 Rev 8A**, **Amiga 600 Rev 2A**, **Amiga 1200 Rev 1D.1**, **Amiga 2000 Remake Rev 1.7** (listed as Amiga 2000 Rev 6A up to v0.17.01), **CD32 Rev 3** and **CD32 Rev 4.1**.

![Amiga PCB Workbench showing the Amiga 1200 Rev 1D.1 with the CCK clock net traced across the board](docs/screenshots/a1200-overview.png)

*The Amiga 1200 Rev 1D.1 with the CCK clock net traced from U4 pin 10. The right-hand panel lists every pad on the net.*

## How to run

1. Extract the release archive.
2. Open `index.html` in a modern browser.
3. No web server, network connection or installation is required.

The project is designed to run locally on desktop and touch devices. Browser behaviour can vary; mouse dragging, pinch-to-zoom and touch panning are implemented for the PCB viewport. Board artwork and diagnostic data are bundled locally; the application does not contact a server. Browser storage is capability-detected because IndexedDB support from a file:// URL varies between browsers.

## Main features

### Search

- Search components, pin functions and PCB net identifiers.

![Search results for /cas on the Amiga 500 Rev 8A](docs/screenshots/a500-search.png)

### Hover and trace nets

- Hover over a component pad to see its component designation and pin number in a pointer-following tooltip.

![Pad tooltip on the Amiga 500 Rev 8A, with the hovered net previewed](docs/screenshots/a500-pad-tooltip.png)

- Select a pad or copper track to highlight its complete connected route and list connected pads and vias.
- Click a connected pad in the right-hand list to centre it in the viewport without changing zoom; the viewer switches PCB side when necessary.

![The /CAS net traced through the Amiga 500 Rev 8A RAM bank, with its connected pads listed](docs/screenshots/a500-net-trace.png)

### Sides and appearance

- Switch between top and bottom PCB sides.
- Optionally show highlighted geometry from the opposite side.

![CD32 Rev 4.1 bottom side with the black PCB colour](docs/screenshots/cd32-bottom-black.png)

*The CD32 Rev 4.1 bottom side, shown flipped as it looks on the bench, with the black PCB colour.*

### Navigation

- Zoom and pan using the toolbar controls, the mouse wheel, click-and-drag with the mouse, or touch gestures.

### Boards and saved views

- Choose between Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Remake Rev 1.7, CD32 Rev 3 and CD32 Rev 4.1 in the toolbar.
- The application remembers the last-used board. Each board retains its own zoom, position and selected side; PCB colour, opposite-side visibility and panel layout are shared.

### Data-quality reports

- Open the active board's data-quality report from the application header.

![The A1200 Rev 1D.1 data-quality report](docs/screenshots/a1200-data-quality.png)

## How it fits together

![Six board data packs, each with its own translator, feed one common format that the single Loupe viewer shows in your browser; the packs are built once, ahead of time, from the original board data](docs/architecture/how-it-fits-together.svg)

*Each board's original data comes in its own format. Each board's datapack is prepared once, ahead of time, from that original data; most are built by a reproducible script in `scripts/`. Inside each pack, a translator (the board's adapter) turns that board's data into one common format, so a single viewer, Loupe, works the same way for every board.*

## Documentation

- [Project status](STATUS.md) — single source of truth for the current release and development status.
- [Project context](PROJECT_CONTEXT.md) — authoritative handover describing the implemented application, supported boards, architecture, storage boundaries, tests and limitations.
- [Working baseline](WORKING_BASELINE.md) — version-control and working-practice summary; defer to STATUS.md for release facts.
- [AI development guide](docs/AI_DEVELOPMENT_GUIDE.md) — short entry point directing contributors to the current project context.
- [Reconstructed version history](docs/history/VERSION_HISTORY.md) — release-by-release snapshot history.
- [History reconstruction notes](docs/history/RECONSTRUCTION_NOTES.md) — import method, archive counts and limitations.
- [Source-data provenance](docs/provenance/SOURCE_DATA_PROVENANCE.md) — A600 Rev 2A source and electrical-data caveats.
- [A1200 Rev 1D.1 provenance](docs/provenance/A1200_REV1D1_SOURCE.md) — pinned database archive, import details and board-specific data limitations.
- [CD32 Rev 3 provenance](docs/provenance/cd32-rev3.md) — pinned source archive, connector mapping and source-data limitations.
- [CD32 Rev 4.1 provenance](docs/provenance/cd32-rev4-1.md) — pinned source archive, out-of-bounds artwork audit, connector mapping and source-data limitations.
- [A2000 Remake Rev 1.7 provenance](docs/provenance/A2000_REV6A_SOURCE.md) — upstream identification, supplied source archive, SQL/SVG audit, reproducible package builder and conversion decisions.
- [A500 Rev 8A provenance](docs/provenance/A500_REV8A_SOURCE.md) — supplied source archive, SQL/SVG audit, reproducible package builder and source-data limitations.
- [Storage architecture](docs/architecture/STORAGE_ARCHITECTURE.md) — persistent preferences now and the planned project / trace-verification data model.
- [A1200 multi-board manual acceptance checklist](docs/testing/A1200_MULTIBOARD_MANUAL_ACCEPTANCE.md) — real-browser and tablet checks required before merge.
- [Archive inventory](docs/history/ARCHIVE_INVENTORY.csv) — SHA-256 fingerprints and provenance of historical supplied archives.

- [Changelog](CHANGELOG.md) — consolidated release history.
- [Testing and regression evidence](docs/testing/) — retained reports from previous releases and the v0.14.13 rendering test.
- [Rendering performance test report](docs/testing/RENDERING_PERFORMANCE_TEST_v0.14.13.md) — changes, regression coverage and test limitations.
- [P1 expansion-connector browser test](docs/testing/a1200_p1_expansion_hover_browser_test.js) — Playwright hover regression on Chromium and Firefox.
- [SVG/data ID verification](docs/testing/verify_svg_data_ids.py) — checks that source pad and trace references exist in the embedded SVG.
- [Architecture notes](docs/architecture/ARCHITECTURE.md) — engine, loader and board-package contract.
- [Issue #1 coupling audit](docs/testing/ISSUE_1_BOARD_AGNOSTIC_AUDIT.md) — confirmed residual board dependencies and verification results.

The application header also provides direct links to this README, the changelog and the data-quality report.

## Project layout

- `index.html` — application shell.
- `css/` — interface and board styling.
- `js/` — board registry, startup bootstrap, storage service, Loupe (the shared viewer engine, `js/app.js`) and offline board-package loader.
- `data/a600-rev2a/` — Amiga 600 Rev 2A artwork, pad/trace/component data and board adapter.
- `data/a1200-rev1d1/` — Amiga 1200 Rev 1D.1 artwork, pad/trace/component data and board adapter.
- `data/cd32-rev3/` — CD32 Rev 3 artwork, pad/trace/component data and board adapter.
- `data/cd32-rev4-1/` — CD32 Rev 4.1 artwork, pad/trace/component data and board adapter.
- `data/a500-rev8a/` — Amiga 500 Rev 8A artwork, pad/trace/component data and board adapter.
- `data/a2000-rev6a/` — Amiga 2000 Remake Rev 1.7 artwork (the folder name is the historical board ID), pad/trace/component data and board adapter.
- `data-quality.html`, `data-quality-a1200-rev1d1.html`, `data-quality-cd32-rev3.html`, `data-quality-cd32-rev4-1.html` and `data-quality-a2000-rev6a.html` — board-specific data-quality reports.
- `scripts/build_a1200_rev1d1.py` — reproducible build of the pinned A1200 source archive.
- `scripts/build_cd32_rev3.py` — reproducible build of the pinned CD32 Rev 3 source archive, with plane nets joined from a committed Locator2 snapshot.
- `scripts/build_cd32_rev4_1.py` — reproducible build of the pinned CD32 Rev 4.1 source archive, with plane nets joined from a committed Locator2 snapshot.
- `scripts/cd32_plane_nets.py` — shared plane-net resolution used by both CD32 builders; it never rewrites a source record.
- `scripts/build_a500_rev8a.py` — reproducible build of the supplied A500 Rev 8A source archive.
- `scripts/build_a2000_rev6a.py` — reproducible build of the supplied A2000 Remake Rev 1.7 source archive.
- The A600 Rev 2A package predates the builders and has none yet; see [#98](https://github.com/MrClump/Amiga-PCB-Workbench/issues/98).
- `scripts/test.js` — the test runner behind `npm test`, `npm run test:core` and `npm run test:browser`.
- `docs/` — supporting project documentation and test evidence.

## Electrical data

The displayed connectivity is derived from the bundled board dataset. Visual highlighting follows those net records; it does not independently prove the physical correctness of every board connection. Each board has its own data-quality report. For the A1200 Rev 1D.1, the source defines LINE1 as the shared GROUND connection even though many per-pad signal labels say VIDEO. For CD32 Rev 4.1, LINE0 is the null-copper sentinel and LINE1 has no pad records or geometry; Workbench isolates each LINE0 endpoint and does not infer a ground net from the README convention. Missing source trace rows and copper strokes are reported as data limitations, not automatically treated as physical open circuits.

## Re-running the rendering regression harness

Node.js is required. From this folder run:

```sh
node docs/testing/rendering_performance_regression_harness.js . 2000
node docs/testing/board_loader_smoke_test.js
node docs/testing/a1200_large_net_hover_test.js .
node docs/testing/a1200_p1_expansion_hover_test.js .
python docs/testing/verify_svg_data_ids.py .
```

The rendering harness exercises the application engine with a lightweight simulated DOM, including non-A600 manifest identifiers. The CN15 test covers A1200 PCMCIA large-net hover batching; the P1 test validates the trapdoor expansion connector's source geometry. The P1 Playwright browser test is run separately by the GitHub Actions workflow (Chromium and Firefox). Simulated-DOM tests do not replace browser testing or manual acceptance on desktop and tablet devices.

## Version control and release discipline

The project is maintained in Git. The `main` branch is the current development line; release tags identify known-good versions. See [the Git workflow notes](docs/development/GIT_WORKFLOW.md).

Each release must update the consolidated README and changelog and complete the handover-document checks in [the release procedure](docs/development/RELEASE_PROCESS.md). Supporting test reports and architecture material belong under `docs/`, not as version-specific files cluttering the project root. Board artwork and connectivity data should only change when explicitly required and validated.

## AI disclosure, attribution and latest release

> **AI disclosure:** The application and project documentation are 100% AI-generated. The PCB source data is the exception and is attributed to the original repositories below.
>
> **PCB source data attribution:** [benur75/Amiga-PCB-explorer-Custom](https://github.com/benur75/Amiga-PCB-explorer-Custom) · [aliastra/Amiga-600-Rev-2A](https://github.com/aliastra/Amiga-600-Rev-2A) · [MrClump/Amiga-PCB-explorer-Custom](https://github.com/MrClump/Amiga-PCB-explorer-Custom) (A1200 Rev 1D.1 and CD32 Rev 3 / Rev 4.1 source databases) · [Floppie209/Amiga2000-remake](https://github.com/Floppie209/Amiga2000-remake) (Amiga 2000 Remake Rev 1.7 by Floppie209, a re-trace of the Commodore B2000 Rev 6.2, dedicated to the public domain under CC0-1.0)

> **Latest published release:** [v0.17.01 — Flipping marvellous](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.01), published 2026-12-16, a fix release: the Bottom view now shows the board flipped, as it looks turned over on the bench, and each board reopens on its saved side. See [project status](STATUS.md) for the authoritative release and development baseline.
