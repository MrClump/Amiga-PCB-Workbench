# Built-in circuits

Besides [`_RESET`](RESET_CIRCUITS.md), every board has `Clocks`, `RED`, `GREEN`, `BLUE`, `_HSYNC`, `_VSYNC`, `_CSYNC`, `Keyboard`, `Audio left` and `Audio right` in its saved circuits menu, and the Amiga 4000D, 4000T and ReAmiga have `CPU clock` too ([#373](https://github.com/MrClump/Amiga-PCB-Workbench/issues/373)). The pins are in `scripts/built_in_circuits.py`. No board data is changed.

## Sources

The paths were read on 31 December 2026 from the schematics on [amigawiki.org](https://www.amigawiki.org/doku.php?id=en:service:schematics) and compared with the nets in the app. The drawings are marked "for private use only", so only the connections are used, as facts: no drawing or text is copied. A page listed means the connections there match the board data. The last column is what was not on those pages, and so was read from the board data alone, or where the drawing differs. The A500, A600 and A2000 drawings are for a related revision or board, and the ReAmiga has no drawing of its own.

| Board | Schematic and PDF pages | From board data only |
| --- | --- | --- |
| Amiga 500 Rev 8A | [A500 R6 (Rev 6a/7)](https://www.amigawiki.org/dnl/schematics/A500_R6.pdf), pages 3 (clocks); 5 (audio); 7 (keyboard); 6 (video) | `Clocks`: X1 to Agnus (the first four nets). Rev 6a/7 has a different input there; `Keyboard`: The filter parts between CN13 and U7. The drawing has plain wires |
| Amiga 600 Rev 2A | [A600 R2 (Rev 2D)](https://www.amigawiki.org/dnl/schematics/A600_R2.pdf), pages 3, 5 (clocks); 6 (audio); 10 (keyboard); 5, 7 (video) | `Keyboard`: The CIA's pins (U7), and Gayle's (U5); `Audio left`: The CIA's pin for _LED (U7 3); `Audio right`: The CIA's pin for _LED (U7 3) |
| Amiga 1200 Rev 1D.1 | [A1200 R1](https://www.amigawiki.org/dnl/schematics/A1200_R1.pdf), pages 3, 5, 6 (clocks); 6 (audio); 10 (keyboard); 5, 7 (video) | `Keyboard`: The CIA's pins (U7), and Gayle's (U5); `Audio left`: The CIA's pin for _LED (U7 3); `Audio right`: The CIA's pin for _LED (U7 3) |
| Amiga 1200 Rev 2B | [A1200 R2](https://www.amigawiki.org/dnl/schematics/A1200_R2.pdf), pages 3, 5 (clocks); 6 (audio); 3, 10 (keyboard); 5, 7 (video) | `Keyboard`: The CIA's pins (U7); `Audio left`: The CIA's pin for _LED (U7 3); `Audio right`: The CIA's pin for _LED (U7 3) |
| Amiga 2000 Remake Rev 1.7 | [A2000 R6](https://www.amigawiki.org/dnl/schematics/A2000_R6.pdf), pages 10, 12 (clocks); 3, 4 (audio); 4, 11 (keyboard); 10, 12 (video) | `Clocks`: The CPU's pin, U100 15; `RED`: The numbers of HY200: the data counts four higher than the drawing; `GREEN`: The numbers of HY200: the data counts four higher than the drawing; `BLUE`: The numbers of HY200: the data counts four higher than the drawing; `_CSYNC`: The numbers of HY200: the data counts four higher than the drawing |
| Amiga 2000 EATX Rev 3.1 | None found | Everything |
| Amiga 4000D Rev 2 | [A4000 Rev B](https://www.amigawiki.org/dnl/schematics/A4000_Rb.pdf), pages 3, 10 (clocks, CPU clock 2, 3); 9 (audio); 3, 4 (keyboard); 10 (video) | `Clocks`: Alice's pins (U211); `CPU clock`: Ramsey's pins (U890); `Keyboard`: The CIA's pins (U350); `Audio left`: The CIA's pin for _LED (U350 3); `Audio right`: The CIA's pin for _LED (U350 3); `_HSYNC`: Alice's pin (U211); `_VSYNC`: Alice's pin (U211); `_CSYNC`: Alice's pin (U211) |
| Amiga 4000T Rev 4 | [A4000T R4](https://www.amigawiki.org/dnl/schematics/A4000T_R4.pdf), pages 3, 8 (clocks, CPU clock 2, 3); 8, 9 (audio); 3, 9 (keyboard); 8 (video) | `Clocks`: Alice's pins (U200); `CPU clock`: The pins of U300 and U600; `Keyboard`: The CIA's pins (U550); `Audio left`: The CIA's pin for _LED (U550 3); `Audio right`: The CIA's pin for _LED (U550 3); `_HSYNC`: Alice's pin (U200); `_VSYNC`: Alice's pin (U200); `_CSYNC`: Alice's pin (U200) |
| ReAmiga 4000CR | [A4000CR Rev D (Commodore's board)](https://www.amigawiki.org/dnl/schematics/A4000CR_Rd.pdf), pages 3, 10 (clocks, CPU clock 2, 3); 9 (audio); 3, 4 (keyboard); 10 (video) | `Clocks`: Alice's pins (U211); `CPU clock`: Ramsey's pins (U890); `_HSYNC`: Alice's pin (U211); U861, which Commodore's board does not have; `_VSYNC`: Alice's pin (U211); U861, which Commodore's board does not have; `Keyboard`: The CIA's pins (U350); `Audio left`: The CIA's pin for _LED (U350 3); `Audio right`: The CIA's pin for _LED (U350 3); `_CSYNC`: Alice's pin (U211) |
| Amiga CD32 Rev 3 | [CD32 R3](https://www.amigawiki.org/dnl/schematics/CD32_R3.pdf), pages 3, 5 (clocks); 6, 8 (audio); 3, 6 (keyboard); 3, 5 (video) | Nothing |
| Amiga CD32 Rev 4.1 | [CD32 R4](https://www.amigawiki.org/dnl/schematics/CD32_R4.pdf), pages 3, 5 (clocks); 6, 8 (audio); 3, 6 (keyboard); 3, 5 (video) | Nothing |

## Rules

- **Twelve nets at most**, as many as the app shows at once.
- **Clocks:** every net from the oscillator to Agnus or Alice, then the chip side of each clock that reaches a chip or CPU. Left out: short stubs between a chip and its own series resistor, the external genlock clock, copies that only go to expansion connectors, and the video port's `_C1`. To stay within twelve, also the joystick clock `CCK_A` on the A1200 Rev 2B, and the video DAC clock, `CCK_B` and the ferrite pass-throughs on the CD32.
- **CPU clock:** where a second oscillator drives the CPU side, it has its own circuit.
- **Colours and sync:** from the chip that makes the signal to the video socket, or as far as the data goes.
- **Audio:** from Paula to the sockets, and `_LED`, which switches the filter. The filter transistors' drive nets are left out.
- **Keyboard:** the clock and data lines, and `_KBRST` where there is one. The keyboard matrix is left out.
- **Not in any circuit:** ground and the supplies. `PIXELSW`, `BURST`, `COMP`, `ISYNC` and Boot circuits were not wanted by the owner.

## What to know

- **`_LEFT` and `_RIGHT` are joystick and mouse lines**, as are `LEFT0`, `RIGHT0` and the like, so they are not in the audio circuits. **`_KBLISS`** is a blitter line, not a keyboard one.
- **Paths that stop early:** the A2000 Remake data has no pads for the left audio socket; the A4000T's filter and its audio and video sockets are on the plug-in module; the CD32's `_HSYNC` and `_VSYNC` reach only a test point and the expansion connector; the CD32 Rev 3 has no RGB port.
- **Pieces that are only a via** cannot be named by a pin and are left out: `CCKQ_A` on the A600, `CPUCLK` on the A1200 Rev 2B and `_KBCLK` on the A4000D.
- **Pads without a pin number** on the ReAmiga are named by part and net, such as `C441 NET973`.
- **ReAmiga source names that look wrong**, recorded here and not changed: parts of the keyboard clock are labelled `_KBDAT`, the delay line's input is labelled `A12`, and `CPUCLK_SOURCE` and `CLK90_SOURCE` look swapped.
- A circuit shows which nets belong together. It is not proof of continuity on a real board.
