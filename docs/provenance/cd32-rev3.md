# CD32 Rev 3 source provenance and audit

## Source identity

- Source repository: https://github.com/MrClump/Amiga-PCB-explorer-Custom
- Pinned source commit: https://github.com/MrClump/Amiga-PCB-explorer-Custom/commit/aa538909b728113f8803df55653835b88385f395
- Original repository: https://github.com/benur75/Amiga-PCB-explorer-Custom, by benur75; the source repository above is the owner's fork of it
- Licence: see [the licence table](LICENCES.md)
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
- The upstream README says `LINE0` is null copper and `LINE1` is ground. In this dump, `LINE0` contains 255 endpoint records (including 62 vias) but no geometry; some records still carry labels such as VCC. The adapter never treats all LINE0 pads as one net. Since issue #56, 213 of them are placed on a net from evidence and the other 42 stay isolated, each as its own synthetic endpoint; see [Inner-layer plane nets](#inner-layer-plane-nets-issue-56).
- `LINE1` contains no pad records and no geometry, so the source alone gives no ground net. Since issue #56 the ground net is `PLANE:GND`, built from the Locator2 snapshot described below.
- The SVG contains the required semantic classes and side groups. The source has fragmented board-edge strokes rather than one closed physical-perimeter path. The CD32 adapter therefore defines a clip polygon from the main perimeter fragments: x=50 to 2200, y=130 to 1287.8, including the two source-defined top-edge recesses at x=1190–1263.6 and x=1758.4–1773. A 10-unit stroke margin follows the source edge, and the shared viewer applies the clip to every artwork layer while leaving the rectangular frame as the black backdrop. The board view revision is incremented so an earlier saved view cannot bypass the new framing. The source does not provide a complete closed perimeter path, so manual inspection must confirm the resulting crop, particularly around edge recesses and on both PCB sides. Manual visual acceptance remains outstanding in Issue #33.

## Expansion connector hover mapping

The upper-right expansion connector's source fingers are vertical SVG `path` elements in the `draw` class, not `FULL_SET` click-target circles. Their source geometry is a repeated 10-unit pitch from x=1271.46 to x=2151.46, with each mapped finger running from y=201.2 to y=131.2. The builder validates the actual path-to-LINE references and requires all 80 mapped top-copper fingers and all 80 mapped bottom-copper fingers. The remaining visible source paths are not assigned synthetic connectivity.

The CD32 adapter declares this vertical geometry through `hoverablePadGeometry`. The shared hover matcher supports both the existing horizontal A1200 P1 geometry and this CD32 vertical geometry; it still requires a source-mapped copper path and does not enable general track hover. The CD32 browser regression moves the pointer over every mapped finger (80 per side) and verifies highlight activation and clearing in Chromium and Firefox, including the leftmost and rightmost fingers.

## Expansion connector contacts

