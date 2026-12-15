# Project context — Amiga PCB Prowler OTG

This is the short technical handover for contributors. It records the current project boundaries and points to the detailed reference documents. Check live GitHub state before every task; this file is not a substitute for inspecting the code being changed.

## Project at a glance

- Repository: `MrClump/Amiga-PCB-Prowler-OTG`; `main` is the adopted development line.
- Current release and development status: see [`STATUS.md`](STATUS.md). Do not duplicate release numbers or commit SHAs here; check the live branch and tag before each task.
- Offline browser-based SVG PCB inspection and connectivity viewer. Users open `index.html` locally; the app uses bundled classic scripts and data, with no runtime network dependency.
- Exactly two registered boards: Amiga 600 Rev 2A (`data/a600-rev2a/`) and Amiga 1200 Rev 1D.1 (`data/a1200-rev1d1/`). A600 Rev 1.5 is out of scope.
- Preserve original PCB source material and provenance. Do not replace, regenerate or alter source archives, board artwork or connectivity data unless the task explicitly requires it.

## Critical board facts

- **CN15 is the A1200 PCMCIA connector.** The large-net hover regression test covers CN15 and its high-fanout GROUND net.
- **P1 is the A1200 150-pin trapdoor expansion connector.** Its contacts are represented by copper paths in the SVG, not ordinary COMPONENT/FULL_SET pad records. The adapter has a narrowly scoped geometry signature to allow hover preview on matching paths; ordinary copper-track hover remains disabled.
- A600-specific source convention: LINE1 and LINE129 are ground aliases with companion geometry.
- A1200-specific source convention: LINE1 is GROUND, including records whose per-pad labels may say VIDEO or audio. Do not apply this rule to A600.
- Imported connectivity and QA warnings describe the source dataset; they do not prove physical continuity or a physical fault. Missing source geometry must be reported, not fabricated.

For connector geometry, source-database details and board-specific QA evidence, read `docs/provenance/A1200_REV1D1_SOURCE.md` and the relevant board adapter before changing A1200 data.

## Code map and architecture boundary

- `index.html`: common application shell.
- `js/board-registry.js`, `js/bootstrap.js`, `js/board-loader.js`: board selection and sequential package loading.
- `js/storage.js`: browser persistence service.
- `js/app.js`: shared SVG viewer and interaction engine.
- `data/<board-id>/`: board artwork, source-derived records, QA and board-specific adapter.

The shared engine consumes the canonical `window.PCB_BOARD` adapter contract. Keep board-specific source conventions and SVG identifiers in the relevant adapter, not generic engine conditionals. The application remains offline, classic-script based and SVG driven. Board switching saves state and reloads the page; it is not an in-place package swap.

Detailed loading sequence, adapter contract, SVG requirements and rendering design are in [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).

## Implemented behaviour and boundaries

The viewer supports pad/net selection and highlighting, pad hover preview, component/net search, connected-pad lists, top/bottom side switching, optional opposite-side highlighting (off by default), PCB palettes, fit/zoom/pan and touch pinch zoom. Large-net hover and viewport updates are batched to reduce interaction overhead.

Browser persistence currently covers shared preferences and per-board view state. IndexedDB also contains reserved stores for projects, project events, verified traces and attachments, but there is no corresponding UI or workflow. Fallback storage supports only preferences and board views. Do not describe project management, trace verification, attachments, cloud sync or backup as implemented.

See [STORAGE_ARCHITECTURE.md](docs/architecture/STORAGE_ARCHITECTURE.md) before changing persistence.

## Tests

Use the common test runner from the repository root:

```sh
npm install --no-save playwright
npx playwright install chromium firefox
npm test
```

Use `npm run test:core` to run syntax, simulated-DOM, board-package, multi-board SVG/data and documentation checks without launching browsers. Use `npm run test:browser` for the Playwright storage and A1200 P1 browser regressions. The full `npm test` command runs both categories.

Read [the testing guide](docs/testing/TESTING_GUIDE.md) for setup, coverage, test limitations and manual acceptance requirements. The registered-board validator discovers packages from `js/board-registry.js`; board-specific source-data omissions remain documented in each board's QA data.

The rendering and large-net harnesses use a simulated DOM; they are not real-browser performance measurements. Playwright tests run in Chromium and Firefox and cover the storage service and A1200 P1 hover behaviour. Browser automation does not replace manual desktop/tablet acceptance. Do not weaken regression coverage to reduce context or output. Keep successful test output concise and preserve detailed diagnostics for failures.
## Task-specific references

- Shared engine, loader or board-package contract: [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).
- Browser persistence: [STORAGE_ARCHITECTURE.md](docs/architecture/STORAGE_ARCHITECTURE.md).
- Board source or connectivity data: the relevant adapter, [A600 provenance](docs/provenance/SOURCE_DATA_PROVENANCE.md), [A1200 provenance](docs/provenance/A1200_REV1D1_SOURCE.md), build scripts and data-validation tests.
- Browser interaction or regression: relevant test files, CI workflow and [manual acceptance checklist](docs/testing/A1200_MULTIBOARD_MANUAL_ACCEPTANCE.md).
- Git branching, pull requests and releases: [GIT_WORKFLOW.md](docs/development/GIT_WORKFLOW.md) and [RELEASE_PROCESS.md](docs/development/RELEASE_PROCESS.md).
- Historical archive/release reconstruction: [archive inventory](docs/history/ARCHIVE_INVENTORY.csv), [reconstruction notes](docs/history/RECONSTRUCTION_NOTES.md) and [version history](docs/history/VERSION_HISTORY.md).

## Non-negotiable working rules

- Inspect current `main`, open PRs/issues and relevant files before starting. Old chat summaries and branch maps may be stale.
- Work on a named branch from current `main`; do not commit directly to `main`.
- Preserve existing UI, PCB artwork and connectivity data unless explicitly asked to change them.
- Keep the application offline and compatible with its classic-script/SVG architecture. Do not replace SVG or add runtime network dependencies without approval.
- Keep changes focused, run relevant tests, update documentation when implementation facts change, and open a reviewable PR.
- Never merge without the user's explicit approval. Never rewrite shared commits or delete/move release tags.
