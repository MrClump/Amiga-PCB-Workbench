# Release records — Amiga PCB Workbench

Per-release detail: scope, release asset, verification and manual acceptance. The current release and known issues are in [`STATUS.md`](../../STATUS.md); the release pages on GitHub hold the published notes. Add each new release at the top, as set out in [`RELEASE_PROCESS.md`](../development/RELEASE_PROCESS.md). For releases before v0.16.00 see [VERSION_HISTORY.md](VERSION_HISTORY.md).

## v0.90.00 — Probably the capacitors

Published 2026-12-31, tag [v0.90.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.90.00) → `0b72e8fbc5d1e9df8132bfbff5d76e12c55a186a` (merge of PR #378).

- **Scope:** everything on `main` since v0.30.00, on eleven boards. The main changes are:
  - In both versions: repair projects with continuity tests, IC pin tests, repair records and a report (#282, #283, #284); built-in and saved circuits (#278, #371, #373); export, import and deletion of saved data (#280); the ReAmiga 4000CR (#287); port pin names (#299, #300); a board menu of pictures (#293); grouped search results (#302); a choice of background colour (#329).
  - The walkthrough, on the website and in the second ZIP (#335, #353). A feedback form and privacy statement, on the website only (#323).
  - `CHANGELOG.md` has the full list.
- **Release assets:** built with `node scripts/build_release_zip.js --version=v0.90.00 --commit=0b72e8fbc5d1e9df8132bfbff5d76e12c55a186a`.
  - `Amiga_PCB_Workbench_v0.90.00.zip`: 34,712,459 bytes compressed, 144,328,147 uncompressed, 213 files. SHA-256 `a1945e0b7d7d1346a51f276735fb20891420df4754e9dae8c096cadf5b3fdf46`.
  - `Amiga_PCB_Workbench_v0.90.00_with_walkthrough.zip`: 72,399,624 bytes compressed, 182,494,313 uncompressed, 474 files. SHA-256 `99bfc689ecd170957585c6f9a1fc7bc70e7ff3ad3fc627459960ab1236d0740b`.
  - Both digests on the release match the local builds.
- **Release notes:** GitHub-generated notes grouped by section, then the known issue and download instructions. The line for PR #328 was left out, as told to the owner before the go-ahead.

### Verification

- **Full run on the release commit:** [run 53023983838](https://github.com/MrClump/Amiga-PCB-Workbench/actions/runs/53023983838). Every job passed, in Chromium and Firefox, with **Accelerated rendering** on and off. Two were skipped, as they always are in a full run. No flaky test was reported.
- **CI on PR #378:** every job passed; the small set with **Accelerated rendering** off was skipped by design.
- **ZIP checks** (`check_release_zip.js`: contents byte for byte, package tests, and every board drawn from disk in Chromium with the network off): both passed. The first run for the standard ZIP failed, with `cd32-rev3` not drawn within 90 seconds, and the release stopped ([#377](https://github.com/MrClump/Amiga-PCB-Workbench/issues/377)). The other ZIP passed the same check minutes later, and the laptop was short of memory, so load is the likely cause; it was not proven. With the owner's approval the check was run once more, and passed.
- **Firefox:** not run locally.
- **Manual acceptance:** confirmed by the owner in the assistant chat on 2026-12-31, with no exceptions, for commit `96ed481`, including that the deployed feedback Worker matches it. The question named v0.40.00, the suggested number; the owner chose v0.90.00 in the same answer. The release commit differs from `96ed481` only in the files `check_release_commit.js` allows.
- **Public website:** [run 53027722768](https://github.com/MrClump/Amiga-PCB-Workbench/actions/runs/53027722768) succeeded, and `check_public_site.js` passed: 507 files checked, and the browser checks.
- **Release report:** [#379](https://github.com/MrClump/Amiga-PCB-Workbench/issues/379).

### Test speed and reliability

| | v0.30.00 | v0.90.00 |
|---|---|---|
| Median wait for a pull request's browser tests | 12 minutes (31 runs) | 13 minutes (97 runs) |
| Flaky tests reported on `main` and in nightly runs | 0 | 3 (102 runs) |

The three flaky results were two from **Selecting several traces** (#236) and one from the repair records test (#284). All ran before [PR #349](https://github.com/MrClump/Amiga-PCB-Workbench/pull/349) (2026-12-30), which made those two tests wait properly; none has been reported since.

## v0.30.00 — Twelve traces and a front door

Published 2026-12-26, tag [v0.30.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.30.00) → `c19a8260c838a4f94197e24f64bf365ed63e2d19` (merge of PR #273).

- **Scope:** everything on `main` since v0.20.00, on the same ten boards. v0.21.00 was prepared (PR #247) and withdrawn (PR #252) before publication, so its changes are here. The main changes are:
  - In both versions: up to twelve traces selected at once ([#236](https://github.com/MrClump/Amiga-PCB-Workbench/issues/236), [#250](https://github.com/MrClump/Amiga-PCB-Workbench/issues/250)), remembered for each board ([#254](https://github.com/MrClump/Amiga-PCB-Workbench/issues/254)); **Connection details** can be undocked ([#251](https://github.com/MrClump/Amiga-PCB-Workbench/issues/251)); **Clear selection** stays in view ([#234](https://github.com/MrClump/Amiga-PCB-Workbench/issues/234)); the toolbar on one row on a phone held upright ([#231](https://github.com/MrClump/Amiga-PCB-Workbench/issues/231)); **Touch controls** in Settings ([#230](https://github.com/MrClump/Amiga-PCB-Workbench/issues/230)).
  - On the website only: a landing page, and an address for each board ([#268](https://github.com/MrClump/Amiga-PCB-Workbench/issues/268)).
  - `CHANGELOG.md` has the full list.
- **Release asset:** `Amiga_PCB_Workbench_v0.30.00.zip`, attached as a GitHub Release asset.
  - **SHA-256:** `ec32084380ecd02a6f2efe4903ed9a7a87dc41d28ce391bd3b31878e1e9e0076`. It matches the local build and the copy downloaded back from the release.
  - **Size:** 24,101,941 bytes compressed, 122,268,242 bytes uncompressed; 106 files; `index.html` at the archive root.
  - **Build:** `node scripts/build_release_zip.js --version=v0.30.00 --commit=c19a8260c838a4f94197e24f64bf365ed63e2d19`. Every extracted file was byte-compared with the commit (0 mismatches).
- **Release notes:** GitHub-generated notes grouped by section, then the known issue and download instructions. The nine app and website changes are under **Features** although their titles have no `feat:` prefix; the owner approved the notes before publication.

### Verification

- **Full run on the release commit:** [run 52012929812](https://github.com/MrClump/Amiga-PCB-Workbench/actions/runs/52012929812). All 33 jobs passed, in Chromium and Firefox, with **Accelerated rendering** on and off. Two were skipped, as they always are in a full run. No flaky test was reported.
- **CI on PR #273:** all 23 checks that ran passed; two were skipped by design.
- **Extracted-package checks (no browser):** ZIP integrity, the app version, pad labels, keyboard rules, README and changelog, favicon, fit-view margin, source-text escaping, corrupt stored records, five board-package smoke tests, rendering regression (2,000 rounds, simulated DOM), A1200 large-net hover and SVG/data validation all passed. The package tests of the A1200 Rev 2B, A2000 EATX, A4000D and A4000T, the licence test and the A1200 P1 geometry test read files outside the ZIP, so they ran, and passed, on the source checkout.
- **Real-browser checks on the extracted copy, Chromium:** `a500`, `storage`, `a1200-rev2b`, `a4000d`, `a4000t`, `a2000-eatx`, `a2000`, `cd32-rev3`, `cd32-rev4-1`, `multi-select`, `undock` and `reading` all passed. A separate check opened the extracted `index.html` from disk with the browser offline: all ten boards drew and the label read `v0.30.00`, with no network requests and no console errors.
- **Firefox:** not run locally.
- **Manual acceptance:** confirmed by the owner in the assistant chat on 2026-12-26 for v0.30.00 (commit `c19a826`). The owner stated no exceptions.
- **Public website:** publishing the release started [run 52015123217](https://github.com/MrClump/Amiga-PCB-Workbench/actions/runs/52015123217), which succeeded. On `amigapcbworkbench.app`, 105 of the ZIP's 106 files matched byte for byte; `index.html` differs by design and was not compared. In headless Chromium the landing page listed ten boards, and each board's own address opened that board at v0.30.00 with **Download offline version** and **Release notes** links for this release, with no page errors. The new version message ([#191](https://github.com/MrClump/Amiga-PCB-Workbench/issues/191)) appeared once in a browser whose stored version was set to v0.20.00, and not on a first visit. `amiga-pcb-workbench.pages.dev` is marked `noindex` and the public site is not ([#182](https://github.com/MrClump/Amiga-PCB-Workbench/issues/182)).

### Test speed and reliability

| | v0.20.00 | v0.30.00 |
|---|---|---|
| Median wait for a pull request's browser tests | 10 minutes (40 runs) | 12 minutes (31 runs) |
| Flaky tests reported on `main` and in nightly runs | Not recorded then | 0 |

Flaky tests have been reported only since PR #260, part of the way through this release. Before that, two runs on `main` failed (`958c577` and `36db985`); PRs #246 and #249 changed the tests concerned.

## Earlier releases

- **v0.20.00** — "Ten boards and a LOAD more", published 2026-12-24, tag [v0.20.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.20.00) → `71e7651940c1b942ff7f58fa919aea6ab79b8923`. Four new boards, making ten, and Canvas drawing by default. Asset `Amiga_PCB_Workbench_v0.20.00.zip`, SHA-256 `189ba440cb8772e5989800f06b01ec862078ae5f80388e99be1fd1b31e2b5dd2`, 105 files. On PR #233, whose merge is its source commit, 29 of 31 CI checks passed; the two `svg-zoom` jobs did not, because of a fault in the tests ([#227](https://github.com/MrClump/Amiga-PCB-Workbench/issues/227), since fixed), and the owner chose to release without them. Manual acceptance was confirmed by the owner in chat on 2026-12-24.
- **v0.19.00** — "Insert Disk 2 (or just visit the website)", published 2026-12-22, tag [v0.19.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.19.00) → `ec7b63232565c8b8f74946eed5f0488c82f99beb`. The first release with a website version, on the same six boards. Asset `Amiga_PCB_Workbench_v0.19.00.zip`, SHA-256 `08befb45813712a6900d8843c54610c89acf95a8764a74c072f7e9ca933a87b6`, 72 files. CI on PR #176, whose merge is its source commit, passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-22.
- **v0.18.00** — "Keys, polish and padlocks", published 2026-12-21, tag [v0.18.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.18.00) → `5b75d98bd19825194c0b62f9cef2039e8bb325e6`. Refreshed interface with a Settings menu, keyboard shortcuts, favicon, A2000 Remake display fixes and security hardening. Asset `Amiga_PCB_Workbench_v0.18.00.zip`, SHA-256 `5bda71fe05b9024766ae434fca1ec8a4c5aaebdf82f2381fb617375d34f5f1a8`, 70 files. CI on PR #159, whose merge is its source commit, passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-21.
- **v0.17.02** — "Planes, pins and plumbing", published 2026-12-18, tag [v0.17.02](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.02) → `75f509b65080e368e9152b50e3135f79c8d08a90`. Plane nets on the A1200 and CD32 boards, pad tooltip function or value, app version beside the logo, and the first ZIP built from `package-contents.txt`. Asset `Amiga_PCB_Workbench_v0.17.02.zip`, SHA-256 `d2e66dbe5c41bc7b94e30b3d1dc6feb5fabe31c00932642298ec7308f435d803`, 59 files. CI on its source commit passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-18.
- **v0.17.01** — "Flipping marvellous", published 2026-12-16, tag [v0.17.01](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.01) → `3ff83adfd98655103d6102a317080776ed5e974c`. Fix release for the Bottom view (#44) and the saved board side (#66) on six boards. Asset `Amiga_PCB_Workbench_v0.17.01.zip`, SHA-256 `10357c9bff837ca7ee067157d304925ca818c43d2861a79fd3eb040b85067689`, 145 files (the full tracked tree). CI on its source commit passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-16.
- **v0.17.00** — "A2000 Rev 6A - The first big boy!", published 2026-12-16, tag [v0.17.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.00) → `5e3dcfd06c0863bd24849eb529c41b985cdb2316`. Six boards, adding the Amiga 2000 Rev 6A. Asset `Amiga_PCB_Workbench_v0.17.00.zip`, SHA-256 `163c6b28c70011360e7872e4fcc965cfd81df011c173e1749b5093605a75ca61`. Its CI run stopped at the A500 browser regression (#66, since fixed), so its other browser regressions did not run in CI.
- **v0.16.00** — "A500, CD32(s), a change of identity and lots of behind the scenes gubbins", published 2026-12-15, tag [v0.16.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.16.00) → `173cc72c7cc2e2fb7e82a7062678b234d66ee1f5`. Five boards. `Amiga_PCB_Workbench_v0.16.00.zip` is linked from the release notes rather than attached as a release asset; its SHA-256 is not recorded here.

The v0.30.00 tag identifies the latest release's application source snapshot. Later commits on `main` must not be assumed to match the v0.30.00 release ZIP.
