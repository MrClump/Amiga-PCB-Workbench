# Amiga PCB Workbench — Release procedure

This is the agreed release procedure. The **application ZIP** is a separately built deliverable, not GitHub's automatically generated `Source code (zip)` archive.

The owner can run it all with `/release` in Claude Code ([the release skill](../../.claude/skills/release/SKILL.md), [#317](https://github.com/MrClump/Amiga-PCB-Workbench/issues/317)). The assistant asks for the version, the name, manual acceptance and one go-ahead at the start, then works without the owner and emails a report. That go-ahead covers, for that release only, publication and the merge of its preparation and close-out pull requests. It does not cover a rollback or anything that stops the release. This document is the procedure; the skill says how to run it that way.

## Roles and responsibilities

### User — release owner
- Decide the release version and scope.
- Confirm the intended changes are ready for release.
- Complete and approve required manual acceptance checks on target browsers/devices.
- Give the explicit go-ahead to publish.
- Perform GitHub actions that require account permissions unavailable to the assistant.

### Assistant — release operator
- Inspect live `main`, open PRs/issues and CI status before packaging.
- Confirm the approved scope is merged into `main`; never merge a PR or change application behaviour without explicit approval.
- Build the application ZIP from the exact approved `main` commit.
- Run and record release checks, verify the extracted package and calculate its SHA-256 checksum.
- Prepare the release asset and verify the published GitHub Release where permissions allow.
- Do not write custom release notes by default; use GitHub's automatically generated release notes.
- **At every release, update `STATUS.md` (current release and known issues only), add the release's scope, asset and verification record at the top of [`docs/history/RELEASES.md`](../history/RELEASES.md), and refresh and verify `AI_CONTEXT.md`, `PROJECT_CONTEXT.md` and `WORKING_BASELINE.md` against the newly published release and current `main`.** Treat this as a required release close-out task, not an optional documentation tidy-up.

## Release sequence

### 1. Confirm the release candidate
1. Read the current project context and release workflow documentation.
2. Inspect the current `main` commit, open PRs/issues and relevant GitHub Actions runs. Look for an open issue with the label `nightly-failure` (`gh issue list --label nightly-failure`). It blocks the release until it is fixed or the user accepts it as a known issue.
3. Confirm all changes intended for the release are merged into `main`; check that no unrelated or unfinished work is included.
4. Agree the version number and release scope with the user.
5. Obtain the user's explicit release approval. A request to prepare a build is not, by itself, approval to publish. The go-ahead given at the start of `/release` is that approval.

**Owner:** Assistant prepares the candidate; user confirms scope and approves publication.

### 2. Complete acceptance checks
1. Confirm relevant automated GitHub Actions checks have passed for the release candidate.
2. Run applicable local regression checks against the candidate where the environment permits: JavaScript syntax, board-loader and board-package smoke tests, rendering regression, board-specific hover tests, and SVG/data ID integrity.
3. Start a full run by hand on the exact release commit, and read the result of every job. The previous night's run, a push's run or a pull request's run is not enough ([#248](https://github.com/MrClump/Amiga-PCB-Workbench/issues/248)).
   - Do this after every change for the release is merged, including the version and changelog in step 5. If the release commit changes, start a new run.
   - If the release commit is the latest on `main`, run `gh workflow run nightly.yml --ref main`. This runs the browser tests and the core suite in full, in about 14 minutes.
   - GitHub starts a run on a branch or tag, not on a commit. If `main` has moved on, push a temporary branch, `diag/release-vX.Y.Z`, at the release commit, start the run there, and delete the branch afterwards.
   - Check that the run used the release commit: `gh run view <run id> --json headSha,jobs`.
   - Every job must have passed, including the `svg-*` jobs, which test with **Accelerated rendering** off. Only **Choose what to run** and the **small set** job are skipped in a full run. A cancelled or missing job is not a pass.
   - Do not publish until every job has passed, or the user has accepted a failure as a known issue. A failed run on `main` also opens a `nightly-failure` issue.
   - A job also passes when a test failed and then passed on its second try. Look for **Flaky browser test** warnings on the run's page, and tell the user about each one ([flaky tests](../testing/TESTING_GUIDE.md#flaky-tests)).
4. Obtain the user's confirmation that required manual desktop/tablet acceptance checks are complete. For a release, the user's explicit confirmation in the assistant chat session is an accepted proxy for a separately written manual acceptance record (see *Manual acceptance confirmed in chat* below).
5. Record tests that could not be run. Distinguish automated, browser-workflow and manual results; never describe simulated-DOM tests as real-browser tests.

**Owner:** Assistant runs and records automated checks; user performs and confirms manual acceptance.

#### Manual acceptance confirmed in chat
- The user may confirm release manual acceptance directly in the assistant chat session. That confirmation stands in for a separate manual acceptance record for the release.
- The assistant must ask for it explicitly, naming the release version and source commit. It must not infer acceptance from a request to build, a go-ahead to publish, silence or automated test results.
- The confirmation applies only to the release and commit named when it was given, and only to what the user says they checked. The one exception is a release commit made after it, which keeps the confirmation if `node scripts/check_release_commit.js --tested=<named commit> --commit=<release commit>` passes: the two then differ only in Markdown, the generated README and changelog scripts, README pictures, the version number and the re-captured chapter 6 of the walkthrough. If it fails, ask again. If the user reports exceptions or failed checks, record them as known issues.
- Record it in [`docs/history/RELEASES.md`](../history/RELEASES.md) under the release's verification as "Manual acceptance: confirmed by the owner in the assistant chat on YYYY-MM-DD", followed by any scope or exceptions the user stated.
- This applies to release acceptance only. Board-issue manual acceptance tables (see `ADDING_A_BOARD.md`) are still completed by the person who performed the test.

### 3. Build the application ZIP
1. Select the exact approved `main` commit and record its full SHA.
2. Start from a clean checkout or source snapshot of that commit. Do not build from a PR branch ZIP, stale local copy or previous release archive.
3. Build the ZIP from the package-contents list with `node scripts/build_release_zip.js --version=vX.Y.Z --commit=<full SHA> --out=<empty folder>`.
   - The ZIP holds only the files listed in [`package-contents.txt`](../../package-contents.txt), the list of files the app requires ([#48](https://github.com/MrClump/Amiga-PCB-Workbench/issues/48)). Everything else, including `docs/`, `scripts/`, `.github/`, the handover documents, provenance archives and Locator2 snapshots, is left out without being listed.
   - The script reads the list and the files from the commit, not the working tree, and runs `git -c core.autocrlf=false archive`, so the ZIP holds the committed bytes on every platform. It prints the file count, uncompressed and compressed sizes and SHA-256 for the release record.
   - `npm run test:core` already checks that the list covers every file the app loads or links (`docs/testing/package_contents_test.js`). Change the list in an ordinary pull request, never while building a release.
   - The script stops with an error if a website-only file would be packaged or the online-only slot in `index.html` is not empty. It writes the ZIP under a temporary `.partial-` name, compares every file in it with the commit, and only then gives it the release name, so a failed build leaves no ZIP with that name ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)).
   - `README.md` and `CHANGELOG.md` are in the ZIP and must be fully usable offline. Their pictures are in `assets/readme/`, which is packaged, never on the web. Only developer documents, which a user of the app does not need, stay outside the ZIP; link to those by absolute GitHub URL (`https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/<path>`, or `.../tree/main/<path>` for a folder). The same check fails on a relative link to a file the ZIP leaves out and on an image from the web ([#122](https://github.com/MrClump/Amiga-PCB-Workbench/issues/122)).
4. Preserve the application directory structure so `index.html` is at the package root. The script builds two archives from the same commit ([#353](https://github.com/MrClump/Amiga-PCB-Workbench/issues/353)): `Amiga_PCB_Workbench_vX.Y.Z.zip`, without the walkthrough, and `Amiga_PCB_Workbench_vX.Y.Z_with_walkthrough.zip`, with it. Steps 3 to 6 apply to both.
5. Byte-compare the extracted files with the commit.
6. Do not substitute GitHub's automatically generated source archive for the application ZIP.

**Owner:** Assistant.

### 4. Verify the ZIP
1. Test the archive for integrity errors and extract it into a new, empty directory.
2. Run relevant smoke and regression tests against the extracted copy, not only the source folder. The tests are not in the ZIP, so run them from the source checkout and give the extracted folder as the root argument, for example `node docs/testing/a500_rev8a_package_smoke_test.js <extracted folder>`. Checks that read build scripts or provenance files, such as the A1200 P1 geometry regression, which reads `scripts/build_a1200_rev1d1.py`, test the source, not the package: run them against the checkout only. To run the browser regressions in both browsers locally, pass `--browsers=chromium,firefox` (for example `node scripts/test.js --browser-only --browsers=chromium,firefox`); the runner's default is Chromium only.
3. Confirm `index.html`, CSS, JavaScript, assets, released board packages and their data-quality reports are present.
   - Confirm every released board's source is credited in the README's PCB source data attribution line, that every board and source has a row in [the licence table](../provenance/LICENCES.md) that is still right, and that `licenses/` is in the ZIP with the notices for the application and every released board ([#60](https://github.com/MrClump/Amiga-PCB-Workbench/issues/60)). `node docs/testing/licences_test.js` checks that they are there, not that they are right.
   - Confirm every released board appears in the README overview diagram, `assets/readme/how-it-fits-together.svg`.
4. Confirm the ZIP holds exactly the files `package-contents.txt` selects at that commit (the script's file count), and that no temporary or unreleased board-source archive, test, build script or provenance file is bundled.
5. Confirm local launch/offline behaviour to the extent supported by the available environment; record any real-browser checks that still require the user's environment.
6. Calculate SHA-256, file count and compressed size, and record them in `docs/history/RELEASES.md`, not in `STATUS.md`.

**Owner:** Assistant; user may independently test the delivered ZIP.

### 5. Prepare version and handover documentation
1. Update `CHANGELOG.md` with the changes included in the release.
   - The app shows the README and changelog from generated scripts. After the last change to either file, run `node scripts/build_documents.js` and commit the result; `npm run test:core` fails if they are out of date ([#164](https://github.com/MrClump/Amiga-PCB-Workbench/issues/164)).
   - After setting the version, capture and voice chapter 6 of the walkthrough again, because its pictures show the version: `node scripts/capture-tour.js 6`, then `scripts/narrate-tour.py` with the Python that has Kokoro (see [the release skill](../../.claude/skills/release/SKILL.md)). `check_release_commit.js` allows these files to change after manual acceptance.
   - Set the app version in `js/version.js` to the release, with `development: false`, in the same change that moves the Unreleased entries under the release heading. The app then shows `vX.Y.Z` beside the logo. `npm run test:core` fails if the version and the changelog disagree.
   - After the release, the first change that adds an Unreleased entry also sets `development: true`, so builds of `main` show `vX.Y.Z+dev`. The same test enforces it.
2. Update release/version references in `README.md` and version-history documentation as appropriate.
3. Consider whether `README.md` should describe significant new features in the release. Where a feature is visual, consider adding or updating a screenshot in `assets/readme/`, placed beside the feature it shows. If the interface has changed, retake the existing screenshots with `node scripts/capture_readme_screenshots.js` and check each one by eye.
4. **Refresh all three handover documents on every release:** `AI_CONTEXT.md`, `PROJECT_CONTEXT.md` and `WORKING_BASELINE.md`. Verify the latest numbered release and publication date, release tag/source commit, current `main` head and any difference between the released application snapshot and later unreleased changes. Recheck supported boards, implemented behaviour, architecture, test commands and relevant constraints against the actual repository; do not merely change the version string.
5. Record the source commit SHA, application ZIP filename, SHA-256, package size/file count and test results in the appropriate release records. Include the link to the full run from step 2 and any flaky tests it reported.
   - Record two figures beside the previous release's, to show whether the tests are getting slower or less reliable ([#248](https://github.com/MrClump/Amiga-PCB-Workbench/issues/248)). If the wait is about half as long again, or flaky tests are clearly more common, tell the user which job or test causes it and suggest a fix. This does not block the release.
   - **The wait for a pull request's browser tests**, as the median since the last release: `gh run list --workflow=browser-tests.yml --event=pull_request --status=success --created=">=YYYY-MM-DD" --limit 500 --json createdAt,updatedAt -q '[.[]|(.updatedAt|fromdate)-(.createdAt|fromdate)]|sort|"\(length) runs, median \(.[length/2|floor]/60|round) minutes"'`. It was about 12 minutes on 2026-12-26.
   - **The number of flaky tests** in the runs on `main` and the nightly runs since the last release: `gh run view <run id>` lists each one as "failed, then passed on the second try".
6. Do not mark a release as published in project documentation until the GitHub Release exists and its asset is verified.
   - The one exception: the change that prepares the release may already give the publication date in `CHANGELOG.md`, `README.md` (the **Latest published release** line) and `docs/history/VERSION_HISTORY.md`, so that the ZIP holds them and the close-out changes only Markdown outside the ZIP. Use the UTC date. If publication does not happen that day, or is abandoned, correct them before going any further.

**Owner:** Assistant prepares and checks documentation; user confirms the release scope.

### 6. Create the tag and GitHub Release
1. The version tag belongs on the exact source commit used to build the application ZIP, which must also be the commit that the full run in step 2 tested. Do not move or delete an existing tag. Check again for an open `nightly-failure` issue before publishing.
2. Create the GitHub Release as a draft that targets that commit. Publishing the draft creates the tag, so a release that stops before then leaves no tag behind.
3. **Use GitHub's “Generate release notes” feature. This is the standard release-notes method for this project.** It automatically cross-links merged pull requests and associated issues, preserving traceability of the work included in the release.
4. Group the generated entries under a heading per section, in this order: **Features**, **Fixes**, **Docs**, **Security**, then **Everything else**. Entries of any other type (for example `ci:`, `test:`, `data:` or entries with no type prefix) go under **Everything else**, unless the owner agrees that a change the user can see belongs under **Features** or **Fixes**. Keep every generated entry, with its pull request link and author, and leave out empty sections. The **Full Changelog** link, known issues and forthcoming boards follow the sections unchanged.
5. Apart from that grouping, do not replace the generated notes with a manually compiled change list by default. Review the generated notes for obvious omissions or incorrect entries; if they are materially wrong, investigate the PR/issue metadata or ask the user before making a manual correction.
6. Attach both separately built application archives as release assets.
7. Publish only after the user has explicitly approved publication. Attach the ZIP first: publishing the release also publishes it to the public site (step 7), which needs the ZIP.
8. If connected GitHub permissions do not allow tag/release creation or binary upload, provide the user with the exact tag target, verified ZIP and required GitHub steps. Do not claim those actions have been completed.

**Owner:** Assistant when permissions allow; otherwise user performs the restricted GitHub action.

### 7. Check the public site
Publishing an official release starts the **Publish public site** workflow, which builds the online version from the release's tag and publishes it at `https://amigapcbworkbench.app` ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)). How it works and its one-time setup are in [online/offline configuration](ONLINE_OFFLINE_CONFIGURATION.md#publishing-the-public-site). Until that setup is done, the run fails and nothing is published.

1. Check that the run for the release's tag succeeded. If it failed, the previous release is still on the site: read the run, fix the cause, then publish the same tag by hand as described under *Rolling back the public site*.
2. Open the site. **Settings** must show the new version, and **Download offline version**, **Download with walkthrough** and **Release notes** must open this release's ZIPs and page. **Take the tour** must open the walkthrough.
3. In a browser that last used the previous release, the message about the new version must appear once ([#191](https://github.com/MrClump/Amiga-PCB-Workbench/issues/191)).
4. Do not mark the site as updated until all are confirmed.

**Owner:** Assistant verifies; user performs any step in Cloudflare.

### 8. Verify publication and close out
1. Re-open the GitHub Release and verify its tag, title, automatically generated notes and attached application ZIP.
2. Verify the tag resolves to the exact source commit used for the ZIP.
3. Confirm the asset filename, size and checksum where download access permits.
4. Confirm the GitHub-generated source archive is not being mistaken for the application ZIP.
5. Commit any required release-procedure updates through the normal branch/PR process after publication.
6. Verify that the three handover documents were refreshed in the release close-out change and accurately describe the published release and current `main` state.
7. Update the project baseline so the latest numbered release and current `main` status are accurate.

**Owner:** Assistant verifies and prepares documentation; user approves any PR merge.

## Rolling back the public site

A rollback publishes an earlier release's tag again. It needs the user's explicit approval. It does not change `main`, the development site, any tag or any GitHub Release.

1. On GitHub, open **Actions → Publish public site → Run workflow**.
2. Leave the branch as `main`, enter the release's tag (for example `v0.19.00`), leave **Allow a pre-release** unticked, and run it.
3. When it succeeds, open the site and check the version in **Settings**, as in step 7 above.

- Releases up to and including v0.18.00 were made before the website build existed and cannot be published or rolled back to. The workflow refuses them.
- The next official release replaces the rolled-back version automatically. To go forward again sooner, run the workflow with the newer tag.
- Do not rerun an old workflow run to roll back; start a new one, so that it uses the current workflow.
- Cloudflare's own **Rollback to this deployment** is quicker in an emergency, but it keeps only recent deployments. Do not rely on it.

## Publishing the home page between releases

This puts `online-only/landing.html` and `online-only/landing.css` from `main` on the public site, with everything else from the current release. The site keeps the release's version number and download links. It needs the user's explicit approval.

Use it only for wording and style. If the change needs any other file, such as a new picture or script, wait for a release: that file would be missing from the site.

1. Merge the home page change into `main`, and check it on the development site.
2. On GitHub, open **Actions → Publish public site → Run workflow**. Leave the branch as `main`, enter the current release's tag, tick **Use the home page from main**, leave **Allow a pre-release** unticked, and run it.
3. When it succeeds, open the site. Check the home page, and that the version at its foot is the release's, without `+dev`.

To undo it, run the workflow again with the same tag and the box unticked.

## Important release rules

- The tag must identify the exact source commit used to build the application ZIP.
- Never silently substitute a GitHub source archive for the application ZIP.
- Never include unreleased board data or temporary source archives in the application package.
- Use GitHub-generated release notes by default so merged PRs and associated issues remain cross-linked, grouped as Features, Fixes, Docs, Security, then Everything else.
- Refresh `AI_CONTEXT.md`, `PROJECT_CONTEXT.md` and `WORKING_BASELINE.md` at every release, checking their full handover content against the repository rather than only updating release numbers.
- Never claim a test passed unless it was actually run and its result inspected.
- Never claim a release is published until the GitHub Release and its application ZIP asset have been verified.
- Keep historical reports as archives; consult them only when relevant to the release checks.
