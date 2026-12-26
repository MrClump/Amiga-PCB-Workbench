# Project status — Amiga PCB Workbench

The single source of truth for the current release and project status. Per-release detail (scope, asset checksums, verification, acceptance) is in [docs/history/RELEASES.md](docs/history/RELEASES.md). Do not record the current `main` commit SHA here: editing this file changes it.

## Current release

- **v0.20.00 — Ten boards and a LOAD more**, published 2026-12-24. Tag [v0.20.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.20.00) → `71e7651940c1b942ff7f58fa919aea6ab79b8923`. Later commits on `main` must not be assumed to match its ZIP.
- **Known issues:**
  - [#113](https://github.com/MrClump/Amiga-PCB-Workbench/issues/113): two Amiga 1200 vias to check on real boards.
  - [#227](https://github.com/MrClump/Amiga-PCB-Workbench/issues/227): with **Accelerated rendering** off, the CI job for the two zoom tests timed out in Firefox on the release commit. The fault was in the test, not the app, and is fixed after the release.
  - [#238](https://github.com/MrClump/Amiga-PCB-Workbench/issues/238): with **Accelerated rendering** off, a Chromium page can freeze when a click comes straight after the window changes size. It is a fault in Chromium, seen rarely, only in automated tests, and not with **Accelerated rendering** on. The tests now wait for a redraw after the release.

## Release in preparation

- **v0.30.00 — Twelve traces and a front door**: everything on `main` since v0.20.00. v0.21.00 was prepared on 2026-12-25 and withdrawn before publication; its changes are in this release, and that number is not used.
- **Scope:**
  - In both versions: select up to twelve traces at once, each in its own colour and with a card ([#236](https://github.com/MrClump/Amiga-PCB-Workbench/issues/236), [#250](https://github.com/MrClump/Amiga-PCB-Workbench/issues/250)); each board remembers its selected traces ([#254](https://github.com/MrClump/Amiga-PCB-Workbench/issues/254)); **Connection details** can be undocked ([#251](https://github.com/MrClump/Amiga-PCB-Workbench/issues/251)); **Clear selection** as an icon that stays in view ([#234](https://github.com/MrClump/Amiga-PCB-Workbench/issues/234)); the toolbar on one row on a phone held upright ([#231](https://github.com/MrClump/Amiga-PCB-Workbench/issues/231)); **Touch controls** in Settings ([#230](https://github.com/MrClump/Amiga-PCB-Workbench/issues/230)).
  - On the website only: a landing page, and an address for each board ([#268](https://github.com/MrClump/Amiga-PCB-Workbench/issues/268)).
  - No visible change: `js/app.js` is now `js/loupe.js` ([#255](https://github.com/MrClump/Amiga-PCB-Workbench/issues/255)); more reliable tests, fewer of them on a pull request, and a nightly run ([#227](https://github.com/MrClump/Amiga-PCB-Workbench/issues/227), [#232](https://github.com/MrClump/Amiga-PCB-Workbench/issues/232), [#238](https://github.com/MrClump/Amiga-PCB-Workbench/issues/238), [#248](https://github.com/MrClump/Amiga-PCB-Workbench/issues/248), [#257](https://github.com/MrClump/Amiga-PCB-Workbench/issues/257)).
- **Known issue to be listed with the release:** [#113](https://github.com/MrClump/Amiga-PCB-Workbench/issues/113), two Amiga 1200 vias to check on real boards.
- **Next steps:** merge this change; start a full run on the resulting `main` commit and read every job; build `Amiga_PCB_Workbench_v0.30.00.zip` from it and verify it; obtain the owner's manual acceptance and publication approval; tag and publish, which also publishes the public website; then check the live site.

## Project

- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 1200 Rev 2B, Amiga 2000 Remake Rev 1.7 (internal ID `a2000-rev6a`, labelled Amiga 2000 Rev 6A before [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)), Amiga 2000 EATX Rev 3.1, Amiga 4000D Rev 2, Amiga 4000T Rev 4, CD32 Rev 3 and CD32 Rev 4.1. Technical detail: [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md).
- **Online and offline versions:** implemented under [#153](https://github.com/MrClump/Amiga-PCB-Workbench/issues/153). The development site, [dev.amigapcbworkbench.app](https://dev.amigapcbworkbench.app), is published from `main`, or from a pull request's branch while it is [being tested there](docs/development/ONLINE_OFFLINE_CONFIGURATION.md#showing-a-branch). The public website, [amigapcbworkbench.app](https://amigapcbworkbench.app), is published from each official release and has been live since 2026-12-22, with v0.19.00. The [acceptance report](docs/testing/ONLINE_OFFLINE_ACCEPTANCE.md) ([#152](https://github.com/MrClump/Amiga-PCB-Workbench/issues/152)) checks every requirement and lists four things that were not tested, which the owner accepted as exceptions on 2026-12-22. How it works, and how to host a copy: [online/offline configuration](docs/development/ONLINE_OFFLINE_CONFIGURATION.md).
- **Live work:** [open issues](https://github.com/MrClump/Amiga-PCB-Workbench/issues) and [pull requests](https://github.com/MrClump/Amiga-PCB-Workbench/pulls).
