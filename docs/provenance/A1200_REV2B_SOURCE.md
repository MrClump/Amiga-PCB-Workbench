# Amiga 1200 Rev 2B (`a1200-rev2b`) source provenance and audit

Tracking issue: [#28 — Add A1200 Rev 2B](https://github.com/MrClump/Amiga-PCB-Workbench/issues/28).

## Source files

- **Source repository:** [MrClump/Amiga-PCB-explorer-Custom](https://github.com/MrClump/Amiga-PCB-explorer-Custom), a fork of benur75's project of the same name, at commit `99438780fec17db029e924e88ed57f86008120b5`, file `db/A1200_REV2B.7z` (Git blob `43cc054ded97acfd4d01ad22be08d25962438595`).
- **Revision:** the top silkscreen reads "CHANNEL Z / A1200 REV 2B", and the artwork's own revision marker is `A1200_REV2B`.
- **Author and licence:** benur75 is the author of the archive. The artwork in it is Chris's, from the original Amiga PCB Explorer, and is shared under CC BY-SA 4.0. benur75's additions have no formal licence; the ReadMe says "You can use it, improve it, change it." See [the licence table](LICENCES.md).

| File | Size | SHA-256 |
|---|---:|---|
| `docs/provenance/A1200_REV2B.7z`, unmodified | 1,255,845 bytes | `ecf4677824eca05e4bcd1c1ea32664de6c124781d5d1084b148ec6adef5a63d0` |
| `A1200_REV2B.sql`, the only file in it | 10,214,127 bytes | `2af981d340c72c52f215cf52cf6e6eaf7dde5ded648205738220a28490166815` |

### Second sources

- **Locator2 snapshot:** `docs/provenance/locator2/a1200-rev-2b.geometry.json.xz`, downloaded by the owner on 24 December 2026. Hashes and permission are in [the snapshot list](locator2/README.md). The builder and the audits read it.
- **Locator2 board archive:** `a1200-rev-2b.locator2.zip` (2,542,617 bytes, SHA-256 `af6a3644a058eedcbdb6eaa6cf33449463a0e89944e6ff1a667e0661d751c765`), supplied by the owner the same day. It holds Gerber files for all four copper layers, drill data, a netlist and a schematic. It was used as evidence only. **It is not in this repository**, because it includes a schematic from amigawiki.org that may not be ours to share, and nothing in the build reads it.
- **Schematic:** the PDF in that archive, titled `A1200_R2`. It does not name Rev 2B, so it is supporting evidence.

These are not independent of each other. The archive's netlist says it was "made from an Amiga PCB Explorer database", the same family as our source, and its pad positions are identical to ours. Its notes say the files may have been "redrawn or patched to make the nets come out right".

## Contents

| Source data | Count |
|---|---:|
| Components | 704 |
| Pad and via records | 8,146 (4,640 top, 3,506 bottom; 4,283 are vias) |
| `LINE` records | 938 (`LINE0` is empty and has no pads) |
| Artwork elements with an ID | 54,147, none repeated |
| Pads without artwork, or references that do not resolve | 0 |

The builder stops if any of these, or any count or correction below, changes.

## Conventions

- **Ground:** the source's ReadMe says that `LINE1` is always ground, including video and audio ground.
- **Outline:** no single path covers the whole board edge, but the source's edge lines (stroke width 20) on the two sides close it between them. The builder checks every edge of the outline against them. The right-hand section reaches x 3103. The trapdoor connector tab starts at y 753 and includes pins 149 and 150. The fit view is the outline plus 50 units on every side. The owner approved the outline and spacing on 24 December 2026.
- **Trapdoor connector:** unlike on the Rev 1D.1, the fingers are pad records: `P1A` has 74 on the top and `P1B` 75 on the bottom. No finger geometry is declared. They have the class `pads`, not `pads_click`, so this board asks the shared Locator2 matcher for them by ID.

## Corrections

The owner approved each of these on 24 December 2026. Source records are never rewritten: every pad keeps its source line as `sourceTraceId` and its label as `sourceSignal`. The adapter makes the change, the connection details explain it, and the data-quality report lists it.

| What | Source | Shown as | Evidence |
|---|---|---|---|
| Trapdoor pins 10, 20, 30, 40, 50, 60, 70, 80, 102, 120 and 140 | `LINE1` (GROUND), labelled `VCC` | VCC | Each finger's copper belongs to a VCC line. Locator2 and the schematic agree. |
| Trapdoor pin 91 | `LINE252` (`_DS`) | `LINE589` (`_AS`) | Its copper belongs to `LINE589`. Locator2 and the schematic agree. |
| Trapdoor pin 135 | `LINE551` (`_WIDE`) | `LINE842` (`_ZORRO`) | Its copper belongs to `LINE842`. Locator2 and the schematic agree. |
| Trapdoor pins 1–8, 84, 87, 88, 95, 107–110 and 113 | `LINE1` (GROUND), no label | Not connected (N/C) | No track or via joins the finger, and it has no hole. Locator2 has no name for them and does not put them on ground. The schematic marks the last nine as not connected; it names pins 1–8 A31–A24. |
| The via beside C214 (`click_TOP_7896`, `click_BOT_14043`) | `LINE1` (GROUND) | `LINE768` (`MONO`) | The only tracks that touch it, on both sides, are `MONO`. |
| R205 pin 1 and its via (`LINE903`) | A separate net, `N$38134` | GROUND | The same two tracks are listed by `LINE903` and `LINE1`. They run on to R656 pin 2 and R652 pin 2, which are on `LINE1`. The schematic grounds all three pins. |
| C2A pin 2 and its via (`LINE141`) | No label | VCC | The archive's inner VCC layer connects to the via, and the schematic shows C2A as a supply capacitor. |
| The via above U30 (`click_TOP_8084`, `click_BOT_14231`) | `LINE1` (GROUND), no label | VCC | A via in the same place on the Rev 1D.1 is labelled VCC, and the archive's inner VCC layer connects to it. **Still to be checked on a real board:** [#113](https://github.com/MrClump/Amiga-PCB-Workbench/issues/113). |
| R954C | Named `R954C Resistor 1kΩ Pin`, with a blank parts-list row | `R954C`, Resistor 1kΩ | The description ran into the name. The schematic shows R954C as 1K. |

### VCC (`PLANE:VCC`)

The A1200 has four copper layers, and the source has only the outer two and a little inner artwork, so VCC is split into many `LINE` fragments. As on the Rev 1D.1 ([#81](https://github.com/MrClump/Amiga-PCB-Workbench/issues/81)), one virtual net joins them: 169 lines labelled `VCC`, checked pad by pad against Locator2 net 14, and `LINE141` above. It holds 606 records.

- **`LINE639` stays separate**, as "VCC (after FB401)". It is the output side of ferrites FB401A and FB401B, whose inputs are on `LINE435` and `LINE846` in the main net. A ferrite can fail open, so for repair work they are different nets.
- **`LINE34` stays on its own.** It is a single via labelled `VCC`, and Locator2 shows nothing connected to it.
- +12V (`LINE599`) and -12V (`LINE542`) are each one source line and need no joining.

### Connectivity-check allowances

`scripts/check_connectivity.py` compares each pad's source line with the source's own line lists, so it finds the four mismatches below whatever the adapter does. Each is resolved by a correction above and declared in the adapter's `CONNECTIVITY_ALLOWANCES`.

| Finding | Reason |
|---|---|
| `LINE768:click_TOP_7896`, `LINE768:click_BOT_14043` | The via beside C214, shown on `MONO`. |
| `LINE903:click_BOT_13182`, `LINE903:click_BOT_13183` | R652 pin 2 and R656 pin 2. Both lines list the same tracks, and `LINE903` joins GROUND. |

## Differences from Locator2

All 8,146 pads match by position, the furthest 0.0007 mm apart. The builder compares every net and stops unless the differences are exactly the ones it lists, each with its reason, in the data-quality report:

- **Hidden inner copper:** the snapshot lacks it, so it splits `LINE639`, `LINE599`, `LINE542` and 23 signal lines. Most of its inner VCC layer is there, but the areas for these nets are empty. All 68 hidden tracks that belong to a source line run through those empty areas.
- **Small cuts:** the archive's artwork has small cuts at 16 vias, 13 on the outer layers and three on the inner ones. They separate copper that the source artwork joins, for example at the `MONO` via, R205 and C2A.
- **Board-edge marks:** thin marks cross the trapdoor fingers and join neighbouring pins. The snapshot therefore puts pins 48, 49, 52, 53, 147 and 148 on a neighbour's net, and joins the unconnected pins 1 and 3, and 2 and 4. The source and the schematic keep them apart, so nothing was changed.
- **Ground:** the snapshot splits `LINE1` into many pieces that it cannot trace to the main ground plane.

## Gaps in the source

- **Trapdoor pin 150** has a click target but no pad record, so it cannot be selected. Its copper is on `LINE542` (-12V). No record was added.
- **Hidden inner-layer artwork:** 420 shapes have the class `draw2` (317 tracks and 103 circles). The app hides them ([#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71)). 26 lines use 68 of the tracks, and their connection details say so.
- **Unlisted copper:** 1,177 of 24,293 outer copper shapes belong to no line, so they are drawn but cannot be selected.
- **Click targets without a record:** 39, including pin 150.
- **Parts list:** 24 parts have pads but no row: `MT1`–`MT7`, `P1A`, `P1B`, `R205`, `TP9` and `V1`–`V14` without `V3`. They are added from their pad records alone. Five parts have incomplete footprint artwork.
- **Lines without tracks:** 99.

Source-data notes are not proof of a physical fault or of continuity.

## Rebuilding

```sh
python -m pip install -r requirements-build.txt
python scripts/build_a1200_rev2b.py
node docs/testing/a1200_rev2b_package_smoke_test.js .
```

The builder needs no network. CI rebuilds the package and fails if it differs from the committed one.
