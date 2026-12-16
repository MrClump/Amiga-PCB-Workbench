# Project status — Amiga PCB Workbench

This file is the single project-level source of truth for the current numbered application release and a concise high-level development status. Update it whenever a release is published or the project-level status changes. Other handover documents should link here rather than maintain competing release/version ledgers.

## Latest published numbered release

- **Version:** v0.16.00
- **Release title:** A500, CD32(s), a change of identity and lots of behind the scenes gubbins
- **Published:** 2026-12-15
- **Tag:** [v0.16.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.16.00)
- **Application source commit:** `173cc72c7cc2e2fb7e82a7062678b234d66ee1f5` (merge of PR #53).
- **Scope:** Amiga PCB Workbench rebrand and five boards: Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1.
- **Release asset:** `Amiga_PCB_Workbench_v0.16.00.zip`, available from the GitHub Release page as an attachment linked in the release notes rather than as a formal release asset. Its SHA-256 is not recorded here.

The v0.16.00 tag identifies that release's application source snapshot. The current `main` branch contains subsequent work and must not be assumed to match the v0.16.00 release ZIP.

## Current release in preparation

- **Version:** v0.17.00 (in preparation; not published).
- **Scope:** everything on `main` since v0.16.00: principally Amiga 2000 Rev 6A (Issue #29, PR #62), bringing the bundled boards to six, plus the Claude Code handover documentation (PR #61).
- **Known issues to be listed with the release:**
  - [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63) — A2000 Rev 6A: bottom-side view shows silkscreen-like artwork.
  - [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64) — A2000 Rev 6A: uneven background margin around the board when zoomed out.
- **Forthcoming board implementations:**
  - [#28](https://github.com/MrClump/Amiga-PCB-Workbench/issues/28) — Amiga 1200 Rev 2B.
  - [#31](https://github.com/MrClump/Amiga-PCB-Workbench/issues/31) — Amiga 4000D Rev 2.
  - [#27](https://github.com/MrClump/Amiga-PCB-Workbench/issues/27) — Amiga 4000T Rev 4.
- **CI note:** GitHub Actions on `main` fails only in the A500 Rev 8A real-browser board-switch regression ([#66](https://github.com/MrClump/Amiga-PCB-Workbench/issues/66)). The owner reports the behaviour does not occur in a real browser; the issue is open for investigation and the owner has accepted it as not blocking v0.17.00.
- **Next steps:** after this documentation is merged, build `Amiga_PCB_Workbench_v0.17.00.zip` from the resulting exact `main` commit, verify the extracted package, and record the source commit, SHA-256, size and file count before tagging and publishing.

## Current development baseline

- **Repository:** [MrClump/Amiga-PCB-Workbench](https://github.com/MrClump/Amiga-PCB-Workbench) (private).
- **Development branch:** `main`; contains the published v0.16.00 five-board release plus Amiga 2000 Rev 6A (Issue #29, PR #62), which is the scope of v0.17.00.
- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Rev 6A, CD32 Rev 3 and CD32 Rev 4.1. v0.16.00 covers the first five; Amiga 2000 Rev 6A is new in v0.17.00. See `PROJECT_CONTEXT.md` for the authoritative technical board list and constraints.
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
