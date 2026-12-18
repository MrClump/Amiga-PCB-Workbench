# Project status — Amiga PCB Workbench

This file is the single project-level source of truth for the current numbered application release and a concise high-level development status. Update it whenever a release is published or the project-level status changes. Other handover documents should link here rather than maintain competing release/version ledgers.

## Latest published numbered release

- **Version:** v0.17.01
- **Release title:** Flipping marvellous
- **Published:** 2026-12-16
- **Tag:** [v0.17.01](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.01), verified to resolve to the application source commit below.
- **Application source commit:** `3ff83adfd98655103d6102a317080776ed5e974c` (merge of PR #78).
- **Scope:** a fix release for the same six boards as v0.17.00. The application fixes are:
  - [#44](https://github.com/MrClump/Amiga-PCB-Workbench/issues/44) (PR #72): the Bottom view shows the board flipped side to side, as it looks turned over on the bench. Flipping keeps the selected pad, or the view centre, in place, and board packages mark the flipped side with a new `mirrored` side option.
  - [#66](https://github.com/MrClump/Amiga-PCB-Workbench/issues/66) (PR #69): reopening or switching back to a board shows the side saved for it.
- **Also in the release:** faster CI and browser tests ([#75](https://github.com/MrClump/Amiga-PCB-Workbench/issues/75), PRs #76 and #77) and the issue work-record rule (PR #74). These don't change application behaviour.
- **Release asset:** `Amiga_PCB_Workbench_v0.17.01.zip`, attached as a GitHub Release asset.
  - **SHA-256:** `10357c9bff837ca7ee067157d304925ca818c43d2861a79fd3eb040b85067689`. It matches the local build and the copy downloaded back from the published release.
  - **Size:** 15,839,571 bytes; 145 files (167 ZIP entries including directory entries); `index.html` at the archive root.
  - **Build:** made with `git -c core.autocrlf=false archive` from the source commit. Every extracted file was byte-compared with the commit (0 mismatches).
  - **Contents:** the full tracked tree, as for v0.17.00. The only file added since v0.17.00 is `docs/testing/bottom_side_mirror_browser_test.js`. The six data folders match the six registered boards.
- **Release notes:** GitHub-generated notes, then known issues, forthcoming boards (#28, #31, #27, #55) and download instructions.
- **Known issues:**
  - [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63): A2000 Rev 6A bottom-side silkscreen-like artwork.
  - [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64): A2000 Rev 6A uneven zoomed-out margin.
  - [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71): black areas on A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1. It was reported before the #44 fix was merged.
  - [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73): wheel zoom, pinch and drag-pan drift when the view has blank margins.
  - [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70): slow ground and large-net selection.

### v0.17.01 release verification

- **ZIP integrity:** CRC check passed; extraction into an empty directory succeeded.
- **Extracted-package automated checks (no browser):** `node scripts/test.js --core-only` passed on the extracted copy.
- **Real-browser checks on the extracted copy, Chromium:** `node scripts/test.js --browser-only --browsers=chromium` passed all seven browser regressions: A500 Rev 8A, storage, A1200 P1, CD32 Rev 3, CD32 Rev 4.1, A2000 Rev 6A and the mirrored bottom-side view on all boards.
- **Firefox:** not run locally, because Playwright's Firefox would not start on the release operator's Windows machine. The cause, found on 2026-12-17, was the machine setup, not the project: the browsers had been installed from the Claude desktop app, which Windows runs as a packaged app and whose writes under `%LOCALAPPDATA%` go to a private folder. Firefox then fails to load its `mozglue` library at start (`spawn UNKNOWN`; "side-by-side configuration is incorrect"), while Chromium is unaffected. With the browsers reinstalled outside `AppData` (see `docs/testing/TESTING_GUIDE.md`), all seven browser regressions passed locally in both Firefox and Chromium on that day's `main`. That was not a re-run on the v0.17.01 extracted copy.
- **CI:** the `Continuous integration` run on the source commit (run 49908697764) passed every job. That includes all browser regressions in both real Chromium and real Firefox.
- **Manual acceptance:** confirmed by the owner in the assistant chat on 2026-12-16 for v0.17.01 (commit `3ff83ad`). The owner reported that all the manual tests passed and stated no exceptions beyond the listed known issues.

## Previous releases

- **v0.17.00** — "A2000 Rev 6A - The first big boy!", published 2026-12-16, tag [v0.17.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.00) → `5e3dcfd06c0863bd24849eb529c41b985cdb2316`. Six boards, adding the Amiga 2000 Rev 6A. Asset `Amiga_PCB_Workbench_v0.17.00.zip`, SHA-256 `163c6b28c70011360e7872e4fcc965cfd81df011c173e1749b5093605a75ca61`. Its CI run stopped at the A500 browser regression (#66, since fixed), so its other browser regressions did not run in CI.
- **v0.16.00** — "A500, CD32(s), a change of identity and lots of behind the scenes gubbins", published 2026-12-15, tag [v0.16.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.16.00) → `173cc72c7cc2e2fb7e82a7062678b234d66ee1f5`. Five boards. `Amiga_PCB_Workbench_v0.16.00.zip` is linked from the release notes rather than attached as a release asset; its SHA-256 is not recorded here.

The v0.17.01 tag identifies the latest release's application source snapshot. Later commits on `main` must not be assumed to match the v0.17.01 release ZIP.

## Current release in preparation

- **Version:** v0.17.02 (in preparation; not published).
- **Release title:** Planes, pins and plumbing.
- **Scope:** everything on `main` since v0.17.01, on the same six boards. The application changes are:
  - Plane nets: ground and power nets that the sources split, because their inner copper layers are missing, are selected whole. CD32 Rev 3 ([#56](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56), PR #92), CD32 Rev 4.1 ([#89](https://github.com/MrClump/Amiga-PCB-Workbench/issues/89), PR #94) and A1200 Rev 1D.1 VCC and +12V ([#81](https://github.com/MrClump/Amiga-PCB-Workbench/issues/81), PR #111).
  - A1200 Rev 1D.1: the `LINE1345` catch-all vias are no longer highlighted as one net ([#82](https://github.com/MrClump/Amiga-PCB-Workbench/issues/82), PR #108).
  - The pad tooltip shows the pin function, or a passive's value ([#59](https://github.com/MrClump/Amiga-PCB-Workbench/issues/59), PR #118).
  - The app version is shown beside the logo ([#116](https://github.com/MrClump/Amiga-PCB-Workbench/issues/116), PR #117). This release sets it to `v0.17.02`, with no `+dev`.
  - The A2000 is labelled Amiga 2000 Remake Rev 1.7 ([#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80), PR #96), and the A600 header label no longer shows an old app version ([#106](https://github.com/MrClump/Amiga-PCB-Workbench/issues/106), PR #115).
  - The release ZIP holds only the files the app needs, listed in `package-contents.txt` ([#48](https://github.com/MrClump/Amiga-PCB-Workbench/issues/48), PR #119). This is the first release built with `scripts/build_release_zip.js`.
- **Also in scope:** the Locator2 audit ([#99](https://github.com/MrClump/Amiga-PCB-Workbench/issues/99)), connectivity integrity checks ([#83](https://github.com/MrClump/Amiga-PCB-Workbench/issues/83)), CI and test-runner changes, and documentation. These don't change application behaviour.
- **Not in scope:** PR #120, the fix for [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71), which is still open; the owner chose to release without it.
- **Known issues to be listed with the release:** [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63), [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64), [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71), [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73), [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70), as listed in `CHANGELOG.md`.
- **Next steps:**
  1. Merge this preparation change, which sets `js/version.js` to v0.17.02 with `development: false`.
  2. Build `Amiga_PCB_Workbench_v0.17.02.zip` from the resulting exact `main` commit with `scripts/build_release_zip.js`, and verify the extracted package.
  3. Record the source commit, SHA-256, size and file count.
  4. Obtain the owner's manual acceptance and publication approval, then tag and publish.

## Current development baseline

- **Repository:** [MrClump/Amiga-PCB-Workbench](https://github.com/MrClump/Amiga-PCB-Workbench) (private).
- **Development branch:** `main`; it contains the published v0.17.01 application plus the changes listed above, which are the scope of v0.17.02.
- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Remake Rev 1.7, CD32 Rev 3 and CD32 Rev 4.1. All six are in v0.17.00 and v0.17.01; the A2000 was added in v0.17.00, where it was labelled Amiga 2000 Rev 6A. On `main` it is relabelled Amiga 2000 Remake Rev 1.7 ([#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)); its internal ID stays `a2000-rev6a`. See `PROJECT_CONTEXT.md` for the authoritative technical board list and constraints.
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
