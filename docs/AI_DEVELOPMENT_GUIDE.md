# AI development guide — Amiga PCB Prowler OTG

This file is the handover point for any AI assistant or developer continuing the project. Read it before proposing or changing code.

## Current status

- **Current application version:** v0.14.14.
- **Stable working branch:** `main`.
- **Current board dataset:** Amiga 600 Rev 2A only.
- **Rendering:** SVG DOM. The mainline does not use WebGL/WebGPU.
- **Runtime:** offline browser application, launched by opening `index.html`; no server, package manager, network access, modules, `fetch()` or worker is required.
- **Current Git history:** reconstructed release snapshots from v0.2 to v0.14.14, with the previous Git history preserved on `archive/original-*` branches/tags.

The user has specifically excluded Amiga 600 Rev 1.5 from this project. Do not mix Rev 1.5 artwork or data into the Rev 2A dataset.

## First files to read

1. `README.md` — current application use and layout.
2. `CHANGELOG.md` — current release changes.
3. `docs/history/VERSION_HISTORY.md` — detailed timeline of the ZIP snapshots.
4. `docs/history/RECONSTRUCTION_NOTES.md` — explains how Git history was reconstructed and its limitations.
5. `docs/architecture/ARCHITECTURE.md` — board-package contract, loader and engine/data boundary.
6. `docs/development/GIT_WORKFLOW.md` — branch, commit, test and rollback rules.
7. The relevant reports under `docs/testing/` before changing an area that has historical regression coverage.

## Application architecture

### Generic engine and board package

- `js/app.js` is the main Explorer engine. It consumes `window.PCB_BOARD` and owns selection, hover, highlighting, search, zoom, pan, touch gestures and viewport rendering.
- `data/a600-rev2a/adapter.js` converts A600 source conventions into the canonical board contract.
- `data/a600-rev2a/board.js` contains SVG artwork.
- `data/a600-rev2a/pads.js` contains pad/via and pin/signal records.
- `data/a600-rev2a/traces.js` maps trace/net records to SVG geometry.
- `data/a600-rev2a/components.js` contains component index records.
- `data/a600-rev2a/qa.js` holds board-specific diagnostic data.
- `js/board-loader.js` loads the selected board package from the `data-pcb-board` value on the `index.html` body. The package uses the standard six classic-script filenames documented in `docs/architecture/ARCHITECTURE.md`.
- `index.html` is a reusable shell; choosing another board means changing its board ID, not editing a list of A600 script paths.

The adapter/manifest boundary is the extension point for future boards. Board-specific source fields, net aliases, signal naming, side names, SVG IDs, selectable geometry-field names and QA interpretation belong in the package/adapter, not in generic engine conditionals. The shared stylesheet relies on renderer semantic classes; the engine adds shared classes to board-specific SVG outline and side groups at load time.

### Remaining board-package work

The main Explorer engine's previously identified A600 couplings have been removed for issue #1: side names and button labels are manifest-driven, blank-board clearing uses manifest SVG metadata, SVG styling uses shared engine classes, and board data loading is handled by the generic loader.

The A600 data-quality report remains A600-specific by design and is an optional board resource configured through `manifest.dataQualityPage`. A future board needs its own report page or can omit the report link. The current application shell exposes two side-button slots, matching the double-sided Amiga PCB use case.

## Current rendering behaviour

- SVG is intentional: individual pads and trace geometry remain addressable for selection and highlighting.
- Wheel zoom, drag-pan and pinch zoom batch viewport viewBox writes through `requestAnimationFrame`.
- During active viewport movement, the glow filters and origin pulse are temporarily suppressed. Static appearance returns after 140 ms idle.
- The v0.14.13 test demonstrated a marginal improvement on the user's older machines; the user accepted the optimisation for v0.14.14.
- The performance regression harness uses a lightweight simulated DOM. It is not a real-browser rendering benchmark and cannot quantify GPU/frame-rate improvements.
- Do not replace SVG with Canvas/WebGL or change the resting appearance without an explicit request and a separate experimental branch.

## PCB data and interpretation cautions

- The current dataset is for the A600 Rev 2A, not Rev 1.5.
- Electrical highlighting follows the supplied data records. It does not independently prove physical continuity on a particular board.
- LINE1 and LINE129 are treated as the same GROUND net by the A600 adapter.
- The source has a documented shared geometry assignment involving GROUND and `/REGEN`; it is intentionally reported as a data warning rather than automatically reassigned.
- Historical diagnostics identify one-sided via records and single-pad/no-track cases. Those warnings describe source data, not proof of a physical board fault.
- The separate data-quality report is A600-specific and is configured as an optional board resource.
- Consult `docs/provenance/SOURCE_DATA_PROVENANCE.md` and the QA report before interpreting source records.

## Development rules

1. Start with `git status --short --branch` and `git log --oneline --decorate --graph --all`.
2. Do not edit `main` directly. Create a named branch such as `fix/...`, `feature/...` or `experiment/...`.
3. Keep experimental or uncertain changes off `main` until the user explicitly accepts them.
4. Do not modify the electrical dataset, board SVG, connectivity records, visual styling or UI behaviour unless it is part of the requested change.
5. For a rendering change, preserve the resting appearance unless the user explicitly approves an exception.
6. Commit coherent changes with concise messages. Do not rewrite or delete version tags. Do not amend an already shared commit.
7. Update `CHANGELOG.md` for adopted application changes. Keep `README.md` and this guide current when project structure or workflow changes.
8. Put test evidence under `docs/testing/`; put architecture and provenance notes under `docs/`.
9. Report what was actually tested. Distinguish static inspection, simulated DOM tests, full browser tests and user testing.
10. Do not merge an experimental branch into `main` without the user's approval.

## Useful checks

Run from the repository root:

```sh
node --check js/app.js
node --check js/board-loader.js
node docs/testing/rendering_performance_regression_harness.js . 2000
node docs/testing/board_loader_smoke_test.js
python docs/testing/verify_svg_data_ids.py
```

These checks cover JavaScript syntax, the application interaction/update harness and SVG/data identifier consistency. They do not replace manual testing in a desktop browser and on the user's Android tablet.

## Repository branch map

- `main`: reconstructed chronological development line; the current adopted application content is v0.14.14.
- `experiment/rendering-v0.14.13`: the rendering test branch based on v0.14.12; merged into main for v0.14.14.
- `archive/original-git-main`: original short Git history from the v0.14.12 baseline through the v0.14.14 merge/release, before historical reconstruction.
- `archive/original-rendering-v0.14.13`: original experimental rendering commit from that short history.

The archive tags `archive/original-v0.14.12` and `archive/original-v0.14.14` point to the original Git commits. The unprefixed version tags identify the reconstructed snapshot sequence.

## Working with another AI or developer

The repository is the shared source of truth for code and history. Another chat/model will not automatically inherit prior conversation context, so this guide and the linked history/architecture documents are intended to provide the missing context. Before acting, the next assistant should read these files and inspect the actual branch/working-tree state rather than relying on a past chat summary.
