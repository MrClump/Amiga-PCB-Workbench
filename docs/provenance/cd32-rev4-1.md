# CD32 Rev 4.1 source provenance and data audit

## Source identity

- Board selector label: **Amiga CD32 — Rev 4.1**
- Embedded SVG marker: **CD32_REV4_1**
- Source repository: https://github.com/MrClump/Amiga-PCB-explorer-Custom
- Pinned source commit: aa538909b728113f8803df55653835b88385f395 (23 May 2023)
- Original repository: https://github.com/benur75/Amiga-PCB-explorer-Custom, by benur75; the source repository above is the owner's fork of it
- Licence: see [the licence table](LICENCES.md)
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
- 964 FULL_SET records are absent from the PAD_TOP/PAD_BOT arrays. All 964 are assigned to LINE0. The adapter never treats the sentinel as one shared net; see [Inner-layer plane nets](#inner-layer-plane-nets-issues-56-and-89) for how LINE0 pads are resolved.
- Four pad-array IDs have no corresponding FULL_SET record: click_BOT_9999, click_TOP_5329, click_TOP_5330 and click_TOP_5332.
- Ten SVG click circles have no FULL_SET record. Five are outside the source viewBox and are clipped by it. Five are in-view: four have zero radius and one (click_BOT_9999) has radius 2.975. They are retained as source artwork but are not converted into pad records.
- The source COMPONENT index omits C854, C864A, MT1, MT2, MT3 and R320. These six entries are supplemented from consistent FULL_SET names, values and layers. None has a source fingerprint, so no component geometry is invented.
- No component fingerprint mismatches were found. 3,220 pad records have blank fingerprints; blank values are preserved.
- 61 source lines have no top- or bottom-copper strokes: LINE0 plus 60 other lines (49 single-pad and 10 multi-pad lines). This is a source-data observation, not evidence of physical opens.
- The upstream README defines LINE0 as null copper and LINE1 as ground. This dump assigns 1,002 endpoints (including 464 vias) to LINE0, with source labels GROUND (608), VCC (353) and blank (41), but no copper geometry. 38 follow the one LINE that lists them, 923 join a plane net, and the other 41 stay isolated, each as its own endpoint; see [Inner-layer plane nets](#inner-layer-plane-nets-issues-56-and-89).
- LINE1 has no pad records or geometry. The ground net is `PLANE:GND`, built from the source `GROUND` label and checked against Locator2.

## Out-of-bounds SVG artwork

- 411 path elements have coordinates outside the source viewBox: 2 TOP and 409 BOT. All are silk paths.
- The two TOP paths have bounds x=-0.8 to 143.2 and y=257.2 to 768.6. They cross the left board edge; the board clip removes their off-board portion while the in-board portion may remain visible.
- The 409 BOT paths have bounds x=50.38 to 787.22 and y=1697.5 to 1877.5, entirely below the source viewBox.
- 27 circles are fully outside the source viewBox: 22 flash circles and five click-target circles. Their classes are board (6), draw (5), silk (5), pads_click (5), pads (4) and draw2 (2).
- No rectangles extend outside the source viewBox. The source artwork is preserved; the runtime SVG viewBox and board-edge clip perform the cropping.

## Expansion connector hover

The source-mapped vertical connector finger paths use a 10-unit pitch over the x range 1271.46–2151.46 and run from y=148.7 to y=78.7. The LINE table maps **79 top-copper fingers and 80 bottom-copper fingers**. The adapter enables hover only for mapped copper paths matching this exact geometry. The unequal counts are preserved as a source limitation; no missing finger mapping or connectivity is fabricated. Real-browser tests exercise every mapped finger on each side and verify highlight activation and clearing in Chromium and Firefox.

## Expansion connector contacts

The CD32 Rev 4.1 database has copper paths for the expansion connector's fingers but no solder-mask openings over them, so the builder adds 182 shapes, `contact_TOP_2` to `contact_TOP_182` and `contact_BOT_1` to `contact_BOT_181`, named by pin number and each generated from its finger's own copper path (issue #217, `scripts/connector_contacts.py`). They change the appearance only: the pointer passes through them to the copper, and each lights up with its finger's line. Twenty fingers have no line in the source, so their contacts do not light up: Top 2, 4, 6, 8, 84, 88, 100, 108, 110, 116 and 134, and Bottom 1, 3, 5, 7, 87, 95, 107, 109 and 115. The solder-mask Gerber files made from the same artwork (https://github.com/MrClump/Amiga-CD32-Rev4.1, commit e0ab500a792f501067d02995b7171987de552da3) do have 91 openings on each side, 0.89 × 6.1 mm. They are not copied: they are shorter than this package's own copper, about 8.9 mm, which the contacts follow.

## Board framing

The source board-outline strokes define the main perimeter and two top-edge recesses. The adapter applies the corresponding 10-unit-margin clip polygon:

    M50 77.5 H1190 V196.1 H1263.6 V77.5 H1758.4 V157.5 H1773 V77.5 H2197.8 L2200 196.1 V1235.3 H50 Z

The source frame remains the black backdrop. Automated checks verify the configured clip is applied to all artwork layers and that out-of-view click targets remain outside the visible viewport. Manual visual acceptance of the crop on both sides, particularly around the recesses and board edges, remains outstanding until checked in the target browsers/devices.

## Inner-layer plane nets (issues #56 and #89)

The CD32 Rev 4.1 board has four copper layers: top, inner1 (GND), inner2 (VCC, with split areas for +AV and AUDIO) and bottom. The AmigaPCB source captured the top and bottom layers and only a little of the inner copper: 145 shapes in the Top group with the class `draw2`, which the app hides, as on [CD32 Rev 3](cd32-rev3.md) (issue #71). 18 lines use 44 of the shapes, and the connection details of those nets say so. All 29 of the longer paths that belong to a net lie within one Locator2 inner2 area, though for the long audio tracks that area is named VCC. As on CD32 Rev 3, most `LINE0` records are pads and vias that connect only through an inner plane, and the power nets are split into many `LINE` fragments. Before this change, Locator2's GND net was split into 631 separate Workbench nets, VCC into 359, +AV into 15 and AUDIO into 39.

The builder (`scripts/build_cd32_rev4_1.py`, with the shared module `scripts/cd32_plane_nets.py` used by both CD32 builders) resolves this from evidence. It does not rewrite any source row: `pads.js` keeps every `FULL_SET._LINE`, and each pad keeps it as `sourceTraceId`.

1. **Unique-target pads.** 38 `LINE0` pads are each listed in exactly one copper-bearing LINE's `PAD_TOP`/`PAD_BOT` array. They follow that LINE for highlighting and navigation, and the connection panel shows a source-assignment conflict warning. Locator2 agrees for all 38.
2. **Plane nets.** The adapter adds four virtual nets with no geometry of their own, joined through `canonicalTraceId` and `relatedTraceIds`. `PLANE:GND` is styled as ground.

| Plane net | Evidence | LINE fragments | LINE0 endpoints |
|---|---|---:|---:|
| `PLANE:GND` | source label `GROUND`, checked against Locator2 net 2 | 22 | 578 |
| `PLANE:VCC` | source label `VCC`, checked against Locator2 net 6 | 6 | 345 |
| `PLANE:+AV` | Locator2 net 125; no source label identifies +AV | 15 | 0 |
| `PLANE:AUDIO` | Locator2 net 18; no source label identifies AUDIO, and Locator2 has several separate AUDIO nets | 39 | 0 |

Unlike Rev 3, the Rev 4.1 source labels identify GND and VCC: every `GROUND`-labelled `LINE0` pad that Locator2 places is on its GND net, and every `VCC`-labelled one on its VCC net. Locator2 is used only for +AV and AUDIO, where no label exists (owner decision on #56). The same guard as Rev 3 applies: a LINE joins a plane by label only if no other meaningful label appears on it and Locator2 puts every one of its pads on that plane's net.

**Locator2 GND net 234.** Locator2 has a small, separate net also named GND: R238 pin 1 (`click_BOT_11140`) and the two vias of `LINE65`. R238 pin 1 is labelled `GROUND` in the source and is listed by `LINE65`. The owner decided on #56 (decision 3) to keep it separate, and the guard does so: `LINE65` is refused and recorded in `labelConflicts` ("Locator2 nets: GND (234)"), and R238 pin 1 follows `LINE65`, outside `PLANE:GND`.

The remaining 41 `LINE0` endpoints stay isolated. All are unlabelled vias: 36 are in Locator2 nets with no component, four (`click_BOT_9082`, `click_BOT_9083`, `click_TOP_3759`, `click_TOP_3760`) have no Locator2 counterpart, and one is a GND via that the labels cannot reach. Two more unlabelled GND vias sit on their own `LINE118`. These three GND vias stay outside `PLANE:GND` and are listed in `planes["PLANE:GND"].locator2PadsOutsideGroup`.

Six source LINEs put pads on more than one Locator2 net that shares a name: `LINE165` (RIGHT), `LINE297` (RIGHT_EXT), `LINE301` (+12V), `LINE445` (AUDIO), `LINE487` (LEFT) and `LINE527` (LEFT_EXT). They are reported in `locator2SplitLines`; the source lines themselves are not altered. A split line joins a plane only when it has component pads on the plane's Locator2 net and each pad that is not sits on a Locator2 net with the same name that holds nothing but pads of this same line: most likely copper Locator2 could not follow through the inner layers. Those pads are listed in `planes[...].strayPads` and named in the plane's warning. Only `LINE445` qualifies: FB301B pin 2 and eight of its vias are on AUDIO net 18, and two vias (four pads) are on AUDIO nets 500 and 549, which hold nothing else. It joins `PLANE:AUDIO`, so FB301B pin 2 now selects the whole AUDIO net as Locator2 does. The owner's manual testing found this (check 10). The other five lines are not on a plane net.

After this change GND is in 3 pieces (the plane, the `LINE0` via and `LINE118`), VCC, +AV and AUDIO are each one net. The inner-layer copper itself is not drawn. A plane net is a navigation aid: it does not establish physical continuity.

### Copper that no LINE lists (issue #89)

The source drawing has 7,542 copper paths on the top and bottom layers that no LINE lists, so they belong to no net and could never be selected. Most are the outer-layer copper pour, drawn as hatch lines; the rest are short tracks, such as those from U2 pin 15 to its via and C2B pin 2, found by the owner's manual testing. The builder (`attach_orphan_copper` in `scripts/cd32_plane_nets.py`) attaches such a path to a plane net only if both hold:

- every sampled point of the path lies inside Locator2 copper of that plane's net, on the same layer;
- anything the path's ends touch (a pad, or copper that a LINE owns) is on that same plane.

6,757 paths are attached: 6,590 to `PLANE:GND` (2,933 top, 3,657 bottom) and 167 to `PLANE:VCC` (118 top, 49 bottom). The rest are left unassigned and counted in `QA_DATA.planeNets.orphanCopper`: 654 lie in Locator2 copper of a net that is not a plane net (63 of them are on the separate GND net 234, which stays out by decision 3), 120 lie outside any Locator2 copper, and 11 touch copper or a pad of another net. The attached paths are the plane's own `topCopper`/`bottomCopper` in `traces.js`, so selecting the plane highlights them and clicking one selects the plane. No geometry is created. Three expansion-connector fingers (one top, two bottom) are among them, so 80 top and 82 bottom fingers now hover, against 79 and 80 that the source LINEs map.

### Locator2 second source

- **Site:** [Locator2](https://locator2.reamiga.info/), board `cd32-rev-4-1`. Server software: [ChuckyGang/Locator2](https://github.com/ChuckyGang/Locator2).
- **Permission:** given by the site owner, John Hertell, by Facebook direct message on 16 December 2026, for use of Locator2's data in this project.
- **Snapshot:** `https://locator2.reamiga.info/api/boards/cd32-rev-4-1/geometry`, fetched 17 December 2026 (server `Last-Modified: Wed, 16 Dec 2026 20:25:50 GMT`). It is committed, xz-compressed and unmodified, as `docs/provenance/locator2/cd32-rev-4-1.geometry.json.xz`.
  - SHA-256 of the JSON: `f39a182e809c1c6d847d663032c9bd7537a104913b558a139c2de01b35298027`
  - SHA-256 of the `.xz` file: `c6255011a13f2433c159425b688a96512bf6c4628271fe4015744e1c4fb5c92e`
- **Use:** only the builder reads the snapshot, and it checks the JSON hash. The application makes no network requests; it receives only the resulting LINE and pad ID lists, generated into `adapter.js`.
- **Pad matching:** the builder fits a per-axis linear transform from 2,707 component pins that share a reference designator and pin number, and then matches every pad by position (x mm ≈ 0.12696 × x SVG + 3.862; y mm ≈ 0.12696 × y SVG − 1.258). The median fit residual is 0.001 mm. 5,909 of the 5,913 pads match a Locator2 pad or hole, the furthest at 0.088 mm. The build fails if any other pad is unmatched.

## Reproducible generation

Run python scripts/build_cd32_rev4_1.py from the repository root. The builder reads the archive committed unchanged at `docs/provenance/CD32_REV4_1.7z`, a copy of the file in the pinned upstream commit, verifies its SHA-256, extracts the SQL dump, validates source identity, row counts, SVG IDs, geometry references, pad arrays, component supplements and connector mappings, matches every pad to the committed Locator2 snapshot and checks the plane-net membership counts, then generates the six classic scripts under data/cd32-rev4-1/.

For an offline builder run with an already-extracted SQL dump:

    python scripts/build_cd32_rev4_1.py --sql /path/to/CD32_REV4_1.sql

Generated package files: board.js, pads.js, traces.js, components.js, qa.js and adapter.js. Board-specific conventions remain in this package; the shared viewer is not taught the source SQL schema.
