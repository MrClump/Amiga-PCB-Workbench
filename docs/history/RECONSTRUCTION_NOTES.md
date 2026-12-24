# Historical reconstruction notes

## Purpose

The original project was developed through self-contained ZIP snapshots. Those archives did not contain the original Git commit graph. This repository therefore reconstructs a navigable Git history from the snapshots, while preserving the later Git history that already existed for v0.14.12–v0.14.14.

This is an archival reconstruction, not a claim that the imported Git commits are the original commits created during development.

## Archive set and counts

The two user upload batches contained **31 ZIP files**:

- 28 application snapshots: 26 snapshots on the normal SVG development line and two WebGL proof-of-concept snapshots;
- one separate v0.8 modular 100-round test-results archive;
- two copies of the original `Amiga-600-Rev-2A-master.zip` board source archive. Those two uploaded copies have identical SHA-256 hashes.

The workspace also contained the later normal-line archives from v0.14.2 through v0.14.14. Taken together, the reconstructed project contains 39 normal-line version snapshots from v0.2 through v0.14.14, plus the two WebGL experimental snapshots.

The earliest supplied application snapshot is v0.2. No v0.1 application archive was present in the supplied material.

## How snapshots were imported

1. Each ZIP was checked with the ZIP CRC test before extraction.
2. Each application package was extracted as a project snapshot. When the archive wrapped all files in one enclosing folder, that single wrapper directory was removed so the files sit at the repository root. This avoids carrying release-specific packaging folder names into Git.
3. Each distinct project snapshot was committed in version order. Tags identify the snapshot version or test build.
4. The two WebGL POC snapshots were placed on `experiment/webgl-poc`, starting from the v0.14.0 board-agnostic commit. They are not part of `main`.
5. The v0.14.13 rendering test snapshot was placed on `experiment/rendering-v0.14.13`, based on v0.14.12, then merged into `main` before the v0.14.14 adopted snapshot.
6. The existing pre-reconstruction Git history has been retained on `archive/original-git-main` and `archive/original-rendering-v0.14.13`. Its former v0.14.12 and v0.14.14 tags are retained as `archive/original-v0.14.12` and `archive/original-v0.14.14`.

**Branch status (checked 2026-12-17):** the `experiment/rendering-v0.14.13` and `experiment/webgl-poc` branches named in steps 4 and 5 no longer exist on GitHub. The v0.14.13 rendering snapshot is unaffected, because it was merged into `main` and is tagged `v0.14.13`. The two WebGL POC snapshots are not on any remaining branch or tag, so they are no longer in the repository. Their source archives are still listed, with SHA-256 fingerprints, in [`ARCHIVE_INVENTORY.csv`](ARCHIVE_INVENTORY.csv). The `archive/` branches and tags in step 6 still exist.

## What the reconstructed timestamps mean

ZIP snapshots preserve files and package content, but they do not provide reliable original Git author/committer metadata or original commit ancestry. The reconstructed commits are authored as **Archive Reconstruction** and have reconstruction-time Git dates. Their order and tags represent the archive sequence; their timestamps must not be interpreted as the original development dates.

## Duplicate and packaging anomalies

- The uploaded `Amiga-600-Rev-2A-master(1).zip` and `(2).zip` files are byte-identical. A third copy was already present in the workspace and is also byte-identical. Only one was kept under `docs/provenance/`, until December 2026.
- The v0.8 100-round test-results ZIP is a supporting test artifact, not an application build. It is retained separately under `docs/testing/historical/v0.8/`.
- The v0.14.7 initial archive and its `FIXED` repack contain the same project files after removing their enclosing ZIP folder. The initial archive's enclosing directory was labelled v0.14.6; the corrected repack was selected for the v0.14.7 import.
- The v0.14.11 original and `REBUILT` package contain the same project snapshot. Only one application snapshot is committed/tagged.
- The v0.13.11 archive's enclosing folder name refers to v0.13.10. Its actual contents and embedded notes identify v0.13.11; the wrapper was removed during import.
- The v0.14.12 and v0.14.13 release ZIPs use working/test folder names as their wrapper directories. Those wrapper names are not retained in the repository tree.
- The v0.14.12 Git baseline in the original bundle had an additional `.gitignore` repository file that is not in the v0.14.12 ZIP. That original commit is preserved on the archive branch. The reconstructed v0.14.12 tag reflects the ZIP snapshot.
- The v0.14.13 ZIP differs from the original v0.14.13 branch tree in the `WORKING_BASELINE.md` content and the presence of `.gitignore`. The reconstructed experimental tag uses the supplied ZIP snapshot; the original Git branch is preserved separately.

## Current version integrity

The 40 files in the v0.14.14 release ZIP match the files in the original v0.14.14 Git bundle's HEAD exactly after normalising the ZIP wrapper directory. The reconstructed v0.14.14 tree therefore preserves the current application snapshot. The subsequent history-documentation commit changes documentation only; it does not alter the application code, CSS, board data or rendering implementation.

## Source archive and test evidence

- `docs/provenance/Amiga-600-Rev-2A-master.zip` kept one copy of the original Gerber/Excellon board-source archive until December 2026, when it was removed from `main` ([#60](https://github.com/MrClump/Amiga-PCB-Workbench/issues/60)).
- **Added 2026-12-23:** the A600 Rev 2A SQL source archive, `A600_REV2A.7z`, which was not among the reconstruction uploads, was later found and is kept at `docs/provenance/A600_REV2A.7z` ([#98](https://github.com/MrClump/Amiga-PCB-Workbench/issues/98)). Its SHA-256 matches the one in `source_manifest.json` of tag `v0.7`.
- `docs/testing/historical/v0.8/` retains the v0.8 modular test-results report and raw ZIP archive.
- `docs/history/ARCHIVE_INVENTORY.csv` records source archive names, sizes, SHA-256 hashes, types and duplicate relationships.

## Important interpretation rule

When reviewing the version history, treat the ZIP snapshot and its packaged README/CHANGELOG/TEST_REPORT as the source for what that version contained. Do not infer unrecorded implementation details from a version name alone. Where the history summary uses phrases such as “development build”, “experimental”, or “test build”, those distinctions are taken from the archive documentation.
