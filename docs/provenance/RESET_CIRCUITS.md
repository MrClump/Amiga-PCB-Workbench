# Built-in reset circuits

Every board has a circuit called `_RESET` in its saved circuits menu, first among the built-in circuits, which are listed below the user's own ([#371](https://github.com/MrClump/Amiga-PCB-Workbench/issues/371)). It lights the nets from the part that makes the reset to the lines that take it to the chips. The owner chose the name, which follows the app's `_` for an active-low signal. On many boards the line that most chips use is called `_RST`, and it is included.

The pins are in one place, `scripts/built_in_circuits.py`, which writes them into each board's adapter. No board data is changed. The other built-in circuits are in [Built-in circuits](BUILT_IN_CIRCUITS.md).

## Sources

The paths were read on 31 December 2026 from the schematics on [amigawiki.org](https://www.amigawiki.org/doku.php?id=en:service:schematics) and compared with the nets in the app. The drawings are marked "for private use only", so only the connections are used, as facts: no drawing or text is copied.

| Board | Path | Schematic | How it was checked |
| --- | --- | --- | --- |
| Amiga 500 Rev 8A | NE555 `U42`, `Q711` and `JP1`, to Gary `U5`, to `_RST` and `_HLT`; `U37` makes `_RESET` and `_IORESET` | [A500 R6](https://www.amigawiki.org/dnl/schematics/A500_R6.pdf), PDF page 8 | Drawing read. It is for Rev 6A/7; the parts and connections are the same in the Rev 8A data |
| Amiga 600 Rev 2A | NE555 `U14` and `Q511`, to Gayle `U5`, to `_RST` and `_HLT`; `U32` makes `_RESET` | [A600 R2](https://www.amigawiki.org/dnl/schematics/A600_R2.pdf), page 10 | Drawing read. It is for Rev 2D and has a `U49` added at Rev 2C, which Rev 2A does not have |
| Amiga 1200 Rev 1D.1 | Voltage detector `U49`, to the keyboard chip `U13`, to Gayle `U5`, through `R116` and `R117` to `_RST` and `_HLT`; `U32` makes `_RESET` | [A1200 R1](https://www.amigawiki.org/dnl/schematics/A1200_R1.pdf), page 10 | Drawing read |
| Amiga 1200 Rev 2B | The same | [A1200 R2](https://www.amigawiki.org/dnl/schematics/A1200_R2.pdf), page 10 | Board data only |
| Amiga 2000 Remake Rev 1.7 | `XU1` and the comparator `U805`, to Gary `U102`, to `_RST` and `_HLT`; `U607` makes `_BRST`, `_BUSRST` and `_DKRST` | [A2000 R6](https://www.amigawiki.org/dnl/schematics/A2000_R6.pdf), page 4 | Drawing read |
| Amiga 2000 EATX Rev 3.1 | The same, and `U607` also makes `_IORST` | None found | Board data only |
| Amiga 4000D Rev 2 | `_FAIL` from the power supply, to Fat Gary `U150`, to `U141` and `U140`, which make `_RESET`, `_CPURST`, `_FPURST`, `_IORST` and `_ERST` | [A4000 Rev B](https://www.amigawiki.org/dnl/schematics/A4000_Rb.pdf), page 3 | Drawing of Gary read; the rest from the board data |
| Amiga 4000T Rev 4 | `POWER_GOOD`, through `U525` to `_FAIL`, then the same; `U750` makes `_CENRST` | [A4000T R4](https://www.amigawiki.org/dnl/schematics/A4000T_R4.pdf), page 4 | Drawing of the power input read; the rest from the board data |
| ReAmiga 4000CR | As the Amiga 4000D | [A4000CR Rev D](https://www.amigawiki.org/dnl/schematics/A4000CR_Rd.pdf), Commodore's board | Board data only |
| Amiga CD32 Rev 3 | The reset button, to the voltage detector `U14`, to `_KB_CLOCK` and Akiko `U5`, to `_RST`; `U37` makes `_RESET` | [CD32 R3](https://www.amigawiki.org/dnl/schematics/CD32_R3.pdf), pages 3 and 6 | Drawing read |
| Amiga CD32 Rev 4.1 | The same | [CD32 R4](https://www.amigawiki.org/dnl/schematics/CD32_R4.pdf) | Board data only |

## What to know

- **Akiko's part is read from the wiring.** No document was found that says how it makes `_RST` from `_KB_CLOCK`.
- **Twelve nets at most.** That is as many as the app shows at once. The Amiga 2000 EATX has thirteen, so the net of `U805` pin 11, inside the comparator, is left out.
- **Nets that the source has in pieces.** On the Amiga 1200 Rev 1D.1, `_RESET` is in three pieces, and `P9B` pin 40 and `CN16` pin 1 are added. On the CD32 Rev 3, the net of `U14` pin 2 is in two, and `C629` pin 2 is added. Each piece has a colour of its own.
- **Left out:** ground and the supplies, the parallel port's reset pin, which is behind a resistor or filter, and `_KB_DATA`.
- A circuit shows which nets belong together. It is not proof of continuity on a real board.
