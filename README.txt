Amiga 600 Rev 2A Offline PCB Explorer — v0.7

START
1. Extract this ZIP to a folder.
2. Double-click Amiga600_Rev2A_Offline_Explorer.html.
3. The SVG artwork and pin/net database load automatically. No network, server, database engine or installation is required.

WHAT CHANGED IN v0.7
- Replaced inferred geometric connectivity with the supplied Rev 2A database's exact pad-to-line mappings.
- Clicking a pad identifies its component, package/value, pin number and pin-function label.
- Displays the PCB net identifier separately from the IC pin function.
- Highlights every associated top/bottom trace segment, pad flash, solder-mask marker and pad hit target using the source LINE record.
- Lists all connected component pads with layer, reference, part/value and pin designation; vias are counted separately.
- Searching supports component references, part values, PCB net labels and pin functions (for example U12, N$18543 or CHROMA_IN).
- PCB colour selector remains available; the area surrounding the board stays black and silkscreen switches between light/dark for contrast.

VERIFIED EXAMPLE
Clicking U12 pin 17 selects pin function CHROMA_IN, PCB net N$18543, LINE574. It highlights the actual source geometry and lists C222, Capacitor 100nF, pin 2 (POS), plus two via entries. The embedded source has 5,844/5,844 pad IDs and 28,888/28,888 trace geometry IDs resolving against the SVG.

SOURCE DATA
The HTML embeds the database content from the supplied A600_REV2A.7z archive. Its database tables include DATA_SVG (the original vector board artwork), FULL_SET (pad, part, pin, signal and line lookup), LINE (the SVG objects making up each copper net), and COMPONENT (part reference/value/fingerprint).

SIGNAL-NAME DISTINCTION
Pin function labels such as CHROMA_IN are stored in FULL_SET._PININFO (for example “17 (CHROMA_IN)”). The PCB net label is stored separately in SIGNAL_LINE/_SIGNAL (for example N$18543). The app displays both because they are not interchangeable. The source archive does not explain the provenance of every pin-function label; it does contain the labels themselves.

LIMITATION
The archive's own project README warns that the A600 Rev 2A layout is beta and may contain errors. The application reports the source database exactly; it does not independently verify every net against physical continuity. Verify critical repair decisions with a meter.

This is a private offline project build. The supplied archive is not included in the ZIP because its data is embedded in the HTML.
