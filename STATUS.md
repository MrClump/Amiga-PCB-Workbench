# Project status — Amiga PCB Workbench

This file is the single project-level source of truth for the current numbered application release and a concise high-level development status. Update it whenever a release is published or the project-level status changes. Other handover documents should link here rather than maintain competing release/version ledgers.

## Latest published numbered release

- **Version:** v0.17.00
- **Release title:** A2000 Rev 6A - The first big boy!
- **Published:** 2026-12-16
- **Tag:** [v0.17.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.00), verified to resolve to the application source commit below.
- **Application source commit:** `5e3dcfd06c0863bd24849eb529c41b985cdb2316` (merge of PR #67).
- **Scope:** six boards: Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Rev 6A (new), CD32 Rev 3 and CD32 Rev 4.1.
- **Release asset:** `Amiga_PCB_Workbench_v0.17.00.zip`, attached as a GitHub Release asset.
  - SHA-256: `163c6b28c70011360e7872e4fcc965cfd81df011c173e1749b5093605a75ca61` (matches the local build and the copy downloaded back from the published release).
  - Size: 15,532,160 bytes; 144 files (166 ZIP entries including directory entries); `index.html` at the archive root.
  - Built with `git archive` from the source commit with `core.autocrlf=false`; every extracted file was byte-compared with the commit (0 mismatches).
  - Contents follow the v0.16.00 precedent of the full tracked tree, including the committed source archives for released boards in `docs/provenance/`. Distribution clean-up is tracked in #48 and #52.
- **Release notes:** GitHub-generated notes, followed by known issues (#63, #64), forthcoming boards (#28, #31, #27) and download instructions.
- **Known issues:** [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63) A2000 Rev 6A bottom-side silkscreen-like artwork; [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64) A2000 Rev 6A uneven zoomed-out margin.
- **Forthcoming boards:** [#28](https://github.com/MrClump/Amiga-PCB-Workbench/issues/28) Amiga 1200 Rev 2B; [#31](https://github.com/MrClump/Amiga-PCB-Workbench/issues/31) Amiga 4000D Rev 2; [#27](https://github.com/MrClump/Amiga-PCB-Workbench/issues/27) Amiga 4000T Rev 4.

### v0.17.00 release verification

- **ZIP integrity:** CRC check passed; extraction into an empty directory succeeded.
- **Extracted-package automated checks (no browser):** `node scripts/test.js --core-only` passed on the extracted copy: syntax, board loader, all six package smoke tests, simulated-DOM rendering and A1200 hover regressions, registered-board SVG/data validation, validator self-tests and documentation checks.
- **Real-browser checks on the extracted copy, Chromium only:** storage regression and A2000 Rev 6A connector hover/board switch passed. CD32 Rev 3, CD32 Rev 4.1 and A1200 P1 ran their Chromium phase without failure, then stopped when Firefox could not launch, so no summary was printed.
- **Firefox:** not run locally. Playwright 1.66's Firefox build (firefox-1586) does not start on the release operator's Windows 10.0.26300 (26H2) machine: a Windows side-by-side error for the `mozglue` assembly, unchanged after a forced reinstall.
- **CI:** the run on the source commit fails at the A500 Rev 8A browser board-switch regression ([#66](https://github.com/MrClump/Amiga-PCB-Workbench/issues/66)). `scripts/test.js` stops at the first failure and runs that test first, so the other browser regressions have not run in CI since PR #50. The owner reports #66 does not occur in a real browser and accepted it as non-blocking.
- **Manual acceptance:** confirmed by the owner in the assistant chat on 2026-12-16 for v0.17.00 (commit `5e3dcfd`). No exceptions were stated beyond the listed known issues (#63, #64).

## Previous release

- **v0.16.00** — "A500, CD32(s), a change of identity and lots of behind the scenes gubbins", published 2026-12-15, tag [v0.16.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.16.00) → `173cc72c7cc2e2fb7e82a7062678b234d66ee1f5`. Five boards. `Amiga_PCB_Workbench_v0.16.00.zip` is linked from the release notes rather than attached as a release asset; its SHA-256 is not recorded here.

The v0.17.00 tag identifies the latest release's application source snapshot. Later commits on `main` must not be assumed to match the v0.17.00 release ZIP.

## Current release in preparation

- **Version:** v0.17.01 (in preparation; not published).
- **Release title:** Flipping marvellous.
- **Scope:** everything on `main` since v0.17.00. The application fixes are:
  - [#44](https://github.com/MrClump/Amiga-PCB-Workbench/issues/44) (PR #72): the Bottom view shows the board flipped side to side, as it looks turned over on the bench. Flipping keeps the selected pad, or the view centre, in place. Board packages mark the flipped side with a new `mirrored` side option.
  - [#66](https://github.com/MrClump/Amiga-PCB-Workbench/issues/66) (PR #69): reopening or switching back to a board shows the side saved for it.
- **Also in scope:** faster CI and browser tests ([#75](https://github.com/MrClump/Amiga-PCB-Workbench/issues/75), PRs #76 and #77), and the issue work-record rule (PR #74). These don't change application behaviour.
- **Known issues to be listed with the release:**
  - [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63): A2000 Rev 6A bottom-side view shows silkscreen-like artwork.
  - [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64): A2000 Rev 6A uneven background margin when zoomed out.
  - [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71): black areas on A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1. It was reported before the #44 fix was merged, so it is not caused by it.
  - [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73): wheel zoom, pinch and drag-pan drift when the view has blank margins. It is also present in v0.17.00.
  - [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70): ground and other large-net selection is slow.
- **CI:** since the #66 fix, CI on `main` runs every browser test in both Chromium and Firefox again, as parallel jobs.
- **Next steps:**
  1. Merge this documentation.
  2. Build `Amiga_PCB_Workbench_v0.17.01.zip` from the resulting exact `main` commit and verify the extracted package.
  3. Record the source commit, SHA-256, size and file count.
  4. Obtain the owner's manual acceptance and publication approval, then tag and publish.

## Current development baseline

- **Repository:** [MrClump/Amiga-PCB-Workbench](https://github.com/MrClump/Amiga-PCB-Workbench) (private).
- **Development branch:** `main`; it contains the published v0.17.00 application plus the #44 and #66 fixes, which are the scope of v0.17.01.
- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Rev 6A, CD32 Rev 3 and CD32 Rev 4.1. All six are in v0.17.00; Amiga 2000 Rev 6A was added in that release. See `PROJECT_CONTEXT.md` for the authoritative technical board list and constraints.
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
