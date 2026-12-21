# Release records — Amiga PCB Workbench

Per-release detail: scope, release asset, verification and manual acceptance. The current release and known issues are in [`STATUS.md`](../../STATUS.md); the release pages on GitHub hold the published notes. Add each new release at the top, as set out in [`RELEASE_PROCESS.md`](../development/RELEASE_PROCESS.md). For releases before v0.16.00 see [VERSION_HISTORY.md](VERSION_HISTORY.md).

## v0.18.00 — Keys, polish and padlocks

Published 2026-12-21, tag [v0.18.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.18.00) → `5b75d98bd19825194c0b62f9cef2039e8bb325e6` (merge of PR #159).

- **Scope:** everything on `main` since v0.17.02, on the same six boards. The application changes are:
  - Interface refresh: compact icon toolbar, Settings menu, whole-application fullscreen, one side control and a consolidated connection panel ([#140](https://github.com/MrClump/Amiga-PCB-Workbench/issues/140), PR #141), and the connection panel collapsing properly on phones and narrow windows ([#142](https://github.com/MrClump/Amiga-PCB-Workbench/issues/142)).
  - Keyboard shortcuts, and choosing search results with the keyboard ([#93](https://github.com/MrClump/Amiga-PCB-Workbench/issues/93), [#124](https://github.com/MrClump/Amiga-PCB-Workbench/issues/124), PR #147).
  - A favicon ([#137](https://github.com/MrClump/Amiga-PCB-Workbench/issues/137), PR #138).
  - Amiga 2000 Remake Rev 1.7: the hidden side's silkscreen is no longer drawn ([#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63), PR #156); every board with a source outline has an even zoomed-out margin ([#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64), PR #158).
  - The packaged README shows its pictures offline and the packaged README and changelog have no dead links ([#122](https://github.com/MrClump/Amiga-PCB-Workbench/issues/122), PR #155).
  - Security: board source text escaped before it is written as HTML ([#129](https://github.com/MrClump/Amiga-PCB-Workbench/issues/129), PR #134); corrupt saved settings no longer stop startup ([#130](https://github.com/MrClump/Amiga-PCB-Workbench/issues/130), PR #135); the board validator rejects SVG artwork with active or external content.
  - The app shows `v0.18.00` beside the logo.
- **Also in the release:** the py7zr build-dependency upgrade and safer archive extraction ([#128](https://github.com/MrClump/Amiga-PCB-Workbench/issues/128), PR #133), pinned CI test tooling ([#131](https://github.com/MrClump/Amiga-PCB-Workbench/issues/131), PR #145), Dependabot configuration ([#132](https://github.com/MrClump/Amiga-PCB-Workbench/issues/132), PR #146), manual test sheet walks, and documentation. These don't change application behaviour.
- **Not in the release:** PR #120, the fix for [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71); the owner chose to release without it.
- **Release asset:** `Amiga_PCB_Workbench_v0.18.00.zip`, attached as a GitHub Release asset.
  - **SHA-256:** `5bda71fe05b9024766ae434fca1ec8a4c5aaebdf82f2381fb617375d34f5f1a8`. It matches the local build and the copy downloaded back from the published release.
  - **Size:** 14,972,191 bytes compressed, 64,716,642 bytes uncompressed; 70 files (81 ZIP entries including directory entries); `index.html` at the archive root.
  - **Build:** `node scripts/build_release_zip.js --version=v0.18.00 --commit=5b75d98bd19825194c0b62f9cef2039e8bb325e6`. Every extracted file was byte-compared with the commit (0 mismatches).
  - **Contents:** `index.html`, `README.md`, `CHANGELOG.md`, the five data-quality pages, `assets/` (including the README pictures and favicons), `css/`, `js/` and the six registered boards' `data/` folders. No `docs/`, `scripts/`, `.github/`, tests, build scripts, provenance archives or `package.json`.
  - The packaged `CHANGELOG.md` heading reads "(in preparation; not yet published)", as for v0.17.02: changing it would have changed the source commit. The close-out change on `main` marks it published.
- **Release notes:** GitHub-generated notes, then known issues, forthcoming boards (#28, #31, #27) and download instructions.

### Verification

- **ZIP integrity:** Python's `zipfile.testzip()` reported no errors; extraction into an empty directory succeeded.
- **Core suite on the source checkout:** `npm run test:core` passed on the release branch, including after the CI fix (`ba46ecf`).
- **Extracted-package checks (no browser):** with the extracted folder as the root argument, the app version, pad tooltip label, keyboard rules, favicon, fit-view margin, source-text escaping, corrupt stored records, five board-package smoke tests, rendering regression (2,000 rounds, simulated DOM), A1200 large-net hover regression and registered-board SVG/data validation all passed. The board loader, package-contents, A1200 P1 geometry and build-dependency checks read files that are not in the ZIP, so they ran on the source checkout only.
- **Real-browser checks on the extracted copy, Chromium:** all eleven browser regressions passed: A500 Rev 8A, storage, A1200 P1, A1200 `LINE1345`, A1200 plane nets, CD32 Rev 3, CD32 Rev 4.1, A2000 Remake Rev 1.7, mirrored bottom-side view, issue #140 interface and keyboard. The keyboard and #140 interface regressions open `index.html` from the working directory rather than a root argument, so they were run with the extracted folder as the working directory. A separate check opened the extracted `index.html` from disk with the browser offline: the label read `v0.18.00`, all six boards loaded and drew, and there were no network requests and no console errors.
- **Firefox:** not run locally.
- **CI:** every check on PR #159, whose merge is the source commit, passed after `ba46ecf`, in real Chromium and real Firefox. The first run failed both `a2000` browser jobs on check 5 of the #140 manual sheet walk, which required the version text `v0.17.02+dev`; the check now compares with `js/version.js`.
- **Manual acceptance:** confirmed by the owner in the assistant chat on 2026-12-21 for v0.18.00 (commit `5b75d98`). The owner stated no exceptions beyond the listed known issues.

## Earlier releases

- **v0.17.02** — "Planes, pins and plumbing", published 2026-12-18, tag [v0.17.02](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.02) → `75f509b65080e368e9152b50e3135f79c8d08a90`. Plane nets on the A1200 and CD32 boards, pad tooltip function or value, app version beside the logo, and the first ZIP built from `package-contents.txt`. Asset `Amiga_PCB_Workbench_v0.17.02.zip`, SHA-256 `d2e66dbe5c41bc7b94e30b3d1dc6feb5fabe31c00932642298ec7308f435d803`, 59 files. CI on its source commit passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-18.
- **v0.17.01** — "Flipping marvellous", published 2026-12-16, tag [v0.17.01](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.01) → `3ff83adfd98655103d6102a317080776ed5e974c`. Fix release for the Bottom view (#44) and the saved board side (#66) on six boards. Asset `Amiga_PCB_Workbench_v0.17.01.zip`, SHA-256 `10357c9bff837ca7ee067157d304925ca818c43d2861a79fd3eb040b85067689`, 145 files (the full tracked tree). CI on its source commit passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-16.
- **v0.17.00** — "A2000 Rev 6A - The first big boy!", published 2026-12-16, tag [v0.17.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.00) → `5e3dcfd06c0863bd24849eb529c41b985cdb2316`. Six boards, adding the Amiga 2000 Rev 6A. Asset `Amiga_PCB_Workbench_v0.17.00.zip`, SHA-256 `163c6b28c70011360e7872e4fcc965cfd81df011c173e1749b5093605a75ca61`. Its CI run stopped at the A500 browser regression (#66, since fixed), so its other browser regressions did not run in CI.
- **v0.16.00** — "A500, CD32(s), a change of identity and lots of behind the scenes gubbins", published 2026-12-15, tag [v0.16.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.16.00) → `173cc72c7cc2e2fb7e82a7062678b234d66ee1f5`. Five boards. `Amiga_PCB_Workbench_v0.16.00.zip` is linked from the release notes rather than attached as a release asset; its SHA-256 is not recorded here.

The v0.18.00 tag identifies the latest release's application source snapshot. Later commits on `main` must not be assumed to match the v0.18.00 release ZIP.
