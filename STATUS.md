# Project status — Amiga PCB Workbench

This file is the single project-level source of truth for the current numbered application release and a concise high-level development status. Update it whenever a release is published or the project-level status changes. Other handover documents should link here rather than maintain competing release/version ledgers.

## Latest published numbered release

- **Version:** v0.15.00
- **Release title:** Amiga 1200 Goodness
- **Published:** 2026-12-15
- **Tag:** [v0.15.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.15.00)
- **Application source commit:** `e02ab55cabdaf97e4fab923b7df81d231ffbabbd`
- **Release asset:** `Amiga_PCB_Prowler_OTG_v0.15.0.zip`.

The v0.15.00 tag identifies that release's application source snapshot. The current `main` branch contains subsequent work and must not be assumed to match the v0.15.00 release ZIP.

## Current release candidate

- **Version:** v0.16.00 (candidate; not published).
- **Scope:** Amiga PCB Workbench rebrand and five-board integration: Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1.
- **Candidate source commit:** `98a7a5a828d1f303c4a3223aab051931c8530d33`.
- **Candidate archive inspected:** `Amiga-PCB-Workbench-v0.16.00.zip` (user-supplied pre-documentation candidate; not yet the final release asset).
- **Archive size:** 11,356,643 bytes.
- **Archive contents:** 129 files (151 ZIP entries including directory entries).
- **SHA-256:** `171831163f30bf1a337e7637d1f50da79c5d5deb57f75dc8097dc1c5cec2842a`.
- **Archive integrity:** ZIP CRC/integrity check passed; extraction succeeded.
- **Source comparison:** key application and handover files in the archive matched the candidate source commit. This was not a full-file cryptographic comparison of every archive entry.
- **Extracted-package checks:** JavaScript/Python syntax, board loader, A1200 package smoke, CD32 Rev 3 package smoke, CD32 Rev 4.1 package smoke, A500 Rev 8A package smoke, rendering regression, A1200 large-net hover regression, A1200 P1 geometry regression, registered-board SVG/data validation, board-validator self-tests and documentation-checker self-tests passed.
- **Full `npm test`:** did not complete within the 120-second execution limit. Do not record the full suite or browser tests as passed on that basis.
- **Release readiness:** this archive predates the documentation refresh now being prepared on `release/v0.16.00-docs`. After the documentation change is reviewed and merged, rebuild the application ZIP from the resulting exact `main` commit and repeat archive verification. Do not publish the inspected archive as the final v0.16.00 asset.

## Current development baseline

- **Repository:** [MrClump/Amiga-PCB-Workbench](https://github.com/MrClump/Amiga-PCB-Workbench) (private).
- **Development branch:** `main`; the five-board integration is present, and Amiga 2000 Rev 6A has been added since the v0.16.00 candidate (Issue #29, PR #62).
- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Rev 6A, CD32 Rev 3 and CD32 Rev 4.1. The v0.16.00 candidate covers the first five; Amiga 2000 Rev 6A is not in it. See `PROJECT_CONTEXT.md` for the authoritative technical board list and constraints.
- **Open board-addition and maintenance work:** see the live [open issues](https://github.com/MrClump/Amiga-PCB-Workbench/issues).
- **Open pull requests:** see the live [pull requests](https://github.com/MrClump/Amiga-PCB-Workbench/pulls).

Do not record the current `main` commit SHA in this file: changing this file changes the commit SHA, making a self-referential value immediately stale. Record fixed source SHAs only for release candidates or published release tags.

## Authority and update rules

- This file owns the latest published release, release-candidate verification state and concise project-level status.
- `PROJECT_CONTEXT.md` owns the exact supported-board list, technical handover and implementation constraints.
- `WORKING_BASELINE.md` owns working-practice reminders and links back here for release facts.
- `AI_CONTEXT.md` is the short AI entry point and must direct contributors here first.
- `README.md` is the user-facing project overview; it links here rather than maintaining a second release ledger.
- `CHANGELOG.md` records release contents and subsequent unreleased application changes; it is not a substitute for the current project status.
- At every release, refresh this file and the three handover documents (`AI_CONTEXT.md`, `PROJECT_CONTEXT.md`, `WORKING_BASELINE.md`) as required by `docs/development/RELEASE_PROCESS.md`.
