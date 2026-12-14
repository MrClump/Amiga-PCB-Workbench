Amiga 600 Rev 2A Offline Explorer — v0.4

START
1. Extract the ZIP to a folder.
2. Double-click Amiga600_Rev2A_Offline_Explorer.html.
3. The vector board artwork and connectivity map load automatically.

NEW IN v0.4
- Click a visible top- or bottom-copper track or pad to highlight its connected outer-layer copper network.
- The selected network is highlighted across top and bottom copper where joined by through-hole candidates.
- Selection details show its geometric ID, copper layers, joined copper islands, inferred through-hole links and approximate copper area.
- PCB display colour choices: Current colour, Black, White and PCB green.
- Silkscreen contrast changes automatically: light silkscreen on dark/green backgrounds and dark silkscreen on white.

CONNECTIVITY NOTES
The application reconstructs connected copper regions from the top and bottom signal Gerbers. Through-hole links are inferred when the centre of a drill location is covered by copper on both outer copper layers. This first pass identified 1,332 outer-layer geometric networks and 1,283 inferred top-to-bottom drill joins. Internal GND and VCC planes remain viewable, but are excluded from tracing until their connectivity can be validated independently.

The network IDs are not yet mapped to schematic signal names, component references or pin numbers. Not every drill is necessarily plated; the current join rule is an inference from the copper artwork. Treat this as an aid to investigation, not proof of continuity. Verify with a multimeter before repair.

COLOUR NOTE
The Gerber set supplied for this project has no dedicated board-outline/solder-mask substrate layer. The colour selector changes the board viewing area's background and automatically adjusts the silkscreen colours for contrast; it does not recolour the copper geometry into a photo-realistic solder-mask model.

SOURCE
The artwork is generated from the Gerber/Excellon files in aliastra/Amiga-600-Rev-2A, which its README describes as converted from SVG data at amigapcb.org. All content needed at runtime is embedded in this HTML; no network access, local server or installation is required.
