# Amiga 2000 EATX Rev 3.1 (`a2000-eatx-r31`) source provenance and audit

Tracking issue: [#166 — Add Amiga 2000 EATX Rev 3.1](https://github.com/MrClump/Amiga-PCB-Workbench/issues/166).

## Board identity

The Amiga 2000 EATX is jasonsbeer's open-source Amiga 2000 motherboard in the EATX format. It is a new design based on the Commodore B2000-CR, not a Commodore board, and not the board in the app as **Amiga 2000 Remake — Rev 1.7**. The app shows it as **Amiga 2000 EATX — Rev 3.1**.

- **Upstream:** [jasonsbeer/Amiga-2000-EATX](https://github.com/jasonsbeer/Amiga-2000-EATX), file `2000EATX-KiCAD-R31/2000ATX.kicad_pcb`, commit `dfde4574396919e9cc51f5079ef054e4de3b9a07` (2024-06-02).
- **Revision:** the KiCad title block reads "Amiga 2000 EATX", revision 3.1, 2024-06-02. The top silkscreen reads "AMIGA B2000 EATX" and "REV 3.1".
- **Licence:** GPL-3.0. The board data in `data/a2000-eatx-r31/` is derived from the KiCad file and is distributed under the same licence. The licence text and a notice of the changes are in `licenses/a2000-eatx-r31/`, which is in the application ZIP and on the website. How this bears on the rest of the project is part of [#60](https://github.com/MrClump/Amiga-PCB-Workbench/issues/60). This is not legal advice.

## Source files

| File | Size | SHA-256 |
|---|---:|---|
| `2000ATX.kicad_pcb`, unmodified (KiCad 8 format, `20240108`) | 18,135,044 bytes | `6581dccb1db15d71f8b356d917788b1e13814758937d43f16dba868f226791c6` |
| `docs/provenance/A2000_EATX_R31.7z`, which holds only that file | 2,122,955 bytes | `11a2f76c6f3c86da075627b57bf9a932050cf995ec38aa72ec17ce6bbadee75e` |

The board file reached the project in `Amiga_2000_EATX_Workbench_Addon.zip` (11,691,578 bytes, SHA-256 `a436dc107415541b6cfb48e8bfc598fec3255251b997e3c820059b715e3d725e`), an add-on supplied by a user of the app. It is byte-identical to the upstream file at the commit above. The rest of the add-on is attached to issue #166 and is not in this repository.

The add-on included its own converter and adapter, licensed AGPL-3.0-or-later. By the owner's decision neither is used: the builder and adapter here were written for this project. The author of this builder had read the contributor's converter, so this is not a clean-room implementation. The add-on's generated files were used to check this builder's output (see below).

### Silkscreen lettering

A KiCad file stores silkscreen text as words; the letter shapes come from KiCad's own stroke font. `scripts/extract_a2000_eatx_silk_text.py` exported them once with KiCad 10.0.6 to `docs/provenance/A2000_EATX_R31_SILK_TEXT.json`. The builder checks that this file was made from the same board file and lists exactly the texts the board file marks as visible. It needs KiCad only if the source changes.

## Contents

| Source data | Count |
|---|---:|
| Footprints | 614 |
| Physical pads | 3,726 (1,883 through-hole, 1,843 surface) |
| Vias, all right through the board | 1,212 |
| Named nets | 858 |
| Tracks | 13,740 |
| Copper areas | 366 |
| Visible silkscreen texts | 1,007 |

| Layer | View | Pad and via records | Tracks | Copper areas |
|---|---|---:|---:|---:|
| F.Cu | Top | 4,803 | 7,340 | 195 (GND) |
| In1.Cu | Inner 1 | 3,095 | 58 | 32 (GND) |
| In2.Cu | Inner 2 | 3,095 | 135 | 5 (+5V two, +12V, -5V, -12V) |
| B.Cu | Bottom | 3,230 | 6,207 | 134 (GND) |

## How the source is converted

- **Pads** are drawn as the circles, rectangles and rounded rectangles the file describes. The 34 solder-jumper pads use one custom shape, which the builder recognises exactly. The file keeps every through-hole pad's copper on all four layers, so each such pin, and each via, has four records.
- **Nets** are KiCad's: net 1 is `NET1`. `NET1` is GND, the only ground net. Nothing is joined or split.
- **Copper areas** are drawn as KiCad stored them. KiCad stores an area with holes as one loop that runs out to each hole and back; the builder separates the holes, and checks that the area is unchanged.
- **Precision:** 10 SVG units per millimetre, rounded to 1 µm (the owner's choice, to keep the file small).
- **Text shown by the adapter:** "Resistor", "Resistor pack" or "Capacitor" is put in front of a value according to the part's KiCad footprint library, as on the other boards. Active-low names written `~{Q}` are shown as `/Q`. A pin function that only repeats the pin number is left out. The package's own records keep the source text.
- **Not shown:** fabrication, courtyard, paste, adhesive, comment and dimension layers.

The builder stops if the file holds any item, pad shape, drill or drawing it was not written for, or if any count above changes.

## Findings

- **Pads without a net (20):** U108 pins 1–6, RN902 pins 1–2, U503 pins 10 and 13, U9101 pins 10–13 and U9102 pins 1–6. Each is an isolated endpoint.
- **Pins marked as not connected (65):** KiCad gives each its own net, named `unconnected-(…)`. They are kept as nets, with a note.
- **Solder jumpers bridged on the board (2):** copper joins J503 pins 1 and 2 (`+5V` and `Mcc`) and J900 pins 1 and 2 (`_BGACK` and `Net-(J900-B)`). The source gives that copper no net, and keeps each pair as two nets. The app does the same and says so on all four nets.
- **Every other net has copper**, and there are no duplicate component references.
- **Connectors:** all are ordinary pads. The Zorro, CPU, ISA and video slots are through-hole on all four layers, and there are no card-edge fingers, so no finger geometry is declared.
- **Outline:** one rectangle, 304.8 × 330.2 mm. The view is clipped to it.

## How the conversion was checked

All of this was done on 2026-12-22.

- **Against KiCad's own shapes.** The add-on's files were made separately, by KiCad 10.0.8's own geometry functions. Every pad record matched one there with the same layer, component, pin, value and net, and a centre within 0.001 mm. Sizes differed by at most 0.02 mm, because KiCad's export turns circles into polygons. All tracks matched to the comparison's 0.01 mm rounding, the hole counts and components matched, and the copper of each net on each layer matched to within 0.03% in area.
- **KiCad's design rule check** (10.0.6, on the unmodified file): no unconnected items, shorts or clearance errors. It does report 8 edge-clearance, 85 thermal-relief and other footprint-library and silkscreen notices. This checks the design file, not a manufactured board.
- **Connectivity integrity checks:** no findings; see the [report](../audits/connectivity/a2000-eatx-r31.md). There is no Locator2 snapshot of this board, so they compare the source only with itself.

## Limitations

- The connections shown are the design's. They do not prove continuity on a real board.
- The connection panel counts pad records, so a through-hole pin counts four times.
- The GND areas of Top, Inner 1 and Bottom cover most of the board, so clicking bare copper usually selects GROUND.

## Rebuilding

```sh
python -m pip install -r requirements-build.txt
python scripts/build_a2000_eatx_r31.py
```

CI rebuilds the package on every pull request and fails if it differs from the committed files.
