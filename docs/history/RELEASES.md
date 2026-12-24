# Release records — Amiga PCB Workbench

Per-release detail: scope, release asset, verification and manual acceptance. The current release and known issues are in [`STATUS.md`](../../STATUS.md); the release pages on GitHub hold the published notes. Add each new release at the top, as set out in [`RELEASE_PROCESS.md`](../development/RELEASE_PROCESS.md). For releases before v0.16.00 see [VERSION_HISTORY.md](VERSION_HISTORY.md).

## v0.19.00 — Insert Disk 2 (or just visit the website)

Published 2026-12-22, tag [v0.19.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.19.00) → `ec7b63232565c8b8f74946eed5f0488c82f99beb` (merge of PR #176).

- **Scope:** everything on `main` since v0.18.00, on the same six boards. The application changes are:
  - The app detects whether it is online or offline ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148), PR #167). Opened from disk it is offline and behaves as before.
  - The offline ZIP and the website are built from the same source, and every page has a content security policy ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149), PR #171).
  - The development site is built from `main` as the website version ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150), PR #172).
  - Each official release is published to the public website ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151), PRs #173 and #174).
  - The app shows `v0.19.00` in the Settings menu.
- **Also in the release:** retaken README screenshots ([#162](https://github.com/MrClump/Amiga-PCB-Workbench/issues/162), PR #163), a steadier Firefox wheel-zoom test ([#157](https://github.com/MrClump/Amiga-PCB-Workbench/issues/157), PR #165), faster CI with time limits (PRs #169 and #170), a Wrangler update (PR #175) and documentation. These don't change application behaviour.
- **Not in the release:** PR #120, the fix for [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71); it conflicts with `main`.
- **Release asset:** `Amiga_PCB_Workbench_v0.19.00.zip`, attached as a GitHub Release asset.
  - **SHA-256:** `08befb45813712a6900d8843c54610c89acf95a8764a74c072f7e9ca933a87b6`. It matches the local build and the copy downloaded back from the release.
  - **Size:** 14,292,814 bytes compressed, 64,030,110 bytes uncompressed; 72 files (83 ZIP entries including directory entries); `index.html` at the archive root.
  - **Build:** `node scripts/build_release_zip.js --version=v0.19.00 --commit=ec7b63232565c8b8f74946eed5f0488c82f99beb`. Every extracted file was byte-compared with the commit (0 mismatches).
  - **Contents:** `index.html`, `README.md`, `CHANGELOG.md`, the five data-quality pages, `assets/`, `css/`, `js/` and the six registered boards' `data/` folders. No `online-only/`, `docs/`, `scripts/`, `.github/`, tests, build scripts or provenance archives.
- **Release notes:** GitHub-generated notes grouped by section, then known issues, forthcoming boards (#28, #31, #27) and download instructions.

### Verification

- **ZIP integrity:** Python's `zipfile.testzip()` reported no errors; extraction into an empty directory succeeded.
- **Core suite on the source checkout:** all 96 checks passed at the release commit, run four at a time.
- **Extracted-package checks (no browser):** the app version, pad tooltip label, keyboard rules, favicon, fit-view margin, source-text escaping, corrupt stored records, five board-package smoke tests, rendering regression (2,000 rounds, simulated DOM), A1200 large-net hover regression and registered-board SVG/data validation all passed. Checks that read files outside the ZIP ran on the source checkout only.
- **Real-browser checks on the extracted copy, Chromium:** `a500`, `storage`, `a1200-p1`, `a1200-line1345`, `a1200-planes`, `cd32-rev3`, `cd32-rev4-1`, `a2000`, `mirror`, `ui` and `keyboard` all passed. `environment` and `distributions` need the source, so they ran, and passed, on the checkout. A separate check opened the extracted `index.html` from disk with the browser offline: all six boards drew and the label read `v0.19.00`, with no network requests and no console errors.
- **Firefox:** not run locally.
- **CI:** all 11 checks on PR #176 passed, in real Chromium and real Firefox. The merge commit has the same files as the commit tested.
- **Manual acceptance:** confirmed by the owner in the assistant chat on 2026-12-22 for v0.19.00 (commit `ec7b632`). The owner stated no exceptions.
- **Public website:** publishing the release started [run 51156546021](https://github.com/MrClump/Amiga-PCB-Workbench/actions/runs/51156546021), which succeeded. All 76 files at `amiga-pcb-workbench.pages.dev` match a build from the tag, apart from the analytics script that Cloudflare adds to the 7 HTML pages; missing addresses give 404. Straight after the deployment `CHANGELOG.md` was still the previous version for a short time, as seen in the rehearsal. The owner then connected `amigapcbworkbench.app`. On 2026-12-22 all 76 files there matched in the same way, and `docs/testing/issue_151_manual_sheet_walk.js` passed on the live site in headless Chromium: the version, links and notice in Settings, the ZIP download, all six boards, the not-found page and the redirect to https. The owner then passed all four manual checks of the site, including that a visit is counted ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)).

## Earlier releases

- **v0.18.00** — "Keys, polish and padlocks", published 2026-12-21, tag [v0.18.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.18.00) → `5b75d98bd19825194c0b62f9cef2039e8bb325e6`. Refreshed interface with a Settings menu, keyboard shortcuts, favicon, A2000 Remake display fixes and security hardening. Asset `Amiga_PCB_Workbench_v0.18.00.zip`, SHA-256 `5bda71fe05b9024766ae434fca1ec8a4c5aaebdf82f2381fb617375d34f5f1a8`, 70 files. CI on PR #159, whose merge is its source commit, passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-21.
- **v0.17.02** — "Planes, pins and plumbing", published 2026-12-18, tag [v0.17.02](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.02) → `75f509b65080e368e9152b50e3135f79c8d08a90`. Plane nets on the A1200 and CD32 boards, pad tooltip function or value, app version beside the logo, and the first ZIP built from `package-contents.txt`. Asset `Amiga_PCB_Workbench_v0.17.02.zip`, SHA-256 `d2e66dbe5c41bc7b94e30b3d1dc6feb5fabe31c00932642298ec7308f435d803`, 59 files. CI on its source commit passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-18.
- **v0.17.01** — "Flipping marvellous", published 2026-12-16, tag [v0.17.01](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.01) → `3ff83adfd98655103d6102a317080776ed5e974c`. Fix release for the Bottom view (#44) and the saved board side (#66) on six boards. Asset `Amiga_PCB_Workbench_v0.17.01.zip`, SHA-256 `10357c9bff837ca7ee067157d304925ca818c43d2861a79fd3eb040b85067689`, 145 files (the full tracked tree). CI on its source commit passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-16.
- **v0.17.00** — "A2000 Rev 6A - The first big boy!", published 2026-12-16, tag [v0.17.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.00) → `5e3dcfd06c0863bd24849eb529c41b985cdb2316`. Six boards, adding the Amiga 2000 Rev 6A. Asset `Amiga_PCB_Workbench_v0.17.00.zip`, SHA-256 `163c6b28c70011360e7872e4fcc965cfd81df011c173e1749b5093605a75ca61`. Its CI run stopped at the A500 browser regression (#66, since fixed), so its other browser regressions did not run in CI.
- **v0.16.00** — "A500, CD32(s), a change of identity and lots of behind the scenes gubbins", published 2026-12-15, tag [v0.16.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.16.00) → `173cc72c7cc2e2fb7e82a7062678b234d66ee1f5`. Five boards. `Amiga_PCB_Workbench_v0.16.00.zip` is linked from the release notes rather than attached as a release asset; its SHA-256 is not recorded here.

The v0.19.00 tag identifies the latest release's application source snapshot. Later commits on `main` must not be assumed to match the v0.19.00 release ZIP.
