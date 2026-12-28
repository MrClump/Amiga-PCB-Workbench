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
- **Commodore's schematic:** U101, the socket for the 68881 or 68882 maths chip. Counted from the silkscreen's pin 1 mark, anticlockwise, taking the outer and inner rows in turn, all 68 pads carry the signal that the schematic gives that pin number.
- **The datasheet:** U102, the delay line. The board has overlapping pads for a 14-pin DIP and an 8-pin SO package, which use some of the same numbers for different pins, so the numbers are shown as `DIP-4` and `SO-4`. By the DS1000 datasheet, each tap, the input and the supply join the same copper in both.

- **The same filter parts as on the A4000D Rev 2:** CN300, the serial port, which is a 26-pad header here. Its numbers are those of the 25-pin port that its ribbon cable leads to: 1 to 13 along one row and 14 to 25 along the other, with one pad unused. The 12 signals and the 2 grounds each reach the same part (ER300 to ER307, FB308, FB309, C317, C318) or ground as that pin on the Rev 2. The other 11 pins connect to nothing, so their numbers follow from their position ([#300](https://github.com/MrClump/Amiga-PCB-Workbench/issues/300)).

These 14 parts with three or more pads could not be confirmed, so the app shows their pins without a number: BT176, CN175, CN200, CN300B, CN302, CN303, CN402, CN403, CN404, J110, J500, J823, J900 and J901. Parts with two pads have no numbers either.

## Names from the Amiga 4000D Rev 2

The design file labels signals but does not name pins, and 421 connections have no label. Names were added from the Amiga 4000D Rev 2 package in `data/a4000d-rev2/` ([#295](https://github.com/MrClump/Amiga-PCB-Workbench/issues/295), 2026-12-27). They are not the designers' own labels.

- **Pin names (2,208 of the 2,970 numbered pins).** A pin takes the name of the same pin of the same part on the Rev 2, such as `24 (RGA6)` on U400.
  - Five parts are not in the Rev 2 data and take the names of a part of the same type: U121 from U104, U160 from U352, U300 from U350, U854 from U850 and U861 from U710.
  - Not taken: U198, U212, U261 and U460, which are another type of part here, and the jumpers, whose names there only repeat the pin number.
  - On three connectors, the processor slot (CN651), the expansion riser (CN600) and the video riser (CN452), the Rev 2 also only repeats the pin number. They have the same pins on both boards, as the owner pointed out, so 374 pins take the name of their signal on the Rev 2, such as `136 (_OCS)`. `GROUND` is written `GND`, and `AUDIO`, the audio ground on CN452 pins 74 and 76, is written `AGND`, as this board labels it.
  - The other chips are named from documents: see the next section.
- **How the pin names were checked.** Every pin named as power or ground is on power or ground here; Paula's two audio supply pins are on `+AUD` and `AGND`. For the parts with few or no labels to compare, such as the audio amplifiers and transistors, the parts that each pin connects to were compared.
- **How the connector names were checked.** The designers' label for the signal is the same on every one of these pins except CN600 pin 35, which is `MS_2` on the Rev 2 and `MB_2` here. The slot's names were also compared with the Amiga 4000T's 200-pin slot, CN800, and agree on all 180 pins.
- **Signal names (19 connections).** `SIGNALS_FROM_REV2` in the builder lists them. Each is unlabelled in the source, joins the same parts on both boards, and takes a name that no other connection here uses. The panel says where the name comes from.
- **Not taken:** nine more unlabelled connections have pins that are named on the Rev 2. `VREF` (U402 pins 10 and 12) and `ZD` (U458 pin 6) join the same parts, but the designers use those names on other connections. The others, `NET281`, `NET661`, `NET733`, `NET938`, `NET1000`, `NET1004` and `NET1075`, join different parts.

The builder stops if the names it would take are not the ones that were checked.

## Names from datasheets and the schematic

The Rev 2 does not name the pins of the processor, the maths chip and some others. Their names, 538 in all, are in `DOCUMENT_NAMES` in the builder ([#295](https://github.com/MrClump/Amiga-PCB-Workbench/issues/295), 2026-12-27). Only the names were taken; the documents are not in the repository. An active-low pin starts with `/`, as on the Rev 2.

| Parts | Pins | Document | Bytes | SHA-256 |
|---|---|---|---:|---|
| U100, U101, U460; U890 pin 6; 20 pins of CN651 and 6 of CN600 | 271 | [Commodore's Amiga 4000CR schematic](https://www.amigawiki.org/dnl/schematics/A4000CR_Rd.pdf), 365412 Rev A, redrawn by amigawiki.org, version 1.38 | 1,462,629 | `2138cc2875ea99d4073cebb681a0fd487e3b1dd6dfe3bae8816bb392a4432201` |
| U102 | 16 | [Dallas DS1000](https://dtsheet.com/model/1465868) | 69,964 | `d79a735874eccfe21a42e3773dde9f9b1148c2ba700b02d21a47392f7826bed3` |
| U198 | 3 | [ST L79](https://www.st.com/resource/en/datasheet/l79.pdf), DS0428 Rev 24 | 590,060 | `6bdb1e0a1c61a10d7b6855b22c6de260c752faba065d346cf3083b8d1d0ac639` |
| U212, U-96 | 40 | [Lattice GAL16V8](https://people.ece.ubc.ca/edc/485/gal16v8.pdf), 16v8_07 | 314,576 | `bbe7bc602f62cd54973b0de11c75371440651c94f29e5cfd487a070fc11dc8e5` |
| U215 pins 8 and 9 | 2 | [TI SN74F04](https://www.ti.com/lit/ds/symlink/sn74f04.pdf), SDFS037A | 1,269,383 | `49a162c4796dba9552c72872da0e61281b9b6677dfab2e698ef6543c9aa4aedb` |
| U260 to U263 | 112 | [OKI MSM514800](https://dtsheet.com/model/2708642), FEDD514800DSL-01 | 181,576 | `65ecf7fc27ab9b8bb2eb15f53e81507ecca2dbbce3dd75d3b3ce56eb1326473d` |
| U300, U350 pins 5, 6, 28 and 40 | 8 | [8520 pin list, amiga-stuff.com](https://amiga-stuff.com/hardware/8520.html) | web page | — |
| U400 pins 16, 17, 18 and 47 | 4 | [Paula PLCC-52 pinout, nerdone.it](https://www.nerdone.it/2025/04/07/pinout-csg-391077-01-8364r7pl-paula-plcc-52/) | 239,724 (picture) | `01defbd74ed9eafe746f09850ea73c8aa6dad10b881cdc10f9bfde5bc4aca9f6` |
| U801 | 20 | [TI SN74LS240](https://www.ti.com/lit/ds/symlink/sn74ls240.pdf), SDLS144D | 1,864,650 | `21b6835a4f6b31045c2f766692dcb50350f239beb1e605ae87e2ea790b60398f` |
| U850, U852, U853, U854, 14 pins each | 56 | [Micron MT8D432](https://www.pjrc.com/tech/mp3/simm/datasheet.html) | web page | — |
| Q812, Q813 | 6 | [onsemi BC856A](https://www.onsemi.com/download/data-sheet/pdf/bc856alt1-d.pdf), Rev. 18 | 306,939 | `c3f2238ef4ae5d083e064c7079a2eed36d21b089f23a7f0d2466aaf4f57cb765` |

- **The schematic is marked "for private use only".** The owner approved taking pin names from it on 2026-12-27. The drawing is not copied.
- **Checked against the board.** Every power and ground pin is on power or ground. On the processor, the maths chip, the video chip and the chip RAM, each pin's name is the same as the designers' label for its signal, except where the board uses another word, such as `_CPURST` for `/RESET`; the package smoke test lists those. The processor's names were also compared with the pin diagram in Motorola's [68EC030 addendum](https://www.nxp.jp/docs/en/reference-manual/MC68EC030UM.pdf). It agrees everywhere except pin 65, which that version of the chip does not use. The 68030 manual's own copy of the diagram is missing.
- **Connector pins without a signal on the Rev 2.** CN651 pins 121 and 129 are `SIZ0` and `SIZ1`: they go to R660 and R661 on both boards, as on the schematic. The other 18 on CN651, and pins 11, 40, 42, 44, 91 and 96 on CN600, have no wire on the schematic and reach no other part here, so they are `NC`.
- **Equivalent parts.** The designers' parts list has a DS1100Z for U102 and an ATF16V8B for U212 and U-96. Their own datasheets could not be opened, so the DS1000 and GAL16V8 were used. U102's wiring, and the power and ground pins of U212 and U-96, fit them. U212's and U-96's names are the generic ones, because what each pin does is set by its programming.
- **Not used:** the ADV7120 for U460, whose pin order is different, and amiga-stuff.com's table for the maths chip, which disagrees with the schematic and the board between pins 14 and 20.
- **Still without names:** pin 1 of the oscillators U104, U121 and U154, whose datasheet could not be opened; diodes; and the other connectors, which have no pin names on the Rev 2 either. The RGB video port, CN450, takes its names from the standard Amiga pinout instead ([RGB_VIDEO_PORT.md](RGB_VIDEO_PORT.md)), and so do the parallel, serial, external floppy and joystick ports ([PORT_PINS.md](PORT_PINS.md)).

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
