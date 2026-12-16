# A2000 Rev 6A source provenance and audit

Tracking issue: [#29 — Add A2000 Rev 6A](https://github.com/MrClump/Amiga-PCB-Workbench/issues/29).

## Source identity

- Board selector identity intended by Issue #29: **Amiga 2000 — Rev 6A**
- Supplied archive: `A2000_REV6A.7z`, supplied by the project owner
- Archive size: 1,177,517 bytes
- Archive SHA-256: `fd9c4a5e098d304a5872f7d4dddff4b3a628e8c917cf67ba758919e70cdbc30d`
- Archive Git blob SHA-1: `f81d0692e010c5c1797e5292379d30c82a4402be`
- Archive contents: one file, `A2000_REV6A.sql` (archive timestamp 2023-05-23 20:25:45)
- Extracted SQL size: 9,695,309 bytes
- SQL SHA-256: `7c6cf07fd094391778b48f543c51ea6a8ae57074ab1e4f133916d72390a74b3d`
- Embedded SVG marker: `pcbrev="A2000_REV6A"`
- SVG metadata dimensions: `xx="3350"`, `yy="3050"`
- Archive origin URL / upstream commit / generating tool: **not supplied or established**. Do not invent a source repository or pin.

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

- All 10,251 FULL_SET `_DOT` IDs resolve to SVG elements. Two SVG click targets have no FULL_SET record: `click_BOT_0712` and `click_TOP_4937`.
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

## Reproducible package generation

Pending: the builder, generated package and validation results will be recorded here as they are completed.
