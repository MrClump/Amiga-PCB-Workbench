# CD32 Rev 3 source provenance and audit

## Source identity

- Source repository: https://github.com/MrClump/Amiga-PCB-explorer-Custom
- Pinned source commit: https://github.com/MrClump/Amiga-PCB-explorer-Custom/commit/aa538909b728113f8803df55653835b88385f395
- Archive path: `db/CD32_REV3.7z`
- Git blob SHA: `e28f2d3709e5db4ef8a3f7b2568363cfa7cda3d4`
- Archive SHA-256: `986d8b49259c481e9b23e019b8aa9eb73bee545ba71c25276bf198bba7e07bb5`
- SQL dump: `CD32_REV3.sql`
- Extracted SQL SHA-256: `b9556b5b91be36419f68513ffdc6ff46ec02f6e01e9c20139cf21d500531e232`
- SVG revision marker: `pcbrev="CD32_REV3"`
- SVG source dimensions: 2350.5 × 1380

The pinned commit added the exact archive on 23 May 2023. The supplied archive is byte-for-byte the same size and SHA-256 as the repository copy. It contains one SQL dump with `COMPONENT`, `DATA_SVG`, `FULL_SET` and `LINE` tables. The SVG artwork is embedded in `DATA_SVG`; it is not a separate archive file.

The SQL dump's SVG markup omits the final root `</svg>` close. The builder appends only that closing tag after parsing the remaining SVG successfully. It does not add or alter board geometry.

## Dataset counts

- Components in source index: 611
- Components in Workbench index after source-derived supplements: 615
- Pad/via records: 5,766 (3,329 top, 2,437 bottom)
- Via records: 3,145
- Source `LINE` rows: 972 (`LINE0` through `LINE971`, contiguous)
- SVG elements with IDs: 39,615

## Source audit findings

- All 5,766 pad IDs exist in the SVG. No duplicate pad IDs or SVG IDs were found.
- The SVG contains 5,772 `pads_click` circles. Six have no corresponding `FULL_SET` record; all six have coordinates outside the source viewBox (`x=-50` or `x=3369.64`, and/or `y=1730`). The app's `0,0` to `2350.5,1380` viewBox crops them. They are retained in the source SVG and are not fabricated into pad records.
- All copper, flash, solder-mask and overlay geometry references in `LINE` resolve to SVG IDs. No duplicate geometry references within a line field or geometry IDs shared between different lines were found.
- 85 `FULL_SET` pad IDs are absent from `PAD_TOP`/`PAD_BOT` arrays. All 85 are assigned to `LINE0`; no orphan pad-array IDs were found. The pad records remain available in the endpoint index.
- The source `COMPONENT` index omits four references: C854, C864, MT2 and MT3. All four are supplemented from consistent `FULL_SET` records. C854/C864 have source fingerprints that resolve to SVG artwork. MT2/MT3 are mounting-hole records with no fingerprint, so no component geometry is invented.
- Three component references have pad fingerprints that differ from their `COMPONENT.FINGER` values: R801, C334 and R203. The source values are preserved and listed in `QA_DATA.componentFingerprintMismatches`.
- 3,165 pad records have blank `_FINGER` values. They remain blank.
- 95 pad-bearing source lines have no top- or bottom-copper strokes. These are source-data observations, not evidence of physical open circuits.
- The upstream README says `LINE0` is null copper and `LINE1` is ground. In this dump, `LINE0` contains 255 endpoint records (including 62 vias) but no geometry; some records still carry labels such as VCC. A cross-check finds that 170 of these records are also listed in exactly one non-LINE0 `PAD_TOP`/`PAD_BOT` target array, and every such target line has copper geometry. For viewer navigation only, the adapter associates those 170 pads with that unique target line so selecting them highlights the corresponding source geometry. The viewer displays a source-assignment conflict warning and explicitly does not infer physical continuity from this association. The remaining 85 LINE0 pads, which have no unique non-LINE0 target reference, remain individually isolated. No source `FULL_SET._LINE` assignments or LINE geometry records are rewritten.
- `LINE1` contains no pad records and no geometry. The CD32 adapter therefore does not classify any line as ground based on the upstream general convention.
- The SVG contains the required semantic classes and side groups. The source has fragmented board-edge strokes rather than one closed physical-perimeter path. The CD32 adapter therefore defines a clip polygon from the main perimeter fragments: x=50 to 2200, y=130 to 1287.8, including the two source-defined top-edge recesses at x=1190–1263.6 and x=1758.4–1773. A 10-unit stroke margin follows the source edge, and the shared viewer applies the clip to every artwork layer while leaving the rectangular frame as the black backdrop. The board view revision is incremented so an earlier saved view cannot bypass the new framing. The source does not provide a complete closed perimeter path, so manual inspection must confirm the resulting crop, particularly around edge recesses and on both PCB sides. Manual visual acceptance remains outstanding in Issue #33.

## Expansion connector hover mapping

The upper-right expansion connector's source fingers are vertical SVG `path` elements in the `draw` class, not `FULL_SET` click-target circles. Their source geometry is a repeated 10-unit pitch from x=1271.46 to x=2151.46, with each mapped finger running from y=201.2 to y=131.2. The builder validates the actual path-to-LINE references and requires all 80 mapped top-copper fingers and all 80 mapped bottom-copper fingers. The remaining visible source paths are not assigned synthetic connectivity.

The CD32 adapter declares this vertical geometry through `hoverablePadGeometry`. The shared hover matcher supports both the existing horizontal A1200 P1 geometry and this CD32 vertical geometry; it still requires a source-mapped copper path and does not enable general track hover. The CD32 browser regression moves the pointer over every mapped finger (80 per side) and verifies highlight activation and clearing in Chromium and Firefox, including the leftmost and rightmost fingers.

## Reproducible generation

Run `python scripts/build_cd32_rev3.py` from the repository root. The builder downloads the archive from the pinned upstream commit, verifies its SHA-256, extracts the SQL dump, validates its structure and SVG references, and generates the six classic scripts under `data/cd32-rev3/`.

For offline builder testing with an already-extracted SQL dump, run:

```sh
python scripts/build_cd32_rev3.py --sql /path/to/CD32_REV3.sql
```

The package preserves source rows. Board-specific conventions are handled only in `data/cd32-rev3/adapter.js`; the shared viewer does not know the SQL schema.
