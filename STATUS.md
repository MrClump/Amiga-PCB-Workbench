# Project status — Amiga PCB Workbench

The single source of truth for the current release and project status. Per-release detail (scope, asset checksums, verification, acceptance) is in [docs/history/RELEASES.md](docs/history/RELEASES.md). Do not record the current `main` commit SHA here: editing this file changes it.

## Current release

- **v0.17.02 — Planes, pins and plumbing**, published 2026-12-18. Tag [v0.17.02](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.02) → `75f509b65080e368e9152b50e3135f79c8d08a90`. Later commits on `main` must not be assumed to match its ZIP.
- **Known issues:**
  - [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63): Amiga 2000 Remake Rev 1.7 bottom-side silkscreen-like artwork.
  - [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64): Amiga 2000 Remake Rev 1.7 uneven zoomed-out margin.
  - [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71): black areas on A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1. A fix is in review (PR #120).
  - [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73): wheel zoom, pinch and drag-pan drift when the view has blank margins.
  - [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70): slow ground and large-net selection.
  - [#122](https://github.com/MrClump/Amiga-PCB-Workbench/issues/122): the `README.md` and `CHANGELOG.md` in the ZIP link to images and documents the ZIP no longer contains. Found during release verification; listed in the release notes but not in the packaged `CHANGELOG.md`, which would have changed the source commit. Fixed for the next release (see Unreleased in `CHANGELOG.md`).

## Project

- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Remake Rev 1.7 (internal ID `a2000-rev6a`, labelled Amiga 2000 Rev 6A before [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)), CD32 Rev 3 and CD32 Rev 4.1. Technical detail: [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md).
- **Online and offline versions:** proposed in the [specification](docs/architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md) and [roadmap](docs/development/ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md); not implemented or authorised. GitHub Pages publishes `main` at `dev.amigapcbworkbench.app`.
- **Live work:** [open issues](https://github.com/MrClump/Amiga-PCB-Workbench/issues) and [pull requests](https://github.com/MrClump/Amiga-PCB-Workbench/pulls).
