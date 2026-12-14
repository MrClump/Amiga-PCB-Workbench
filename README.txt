Amiga 600 Rev 2A Offline Explorer — v0.5

START
1. Extract the ZIP to a folder.
2. Double-click Amiga600_Rev2A_Offline_Explorer.html.
3. The board artwork and connectivity map load automatically.

FIXED IN v0.5
- Fixed the highlight-visibility bug. The previous build checked the SVG layer group instead of the corresponding checkbox, so the selected network could be identified in the side panel while its highlight remained hidden.
- Selected copper networks are now shown with a much more visible magenta outline and yellow highlight.
- Added transparent hit targets at mapped plated-hole centres. You can click in the middle of a plated through-hole, not just on the copper annulus.
- The same geometric network is selectable from the front or back.

RETAINED FEATURES
- Independent front/back layers and internal GND/VCC visual layers.
- Zoom, pan, fit-to-board and layer toggles.
- Board viewing colours: Current colour, Black, White and PCB green.
- Silkscreen colour changes automatically for contrast.

CONNECTIVITY NOTES
The application reconstructs connected copper regions from the top and bottom signal Gerbers. Through-hole targets are mapped by sampling the surrounding annular copper. The build contains 1,332 outer-layer geometric networks, 1,283 inferred top-to-bottom drill joins, and 1,286 mapped drill-centre targets.

The network IDs are not yet mapped to schematic signal names, component references or pin numbers. Internal GND and VCC planes remain viewable but are excluded from tracing until their connectivity can be validated independently. Not every drill is necessarily plated; the pad-centre targets are only added where an outer-layer annular ring was identified.

Treat this as an aid to investigation, not proof of continuity. Verify with a multimeter before repair.

COLOUR NOTE
The Gerber set supplied for this project has no dedicated board-outline/solder-mask substrate layer. The colour selector changes the board viewing area's background and automatically adjusts silkscreen colours for contrast; it does not recolour the copper geometry into a photo-realistic solder-mask model.

SOURCE
The artwork is generated from the Gerber/Excellon files in aliastra/Amiga-600-Rev-2A, which its README describes as converted from SVG data at amigapcb.org. All content needed at runtime is embedded in the HTML; no network access, local server or installation is required.
