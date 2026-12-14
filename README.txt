Amiga 600 Rev 2A Offline Explorer — v0.6

START
1. Extract this ZIP to a folder.
2. Double-click Amiga600_Rev2A_Offline_Explorer.html.
3. All PCB artwork, geometric connectivity data and the starter reference index are embedded.

NEW IN v0.6
- The surrounding board-view canvas remains black for every palette choice.
- Current, Black, White and PCB green palette choices retained for the PCB artwork layers. The viewing canvas remains black in every choice.
- Searchable starter reference index for the main custom ICs and common system signals.
- Schematic pin-reference tables transcribed for U1 MC68000, U2 8375 Agnus HR, U5 Gayle and U7/U8 8520 CIA (selected explicit pin/signal pairs only; ambiguous pairings are deliberately left out).
- Signal descriptions for common processor, chipset, memory, video, keyboard, floppy and I/O signals.

IMPORTANT DATA LIMITS
The colour choices recolour the visible Gerber artwork layers; they do not fill the whole board substrate. The supplied layer bundle has no board-outline or complete solder-mask substrate boundary, so I have not drawn an invented board silhouette.

The component list and pin tables are not yet linked to the physical pad coordinates or geometric network IDs. A search result such as U2 / pin 37 / 7MHz is a schematic cross-reference, not a clickable board pad identification. Physical component locations and pad numbering need to be attached to the Gerber geometry in a later step.

The pinout source available here is the A600 Rev 2 schematic, Rev 1.37, whose drawing title block identifies an A600 Rev 2D PCB. The Rev 2A board is described by the board-reference site as a pre-production board with Gayle -02. These are close revision-family references, but they must not be silently treated as identical pin-for-pin. The Rev 2A board-reference source states 598 parts, 33 chips, 275 named signals and 2,578 pins, but its layout is beta and may contain errors.

The Gerber-derived geometric tracing from v0.5 is retained. It still reports geometric network IDs, not electrically named nets. Internal GND/VCC planes remain visual-only in tracing. Verify continuity with a meter before repair.

GPU / RENDERING
The app uses SVG in the browser DOM. It does not use WebGL or WebGPU. The browser may hardware-accelerate some SVG painting/compositing depending on browser and graphics-driver settings, but JavaScript connectivity logic executes on the CPU.

SOURCE REFERENCES
- Gerber source: https://github.com/aliastra/Amiga-600-Rev-2A
- Rev 2A board/component reference: https://retrodreams.eu/en/tips/boards/a600-rev2a
- A600 Rev 2 schematic: https://www.amigawiki.org/dnl/schematics/A600_R2.pdf
