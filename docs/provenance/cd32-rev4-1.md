# CD32 Rev 4.1 source provenance and data audit

## Source identity

- Board selector label: **CD32 — Rev 4.1**
- Embedded SVG marker: **CD32_REV4_1**
- Source repository: https://github.com/MrClump/Amiga-PCB-explorer-Custom
- Pinned source commit: aa538909b728113f8803df55653835b88385f395 (23 May 2023)
- Source archive: db/CD32_REV4_1.7z
- Git blob SHA: 8a64ecdc300b53d9ee02bddd84d9308dfe75998f
- Archive size: 978,175 bytes
- Archive SHA-256: 9a9c7a5749b45fd29964ca72b2bb1b8cc1acd9e7e169b811f8adffd7f0bc9513
- Extracted SQL: CD32_REV4_1.sql
- SQL SHA-256: 6c47c5785ac41b7c60114db993f0dfe81a274841343759800ca175281d59e634
- SVG source dimensions: 2350.5 × 1327.5

The uploaded archive was verified against the upstream Git object using the Git blob SHA-1 algorithm; it is byte-for-byte identical to the pinned repository file. The archive contains one SQL dump with COMPONENT, DATA_SVG, FULL_SET and LINE tables. SVG artwork is embedded in DATA_SVG. The source omits the final root SVG closing tag; the builder appends only that closing tag after validating the remainder as XML.

The upstream repository README identifies this as CD32 Rev 4.1 and cautions that the supplied data is not intended for PCB recreation and may contain errors. Workbench therefore presents it as an inspection dataset, not as manufacturing data or authoritative evidence of physical continuity.

## Dataset counts

- Source component index: 633
- Workbench component index: 639 (six entries supplemented from consistent FULL_SET records)
- FULL_SET pad/via records: 5,913 (3,418 TOP; 2,495 BOT)
- Via records: 3,206
- Source LINE records: 739 (LINE0–LINE738, contiguous)
- SVG elements with IDs: 40,892
- SVG click targets: 5,923

## Source-data audit

- All 5,913 FULL_SET pad IDs exist in the SVG. No duplicate SVG IDs were found.
- All geometry references in the LINE table resolve to SVG IDs. No duplicate geometry references within a field or shared non-pad geometry IDs across different lines were found.
- 964 FULL_SET records are absent from the PAD_TOP/PAD_BOT arrays. All 964 are assigned to LINE0; the adapter isolates every LINE0 pad as its own synthetic endpoint rather than treating the sentinel as one shared net.
- Four pad-array IDs have no corresponding FULL_SET record: click_BOT_9999, click_TOP_5329, click_TOP_5330 and click_TOP_5332.
- Ten SVG click circles have no FULL_SET record. Five are outside the source viewBox and are clipped by it. Five are in-view: four have zero radius and one (click_BOT_9999) has radius 2.975. They are retained as source artwork but are not converted into pad records.
- The source COMPONENT index omits C854, C864A, MT1, MT2, MT3 and R320. These six entries are supplemented from consistent FULL_SET names, values and layers. None has a source fingerprint, so no component geometry is invented.
- No component fingerprint mismatches were found. 3,220 pad records have blank fingerprints; blank values are preserved.
- 61 source lines have no top- or bottom-copper strokes: LINE0 plus 60 other lines (49 single-pad and 10 multi-pad lines). This is a source-data observation, not evidence of physical opens.
- The upstream README defines LINE0 as null copper and LINE1 as ground. This dump assigns 1,002 endpoints (including 464 vias) to LINE0, with source labels GROUND (608), VCC (353) and blank (41), but no copper geometry. Each endpoint is isolated separately; its source label is not represented as an electrical net.
- LINE1 has no pad records or geometry. The adapter does not infer a CD32 ground net.

## Out-of-bounds SVG artwork

- 411 path elements have coordinates outside the source viewBox: 2 TOP and 409 BOT. All are silk paths.
- The two TOP paths have bounds x=-0.8 to 143.2 and y=257.2 to 768.6. They cross the left board edge; the board clip removes their off-board portion while the in-board portion may remain visible.
- The 409 BOT paths have bounds x=50.38 to 787.22 and y=1697.5 to 1877.5, entirely below the source viewBox.
- 27 circles are fully outside the source viewBox: 22 flash circles and five click-target circles. Their classes are board (6), draw (5), silk (5), pads_click (5), pads (4) and draw2 (2).
- No rectangles extend outside the source viewBox. The source artwork is preserved; the runtime SVG viewBox and board-edge clip perform the cropping.

## Expansion connector hover

The source-mapped vertical connector finger paths use a 10-unit pitch over the x range 1271.46–2151.46 and run from y=148.7 to y=78.7. The LINE table maps **79 top-copper fingers and 80 bottom-copper fingers**. The adapter enables hover only for mapped copper paths matching this exact geometry. The unequal counts are preserved as a source limitation; no missing finger mapping or connectivity is fabricated. Real-browser tests exercise every mapped finger on each side and verify highlight activation and clearing in Chromium and Firefox.

## Board framing

The source board-outline strokes define the main perimeter and two top-edge recesses. The adapter applies the corresponding 10-unit-margin clip polygon:

    M50 77.5 H1190 V196.1 H1263.6 V77.5 H1758.4 V157.5 H1773 V77.5 H2197.8 L2200 196.1 V1235.3 H50 Z

The source frame remains the black backdrop. Automated checks verify the configured clip is applied to all artwork layers and that out-of-view click targets remain outside the visible viewport. Manual visual acceptance of the crop on both sides, particularly around the recesses and board edges, remains outstanding until checked in the target browsers/devices.

## Reproducible generation

Run python scripts/build_cd32_rev4_1.py from the repository root. The builder downloads the archive from the pinned upstream commit, verifies its SHA-256, extracts the SQL dump, validates source identity, row counts, SVG IDs, geometry references, pad arrays, component supplements and connector mappings, then generates the six classic scripts under data/cd32-rev4-1/.

For an offline builder run with an already-extracted SQL dump:

    python scripts/build_cd32_rev4_1.py --sql /path/to/CD32_REV4_1.sql

Generated package files: board.js, pads.js, traces.js, components.js, qa.js and adapter.js. Board-specific conventions remain in this package; the shared viewer is not taught the source SQL schema.
