# Project status — Amiga PCB Workbench

The single source of truth for the current release and project status. Per-release detail (scope, asset checksums, verification, acceptance) is in [docs/history/RELEASES.md](docs/history/RELEASES.md). Do not record the current `main` commit SHA here: editing this file changes it.

## Current release

- **v0.19.00 — Insert Disk 2 (or just visit the website)**, published 2026-12-22. Tag [v0.19.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.19.00) → `ec7b63232565c8b8f74946eed5f0488c82f99beb`. Later commits on `main` must not be assumed to match its ZIP.
- **Known issues:**
  - [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71): black areas on A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1. A fix is in review (PR #120).
  - [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73): wheel zoom, pinch and drag-pan drift when the view has blank margins.
  - [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70): slow ground and large-net selection.
  - Tests only, not the app: [#157](https://github.com/MrClump/Amiga-PCB-Workbench/issues/157), an intermittent Firefox failure in the wheel-zoom step of the `mirror` CI regression.

## Project

- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Remake Rev 1.7 (internal ID `a2000-rev6a`, labelled Amiga 2000 Rev 6A before [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)), CD32 Rev 3 and CD32 Rev 4.1. Technical detail: [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md).
- **Online and offline versions:** proposed in the [specification](docs/architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md) and [roadmap](docs/development/ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md); being implemented under [#153](https://github.com/MrClump/Amiga-PCB-Workbench/issues/153). Environment detection and the online-only code layout ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)), and the online and offline builds with a security policy ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)), are in place. A workflow publishes the online build from `main` to `dev.amigapcbworkbench.app` ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)); that site is live. A second workflow publishes each official release to `amigapcbworkbench.app` on Cloudflare Pages, with rollback ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)). The public website has been live at [amigapcbworkbench.app](https://amigapcbworkbench.app) since 2026-12-22, with v0.19.00; whether visits are counted is still to be confirmed by the owner.
- **Live work:** [open issues](https://github.com/MrClump/Amiga-PCB-Workbench/issues) and [pull requests](https://github.com/MrClump/Amiga-PCB-Workbench/pulls).
