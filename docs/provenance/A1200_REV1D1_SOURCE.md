# A1200 Rev 1D.1 source data provenance

- Source repository: https://github.com/MrClump/Amiga-PCB-explorer-Custom
- Pinned source commit: 99438780fec17db029e924e88ed57f86008120b5
- Database archive: db/A1200_REV1D1.7z
- Git blob SHA-1: 0084a783d517babcbc7249a17870b8e9fd250a97
- Archive SHA-256: bbac721e1597e82c474d46e9015d8555652b1689aad79bb22f1278eefd7b4139
- Extracted SQL SHA-256: 61e891546ed7fb47375d85c63843a289f08be57f64bb383247ac0dc2bcbefd82

The import uses the upstream SQL database, not the separate Gerber / .lay6 archive.

## Source tables

- DATA_SVG supplies board artwork.
- FULL_SET supplies pad IDs, component references, pin descriptions, signal labels, layers and trace IDs.
- LINE supplies copper, flash, solder-mask and pad-array geometry IDs.
- COMPONENT supplies the component index and footprint fingerprints.

## Board-specific convention

The upstream ReadMe.txt states that LINE1 always corresponds to GROUNDs, including all ground, video, audio and generic ground points. Prowler therefore normalises LINE1 to GROUND even though many per-pad SIGNAL labels say VIDEO.

The generated QA report records missing line rows, missing SVG click targets, incomplete pad arrays, component-index gaps and source nets without copper strokes. It does not fabricate trace geometry or component fingerprints.

## Rebuilding

Run python scripts/build_a1200_rev1d1.py with py7zr==0.22.0. The script downloads the archive from the pinned source commit, verifies its SHA-256, extracts the SQL dump and rebuilds the static offline package.

## P1 expansion edge connector

The board schematic identifies P1 as the 150-pin expansion edge connector. The upstream source data does not provide P1 as a normal `COMPONENT` / `FULL_SET` pad record. Its visible fingers are represented in the SVG as copper paths rather than as standard `click_*` pad targets.

For the pinned Rev 1D.1 package, P1 finger geometry consists of horizontal copper paths from X=1984 to X=2054, at 10-unit pitch from Y=762.4 to Y=1522.4. The current source contains 140 such paths (67 top-side and 73 bottom-side) over 75 contact positions. The A1200 adapter declares that exact geometry signature for hover previews. This enables P1 contact hover without enabling hover previews on ordinary copper tracks.
