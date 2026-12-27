# ReAmiga 4000CR (`reamiga-4000cr`) source provenance and audit

Tracking issue: [#287 — Add ReAmiga 4000CR](https://github.com/MrClump/Amiga-PCB-Workbench/issues/287).

## Board identity

The ReAmiga 4000CR is an Amiga 4000 motherboard designed by John Hertell and Róbert Tihanyi. Its silkscreen reads "REAMIGA 4000 CR" and "BASED ON THE A4000 CR Rev D". It is a new design, not a Commodore board. The app shows it as **ReAmiga 4000CR**.

- **Homepage:** [reamiga.info](https://www.reamiga.info/?page_id=165).
- **Terms:** the designers' own, not a standard licence. They are in `AboutThis.txt`, kept unchanged in `licenses/reamiga-4000cr/` with a notice that explains them and lists the changes. Among them: AmigaKit is not allowed to sell the board; other companies must contact John or Róbert before selling it; a changed version must stay open. They apply to this board's data and pictures only, not to the application or the other boards. The owner decided on 2026-12-27 that the text is clear enough to rely on. This is not legal advice.

## Source files

The owner supplied `ReAmiga4000CR.zip` (9,440,403 bytes, SHA-256 `9b9660b47f18e928eae795e6d9986e7c490ffe7ab7bc5084c4a723073e4ea448`). These files from it are in `docs/provenance/REAMIGA_4000CR.zip`, unchanged:

| File | Size | SHA-256 |
|---|---:|---|
| `ReAmiga4000CR.lay6`, the Sprint Layout 6 design | 10,155,767 bytes | `74a31250a2a138d48efb200bef5122b7260a5c8d7a516e494f554c87c5992d70` |
| `ReAmiga4000CR_copper_inner1.gl2` | 562,199 bytes | `4e429eac63088fe8284375f63d42f9099ee69f23abc15589f165b0ffcbb65403` |
| `ReAmiga4000CR_copper_inner2.gl3` | 656,520 bytes | `f078a8ed42597f98d2c0f42331e9da77bd7cec1e83d69971a08067780d25bbb8` |
| `AboutThis.txt` | 1,310 bytes | `a5efe51384a0608f4b9ff9788cc8b5c34cb2dc3323fb4c95fba6624cc3cfdff8` |

The committed archive is 4,644,840 bytes, SHA-256 `424f9f853bf07b109e75503c841164417312aa98b910d87797115ed3b7099f79`. The builder checks each file in it, not the archive as a whole.

The two Gerber files come from a ZIP inside the download, SHA-256 `162906039367eccac6dee6ab3d4c89c735d6d7f9e83e2ad3e811a2d6bd1a7662`. The other Gerber and drill files, the part list and the logic-chip files are not in this repository. `AboutThis.txt` says the logic files came from another project.

## Contents

| Source data | Count |
|---|---:|
| Components | 823 |
| Drilled holes | 4,458 (16 unplated) |
| Pads, including 3,210 vias | 7,656 |
| Pads that belong to a part | 4,435 |
| Pins with a number | 2,861, on 109 parts |
| Tracks | 6,002 |
| Connections | 1,117 (696 with a label in the source, 19 more named from the Amiga 4000D Rev 2, 215 with one pad) |
| Visible silkscreen texts | 1,620 (67 hidden texts are not drawn) |

| Layer | View | Pad and via records | Tracks | Poured copper areas |
|---|---|---:|---:|---:|
| Top | Top | 6,874 | 3,453 | — |
| Inner 1 | Inner 1 | 4,442 | 114 | 435 |
| Inner 2 | Inner 2 | 4,442 | 28 | 353 |
| Bottom | Bottom | 5,224 | 2,407 | — |

Most of the poured areas are tiny slivers between clearances: 780 of the 788 touch no pad.

## How the source is converted

- **Connections.** A Sprint Layout file has no net list. The builder works the connections out from the copper: pads, tracks and areas that touch on a layer are joined, and plated holes join the layers. `NET1` is ground, the only ground net.
- **Signal names** come from the labels the designers gave the pads. A connection takes the label most of its pads have.
- **Inner planes.** The design file holds the settings for the poured copper, not its shape. The builder traces the shape from the two inner-layer Gerber files, sampled every 0.1 mm.
- **Pin numbers and pin names.** The design file has none. See below.
- **Text shown by the adapter:** "Resistor", "Resistor pack", "Capacitor" or "Diode" is put in front of a value, as on the other boards.
- **Orientation:** the source draws the board on its end, with the rear connectors at the top. At the owner's request the app shows all four views a quarter turn clockwise (`rotation: 90` in the adapter), so the processor slot, CN651, is along the bottom of the screen. The committed data is as in the source.
- **Precision:** 10 SVG units per millimetre, rounded to 1 µm.

The builder uses only Python's standard library. It stops if a file differs from the table above, if the design holds anything it was not written for, or if any count changes.

## Pin numbers

The design lists each part's pads in the order its footprint was drawn, which is not always the pin order. `PIN_ORDER` in the builder holds the order for each footprint. The evidence is one of these:

- **Compared with the A4000D Rev 2, pin by pin, by signal name.** Of the pins that can be compared, 1,781 names agree and 114 differ. The differences are explained by parts the designers changed (U212, U460, U261), signals they renamed (U455, U456, U457), spelling, and jumpers J100 and J104, which are swapped between the two boards. All 180 comparable pins of the CPU slot, CN651, agree. CN975 and CN976, the joystick connectors, are also swapped between the boards; they agree when that is allowed for.
- **The same footprint as a part confirmed that way:** U121, U160, U260, U262, U263, U300, U801, U854, U861, U-96, D180, D181, Q812 and Q813.
- **The pin 1 mark on the silkscreen:** U100, the processor, which has no counterpart on the Rev 2. The same mark is at pin 1 of the confirmed chips that have one.

These 17 parts with three or more pads could not be confirmed, so the app shows their pins without a number: BT176, CN175, CN200, CN300, CN300B, CN302, CN303, CN402, CN403, CN404, J110, J500, J823, J900, J901, U101 and U102. Parts with two pads have no numbers either.

## Names from the Amiga 4000D Rev 2

The design file labels signals but does not name pins, and 421 connections have no label. Names were added from the Amiga 4000D Rev 2 package in `data/a4000d-rev2/` ([#295](https://github.com/MrClump/Amiga-PCB-Workbench/issues/295), 2026-12-27). They are not the designers' own labels.

- **Pin names (1,834 of the 2,861 numbered pins).** A pin takes the name of the same pin of the same part on the Rev 2, such as `24 (RGA6)` on U400.
  - Five parts are not in the Rev 2 data and take the names of a part of the same type: U121 from U104, U160 from U352, U300 from U350, U854 from U850 and U861 from U710.
  - Not taken: U198, U212, U261 and U460, which are another type of part here, and the jumpers, whose names there only repeat the pin number.
  - Still without names: the processor (U100), the other parts that the Rev 2 does not have, and the connectors, which have no pin names on the Rev 2 either.
- **How the pin names were checked.** Every pin named as power or ground is on power or ground here; Paula's two audio supply pins are on `+AUD` and `AGND`. For the parts with few or no labels to compare, such as the audio amplifiers and transistors, the parts that each pin connects to were compared.
- **Signal names (19 connections).** `SIGNALS_FROM_REV2` in the builder lists them. Each is unlabelled in the source, joins the same parts on both boards, and takes a name that no other connection here uses. The panel says where the name comes from.
- **Not taken:** nine more unlabelled connections have pins that are named on the Rev 2. `VREF` (U402 pins 10 and 12) and `ZD` (U458 pin 6) join the same parts, but the designers use those names on other connections. The others, `NET281`, `NET661`, `NET733`, `NET938`, `NET1000`, `NET1004` and `NET1075`, join different parts.

The builder stops if the names it would take are not the ones that were checked.

## Findings

- **Labels that disagree (7 connections).** The copper joins pads that carry different labels. The app keeps the connection and says so.

| Connection | Labels | Where |
|---|---|---|
| `NET1` | GND, +5V | J816 |
| `NET99` | +5V, PBUSY, PPOUT, VREF | D306, D307, U102 |
| `NET377` | PPOUT, +5V | D306 |
| `NET379` | PBUSY, +5V | D307 |
| `NET699` | _RAS1, BR_W | two vias |
| `NET1106` | +5V, OE, _CAS_2 | U-96 pin 11, R817, a via |
| `NET1114` | A10, GND | J823 |

  On D306 and D307 the labels of the two ends look swapped. That is a reading of the labels, not a proven fault.
- **Names used more than once (79).** Two or more separate connections have the same label. They are not joined, and the app says so.
- **Copper lettering.** Six short messages are drawn in copper. They are part of the design, connect to nothing, and are drawn as they are.
- **Connectors:** all are ordinary pads that go right through the board. There are no card-edge fingers, so no finger geometry is declared.

## How the conversion was checked

All of this was done on 2026-12-27.

- **Connections against the manufacturing files.** The connections were worked out a second time from the Gerber and drill files alone, without the design file. All 7,618 pads that could be compared matched: the same 1,117 connections, with no pad joined differently.
- **Artwork against the manufacturing files,** as pictures with 0.03 mm pixels. Top and bottom copper and the silkscreen match to within two pixels. The inner layers miss about 2,000 of 83 million pixels, at the tips of slivers thinner than 0.1 mm, and show nothing extra.
- **Connectivity integrity checks:** no findings; see the [report](../audits/connectivity/reamiga-4000cr.md). There is no Locator2 snapshot of this board, so they compare the source only with itself.

## Limitations

- The connections shown are the design's. They do not prove continuity on a real board.
- The connection panel counts pad records, so a pin that goes through the board counts four times.

## Rebuilding

```sh
python scripts/build_reamiga_4000cr.py
```

CI rebuilds the package on every pull request and fails if it differs from the committed files.