The CD32 Rev 3 database has copper paths for the expansion connector's fingers but no solder-mask openings over them, so the builder adds 182 shapes, `contact_TOP_2` to `contact_TOP_182` and `contact_BOT_1` to `contact_BOT_181`, named by pin number and each generated from its finger's own copper path (issue #217, `scripts/connector_contacts.py`). They change the appearance only: the pointer passes through them to the copper, and each lights up with its finger's line. Twenty fingers have no line in the source, so their contacts do not light up: Top 2, 4, 6, 8, 84, 88, 100, 108, 110, 116 and 134, and Bottom 1, 3, 5, 7, 87, 95, 107, 109 and 115. No solder-mask or other board files were checked for this revision. Its fingers have the same layout as on the Rev 4.1.

## Inner-layer plane nets (issue #56)

The CD32 Rev 3 board has four copper layers: top, inner1 (mostly GND), inner2 (mostly VCC, with split areas for +AV, +VID and AUDIO) and bottom. The AmigaPCB source captured the top and bottom layers and only a little of the inner copper, and its SVG has only top and bottom layer groups. The Top group holds 134 inner-layer shapes with the class `draw2` (issue #71): of the 26 longer paths that belong to a net, 24 lie on Locator2's inner2, among them RIGHT, LEFT and AUDIO tracks. The original viewer drew this class in a darker colour and had an Inner layer option. 17 lines use 37 of the shapes, and the connection details of those nets say that part of them is not shown. The app hides it, because it is not on the surface; the source artwork and `LINE_DATA` are unchanged. Two things follow from the missing planes:

- Most `LINE0` records are pads and vias that connect only through an inner plane.
- The power nets are split into many `LINE` fragments that are joined on the real board only by the planes. Before this change, Locator2's GND net was split into 240 separate Workbench nets and VCC into 258.

The builder (`scripts/build_cd32_rev3.py`, with the shared module `scripts/cd32_plane_nets.py`) resolves this from evidence. It does not rewrite any source row: `pads.js` keeps every `FULL_SET._LINE`, and each pad keeps it as `sourceTraceId`.

1. **Unique-target pads.** The source disagrees with itself for 170 `LINE0` pads: each is listed in exactly one copper-bearing LINE's `PAD_TOP`/`PAD_BOT` array. One example is U2 pin 15 and C2B pin 2, which `LINE299` lists. Those pads follow that LINE for highlighting and navigation, and the connection panel shows a source-assignment conflict warning. Locator2 agrees for 168 of the 170. The two exceptions, R953D and R953F on `LINE142`, are listed in `QA_DATA.planeNets.uniqueTargetDisagreements`.
2. **Plane nets.** The adapter adds five virtual nets with no geometry of their own. Their LINE fragments join through the adapter's `canonicalTraceId` and `relatedTraceIds` hooks, so selecting any member selects the whole net. `PLANE:GND` is styled as ground.

| Plane net | Evidence | LINE fragments | LINE0 endpoints |
|---|---|---:|---:|
| `PLANE:GND` | Locator2 net 5; no source label identifies GND | 199 | 41 |
| `PLANE:VCC` | source label `VCC`, checked against Locator2 net 12 | 88 | 0 |
| `PLANE:+AV` | source label `+AV`, checked against Locator2 net 126 | 15 | 0 |
| `PLANE:+VID` | Locator2 net 116; Locator2 has a second, separate +VID net (489), so the label cannot be used | 11 | 0 |
| `PLANE:AUDIO` | Locator2 net 20; Locator2 has several separate AUDIO nets | 40 | 2 |

The owner decided on issue #56 that source labels are used where they identify the net, and Locator2 only where they do not. A LINE joins a plane by label only if no other meaningful label appears on it, and only if Locator2 puts every one of its pads on that plane's net. `LINE142`, which carries both VCC and `: A_12`, is refused by this guard and recorded in `labelConflicts`. A LINE joins a plane through Locator2 only if every one of its pads is on that net.

The remaining 42 `LINE0` endpoints stay isolated. 41 are vias in nets with no component, and one is an unlabelled VCC via. One more unlabelled VCC via sits on its own `LINE50`. The labels cannot reach these two VCC vias, so they stay outside `PLANE:VCC`. They are listed in `planes["PLANE:VCC"].locator2PadsOutsideGroup`.

Seven source LINEs put pads on more than one Locator2 net: `LINE142`, `LINE185`, `LINE309`, `LINE515`, `LINE803`, `LINE837` and `LINE843`. They are reported in `locator2SplitLines`; the source lines themselves are not altered. A split line joins a plane only when it has component pads on the plane's Locator2 net and each pad that is not sits on a Locator2 net with the same name that holds nothing but pads of this same line: most likely copper Locator2 could not follow through the inner layers. Those pads are listed in `planes[...].strayPads` and named in the plane's warning. Two lines qualify and join `PLANE:AUDIO` (issue #89), so AUDIO is one net: `LINE837` (FB301B pin 2; one via, two pads, on AUDIO net 482) and `LINE185` (C305 pin 1 and 11 other component pads; the CN4 and CN3 pin 3 shield pins at the top edge are each alone on AUDIO nets 31 and 89). The owner's manual testing found both (checks 20 and 21). The other five lines are not on a plane net.

The inner-layer copper itself is not drawn, and will not be: it serves no diagnostic purpose and would slow screen drawing. A plane net is a navigation aid: it does not establish physical continuity.

### Copper that no LINE lists (issue #89)

The source drawing has 6,724 copper paths on the top and bottom layers that no LINE lists, so they belong to no net and could never be selected. Most are the outer-layer copper pour, drawn as hatch lines; the rest are short tracks. The builder (`attach_orphan_copper` in `scripts/cd32_plane_nets.py`) attaches such a path to a plane net only if both hold:

- every sampled point of the path lies inside Locator2 copper of that plane's net, on the same layer;
- anything the path's ends touch (a pad, or copper that a LINE owns) is on that same plane.

6,022 paths are attached: 6,020 to `PLANE:GND` (2,541 top, 3,479 bottom) and 2 to `PLANE:AUDIO` (bottom). The rest are left unassigned and counted in `QA_DATA.planeNets.orphanCopper`: 692 lie in Locator2 copper of a net that is not a plane net, and 10 touch copper or a pad of another net. The attached paths are the plane's own `topCopper`/`bottomCopper` in `traces.js`, so selecting the plane highlights them and clicking one selects the plane. No geometry is created. Two bottom expansion-connector fingers are among them, so 80 top and 82 bottom fingers now hover, against 80 and 80 that the source LINEs map.

### Locator2 second source

- **Site:** [Locator2](https://locator2.reamiga.info/), board `cd32-rev-3`. Server software: [ChuckyGang/Locator2](https://github.com/ChuckyGang/Locator2).
- **Permission:** given by the site owner, John Hertell, by Facebook direct message on 16 December 2026, for use of Locator2's data in this project.
- **Snapshot:** `https://locator2.reamiga.info/api/boards/cd32-rev-3/geometry`, fetched 17 December 2026 (server `Last-Modified: Wed, 16 Dec 2026 20:25:15 GMT`). It is committed, xz-compressed and unmodified, as `docs/provenance/locator2/cd32-rev-3.geometry.json.xz`.
  - SHA-256 of the JSON: `0e8091b296b855a60218400e3f8b26596da4f6cabd6b267cbe313e0b358e60b5`
  - SHA-256 of the `.xz` file: `8e4b73733b8edc8c1c4ebabf6aa5bdf0548b43c2d687a288958d3e8cca3e04bd`
- **Use:** only the builder reads the snapshot, and it checks the JSON hash. The application makes no network requests; it receives only the resulting LINE and pad ID lists, generated into `adapter.js`.
- **Pad matching:** the builder fits a per-axis linear transform from 2,619 component pins that share a reference designator and pin number, and then matches every pad by position (x mm = 0.127 × x SVG; y mm = 0.127 × y SVG − 175.26). The median fit residual is 0.0003 mm. All 5,766 pads match a Locator2 pad or hole, the furthest at 0.011 mm, and the build fails if any pad does not.

## Reproducible generation

Run `python scripts/build_cd32_rev3.py` from the repository root. The builder reads the archive committed unchanged at `docs/provenance/CD32_REV3.7z`, a copy of the file in the pinned upstream commit, verifies its SHA-256, extracts the SQL dump, validates its structure and SVG references, and generates the six classic scripts under `data/cd32-rev3/`. It also reads the committed Locator2 snapshot (see above), which needs no network access. Its assertions fix the unique-target and plane-membership counts, the Locator2 split lines and the pad-match tolerance, so any change to the source or the snapshot stops the build.

For offline builder testing with an already-extracted SQL dump, run:

```sh
python scripts/build_cd32_rev3.py --sql /path/to/CD32_REV3.sql
```

The package preserves source rows. Board-specific conventions are handled only in `data/cd32-rev3/adapter.js`; the shared viewer does not know the SQL schema.
