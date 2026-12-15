# Amiga PCB Prowler OTG — Release procedure

This is the agreed release procedure. The **application ZIP** is a separately built deliverable, not GitHub's automatically generated `Source code (zip)` archive.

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

## Release sequence

### 1. Confirm the release candidate
1. Read the current project context and release workflow documentation.
2. Inspect the current `main` commit, open PRs/issues and relevant GitHub Actions runs.
3. Confirm all changes intended for the release are merged into `main`; check that no unrelated or unfinished work is included.
4. Agree the version number and release scope with the user.
5. Obtain the user's explicit release approval. A request to prepare a build is not, by itself, approval to publish.

**Owner:** Assistant prepares the candidate; user confirms scope and approves publication.

### 2. Complete acceptance checks
1. Confirm relevant automated GitHub Actions checks have passed for the release candidate.
2. Run applicable local regression checks against the candidate where the environment permits: JavaScript syntax, board-loader and board-package smoke tests, rendering regression, board-specific hover tests, and SVG/data ID integrity.
3. Confirm required real-browser tests have passed in the supported browser workflow.
4. Obtain the user's confirmation that required manual desktop/tablet acceptance checks are complete.
5. Record tests that could not be run. Distinguish automated, browser-workflow and manual results; never describe simulated-DOM tests as real-browser tests.

**Owner:** Assistant runs and records automated checks; user performs and confirms manual acceptance.

### 3. Build the application ZIP
1. Select the exact approved `main` commit and record its full SHA.
2. Start from a clean checkout or source snapshot of that commit. Do not build from a PR branch ZIP, stale local copy or previous release archive.
3. Apply the agreed package-contents policy. Exclude temporary source archives for boards not included in the released application.
4. Preserve the application directory structure so `index.html` is at the package root.
5. Name the archive using the established convention: `Amiga_PCB_Prowler_OTG_vX.Y.Z.zip`.
6. Do not substitute GitHub's automatically generated source archive for the application ZIP.

**Owner:** Assistant.

### 4. Verify the ZIP
1. Test the archive for integrity errors and extract it into a new, empty directory.
2. Run relevant smoke and regression tests against the extracted copy, not only the source folder.
3. Confirm `index.html`, CSS, JavaScript, assets, released board packages and their data-quality reports are present.
4. Confirm temporary or unreleased board-source archives are not bundled.
5. Confirm local launch/offline behaviour to the extent supported by the available environment; record any real-browser checks that still require the user's environment.
6. Calculate and record SHA-256, file count and compressed size.

**Owner:** Assistant; user may independently test the delivered ZIP.

### 5. Prepare version documentation
1. Update `CHANGELOG.md` with the changes included in the release.
2. Update release/version references in `README.md`, `AI_CONTEXT.md`, `PROJECT_CONTEXT.md`, `WORKING_BASELINE.md` and version-history documentation as appropriate.
3. Record the source commit SHA, application ZIP filename, SHA-256, package size/file count and test results.
4. Do not mark a release as published in project documentation until the GitHub Release exists and its asset is verified.

**Owner:** Assistant prepares documentation; user confirms the release scope.

### 6. Create the tag and GitHub Release
1. Create the version tag on the exact source commit used to build the application ZIP. Do not move or delete an existing tag.
2. Create the GitHub Release from that tag.
3. **Use GitHub's “Generate release notes” feature. This is the standard release-notes method for this project.** It automatically cross-links merged pull requests and associated issues, preserving traceability of the work included in the release.
4. Do not replace the generated notes with a manually compiled change list by default. Review the generated notes for obvious omissions or incorrect entries; if they are materially wrong, investigate the PR/issue metadata or ask the user before making a manual correction.
5. Attach the separately built `Amiga_PCB_Prowler_OTG_vX.Y.Z.zip` application archive as a release asset.
6. Publish only after the user has explicitly approved publication.
7. If connected GitHub permissions do not allow tag/release creation or binary upload, provide the user with the exact tag target, verified ZIP and required GitHub steps. Do not claim those actions have been completed.

**Owner:** Assistant when permissions allow; otherwise user performs the restricted GitHub action.

### 7. Verify publication and close out
1. Re-open the GitHub Release and verify its tag, title, automatically generated notes and attached application ZIP.
2. Verify the tag resolves to the exact source commit used for the ZIP.
3. Confirm the asset filename, size and checksum where download access permits.
4. Confirm the GitHub-generated source archive is not being mistaken for the application ZIP.
5. Commit the release procedure and final release record through the normal branch/PR process after publication.
6. Update the project baseline so the latest numbered release and current `main` status are accurate.

**Owner:** Assistant verifies and prepares documentation; user approves any PR merge.

## Release record — v0.15.00

- GitHub Release: [v0.15.00 — Amiga 1200 Goodness](https://github.com/MrClump/Amiga-PCB-Prowler-OTG/releases/tag/v0.15.00)
- Published: 2026-12-15
- Tag: `v0.15.00` (verified to resolve directly to the source commit below)
- Source branch: `main`
- Source commit: `e02ab55cabdaf97e4fab923b7df81d231ffbabbd`
- Application ZIP: `Amiga_PCB_Prowler_OTG_v0.15.0.zip`
- ZIP SHA-256: `f41e4806c86a916a92bd2dbf4ffed2e1ad4e3f43eb7d5aa71fde084d54f4583f`
- ZIP size: `4,899,652` bytes; file count: `81`
- ZIP integrity and extracted-package regression checks: passed.
- JavaScript syntax checks: passed for `js/app.js`, `js/board-loader.js`, `js/board-registry.js`, `js/bootstrap.js` and `js/storage.js`.
- Board-loader smoke test: passed.
- A1200 Rev 1D.1 package smoke test: passed; reports two missing SVG pad targets (`click_TOP_5405`, `click_TOP_5407`) and 13 missing source line records. These remain source-data limitations.
- Rendering regression harness: passed, 2,000 rounds on A600 and A1200.
- A1200 large-net hover test: passed, 2,000 rounds.
- A1200 P1 expansion hover test: passed.
- SVG/data ID verification: passed; zero missing trace or pad references.
- GitHub Actions build workflow: passed on PR commit `afc5b4081e6db8e6f2ee4fabc85fa24145d11469`, whose tree matches the merged `main` tree.
- Browser workflow evidence: P1 and CN15 hover workflow runs passed on `5680ef1`; the exact release ZIP was not rerun through Playwright in that session.
- GitHub release notes: generated by GitHub; not manually authored.
- Release status: published; application ZIP asset verified on the GitHub Release.

## Important release rules

- The tag must identify the exact source commit used to build the application ZIP.
- Never silently substitute a GitHub source archive for the application ZIP.
- Never include unreleased board data or temporary source archives in the application package.
- Use GitHub-generated release notes by default so merged PRs and associated issues remain cross-linked.
- Never claim a test passed unless it was actually run and its result inspected.
- Never claim a release is published until the GitHub Release and its application ZIP asset have been verified.
- Keep historical reports as archives; consult them only when relevant to the release checks.
