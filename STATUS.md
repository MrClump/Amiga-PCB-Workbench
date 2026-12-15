# Project status — Amiga PCB Workbench

This file is the single project-level source of truth for the current numbered application release and a concise high-level development status. Update it whenever a release is published or the project-level status changes. Other handover documents should link here rather than maintain competing release/version ledgers.

## Latest numbered release

- **Version:** v0.15.00
- **Release title:** Amiga 1200 Goodness
- **Published:** 2026-12-15
- **Tag:** [v0.15.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.15.00)
- **Application source commit:** `e02ab55cabdaf97e4fab923b7df81d231ffbabbd`
- **Release asset:** `Amiga_PCB_Prowler_OTG_v0.15.0.zip` (published with the GitHub Release).

The release tag identifies the application source snapshot. The current `main` branch may contain later documentation or development commits and must not be assumed to match the release ZIP.

## Current development baseline

- **Repository:** [MrClump/Amiga-PCB-Workbench](https://github.com/MrClump/Amiga-PCB-Workbench) (private).
- **Development branch:** `main`.
- **Supported boards (summary):** Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1 on `main`; A500 Rev 8A integration is tracked in Issue #32. See `PROJECT_CONTEXT.md` for the authoritative technical board list and constraints.
- **Open board-addition work:** see the live [open issues](https://github.com/MrClump/Amiga-PCB-Workbench/issues).
- **Open pull requests:** see the live [pull requests](https://github.com/MrClump/Amiga-PCB-Workbench/pulls).

Do not record the current `main` commit SHA in this file: changing this file changes the commit SHA, making a self-referential value immediately stale. Obtain the exact current head from GitHub when starting work and record a fixed release-tag target only when it is useful.

## Authority and update rules

- This file owns the current release version, title, publication date, tag and concise project-level status.
- `PROJECT_CONTEXT.md` owns the exact supported-board list, technical handover and implementation constraints.
- `PROJECT_CONTEXT.md` owns the technical handover and implementation constraints.
- `WORKING_BASELINE.md` owns working-practice reminders and links back here for release facts.
- `AI_CONTEXT.md` is the short AI entry point and must direct contributors here first.
- `README.md` is the user-facing project overview; it links here rather than maintaining a second release ledger.
- `CHANGELOG.md` records release contents and subsequent unreleased application changes; it is not a substitute for the current project status.
- At every release, refresh this file and the three handover documents (`AI_CONTEXT.md`, `PROJECT_CONTEXT.md`, `WORKING_BASELINE.md`) as required by `docs/development/RELEASE_PROCESS.md`.
