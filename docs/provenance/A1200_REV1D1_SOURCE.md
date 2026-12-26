# A1200 Rev 1D.1 source data provenance

- Source repository: https://github.com/MrClump/Amiga-PCB-explorer-Custom
- Pinned source commit: 99438780fec17db029e924e88ed57f86008120b5
- Original repository: https://github.com/benur75/Amiga-PCB-explorer-Custom, by benur75; the source repository above is the owner's fork of it
- Licence: see [the licence table](LICENCES.md)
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

The upstream ReadMe.txt states that LINE1 always corresponds to GROUNDs, including all ground, video, audio and generic ground points. Workbench therefore normalises LINE1 to GROUND even though many per-pad SIGNAL labels say VIDEO.

The generated QA report records missing line rows, missing SVG click targets, incomplete pad arrays, component-index gaps and source nets without copper strokes. It does not fabricate trace geometry or component fingerprints.

## Source catch-all line LINE1345 (issue #82)

The LINE1345 row has every geometry field empty: no copper, flash, pad overlay or pad-target IDs. FULL_SET assigns 107 records to it, all vias, with blank or `null` signal labels. Matched by position against Locator2, 103 of them fall into 70 different Locator2 nets (GND 19, main VCC 6, and one or two on each of the rest), as the Locator2 audit (issue #99) recorded before this handling was added. LINE1345 is therefore a catch-all bucket, not a net, like the CD32 LINE0 null-copper sentinel. The [Locator2 audit report](../audits/locator2/a1200-rev1d1.md) now lists the isolated LINE1345 vias that sit on a Locator2 net with other pads, under "Isolated Workbench endpoints on Locator2 nets".

Workbench keeps `LINE1345` as each record's `sourceTraceId`, declares it in `PAD_LINE_INTEGRITY.nullCopperLines`, and never treats it as a net:

- **19 vias join GROUND (LINE1).** The builder reads the committed Locator2 snapshot (`docs/provenance/locator2/a1200-rev-1d1.geometry.json.xz`, used with its owner's permission) and matches pads by position with the shared matcher `scripts/cd32_plane_nets.py`. The Locator2 net that holds most of LINE1's pads (927 of 931 matched) is net 2, named GND. The 19 LINE1345 vias that match that net, including via #11869 (`click_BOT_11869`), are assigned to LINE1 for highlighting and navigation. The data-quality page lists them with the evidence, and the GROUND panel notes them. This is second-source evidence, not proof of physical continuity.
- **6 vias join `PLANE:VCC`** (issue #81). Locator2 places them on main VCC, net 5; see Inner-layer plane nets below.
- **The other 82 records stay isolated.** Each has its own trace, `NULL_PAD:<pad id>`, with empty geometry. Two of them, `click_TOP_5405` and `click_TOP_5407`, have no SVG click target. Locator2 places some of them on VIDEO or on nets that one other LINE holds; they are not reattached.

The builder stops if the LINE1345 row gains geometry, if the record count or kind changes, if Locator2's net for LINE1 is not a clear GND majority, or if the number of LINE1345 vias on it is no longer 19, or on main VCC no longer 6.

Three small A1200 lines without copper also have pads that Locator2 places on more than one net: LINE256 (2 pads), LINE282 (2 pads, on two separate Locator2 nets both named VIDEO) and LINE640 (3 records, no LINE row). They are listed in the Locator2 audit report and are not isolated.

## Inner-layer plane nets (issue #81)

The A1200 Rev 1D.1 is a four-layer board. Locator2 shows inner1 as GND and inner2 as mostly VCC, with areas for the FB401 output side of VCC, +12V and -12V. The AmigaPCB source contains the top and bottom copper and only a little of the inner copper (see below), so on `main` before this change the main VCC net was split into 173 Workbench nets, the FB401 output side into 3 and +12V into 4. Ground is not affected, because source `LINE1` already holds it.

**Inner-layer copper in the source (issue #71).** The source's Top and Bottom groups also hold 435 shapes with the class `draw2` (316 paths and 119 circles). They are not surface copper. All 44 of the longer Top paths that belong to a net lie on Locator2's inner2, among them the long -12V (`LINE902`) and +12V (`LINE552`) tracks, and ground copper on the Top side crosses over 90% of the length of those two. The shapes in no net were not matched to a layer. The original viewer drew this class in a darker colour and had an Inner layer option. The app hides it, because it is not on the surface; the source artwork and `LINE_DATA` are unchanged. 28 lines use 68 of the paths; no line lists the circles or the other paths. Each of those 28 has a note in the connection details that part of it is not shown.

The builder joins the fragments into virtual plane groups through the adapter's `canonicalTraceId` / `relatedTraceIds` hooks, as on the CD32 boards. It uses the shared resolver `scripts/cd32_plane_nets.py` and the committed Locator2 snapshot. Source records are not rewritten: every pad keeps its source line, and each member line keeps its own geometry. The owner decided the evidence on issue #81: source labels first, checked against Locator2, with Locator2 used only where a label cannot decide.

| Group | Name | Evidence | Member lines | Catch-all vias |
|---|---|---|---:|---:|
| `PLANE:VCC` | VCC | Source label `VCC`, checked pad by pad against Locator2 net 5. `LINE157`, a single unlabelled via, joins because Locator2 puts it on net 5. | 172 | 6 |
| `PLANE:VCC_FB401` | VCC (after FB401) | Locator2 net 27, because its pads carry the same `VCC` label as the main net | 3 | 0 |
| `PLANE:+12V` | +12V | Source label `+12V`, checked against Locator2 net 6 | 4 | 0 |

- **The two VCC nets are kept apart.** Ferrites FB401A and FB401B separate them. Their input pins (pin 1) are on main VCC, on `LINE891` and `LINE1119`; their output pins (pin 2) are on `LINE558`, in `PLANE:VCC_FB401`. Every pin of both ferrites is labelled `VCC`, so the label alone would merge the two nets. For repair work they are different nets, because a ferrite can fail open. The FB401 group is resolved first, so the VCC label cannot claim its lines.
- **Lines refused by the label guard.** `LINE510` (CN12 pin 1 on both sides and C591 pin 2) and `LINE127` (a single via) are labelled `VCC`, but Locator2 puts them on three other small nets also named VCC (794 and 958; 255), with no inner-layer copper. They stay out of the group and are listed on the data-quality page.
- **Each group matches its Locator2 net exactly.** The builder stops unless every matched Locator2 pad of each net is in its group, and unless the group sizes, the unlabelled lines, the catch-all vias and the refused lines are as listed here.
- VPP and -12V are not grouped. -12V is a single source line. VPP is split into four pieces, but has no inner-layer copper in Locator2; it is tracked with the other split signal nets in issue #101.
- The inner-layer copper is not drawn. The groups are for selection and highlighting, and do not establish physical continuity.

## Connectivity-check allowances (issue #83)

`scripts/check_connectivity.py` fails a pad whose FULL_SET line differs from a LINE whose pad-target list names it, unless the board declares it. The builder declares these in the adapter's `CONNECTIVITY_ALLOWANCES` line; the report is `docs/audits/connectivity/a1200-rev1d1.md`.

| Finding | Reason |
|---|---|
| `LINE166:click_TOP_4880` | TP1 pin 10 (top). FULL_SET puts it on LINE1 (GROUND), but LINE166's pad-target list also names it. LINE166 has no FULL_SET records, and Locator2 places the pad on its GND net, so LINE166's list is the source error. The pad stays on LINE1. |
| `LINE166:click_BOT_11905` | TP1 pin 10 (bottom). Same source error as the top pad: LINE166's pad-target list names a LINE1 (GROUND) pad that Locator2 places on GND. The pad stays on LINE1. |

## Rebuilding

Install the pinned build dependency with python -m pip install -r requirements-build.txt (py7zr==1.1.4), then run python scripts/build_a1200_rev1d1.py. The script reads the archive committed unchanged at docs/provenance/A1200_REV1D1.7z, verifies its SHA-256, extracts the SQL dump and rebuilds the static offline package.

## P1 expansion edge connector

The A1200 P1 150-pin trapdoor expansion connector is not represented by ordinary COMPONENT / FULL_SET pad records in the pinned source database. Its contacts are represented as horizontal copper paths in the SVG and are indexed through the corresponding LINE records.

The verified path signature is X=1984 to X=2054, on a 10-unit Y pitch from 762.4 to 1522.4. The pinned artwork contains 140 matching paths: 67 top-copper and 73 bottom-copper paths, covering 75 distinct contact positions and 128 distinct nets. Two positions have no copper path in either side's source data. The adapter uses this signature only to enable hover preview on P1; ordinary copper paths remain click-only.

The outline that masks the artwork follows the source's own edge lines round the connector (issue #217). The tab starts at y 753, so pins 149 and 150 (y 762.4) are inside it: the source draws two edge lines across the top of the tab, at y 753 and y 769, and only the first clears those two fingers. The key slot, y 1261.2 to 1273, is cut out.

The source has no solder-mask opening over the fingers, either in the database or in the solder-mask Gerber files made from the same artwork (https://github.com/MrClump/Amiga-1200-Rev-1D1, commit d04f7048d23e3543c72e9c2c62d7bb236e52d279). The owner, who has a Rev 1D.1 board, asked for them to look like contacts. The builder therefore adds 150 shapes, `contact_TOP_2` to `contact_TOP_150` and `contact_BOT_1` to `contact_BOT_149`, each generated from its finger's own copper path. They change the appearance only: the pointer passes through them to the copper, and each lights up with its finger's line. Ten fingers have no line in the source, so their contacts do not light up: Top 2, 4, 6, 8, 84, 88, 108 and 110, and Bottom 29 and 49.
