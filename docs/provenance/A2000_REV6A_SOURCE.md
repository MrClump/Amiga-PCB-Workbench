# A2000 Remake Rev 1.7 (`a2000-rev6a`) source provenance and audit

Tracking issues: [#29 — Add A2000 Rev 6A](https://github.com/MrClump/Amiga-PCB-Workbench/issues/29); [#80 — board identification and relabel](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80).

## Board identification (Issue #80)

The board is **Floppie209's "Amiga 2000 Remake", Rev 1.7**: a re-trace of the Commodore Amiga B2000 Rev 6.2 board. It is shown in the app as **Amiga 2000 Remake — Rev 1.7**. Up to v0.17.01 it was labelled **Amiga 2000 — Rev 6A**, after the dataset's `pcbrev` marker. The internal ID `a2000-rev6a`, the `data/a2000-rev6a/` folder, file names and test names are historical and are kept, because saved per-board preferences, tests and CI depend on them.

- **Upstream:** [Floppie209/Amiga2000-remake](https://github.com/Floppie209/Amiga2000-remake), "A recreation of the Amiga2000 motherboard using Sprint Layout", checked at commit `25b3270bd8dbb06ab34206df5b2986971b86b263` (2021-02-26). Per its README, a stripped Commodore Rev 6.2 board was scanned at 600 dpi and traced in Sprint Layout 6.
- **Licence:** CC0-1.0 (public-domain dedication), from the upstream root `LICENSE`. CC0 places no attribution or notice obligations on this project; the credit is given anyway, in the README attribution line and the in-app data-quality report. The artwork traces Commodore's 1988 layout; that question is tracked in [#60](https://github.com/MrClump/Amiga-PCB-Workbench/issues/60). This is not legal advice.
- **Silkscreen evidence in our SVG:** bottom right, "Amiga 2000 Remake Rev 1 7 / Based on Amiga B2000 rev 6 2 / Reverse engineered by Floppie209 / Thks / Benny / Matthias / Dashie" with "HK 2019" (the dots in 1.7 and 6.2 are missing in the source artwork); bottom left, Commodore's original "COMMODORE 1988 · AMIGA B2000-CR · HAYNIE/FISHER · A/W 312723 REV 6". There is no EATX text anywhere.
- **Drill match:** the 5,127 top-side pad and via click targets, scaled at 0.13333 mm per SVG unit with Y flipped, land on a drill hole for 5,125 of 5,127 in the upstream Rev 1.7 drill files (`Amiga2000rev6.2.incl.mods.1.7.zip`) and for 5,121 in Rev 1.8.5. The upstream board size, 416.95 × 346.25 mm, matches our outline's proportions.
- **Not the B2000 EATX:** an earlier reading of this board as jasonsbeer/Amiga-2000-EATX Rev 3.1 (GPL-3.0) came from a screenshot of another copy of the app with that board imported. The EATX Rev 3.0 and Rev 3.1 layouts match only 6 of our 1,222 via positions, and about 100 of our component references do not exist in them.
- **Still unknown:** which tool converted the design into the SQL dump. The dump itself is from benur75's repository (see below).


## Source identity

- Board selector identity intended by Issue #29: **Amiga 2000 — Rev 6A** (relabelled **Amiga 2000 Remake — Rev 1.7** by Issue #80)
- Supplied archive: `A2000_REV6A.7z`, supplied by the project owner
- Archive size: 1,177,517 bytes
- Archive SHA-256: `fd9c4a5e098d304a5872f7d4dddff4b3a628e8c917cf67ba758919e70cdbc30d`
- Archive Git blob SHA-1: `f81d0692e010c5c1797e5292379d30c82a4402be`
- Archive contents: one file, `A2000_REV6A.sql` (archive timestamp 2023-05-23 20:25:45)
- Extracted SQL size: 9,695,309 bytes
- SQL SHA-256: `7c6cf07fd094391778b48f543c51ea6a8ae57074ab1e4f133916d72390a74b3d`
- Embedded SVG marker: `pcbrev="A2000_REV6A"`
- SVG metadata dimensions: `xx="3350"`, `yy="3050"`
- Archive origin: `db/A2000_REV6A.7z` in [benur75/Amiga-PCB-explorer-Custom](https://github.com/benur75/Amiga-PCB-explorer-Custom) at commit `99438780fec17db029e924e88ed57f86008120b5`. Established on 24 December 2026 (#60): the Git blob hashes match. The tool that generated it is not known. The conversion has no formal licence; see [the licence table](LICENCES.md).

The archive and SQL checksums were recomputed independently from the supplied file. The original archive is preserved unchanged at `docs/provenance/A2000_REV6A.7z`. The revision is identified from the `pcbrev` marker on the embedded SVG root, not from the filename alone.

The SQL is a MySQL dump with four tables: `COMPONENT`, `DATA_SVG`, `FULL_SET` and `LINE`. The artwork is embedded in `DATA_SVG`; the archive contains no separate SVG file.

## Dataset counts

| Source data | Count |
|---|---:|
| COMPONENT rows | 544 (540 distinct references) |
| FULL_SET pad/via rows | 10,251 |
| TOP pad/via rows | 5,127 |
| BOT pad/via rows | 5,124 |
| Via rows (`_NAME = Via`) | 2,444 |
| Distinct FULL_SET signal values | 647 |
| Distinct FULL_SET component/name values | 541 |
| LINE rows | 651 |
| DATA_SVG rows | 56,782 |
| SVG elements with IDs | 56,759 (no duplicates) |

## Source audit findings

These findings describe the supplied dataset. They are not evidence of physical continuity or of faults on a real board.

### SVG structure

- The `DATA_SVG` markup stops after the last layer group, without the closing `</g></svg>` tags. Adding exactly those two closing tags makes it well-formed XML. This is a packaging-only structural correction: it adds no geometry, and the builder applies it only when the source ends exactly as audited.
- The side groups are `layer_top`, `layer_bot`, `layer_all`, `layer_XRT`, `layer_XRB`, `layer_CPT`, `layer_CPB`, `layer_CLT` and `layer_CLB`. `layer_CPT` and `layer_CPB` are empty, and `layer_CPB` is marked with top orientation in the source.
- The board outline is a path with class `board` inside `layer_all`. The `pcb_board` group contains only a full-canvas frame rectangle. The outline path has no close-path command; its last point is very close to, but not the same as, its first. It must not be reshaped.

### Pads and SVG targets

- All 10,251 FULL_SET `_DOT` IDs resolve to SVG elements, and all 15,497 geometry IDs referenced by `_FINGER` resolve. Two SVG click targets have no FULL_SET record: `click_BOT_0712` and `click_TOP_4937`.
- `_LINE` is blank on 160 FULL_SET records, and all 160 also have a blank `_SIGNAL`. None are vias. 158 form 79 TOP/BOT pairs with the same component and pin; the other two are J102 pins 1 and 2 (`click_TOP_98053`, `click_TOP_98054`), which have TOP records only. These records have no source net. They must not be grouped together or assigned to a net.
- `_SIGNAL`/`SIGNAL_LINE` is blank on 2,602 records.
- `click_BOT_92401` (RP203) has a literal tab character in `_PININFO` (`pin1<TAB>(1)`).
- Pad names `C1 & R2` and `FB906 & C1 & R2` combine several references. No pad uses the plain name `C1` or `R2`.

### Components

- All COMPONENT rows are on layer `TOP`. 538 of the 540 non-via pad names have pads on both sides, which is consistent with a board whose parts are all mounted on top. The exceptions are J102 and the combined name `FB906 & C1 & R2` (TOP only). No bottom-side component records are inferred.
- Four references occur twice, with different fingerprints and, in some cases, different values or types:
  - CN203: `INTERNAL_VIDEO_SLOT` (72 pads) and `LEFT_AUDIO` (6 pads);
  - RP603: two fingerprints, both 1K Ω;
  - RP604: 1K Ω and 470 Ω;
  - RP900: resistor pack `XXK Ω` and resistor 1K Ω.

  Pads can be told apart by `_FINGER`. Both source rows are kept for each reference.
- Five component fingerprint references are absent from the SVG: one ID shared by C1 and R2, plus one each for CN200, CN201 and X1.

### Connectivity and geometry

- The 651 LINE IDs are unique. All 14,352 `LINETOP`/`LINEBOT` references resolve. One `flash_BOT` reference points to the absent `flash_TOP_914`.
- `CPT` and `CPB` are empty throughout the LINE table.

### Connectors

CN200–CN707 and HY200 (31 references) are all represented as through-hole pad records with SVG click targets on both sides: 1,290 pads per side. This includes the Zorro II slots CN601–CN605 (100 per side), the CPU slot CN600 (86 per side) and the ISA slots CN700–CN707 (62 or 36 per side). No connector is represented only by copper-path fingers.

### Further findings from the builder audit

- **Ground:** LINE1 has 1,701 pad records. Every pad labelled `GND` (1,171) is on LINE1, and no other LINE carries a GND label. The adapter therefore identifies LINE1 as GROUND. This is established from this source, not copied from another board. `GND_AUDIO` (LINE12) is a separate source net and is not treated as ground.
- **LINE0** has no pad records and no geometry.
- **Truncated component fingerprints:** `COMPONENT.FINGER` is `varchar(255)`. The five component rows whose last fingerprint ID is "missing" from the SVG (C1, R2, CN200, CN201, X1) are exactly 255 characters long, and their last ID is cut short. For CN200, CN201 and X1, the `FULL_SET._FINGER` value (`mediumtext`) holds the complete list, which begins with the truncated value; these three are the only component fingerprint mismatches. C1 and R2 have no pads under those names. The source rows are kept unchanged.
- **Off-canvas artwork:** 1,190 top-layer `rect` elements (1,183 `silk`, 6 `pads`, 1 `draw`) have negative `y` coordinates (x 1851.9–3212.6, y −2525.7 to −248.9) and no transform. They lie wholly above the SVG canvas and are not drawn. None is referenced by a LINE record or a component fingerprint. They are kept unchanged, and no corrected position is inferred.
- **Malformed path data:** three paths have malformed `d` attributes, for example `m141.28.075.58v-24.41…`. Two are LINE1 top copper and one is top silk. Browsers draw such a path only up to the error. The source data is kept unchanged.
- **Unmatched click targets:** `click_BOT_0712` (`pads_click`, layer_CLB) is listed in LINE1's pad array but has no FULL_SET record. `click_TOP_4937` (class `pads`, layer_CLT) is referenced by nothing. No pad records are invented for them.
- **Unusual pad labels:** the two vias `click_TOP_8914` and `click_BOT_1240` (LINE1) carry a list of click IDs as their signal label. RP203 pin 1 (`click_TOP_92401`, `click_BOT_92401`) has a tab in `_PININFO`.
- **Shared geometry:** 124 geometry IDs are referenced by more than one LINE. The mapping is preserved and the lines are not merged.
- **Outline:** the outline encloses every FULL_SET pad target. 29 top-silk paths lie wholly outside it and 10 cross it.
- **Edge copper:** the only copper within 2 units of the outline is four LINE1 arc segments near the bottom edge (around x 2122 and 2179, y 2623–2640). No straight copper path reaches the board edge, so the board has no card-edge connector fingers. All connector pins are FULL_SET pad targets.

## Reproducible package generation

The builder is `scripts/build_a2000_rev6a.py`. By default it reads the committed archive. It verifies both SHA-256 values, extracts the SQL into a temporary directory and checks that the source still matches every audited count and exception listed above. It then writes the six classic scripts in `data/a2000-rev6a/`. Rebuilding from the archive and from an extracted SQL (`--sql`) gives byte-identical output.

Conversion decisions:

- **SVG closing tags:** the builder appends exactly `</g></svg>`, and only after confirming that the source ends after `layer_CLB`, is one group short and does not parse without the correction. This is the only change to the artwork. It is recorded in `board.js`'s header and in `QA_DATA.source.svgClosingTagsAppended`.
- **Pads with no LINE:** each of the 160 blank-`_LINE` pads gets its own empty trace record, `NO_LINE:<pad id>`, so it highlights only itself. `pads.js` keeps the source's blank `_LINE`.
- **Components:** all 544 COMPONENT rows are kept, including both rows for each duplicated reference. No component rows are supplemented.
- **Missing geometry:** the absent `flash_TOP_914` reference (LINE271 `flash_BOT`) is left out of the generated geometry and recorded in QA.
- **Viewport clip:** the clip follows the vertices of the source outline path, closed, with a 10-unit margin. The outline path itself is not altered. Manual acceptance passed the clipping; the uneven canvas margin around the board is tracked separately (#64).

## Validation

Recorded when the board was added (Issue [#29](https://github.com/MrClump/Amiga-PCB-Workbench/issues/29), PR [#62](https://github.com/MrClump/Amiga-PCB-Workbench/pull/62)).

- **Automated:**
  - `npm run test:core` passed, including the A2000 package smoke test and the registered-board validator.
  - `docs/testing/a2000_rev6a_browser_test.js` passed in Chromium. Every connector pad (1,290 per side) on both sides is the topmost element at its centre, activates hover and clears. Isolated endpoints, GROUND, the clip, off-canvas artwork, per-board state and the data-quality page were also checked.
  - Playwright's Firefox could not be started on the development machine.
- **Manual acceptance** by the board owner, in Firefox: seven checks passed and one failed. The failure is silkscreen-like artwork in the bottom-side view, judged not a blocker. The owner considers Firefox a pass in all respects.
- **Follow-ups:**
  - [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63) bottom-side silkscreen-like artwork. The artwork was the top silkscreen, mirrored with the rest of the board, not the bottom layer's `draw` artwork as first thought. Each of the 6,755 `silk` elements in `layer_top` (5,572 paths and 1,183 rects) carries its own `visibility="visible"` attribute in the source SVG, which overrode the viewer hiding `layer_top` in the Bottom view. The viewer now hides everything inside a hidden side group; the source artwork is unchanged.
  - [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64) uneven background margin: the source canvas extends 397 units below the outline.
  - [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) slow ground selection.
  - [#66](https://github.com/MrClump/Amiga-PCB-Workbench/issues/66) the pre-existing A500 browser-test failure, which stops the full suite before the A2000 browser test in CI.
- Open PR [#57](https://github.com/MrClump/Amiga-PCB-Workbench/pull/57) (pad-to-line integrity validation) may need to allow for the 160 isolated `NO_LINE:` endpoints described above.
