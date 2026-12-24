# Amiga 4000T Rev 4 (`a4000t-rev4`) source provenance and audit

Tracking issue: [#27 — Add A4000T Rev 4](https://github.com/MrClump/Amiga-PCB-Workbench/issues/27).

## Source files

- **Source repository:** [MrClump/Amiga-PCB-explorer-Custom](https://github.com/MrClump/Amiga-PCB-explorer-Custom), a fork of benur75's project of the same name, at commit `99438780fec17db029e924e88ed57f86008120b5`, file `db/A4000T_REV4.7z` (Git blob `b546b774a7c3853bdd3f0185293abc93e4995e64`).
- **Revision:** the top silkscreen reads "A4000T Rev 4", with artwork 365148, schematic 365149, assembly 365150 and fabrication 365151.
- **Author and licence:** benur75 is the author of the archive. The artwork in it is Chris's, from the original Amiga PCB Explorer, and is shared under CC BY-SA 4.0. benur75's additions have no formal licence; the ReadMe says "You can use it, improve it, change it." See [the licence table](LICENCES.md).

| File | Size | SHA-256 |
|---|---:|---|
| `docs/provenance/A4000T_REV4.7z`, unmodified | 2,090,676 bytes | `af8056a8ff70e95867cd6dea0476498ef81406e8a0c0712e94f82cef03b89bdd` |
| `A4000T_REV4.sql`, the only file in it | 18,106,563 bytes | `38898242263d610e405eb8f20d6d6577bfa7aabedae53faafc61690c5149f462` |

### Other evidence

- **Locator2 snapshot:** `docs/provenance/locator2/a4000t-rev-4.geometry.json.xz`, fetched on 24 December 2026. Hashes and permission are in [the snapshot list](locator2/README.md). The builder compares every net with it. It also uses it as a second condition for ground copper (see below), and takes no net from it alone.
- **Gerber set:** [MrClump/Amiga-4000T-Rev4](https://github.com/MrClump/Amiga-4000T-Rev4) has Gerber files of the same board. They were used during the audit to identify the inner layers. **They are not in this repository**, and nothing in the build reads them. The reason is under "How the ground plane is read".

These are not independent of each other. The Gerber set and Locator2's board both come from the same family of artwork as the source, so agreement between them is not separate proof.

## Contents

| Source data | Count |
|---|---:|
| Components | 745 |
| Pad and via records | 12,715 (7,208 top, 5,507 bottom; 5,236 are vias) |
| `LINE` records | 1,599 |
| Artwork elements with an ID | 106,422, none repeated |
| Pads without artwork, or references that do not resolve | 0 |

The builder stops if any of these, or any count or correction below, changes.

## Conventions

- **Ground:** `LINE1` is ground. It has 1,209 records and lists no geometry.
- **Outline:** both sides have the same closed rectangle, x 100 to 2600 and y 50.5 to 2653.1. The fit view is that plus 50 units on every side. Crop marks and frame lines outside it are clipped.
- **Connectors:** all are ordinary pad records, so no finger geometry is declared.
- **Closing tag:** the artwork leaves out its final `</svg>`, which the builder adds.

## The four views

The source stores the two inner signal layers with the outer sides, under the class `draw2`. The builder moves them, unchanged, to layers of their own. They are not hidden, as they are on the A1200, A4000D and CD32 boards ([#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71)).

- **Which layer is which:** in the source, the top side's `draw2` artwork is Inner 1 and the bottom side's is Inner 2. Every track point sampled matched the Gerber files `in1` and `in2` respectively.
- **Tracks:** 1,215 on Inner 1 and 1,288 on Inner 2 belong to a source line, and light up with its net.
- **Pads:** the source draws inner pads but gives them no record. Each of the 4,774 plated holes that has a record on an outer side and an inner pad centred on it gets a record on each inner layer, 9,548 in all. It copies the hole's own component, pin and net. Their IDs start `click_IN1_` and `click_IN2_`.
- **Not shown:** the ground and supply planes. The source has them only as clearances, described next.

## How the ground plane is read

The source holds its ground plane as a negative: 4,386 circles with IDs starting `flash_GND_`, which the app draws in the board colour. Each is a clearance round a plated hole that does not join the plane. A hole without one joins it.

- **577 of the 4,781 plated holes have no clearance.** 569 join GROUND and 8 join AUDIO, which has a separate area of the plane. The source draws the edge of that area.
- **The Gerber copy is not used.** The Gerber set's ground plane was converted from this same artwork, and lost some of the clearances. Every hole that it shows with a gap also has a clearance in the source. The reverse is not true: 314 holes have a clearance in the source but solid copper in the copy. So the source is the better evidence, and the copy adds nothing.
- **There is no evidence for the +5V plane.** The source also has 4,386 circles starting `flash_VCC_`, but they are an exact copy of the ground ones. +5V is joined from the source's labels instead.

## Corrections

The owner approved the method on 24 December 2026. Two results changed when the source's own plane was read; they are marked *. Source records are never rewritten: every pad keeps its source line as `sourceTraceId` and its label as `sourceSignal`. The adapter makes the change, the connection details explain it, and the data-quality report lists it.

| What | Source | Shown as | Evidence |
|---|---|---|---|
| 287 short lines | Lines of their own | GROUND | Each has a hole that joins the ground plane. |
| 53 lines labelled `+5V` | 53 separate lines | `PLANE:+5V` | The label, checked against Locator2. |
| 13 single vias | Lines of their own | `PLANE:+5V` | Each shares a hole with a pad of one of those 53. |
| 44 signal lines | Lines of their own | The net at the other end of the hole | Each shares a plated hole with one other net, and nothing disagrees. |
| 125 vias (226 records) * | `LINE1` (GROUND) | Not connected (N/C) | No track, via or ground copper touches them. 100 have a hole, and each has clearance in the source's ground plane. The other 25 have no hole. |
| C163B pin 2 | `LINE1` | -5V (`LINE1540`) | The two pads are labelled the wrong way round. The tracks show which is which. |
| C165A pins 1 and 2, and the via at pin 2 | `LINE1`; `LINE768` | POWER_GOOD (`LINE768`); GROUND | The same, on this part. |
| The via of U300 pin 6 | `LINE1` | `_DSACK0` (`LINE1466`) | Its other end is on that net, and its hole has clearance in the ground plane. |
| The bottom ends of three pins of CN160 | `LINE1` | `PLANE:+5V` | The top ends are labelled `+5V`. |

\* The approved proposal was to read the Gerber copy, to show 150 via records as unconnected, and to leave another 76 records (38 vias) on GROUND with a note, because the copy has solid copper there. The source has a clearance round each of those 38, so they follow the same rule as the rest.

19 surface pads on `LINE1` have no hole. Ground copper touches every one, so they stay on GROUND.

### Kept apart on purpose

- **Oversized pads:** the source draws a second, larger pad on U600 pin 19, U156 pin 8 and U590 pin 16. Each overlaps neighbouring pins or tracks. Locator2 joins those nets; the app keeps them apart, as their labels say.
- **Click targets:** some of the source's invisible click targets lie over the middle of another pad's own. Five have no record, so a click on the pad selected nothing: vias at `click_TOP_11703`, `click_TOP_14282` and `click_BOT_36147`, and a pad of MT12. The other three are the oversized pads, which took clicks meant for U600 pins 18 and 20, U590 pin 15 and U156 pin 9. The builder puts these eight underneath the others. The drawing is unchanged.
- **Lines in two pieces:** `LINE561`, 1052, 1074, 1130, 1252, 1361, 1412 and 1512 each have two pieces that nothing in the artwork joins. The source's one line is kept, with a note.

### Connectivity-check allowances

`scripts/check_connectivity.py` finds three pads that are on one line but are also listed by another. They are the capacitor pads above and their via. Each is declared in the adapter's `CONNECTIVITY_ALLOWANCES`.

The same report shows Locator2's ground still in 77 pieces. That is not a fault: 76 are the records of the 38 vias that only the Gerber copy, and so Locator2, joins to ground.

## Copper that no line lists

27,066 of the 45,960 outer copper shapes belong to no source line. Most are the lines that fill the ground areas. Shapes that touch each other form a group. A group is shown on GROUND only if it touches confirmed ground, touches no other net, and is ground in Locator2 too.

| Result | Shapes |
|---|---:|
| Shown on GROUND | 19,498 |
| Touches no pad and no listed track | 5,107 |
| Touches ground and another net | 1,326 |
| Touches only ground, where Locator2 does not have ground | 206 |

Of the other 929, one is the track of `_DSACK0` from U300 pin 6 to its via, and 928 are the shapes of pads and vias. Shapes that are not on a net are drawn but cannot be selected.

## Differences from Locator2

All 12,715 pads match by position, the furthest 0.089 mm apart, so it is the same board. The builder compares every net and stops unless the differences are exactly the 17 it lists, each with its reason, in the data-quality report. They come from the corrections, the oversized pads and the two-piece lines above.

## Gaps in the source

- **Ground and supply planes:** not drawn in the inner views, as explained above.
- **Inner-layer marks:** 13 shapes on Inner 1 and 12 on Inner 2 belong to no hole with a record. They are drawn and cannot be selected.
- **Click targets without a record:** 590. One is the top pad of CN752 pin 63; its bottom pad has a record.
- **Parts list:** 22 parts have pads but no row: `CN165`, `CN500`, `CN511`, `CN521`–`CN523` and `MT1`–`MT16`. They are added from their pad records alone. Six rows have no pads: `L460`, `RESETSW`, `SCSI_IDE_LED`, `SPKR`, `SPKR_LED` and `SPKR_SW`.
- **Nets without any copper:** 216.

Source-data notes are not proof of a physical fault or of continuity.

## Rebuilding

```sh
python -m pip install -r requirements-build.txt
python scripts/build_a4000t_rev4.py
node docs/testing/a4000t_rev4_package_smoke_test.js .
```

The builder needs no network. CI rebuilds the package and fails if it differs from the committed one.
