# Project status — Amiga PCB Workbench

This file is the single project-level source of truth for the current numbered application release and a concise high-level development status. Update it whenever a release is published or the project-level status changes. Other handover documents should link here rather than maintain competing release/version ledgers.

## Latest published numbered release

- **Version:** v0.17.02
- **Release title:** Planes, pins and plumbing
- **Published:** 2026-12-18
- **Tag:** [v0.17.02](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.02), verified to resolve to the application source commit below.
- **Application source commit:** `75f509b65080e368e9152b50e3135f79c8d08a90` (merge of PR #121).
- **Scope:** everything on `main` since v0.17.01, on the same six boards. The application changes are:
  - Plane nets: ground and power nets that the sources split, because their inner copper layers are missing, are selected whole. CD32 Rev 3 ([#56](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56), PR #92), CD32 Rev 4.1 ([#89](https://github.com/MrClump/Amiga-PCB-Workbench/issues/89), PR #94) and A1200 Rev 1D.1 VCC and +12V ([#81](https://github.com/MrClump/Amiga-PCB-Workbench/issues/81), PR #111).
  - A1200 Rev 1D.1: the `LINE1345` catch-all vias are no longer highlighted as one net ([#82](https://github.com/MrClump/Amiga-PCB-Workbench/issues/82), PR #108).
  - The pad tooltip shows the pin function, or a passive's value ([#59](https://github.com/MrClump/Amiga-PCB-Workbench/issues/59), PR #118).
  - The app version is shown beside the logo ([#116](https://github.com/MrClump/Amiga-PCB-Workbench/issues/116), PR #117); the release shows `v0.17.02`.
  - The A2000 is labelled Amiga 2000 Remake Rev 1.7 ([#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80), PR #96), and the A600 header label no longer shows an old app version ([#106](https://github.com/MrClump/Amiga-PCB-Workbench/issues/106), PR #115).
  - The release ZIP holds only the files the app needs, listed in `package-contents.txt` ([#48](https://github.com/MrClump/Amiga-PCB-Workbench/issues/48), PR #119).
- **Also in the release:** the Locator2 audit ([#99](https://github.com/MrClump/Amiga-PCB-Workbench/issues/99)), connectivity integrity checks ([#83](https://github.com/MrClump/Amiga-PCB-Workbench/issues/83)), CI and test-runner changes, and documentation. These don't change application behaviour.
- **Not in the release:** PR #120, the fix for [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71); the owner chose to release without it.
- **Release asset:** `Amiga_PCB_Workbench_v0.17.02.zip`, attached as a GitHub Release asset.
  - **SHA-256:** `d2e66dbe5c41bc7b94e30b3d1dc6feb5fabe31c00932642298ec7308f435d803`. It matches the local build, GitHub's recorded asset digest and the copy downloaded back from the published release.
  - **Size:** 11,610,806 bytes compressed, 61,148,138 bytes uncompressed; 59 files (69 ZIP entries including directory entries); `index.html` at the archive root.
  - **Build:** the first release built with `node scripts/build_release_zip.js --version=v0.17.02 --commit=<source commit>`, which runs `git -c core.autocrlf=false archive` on the files `package-contents.txt` selects at that commit. Every extracted file was byte-compared with the commit (0 mismatches).
  - **Contents:** `index.html`, `README.md`, `CHANGELOG.md`, the five data-quality pages, `assets/`, `css/`, `js/` and the six registered boards' `data/` folders. No `docs/`, `scripts/`, tests, build scripts, provenance archives or `package.json`.
- **Release notes:** GitHub-generated notes, then known issues, forthcoming boards (#28, #31, #27, #55) and download instructions.
- **Known issues:**
  - [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63): Amiga 2000 Remake Rev 1.7 bottom-side silkscreen-like artwork.
  - [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64): Amiga 2000 Remake Rev 1.7 uneven zoomed-out margin.
  - [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71): black areas on A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1. A fix is in review (PR #120).
  - [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73): wheel zoom, pinch and drag-pan drift when the view has blank margins.
  - [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70): slow ground and large-net selection.
  - [#122](https://github.com/MrClump/Amiga-PCB-Workbench/issues/122): the `README.md` and `CHANGELOG.md` in the ZIP link to images and documents the ZIP no longer contains. Found during release verification; listed in the release notes but not in the packaged `CHANGELOG.md`, which would have changed the source commit.

### v0.17.02 release verification

- **ZIP integrity:** `unzip -t` reported no errors; extraction into an empty directory succeeded.
- **Core suite on the source checkout at the release commit (no browser):** `node scripts/test.js --core-only` passed every check, including Python validation, connectivity integrity and documentation consistency. A first run failed documentation consistency only because the extracted copy had been placed inside the repository's ignored `.build/` folder, where the checker read its `README.md` and `CHANGELOG.md`; with the copy moved outside the repository the check passed.
- **Extracted-package checks (no browser):** with the extracted folder as the root argument, the app version, pad tooltip label, five board-package smoke tests, rendering regression (2,000 rounds, simulated DOM), A1200 large-net hover regression and registered-board SVG/data validation all passed. The package-contents, A1200 P1 geometry and documentation checks read files that are not in the ZIP, so they ran on the source checkout only.
- **Real-browser checks on the extracted copy, Chromium:** all nine browser regressions passed with the extracted folder as their root: A500 Rev 8A, storage, A1200 P1, A1200 `LINE1345`, A1200 plane nets, CD32 Rev 3, CD32 Rev 4.1, A2000 Remake Rev 1.7 and the mirrored bottom-side view on all boards.
- **Firefox:** not run locally; Playwright's Firefox was not installed on the release operator's machine for this release.
- **CI:** every check on PR #121, whose merge is the source commit, passed: the core suite, the A1200, CD32 Rev 3 and CD32 Rev 4.1 generated-package checks, and all browser regressions in both real Chromium and real Firefox.
- **Manual acceptance:** confirmed by the owner in the assistant chat on 2026-12-18 for v0.17.02 (commit `75f509b`). The owner stated no exceptions beyond the listed known issues.

## Previous releases

- **v0.17.01** — "Flipping marvellous", published 2026-12-16, tag [v0.17.01](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.01) → `3ff83adfd98655103d6102a317080776ed5e974c`. Fix release for the Bottom view (#44) and the saved board side (#66) on six boards. Asset `Amiga_PCB_Workbench_v0.17.01.zip`, SHA-256 `10357c9bff837ca7ee067157d304925ca818c43d2861a79fd3eb040b85067689`, 145 files (the full tracked tree). CI on its source commit passed every job in Chromium and Firefox; manual acceptance was confirmed by the owner in chat on 2026-12-16.
- **v0.17.00** — "A2000 Rev 6A - The first big boy!", published 2026-12-16, tag [v0.17.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.17.00) → `5e3dcfd06c0863bd24849eb529c41b985cdb2316`. Six boards, adding the Amiga 2000 Rev 6A. Asset `Amiga_PCB_Workbench_v0.17.00.zip`, SHA-256 `163c6b28c70011360e7872e4fcc965cfd81df011c173e1749b5093605a75ca61`. Its CI run stopped at the A500 browser regression (#66, since fixed), so its other browser regressions did not run in CI.
- **v0.16.00** — "A500, CD32(s), a change of identity and lots of behind the scenes gubbins", published 2026-12-15, tag [v0.16.00](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.16.00) → `173cc72c7cc2e2fb7e82a7062678b234d66ee1f5`. Five boards. `Amiga_PCB_Workbench_v0.16.00.zip` is linked from the release notes rather than attached as a release asset; its SHA-256 is not recorded here.

The v0.17.02 tag identifies the latest release's application source snapshot. Later commits on `main` must not be assumed to match the v0.17.02 release ZIP.

## Current development baseline

- **Repository:** [MrClump/Amiga-PCB-Workbench](https://github.com/MrClump/Amiga-PCB-Workbench) (public).
- **Development branch:** `main`; at the time of this close-out it matches the published v0.17.02 application apart from documentation.
- **Supported boards:** Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Remake Rev 1.7, CD32 Rev 3 and CD32 Rev 4.1. All six are in v0.17.00, v0.17.01 and v0.17.02; the A2000 was added in v0.17.00, where it was labelled Amiga 2000 Rev 6A. On `main` it is relabelled Amiga 2000 Remake Rev 1.7 ([#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80)); its internal ID stays `a2000-rev6a`. See `PROJECT_CONTEXT.md` for the authoritative technical board list and constraints.
- **Planned online and offline versions:** proposed in the [online and offline architecture specification](docs/architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md) and [implementation roadmap](docs/development/ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md); not implemented or authorised. GitHub Pages already publishes `main` as it is at `dev.amigapcbworkbench.app`; the specification requires it to be converted to publish the online build.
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
