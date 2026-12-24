# Project status — Amiga PCB Workbench

The single source of truth for the current release and project status. Per-release detail (scope, asset checksums, verification, acceptance) is in [docs/history/RELEASES.md](docs/history/RELEASES.md). Do not record the current `main` commit SHA here: editing this file changes it.

## Current release

- **v0.19.00 — Insert Disk 2 (or just visit the website)**, published 2026-12-22. Tag [v0.19.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.19.00) → `ec7b63232565c8b8f74946eed5f0488c82f99beb`. Later commits on `main` must not be assumed to match its ZIP.
- **Known issues:**
  - [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71): black areas on A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1. Fixed on `main` since that release, for the next one.
  - [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73): wheel zoom, pinch and drag-pan drift when the view has blank margins. Fixed on `main` since that release, for the next one.
  - [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70): slow ground and large-net selection.
  - Tests only, not the app: [#157](https://github.com/MrClump/Amiga-PCB-Workbench/issues/157), an intermittent Firefox failure in the wheel-zoom step of the `mirror` CI regression.

## Project

- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Remake Rev 1.7 (internal ID `a2000-rev6a`, labelled Amiga 2000 Rev 6A before [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)), CD32 Rev 3 and CD32 Rev 4.1. On `main` since that release, for the next one: Amiga 2000 EATX Rev 3.1 ([#166](https://github.com/MrClump/Amiga-PCB-Workbench/issues/166)), Amiga 1200 Rev 2B ([#28](https://github.com/MrClump/Amiga-PCB-Workbench/issues/28)), Amiga 4000D Rev 2 ([#31](https://github.com/MrClump/Amiga-PCB-Workbench/issues/31)) and Amiga 4000T Rev 4 ([#27](https://github.com/MrClump/Amiga-PCB-Workbench/issues/27)). Technical detail: [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md).
- **Online and offline versions:** implemented under [#153](https://github.com/MrClump/Amiga-PCB-Workbench/issues/153). The development site, [dev.amigapcbworkbench.app](https://dev.amigapcbworkbench.app), is published from `main`, or from a pull request's branch while it is [being tested there](docs/development/ONLINE_OFFLINE_CONFIGURATION.md#showing-a-branch). The public website, [amigapcbworkbench.app](https://amigapcbworkbench.app), is published from each official release and has been live since 2026-12-22, with v0.19.00. The [acceptance report](docs/testing/ONLINE_OFFLINE_ACCEPTANCE.md) ([#152](https://github.com/MrClump/Amiga-PCB-Workbench/issues/152)) checks every requirement and lists four things that were not tested, which the owner accepted as exceptions on 2026-12-22. How it works, and how to host a copy: [online/offline configuration](docs/development/ONLINE_OFFLINE_CONFIGURATION.md).
- **Live work:** [open issues](https://github.com/MrClump/Amiga-PCB-Workbench/issues) and [pull requests](https://github.com/MrClump/Amiga-PCB-Workbench/pulls).
