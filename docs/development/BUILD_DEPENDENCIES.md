# Build dependencies and source-archive extraction

The app itself has no dependencies: it runs from static files. The **board builders** (`scripts/build_*.py`) need one Python package, [py7zr](https://pypi.org/project/py7zr/), to extract each board's source file (an SQL dump, or a KiCad board file for the A2000 EATX) from its 7z source archive. This page records which version is used, why, and the one known risk that is accepted.

## The pin

- `requirements-build.txt` pins `py7zr==1.1.5`. It is the only place the version is set; the builders refuse to extract with any other installed version.
- Every workflow that runs a builder installs it with `python -m pip install -r requirements-build.txt`: `ci.yml`, `browser-tests.yml`, `build-a1200-rev1d1.yml`, `build-cd32-rev3.yml` and `build-cd32-rev4-1.yml`.
- Locally, run the same command before running a builder. The [testing guide](../testing/TESTING_GUIDE.md#board-package-build) has the rebuild steps for each board.
- The pin is exact because CI rebuilds every board and requires byte-identical output.
- Because the version is declared in a requirements file, GitHub's dependency graph and Dependabot alerts see it ([#132](https://github.com/MrClump/Amiga-PCB-Workbench/issues/132)). `.github/dependabot.yml` also has Dependabot open a weekly pull request when a newer py7zr is released. Merge it only after CI's board rebuilds pass, and update this page and `docs/testing/build_dependencies_test.py` in the same pull request.

## How extraction is guarded

Every builder checks the archive's SHA-256 against a constant in the script before opening it, so a swapped archive is rejected. That protects against a changed archive, but not against a branch that changes both the archive and its hash. So every builder also extracts through `scripts/source_archive.py`, whose `extract_sql()` refuses to run unless the installed py7zr is the pinned version, and refuses the archive unless:

- it holds exactly one entry, the expected source file, with no folders, other files, symbolic links or path components; and
- that entry is a regular file whose declared size is at most 32 MiB (`MAX_SQL_BYTES`). The size is checked again after extraction, in case the archive's header lies. The largest current source, the A2000 EATX's `2000ATX.kicad_pcb`, is 18,135,044 bytes.

## Advisories checked

GitHub's advisory database lists these advisories for py7zr. `docs/testing/build_dependencies_test.py` holds the same list, and `npm run test:core` fails if the pinned version is affected by any advisory with a fixed release.

| Advisory | Severity | Affects | Fixed in | Status at `py7zr==1.1.5` |
|---|---|---|---|---|
| [GHSA-q6rc-2cgv-63h7](https://github.com/advisories/GHSA-q6rc-2cgv-63h7) (CVE-2026-23879): arbitrary file write | High | ≤ 1.1.2 | 1.1.3 | Fixed |
| [GHSA-gjrg-mpp7-g774](https://github.com/advisories/GHSA-gjrg-mpp7-g774) (CVE-2026-55195): decompression bomb | Medium | ≤ 1.1.2 | 1.1.3 | Fixed; also bounded by the 32 MiB limit |
| [GHSA-h4gh-22qq-72r7](https://github.com/advisories/GHSA-h4gh-22qq-72r7) (CVE-2026-55206): O(n²) header parsing | Medium | ≤ 1.1.2 | 1.1.3 | Fixed |
| [GHSA-mjwp-h3r7-gr32](https://github.com/advisories/GHSA-mjwp-h3r7-gr32) (CVE-2026-152865): path traversal through a symlink race | Medium | through 1.1.4 (1.1.5 not yet checked) | none | **Accepted risk**, below |

## Accepted risk: GHSA-mjwp-h3r7-gr32

Recorded on 2026-12-19 for [#128](https://github.com/MrClump/Amiga-PCB-Workbench/issues/128). No py7zr release fixes it yet.

- **What it is:** a crafted archive with many symbolic-link entries can race extraction and write outside the destination folder.
- **Why the risk is accepted:**
  - Every archive the builders open is pinned by SHA-256 in the builder, and the pinned archives each hold a single source file.
  - `extract_sql()` refuses any archive that holds more than that one regular file, before anything is extracted, so an archive with symbolic-link entries is never extracted.
  - CI runs on `pull_request` with a read-only token and no secrets.
  - What remains is someone running a builder locally on an unreviewed branch that changes the builder itself, since a branch that removes the guard and the hash check is no longer running the reviewed code. Review the builder and archive changes on such a branch before running it.
- **Revisit:** when py7zr publishes a release that fixes it. Then raise the pin, set the advisory's fixed version in `docs/testing/build_dependencies_test.py` and update this table.

## Upgrading py7zr

1. Change the version in `requirements-build.txt`, which sets it, and where it is named: this page and the A1200 builder's provenance text (`scripts/build_a1200_rev1d1.py`, which writes `docs/provenance/A1200_REV1D1_SOURCE.md`). `npm run test:core` lists any mention you miss.
2. Install it and rebuild all ten boards that use it (A500 Rev 8A, A600 Rev 2A, A2000 Remake Rev 1.7, A2000 EATX Rev 3.1, A1200 Rev 1D.1, A1200 Rev 2B, A4000D Rev 2, A4000T Rev 4, CD32 Rev 3 and CD32 Rev 4.1; the ReAmiga 4000CR's source is a ZIP, which Python reads itself). The output must be byte-identical to the committed packages. CI checks this on Linux with `git diff --exit-code`. On Windows most builders write CRLF line endings, so `git status` lists the rebuilt files as modified; compare them with `git diff --ignore-cr-at-eol`, which should show no change.
3. Update the advisory table here and in `docs/testing/build_dependencies_test.py`, and run `npm run test:core`.
