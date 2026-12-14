Amiga 600 Rev 2A Offline PCB Explorer — v0.8

INSTALL / START
1. Extract this ZIP to a folder.
2. Double-click Amiga600_Rev2A_Offline_Explorer.html.
3. The board and its connectivity database load locally. No server, internet
   connection or installation is required.

FIX IN v0.8
The v0.7 pad-click handler was attached to the root SVG, but the root SVG also
captured the pointer immediately on pointerdown. Pointer capture retargets the
subsequent click event to the capture element (the SVG root), not the pad under
the cursor. As a result, the handler could not see IDs such as click_TOP_5526
and pad selection appeared to do nothing.

v0.8 removes pointer capture at pointerdown. Click events now retain the actual
SVG pad/track target. Drag-to-pan is handled separately using window-level
pointermove/pointerup tracking and a movement threshold, so a normal click is
not interpreted as a drag. A drag gesture is prevented from selecting a net.

DATA CHECKS
The U12 pin 17 example is present in the embedded database:
  DOT: click_TOP_5526
  Component: U12 (IC CXA1145)
  Pin/function: 17 (CHROMA_IN)
  Signal: N$18543
  Net record: LINE574
All 13 SVG geometry IDs in LINE574 resolve to elements in the embedded SVG.
The pad ID click_TOP_5526 exists in the visible top-side click layer.

RETAINED FEATURES
- Rev 2A board artwork and database-backed net tracing.
- Click pads or traces to highlight the associated line geometry.
- Signal/pin-function names and connected-pad list.
- Search by component, signal, net ID or pin function.
- Top/bottom view switching, zoom, fit and drag-to-pan.
- PCB colour choices: current, black, white and PCB green; the page background
  remains black and silkscreen contrast changes with the palette.

VALIDATION / LIMITATION
The JavaScript syntax was checked with Node. The known U12 pad, net record and
all geometry references were checked against the embedded SVG. Automated
interactive browser testing was unavailable in this run, so please verify pad
clicking in your browser. The source Rev 2A database itself labels the layout
beta; confirm critical board repairs with a meter.
