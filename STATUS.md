# Project status — Amiga PCB Workbench

The single source of truth for the current release and project status. Per-release detail (scope, asset checksums, verification, acceptance) is in [docs/history/RELEASES.md](docs/history/RELEASES.md). Do not record the current `main` commit SHA here: editing this file changes it.

## Current release

- **v0.18.00 — Keys, polish and padlocks**, published 2026-12-21. Tag [v0.18.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.18.00) → `5b75d98bd19825194c0b62f9cef2039e8bb325e6`. Later commits on `main` must not be assumed to match its ZIP.
- **Known issues:**
  - [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71): black areas on A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1. A fix is in review (PR #120).
  - [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73): wheel zoom, pinch and drag-pan drift when the view has blank margins.
  - [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70): slow ground and large-net selection.
  - Tests only, not the app: [#157](https://github.com/MrClump/Amiga-PCB-Workbench/issues/157), an intermittent Firefox failure in the wheel-zoom step of the `mirror` CI regression.

## Release in preparation

- **v0.19.00 — Insert Disk 2 (or just visit the website)**: everything on `main` since v0.18.00, on the same six boards.
- **Scope:** online or offline detection ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)); the website and offline builds, with a content security policy on every page ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)); the development site ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)); publishing each release to the public website ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)); retaken README screenshots ([#162](https://github.com/MrClump/Amiga-PCB-Workbench/issues/162)); faster and more reliable CI.
- **Not in scope:** PR #120, the fix for [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71); it conflicts with `main`.
- **Known issues to be listed with the release:** as above; they are in `CHANGELOG.md`.
- **Next steps:** merge this change; build `Amiga_PCB_Workbench_v0.19.00.zip` from the resulting `main` commit and verify it; obtain the owner's manual acceptance and publication approval; tag and publish, which also publishes the website version to Cloudflare Pages; then the owner connects `amigapcbworkbench.app` and the live site is checked.

## Project

- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Remake Rev 1.7 (internal ID `a2000-rev6a`, labelled Amiga 2000 Rev 6A before [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)), CD32 Rev 3 and CD32 Rev 4.1. Technical detail: [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md).
- **Online and offline versions:** proposed in the [specification](docs/architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md) and [roadmap](docs/development/ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md); being implemented under [#153](https://github.com/MrClump/Amiga-PCB-Workbench/issues/153). Environment detection and the online-only code layout ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)), and the online and offline builds with a security policy ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)), are in place. A workflow publishes the online build from `main` to `dev.amigapcbworkbench.app` ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)); that site is live. A second workflow publishes each official release to `amigapcbworkbench.app` on Cloudflare Pages, with rollback ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)). The public website is not live yet: it needs the owner's Cloudflare setup, then a release made after v0.18.00.
- **Live work:** [open issues](https://github.com/MrClump/Amiga-PCB-Workbench/issues) and [pull requests](https://github.com/MrClump/Amiga-PCB-Workbench/pulls).
