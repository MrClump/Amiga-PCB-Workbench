# Port pin names

The board sources number the pins of the parallel, serial, external floppy, mouse/joystick and CD32 AUX ports, but mostly do not name them ([#300](https://github.com/MrClump/Amiga-PCB-Workbench/issues/300)). The names in the app come from the pinouts below, read on 27 December 2026 (each page says it was updated on 29 June 2026). The RGB video port has [its own note](RGB_VIDEO_PORT.md).

| Port | Pinout | What the page cites |
| --- | --- | --- |
| Parallel | [Amiga parallel](https://allpinouts.org/pinouts/connectors/parallel/amiga-parallel/) | *Amiga Hardware Reference Manual*, 3rd edition |
| Serial | [Amiga serial, 25 pin](https://allpinouts.org/pinouts/connectors/serial/amiga-serial-25-pin/) | the same |
| External floppy | [Amiga external disk drive](https://allpinouts.org/pinouts/connectors/data_storage/amiga-external-diskdrive/) | the same |
| Mouse/joystick | [Mouse/joystick, Amiga 9 pin](https://allpinouts.org/pinouts/connectors/input_device/mouse-joystick-amiga-9-pin/) | the same, and the 2nd edition |
| CD32 AUX | [CD32 keyboard, 6 pin](https://allpinouts.org/pinouts/connectors/input_device/keyboard-amiga-cd-32-6-pin/) | Amiga CD32 FAQ, part 2, version 3.5 |

The pages are marked all rights reserved and grant no licence. Only the pin numbers and signal names are used, as facts; no text or pictures are copied.

The names and connectors are in one place, `scripts/port_pins.py`, which writes them into each board's adapter. The board data is unchanged, apart from the pin numbers of CN300 on the ReAmiga 4000CR.

## Names

A leading `_` marks an active-low signal, as elsewhere in the app; the pages write `/`. `NC` is a pin that is not connected.

| Pin | Parallel | Serial | Floppy | Joystick | CD32 AUX |
| --- | --- | --- | --- | --- | --- |
| 1 | `_STROBE` | `SHIELD` | `_RDY` | `_FORWARD` | `_KBDATA` |
| 2 | `D0` | `TXD` | `_DKRD` | `_BACK` | `_TXD` |
| 3 | `D1` | `RXD` | `GND` | `_LEFT` | `GND` |
| 4 | `D2` | `RTS` | `GND` | `_RIGHT` | `+5V` |
| 5 | `D3` | `CTS` | `GND` | `POTX` | `KBCLOCK` |
| 6 | `D4` | `DSR` | `GND` | `_FIRE` | `_RXD` |
| 7 | `D5` | `GND` | `GND` | `+5V` | |
| 8 | `D6` | `CD` | `_MTRXD` | `GND` | |
| 9 | `D7` | `+12V` | see below | `POTY` | |
| 10 | `_ACK` | `-12V` | `_DRES` | | |
| 11 | `BUSY` | `AUDO` | `_CHNG` | | |
| 12 | `POUT` | `NC` | `+5V` | | |
| 13 | `SEL` | `NC` | `_SIDE` | | |
| 14 | `+5V` | `NC` | `_WPRO` | | |
| 15 | `NC` | `NC` | `_TK0` | | |
| 16 | `_RESET` | `NC` | `_DKWE` | | |
| 17 | `GND` | `NC` | `_DKWD` | | |
| 18 | `GND` | `AUDI` | `_STEP` | | |
| 19 | `GND` | `NC` | `DIR` | | |
| 20 | `GND` | `DTR` | see below | | |
| 21 | `GND` | `NC` | see below | | |
| 22 | `GND` | `RI` | `_INDEX` | | |
| 23 | `GND` | `NC` | `+12V` | | |
| 24, 25 | `GND` | `NC` | | | |

- **Joystick ports:** the owner chose the joystick names, with `POTX` and `POTY` for pins 5 and 9. With a mouse, pins 1 to 4 are V, H, VQ and HQ, pin 6 the left button, 9 the right and 5 the middle.
- **CD32 AUX:** the page calls pins 1 and 5 `/DATA` and `CLOCK`. `KB` is added because they are the keyboard's, as the boards' own names behind the filters say (`_KB_DATA`, `_KB_CLOCK`). TXD and RXD are at 0 to 5 V, not RS-232 levels.
- **Serial pins 17, 21, 24 and 25:** the page's table says not connected, but its notes give them signals. They connect to nothing on any of these boards.
- **Floppy drive selects:** the page gives the Amiga 500's. The *Hardware Reference Manual*'s [external disk appendix](https://amigadev.grimore.org/Hardware_Manual_guide/node00fb.html) gives others for the A2000 and A3000. The boards agree with this table:

| Boards | Pin 9 | Pin 20 | Pin 21 |
| --- | --- | --- | --- |
| Amiga 500, 600 and 1200 (both revisions) | `_SEL2` | `_SEL3` | `_SEL1` |
| Amiga 2000 Remake, 2000 EATX, 4000D, ReAmiga 4000CR | `_SEL3` | `NC` | `_SEL2` |

On the Amiga 4000D and ReAmiga 4000CR, pin 21 goes to jumper J352, which joins it to `_SEL2` or `_SEL0`.

## Connectors

| Board | Parallel | Serial | External floppy | Port 1 | Port 2 |
| --- | --- | --- | --- | --- | --- |
| Amiga 500, 600, 1200 (both revisions) | CN7 | CN6 | CN5 | CN1 | CN2 |
| Amiga 2000 Remake Rev 1.7 | CN301 | CN305 | CN302 | CN201 | CN200 |
| Amiga 2000 EATX Rev 3.1 | CN305 pins 1–25 | CN305 pins 26–50 | CN304, a header | CN200 pins 1–9 | CN200 pins 10–18 |
| Amiga 4000D Rev 2 | CN350 | CN300 | CN352 | CN975 | CN976 |
| ReAmiga 4000CR | CN350 | CN300, a header | CN352 | CN976 | CN975 |
| Amiga 4000T Rev 4, headers | CN550 | CN560 | – | CN550 | CN560 |
| Amiga CD32 Rev 3 | – | CN13 (AUX) | – | – | CN2 |
| Amiga CD32 Rev 4.1 | – | CN13 (AUX) | – | CN1 | CN2 |

- **Amiga CD32 Rev 3, CN1:** the source has only its two mounting pads, so there are no pins to name.
- **Amiga 4000T, CN600:** left out by the owner's decision.
- **Amiga 4000T, CN550 and CN560:** pins 1 to 9 are port pins 1, 6, 2, 7, 3, 8, 4, 9 and 5. On CN550, parallel pins 1 to 13 are the even pins 40 down to 16, and 14 to 25 the odd pins 39 down to 17. On CN560, serial pins 1 to 13 are the odd pins 15 to 39, and 14 to 25 the even pins 16 to 38. This was worked out from the board's own connections.
- **Amiga 2000 EATX, CN304:** header pins 1 to 20 are floppy port pins 1, 13, 2, 14, ground, 15, ground, 16, 17, 18, 19, 8, 9, 21, 10, 22, 11, 23, 12 and ground, matched by signal name with the designer's [assembly notes](https://github.com/jasonsbeer/Amiga-2000-EATX/blob/main/AssemblyNotes.md).
- **ReAmiga 4000CR, CN300:** the design numbers no pins. [Its provenance](REAMIGA_4000CR_SOURCE.md#pin-numbers) says how these were worked out.

## How the names were checked

`docs/testing/port_pins_test.js` follows each signal through its filter part to the chip pin or named connection behind it. Nearly all lead where the pinout says. It lists the ten that cannot be checked that way: three where the source's label disagrees (below), five behind a buffer whose output has no telling name, and pin 21 of CN352 on two boards, behind the jumper.

## Where the source's label disagrees

The pin has the pinout's name, the connection keeps the source's label, and **Connection details** has a note.

| Pin | Pinout | Source label | What is known |
| --- | --- | --- | --- |
| Amiga 2000 Remake CN301 pin 10 | `_ACK` | `_BUSRST` | Not known which is right. The CIA's ACK input goes only to the video slot here. |
| Amiga 2000 Remake CN302 pin 16 | `_DKWE` | `DKWDB` | The two labels look swapped: pin 16 comes from Gary pin 44, write enable, |
| Amiga 2000 Remake CN302 pin 17 | `_DKWD` | `DKWEB` | and pin 17 from Gary pin 45, write data. |
| Amiga 4000T CN550 pin 1 | `_FORWARD` | `LEFT_0` | It leads to `FORW0`, the forward input. |
| Amiga 4000T CN560 pin 1 | `_FORWARD` | `RIGHT_1` | It leads to `FORW1`, the forward input. |

Also, Amiga 4000T CN560 pin 39 is labelled `SER_PIN25`, but is where serial pin 13 comes out. Neither pin carries a signal, so there is no note.

## Rules

- A connection with no name in the source (blank, or a generated name such as `N$18629` or `Net-(CN305-Pad2)`) takes the pin's name, with a note. A name the source has is kept. Ground connections stay `GROUND`, and a connection on an `NC` pin is left as it is.
- On the Amiga 500, 600 and 1200, the source has nothing joined to serial pin 1, so `SHIELD` there is only the pin's name.
- The names are not evidence of physical continuity, and say nothing about the parts between the port and the rest of the circuit.
