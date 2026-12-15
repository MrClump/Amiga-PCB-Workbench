# Staged board source archives

This directory holds candidate source archives supplied for possible future board additions. These files are inputs, not supported board packages. Their presence does not mean that a board has been validated, integrated or approved for release.

## Current inventory

| Archive | Size (bytes) | Intended board/revision | Status |
|---|---:|---|---|
| `A500_REV8A.7z` | 1,608,618 | Amiga 500 Rev 8A | Not yet validated |
| `A1200_REV2B.7z` | 1,255,845 | Amiga 1200 Rev 2B | Not yet validated |
| `A2000_REV6A.7z` | 1,177,517 | Amiga 2000 Rev 6A | Not yet validated |
| `A4000D_REV2.7z` | 1,495,026 | Amiga 4000D Rev 2 | Not yet validated |
| `A4000T_REV4.7z` | 2,090,676 | Amiga 4000T Rev 4 | Not yet validated |
| `CD32_REV3.7z` | 953,853 | CD32 Rev 3 | Tracked by issue #33; not yet integrated |
| `CD32_REV4_1.7z` | 978,175 | CD32 Rev 4.1 | Not yet validated |

Sizes above are the tracked file sizes in the repository tree. SHA-256 values are deliberately not stated here because they have not yet been independently calculated from the archive bytes. Calculate and record a SHA-256 checksum before extracting or processing each archive; do not substitute a Git blob ID for a file checksum.

## Handling rules

- Preserve each supplied archive unchanged. Do not overwrite it with extracted or transformed data.
- Confirm the exact board model and PCB revision from the archive contents and provenance; do not rely on the filename alone.
- Record the archive SHA-256, source attribution, extraction contents and any ambiguity in the board's provenance record before building a package.
- Treat all candidate data as unverified until its artwork, component/pad references, nets, traces and SVG identifiers have been inspected.
- Do not invent missing geometry or infer physical electrical continuity from imported connectivity records.
- Follow [`docs/development/ADDING_A_BOARD.md`](../docs/development/ADDING_A_BOARD.md) once the board-addition procedure is established. Until then, follow the relevant GitHub issue and current project guidance.
- Temporary source archives must not be included in the released application ZIP unless explicitly approved as part of the release scope.
