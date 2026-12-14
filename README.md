# Amiga PCB Prowler OTG

> **AI disclosure:** The application and project documentation are 100% AI-generated. The PCB source data is the exception and is attributed to the original repositories below.
>
> **PCB source data attribution:** [benur75/Amiga-PCB-explorer-Custom](https://github.com/benur75/Amiga-PCB-explorer-Custom) · [aliastra/Amiga-600-Rev-2A](https://github.com/aliastra/Amiga-600-Rev-2A)

> **Current mainline release: v0.14.15.** This release completes the board-agnostic engine work and adds the project logo and component-pad hover tooltip.

An offline, browser-based Amiga PCB inspection tool for component, pad and electrical-net tracing. The current bundled board dataset is the **Amiga 600 Rev 2A**.

## Run

1. Extract the release archive.
2. Open `index.html` in a modern browser.
3. No web server, network connection or installation is required.

The project is designed to run locally on desktop and touch devices. Browser behaviour can vary; pinch-to-zoom and touch panning are implemented for the PCB viewport.

## Main features

- Search components, pin functions and PCB net identifiers.
- Hover over a component pad to see its component designation and pin number in a pointer-following tooltip.
- Select a pad or copper track to highlight its complete connected route and list connected pads and vias.
- Click a connected pad in the right-hand list to centre it in the viewport without changing zoom; the viewer switches PCB side when necessary.
- The originating pad or track gently pulses so the starting point remains identifiable within a large highlighted net.
- Switch between top and bottom PCB sides.
- Optionally show highlighted geometry from the opposite side.
- GND reverse-side geometry uses a muted amber treatment to distinguish it from the visible side.
- Choose green, black or white PCB presentation.
- Zoom and pan using toolbar controls, mouse/wheel or touch gestures.
- Rendering optimisation: wheel zoom, drag-pan and pinch updates are coalesced to one SVG viewBox write per animation frame. During viewport movement, glow filters and the origin pulse are temporarily suppressed; the normal appearance returns after 140 ms idle.
- Open the data-quality report from the application header.

## Documentation

- [AI development guide](docs/AI_DEVELOPMENT_GUIDE.md) — project state and handover instructions for another AI/developer.
- [Reconstructed version history](docs/history/VERSION_HISTORY.md) — release-by-release snapshot history.
- [History reconstruction notes](docs/history/RECONSTRUCTION_NOTES.md) — import method, archive counts and limitations.
- [Source-data provenance](docs/provenance/SOURCE_DATA_PROVENANCE.md) — Rev 2A source and electrical-data caveats.
- [Archive inventory](docs/history/ARCHIVE_INVENTORY.csv) — SHA-256 fingerprints and provenance of supplied ZIPs.

- [Changelog](CHANGELOG.md) — consolidated release history.
- [Testing and regression evidence](docs/testing/) — retained reports from previous releases and the v0.14.13 rendering test.
- [Rendering performance test report](docs/testing/RENDERING_PERFORMANCE_TEST_v0.14.13.md) — changes, regression coverage and test limitations.
- [SVG/data ID verification](docs/testing/verify_svg_data_ids.py) — checks that source pad and trace references exist in the embedded SVG.
- [Architecture notes](docs/architecture/ARCHITECTURE.md) — engine, loader and board-package contract.
- [Issue #1 coupling audit](docs/testing/ISSUE_1_BOARD_AGNOSTIC_AUDIT.md) — confirmed residual board dependencies and verification results.

The application header also provides direct links to this README, the changelog and the data-quality report.

## Project layout

- `index.html` — application shell.
- `css/` — interface and board styling.
- `js/` — generic explorer engine and offline board-package loader.
- `data/a600-rev2a/` — Amiga 600 Rev 2A board artwork, pad/trace/component data and board adapter. The active package is selected by `data-pcb-board` on the `index.html` body.
- `data-quality.html` — board data-quality report.
- `docs/` — supporting project documentation and test evidence.

## Electrical data

The displayed connectivity is derived from the bundled board dataset. Visual highlighting follows those net records; it does not independently prove the physical correctness of every board connection. The data-quality report documents known dataset diagnostics.

## Re-running the rendering regression harness

Node.js is required. From this folder run:

```sh
node docs/testing/rendering_performance_regression_harness.js . 2000
node docs/testing/board_loader_smoke_test.js
python docs/testing/verify_svg_data_ids.py .
```

The rendering harness exercises the application engine with a lightweight simulated DOM, including non-A600 manifest identifiers. The loader smoke test checks package loading order and failure handling. These do not replace manual testing in a desktop browser and on the user's Android tablet.

## Version control and release discipline

The project is maintained in Git. The `main` branch is the current development line; release tags identify known-good versions. The v0.14.12 pre-optimisation baseline is tagged, and the original rendering experiment is retained on `experiment/rendering-v0.14.13`. See [the Git workflow notes](docs/development/GIT_WORKFLOW.md).

Each release should update this consolidated README and changelog. Supporting test reports and architecture material belong under `docs/`, not as version-specific files cluttering the project root. Board artwork and connectivity data should only change when explicitly required and verified.
