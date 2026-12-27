# RGB video port pin names

The board sources number the pins of the 23-pin RGB video port but do not name them. The names in the app come from the pinout on [allpinouts.org](https://allpinouts.org/pinouts/connectors/computer_video/amiga-video/), read on 27 December 2026 (the page says it was updated on 29 June 2026). That page cites Appendix E of the *Amiga Hardware Reference Manual*, 3rd edition; the manual itself was not checked. The owner chose this source.

| Board | Connector |
| --- | --- |
| Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1 and Rev 2B | CN9 |
| Amiga 2000 Remake Rev 1.7 | CN202 |
| Amiga 4000D Rev 2, ReAmiga 4000CR | CN450 |

| Pin | Name | Pin | Name | Pin | Name |
| --- | --- | --- | --- | --- | --- |
| 1 | `_XCLK` | 9 | `DR` | 16–20 | `GND` |
| 2 | `_XCLKEN` | 10 | `_CSYNC` | 21 | `-12V` on the A500, A600 and A1200; `-5V` on the others |
| 3 | `RED` | 11 | `_HSYNC` | 22 | `+12V` |
| 4 | `GREEN` | 12 | `_VSYNC` | 23 | `+5V` |
| 5 | `BLUE` | 13 | `GNDRTN` | | |
| 6 | `DI` | 14 | `_ZD` | | |
| 7 | `DB` | 15 | `_C1` | | |
| 8 | `DG` | | | | |

A leading `_` marks an active-low signal, as elsewhere in the app; the page writes `/`.

- Each board's adapter adds the names. The source data and the generated files are unchanged.
- A connection with no name in the source (blank, or a generated name such as `N$18629`) takes the pin's name. A name the source has, such as `PIXELSW` or `+M452`, is kept. Ground connections stay `GROUND`.
- The names are not evidence of physical continuity, and say nothing about the parts between the port and the rest of the circuit.
