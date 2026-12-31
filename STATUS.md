# Project status — Amiga PCB Workbench

The single source of truth for the current release and project status. Per-release detail (scope, asset checksums, verification, acceptance) is in [docs/history/RELEASES.md](docs/history/RELEASES.md). Do not record the current `main` commit SHA here: editing this file changes it.

## Current release

- **v0.90.00 — Probably the capacitors**, published 2026-12-31. Tag [v0.90.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.90.00) → `0b72e8fbc5d1e9df8132bfbff5d76e12c55a186a`. Later commits on `main` must not be assumed to match its ZIPs. The number follows v0.30.00; there are no releases in between.
- **Known issues:**
  - [#113](https://github.com/MrClump/Amiga-PCB-Workbench/issues/113): two Amiga 1200 vias to check on real boards.

## Project

- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 1200 Rev 2B, Amiga 2000 Remake Rev 1.7 (internal ID `a2000-rev6a`, labelled Amiga 2000 Rev 6A before [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)), Amiga 2000 EATX Rev 3.1, Amiga 4000D Rev 2, Amiga 4000T Rev 4, Amiga CD32 Rev 3, Amiga CD32 Rev 4.1 and ReAmiga 4000CR ([#287](https://github.com/MrClump/Amiga-PCB-Workbench/issues/287), first released in v0.90.00). Technical detail: [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md).
- **Online and offline versions:** implemented under [#153](https://github.com/MrClump/Amiga-PCB-Workbench/issues/153). The development site, [dev.amigapcbworkbench.app](https://dev.amigapcbworkbench.app), is published from `main`, or from a pull request's branch while it is [being tested there](docs/development/ONLINE_OFFLINE_CONFIGURATION.md#showing-a-branch). The public website, [amigapcbworkbench.app](https://amigapcbworkbench.app), is published from each official release and has been live since 2026-12-22, with v0.19.00. The [acceptance report](docs/testing/ONLINE_OFFLINE_ACCEPTANCE.md) ([#152](https://github.com/MrClump/Amiga-PCB-Workbench/issues/152)) checks every requirement and lists four things that were not tested, which the owner accepted as exceptions on 2026-12-22. How it works, and how to host a copy: [online/offline configuration](docs/development/ONLINE_OFFLINE_CONFIGURATION.md).
- **Live work:** [open issues](https://github.com/MrClump/Amiga-PCB-Workbench/issues) and [pull requests](https://github.com/MrClump/Amiga-PCB-Workbench/pulls).
