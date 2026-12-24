# Amiga 4000D Rev 2 (`a4000d-rev2`) source provenance and audit

Tracking issue: [#31 — Add A4000D Rev 2](https://github.com/MrClump/Amiga-PCB-Workbench/issues/31).

## Source files

- **Source repository:** [MrClump/Amiga-PCB-explorer-Custom](https://github.com/MrClump/Amiga-PCB-explorer-Custom), a fork of benur75's project of the same name, at commit `99438780fec17db029e924e88ed57f86008120b5`, file `db/A4000D_REV2.7z` (Git blob `62831052fe6acc09efd4821e90953517d52ea74f`).
- **Revision:** the top silkscreen reads "COMMODORE A4000 REV 2", with PCB assembly 364837, fabrication drawing 364838 and schematic 364836. The artwork's own revision marker is `A4000D_REV2`.
- **Author and licence:** benur75 is the author of the archive. The artwork in it is Chris's, from the original Amiga PCB Explorer, and is shared under CC BY-SA 4.0. benur75's additions have no formal licence; the ReadMe says "You can use it, improve it, change it." See [the licence table](LICENCES.md).

| File | Size | SHA-256 |
|---|---:|---|
| `docs/provenance/A4000D_REV2.7z`, unmodified | 1,495,026 bytes | `d55b988c1bce136af85767e95b1f10832da64b0631a81e04dc65058550a68eae` |
| `A4000D_REV2.sql`, the only file in it | 12,802,294 bytes | `a0dcfee8056d78f064c626c700ffe73fafaf85f04b99fc504d1a95c4fcfeaf79` |

### Rev B inner planes

The source has no inner planes. Three files of a Rev B Gerber set supply them. They are committed unmodified in `docs/provenance/a4000d-rev-b/`, with the owner's approval.

- **Repository:** [MrClump/Amiga-4000D-Rev-B](https://github.com/MrClump/Amiga-4000D-Rev-B), a fork of [aliastra/Amiga-4000D-Rev-B](https://github.com/aliastra/Amiga-4000D-Rev-B), whose author converted the files, at commit `df6ada53efd15d95348455ce8302b40092d0e4f1`. Its README says the files were "converted from SVG data at amigapcb.org". It has no licence file.

| File | Size | SHA-256 |
|---|---:|---|
| `A4000D_RevB_GND.gbr`, the ground plane | 147,292 bytes | `9a699268a898edb83b75c484ed442a4330ecf4fb8db43bee471a64400e8bc2cc` |
| `A4000D_RevB_OVV_VCC.gbr`, the +5V plane | 186,111 bytes | `5c46b439dfc226c8bf22cb8fbe521c4d9c4e04757db2d7a0d303cf8b1ec85729` |
| `A4000D_RevB_drill.drl` | 52,183 bytes | `817d01a265893fa82ba1f6bf8bcfb903e6d98a3bdf05d1b7c68c17ff61cf2cdd` |

### Other evidence

- **Locator2 snapshot:** `docs/provenance/locator2/a4000d-rev-b.geometry.json.xz`, downloaded by the owner on 24 December 2026. Hashes and permission are in [the snapshot list](locator2/README.md). The builder compares it and takes no net from it.
- **Locator2 board archive:** `a4000d-rev-b.locator2.zip` (2,884,266 bytes, SHA-256 `8309b7580c46eca6ba29a7289fb152d86bee30a69d0671cde0af800094979aed`), supplied by the owner the same day. It holds a netlist, a schematic and the same Gerber set with changed copper layers. It was used as evidence only. **It is not in this repository**, because the schematic is marked "for private use only", and nothing in the build reads it.
- **Schematic:** the PDF in that archive, Commodore drawing 364836 Rev B, redrawn by amigawiki.org.

These are not independent of each other. The archive's netlist says it was "made from an Amiga PCB Explorer database", and it repeats our source's nets exactly. Its notes say its files may have been "redrawn or patched to make the nets come out right". The ground plane shows this: 150 pads that the original Rev B plane isolates were joined to ground in Locator2's copy, which matches the source's list. So the builder uses the original plane.

## Rev 2 and Rev B

The two are almost the same board, and Rev 2 is also known as Rev B. They are not identical:

- **U700 pin 11** is on `_DSACK0` here, by a short track and a via (`LINE881`). The Rev B Gerber set and schematic have it on `_CCS`. The source is kept, and the connection details say so.
- **Holes:** 3,994 of the 4,001 holes with pads match the Rev B drill file. The other seven are unlabelled vias in ground copper.
- **Outer ground copper:** the source draws it. The Rev B set and Locator2 have none.

The inner planes therefore come from a very similar board, not from the same source. Every line with the label `GROUND`, `+5V`, `+AVID` or `AUDIO` joins the plane that its label names, with no exceptions.

## Contents

| Source data | Count |
|---|---:|
| Components | 773 |
| Pad and via records | 10,989 (6,239 top, 4,750 bottom; 5,788 are vias) |
| `LINE` records | 1,054 (`LINE0` is empty and has no pads) |
| Artwork elements with an ID | 70,533, none repeated |
| Pads without artwork, or references that do not resolve | 0 |

The builder stops if any of these, or any count or correction below, changes.

## Conventions

- **Orientation:** the source draws the board on its end, with the rear connectors at the top. At the owner's request the app shows it a quarter turn clockwise (`rotation: 90` in the adapter), so CN651 is along the bottom of the screen on both sides. The committed data, and every coordinate in this document, are as in the source.
- **Ground:** the source's ReadMe says that `LINE1` is always ground. It has 1,545 records and lists no geometry.
- **Outline:** the top side's own closed board-edge line, with the notches for the audio sockets CN402 and CN403. The fit view is its bounding box plus 50 units on every side. The outlines of those two sockets overhang the edge and are clipped, by the owner's decision of 24 December 2026.
- **Connectors:** all are ordinary pad records, so no finger geometry is declared.
- **Closing tag:** the artwork leaves out its final `</svg>`, which the builder adds.

## How the inner planes are read

Both planes are drawn as negatives: what is drawn is where there is no copper. A hole that does not join a plane has a round clearance dot centred on it. In these files the dot is within 0.0002 inch of the centre, or there is none within 0.04 inch, so the test is not a matter of judgement. The ground plane has two separate areas for `AUDIO`, and the +5V plane has one for `+AVID`. The builder follows their outlines.

| Net | Source lines | Records | Lines without the label |
|---|---:|---:|---|
| GROUND (`LINE1` and the lines that join it) | 19, besides `LINE1` | 1,222 | see below |
| `PLANE:+5V` | 42 | 939 | `LINE117`, `LINE833`, `LINE894` |
| `PLANE:+AVID` | 7 | 31 | `LINE609` |
| `PLANE:AUDIO` | 13 | 54 | `LINE151` |

`AUDIO` is the audio ground. Nothing in the artwork joins it to GROUND, so it is a net of its own. `LINE151` joins its two areas.

## Corrections

The owner approved each of these on 24 December 2026. Source records are never rewritten: every pad keeps its source line as `sourceTraceId` and its label as `sourceSignal`. The adapter makes the change, the connection details explain it, and the data-quality report lists it.

| What | Source | Shown as | Evidence |
|---|---|---|---|
| 12 short tracks from ground pads: `LINE99`, 102, 105, 108, 109, 111, 113, 116, 118, 135, 137 and 158 | Lines of their own | GROUND | Each via joins the ground plane, and the source labels the pads `GROUND`. |
| `LINE92`, `LINE95`, `LINE96`, `LINE110` and `LINE309` | Unlabelled vias and short tracks | GROUND | Each via joins the ground plane. |
| U460 pin 26 (`LINE369`) and J500 pin 1 (`LINE97`) | `VIDEO` | GROUND | Both join the ground plane, and the schematic grounds both. Locator2's copy isolates them. |
| 191 pads (364 records) | `LINE1` (GROUND) | Not connected (N/C) | No track, via or ground copper touches them, and the ground plane has clearance around every one that has a hole. |
| `LINE117`, an unnamed pad and its via | `_CWE` | +5V | The via joins the +5V plane, and nothing joins it to the rest of `_CWE` (`LINE673`). |
| One of two rows named `C456` | `C456` | `C456B` | Its outline is at the pads of `C456B`. |

**The 191 unconnected pads.** 61 are named pins: 23 on CN651, 11 on CN300, 7 on CN900, 6 on CN600 and 14 on other parts. Many have a signal name of their own, such as `_ECS`. The schematic was checked for CN651 only: it marks 18 of those pins as unconnected and gives five a CPU signal, never ground. The other 130 have no part name. The top and bottom pads of one hole are one endpoint.

### Connectivity-check allowances

`scripts/check_connectivity.py` finds 14 pads that are on `LINE1` but are also listed by one of the 12 short tracks above. They are pins of C891, C460E, C460B, C460A, C406H, C178, R511, C455, C704, C460F, EC978, R173, R171 and R510. The adapter joins those lines to GROUND, and each pad is declared in its `CONNECTIVITY_ALLOWANCES`.

The same report shows Locator2's ground going from 13 pieces to 301. That is not a new fault: 300 of the pieces are the N/C records of the 150 pads that only Locator2's changed ground plane joins.

## Copper that no line lists

14,301 of the 31,222 outer copper shapes belong to no source line. Most are the outer ground copper, drawn as wide hatch lines. Locator2 has no such copper, so the method used on the CD32 boards cannot work here. The owner approved this one instead: shapes that touch each other form a group, and a group joins a plane net only if it touches confirmed pads or lines of that net and nothing else.

| Result | Shapes |
|---|---:|
| Shown on GROUND | 12,809 |
| Shown on +5V | 120 |
| Touches no pad and no listed copper | 556 |
| The pads of unconnected pins | 364 |
| Touches more than one net, or a net that is not a plane | 304 |
| Touches only ground pads that the Rev B plane does not confirm | 148 |

Two shapes must overlap by one artwork unit (0.127 mm) to count as touching. The source draws some hatch lines wide enough to graze a neighbouring track, and those groups are left out rather than guessed at.

## Differences from Locator2

10,969 of the 10,989 pads match by position, the furthest 0.076 mm apart. The other 20 are the 14 pads of the seven vias that Rev B does not have, and six pads that the snapshot draws in a different shape. The builder compares every net and stops unless the differences are exactly the ones it lists, each with its reason, in the data-quality report. Apart from the corrections above and U700 pin 11, only the audio sockets differ: their pins have a pad on each side of the board edge, which the source treats as one net.

## Gaps in the source

- **Hidden inner-layer artwork:** 459 shapes have the class `draw2` (252 tracks and 207 circles). The app hides them ([#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71)). They match tracks on the Rev B +5V layer. 87 lines use 172 of them, and their connection details say so.
- **Seven vias not in Rev B:** five are on `LINE1` and stay there. `LINE93` and `LINE94` are lines of their own inside ground copper, and are not joined to it.
- **Single pads with another line's label and no track:** `LINE39` (`_BHS`), `LINE40` (`CIADR_10`), `LINE41` (`_KBCLK`), `LINE42` (`A_2`) and `LINE98` (`N$54461`). They stay on their own.
- **Click targets without a record:** 33.
- **Parts list:** 11 parts have pads but no row: `CN350`, `MT1`–`MT9` and `R992`. They are added from their pad records alone. `C211B`, `L500` and `U300` have a row but no pads.
- **Lines without tracks:** 97, besides `LINE0` and `LINE1`.
- **Oversized pads:** a few two-circle pads are drawn large enough to overlap neighbouring tracks of other nets, for example at 1619, 714. This is how the source draws them, not a connection.

Source-data notes are not proof of a physical fault or of continuity.

## Rebuilding

```sh
python -m pip install -r requirements-build.txt
python scripts/build_a4000d_rev2.py
node docs/testing/a4000d_rev2_package_smoke_test.js .
```

The builder needs no network. CI rebuilds the package and fails if it differs from the committed one.
