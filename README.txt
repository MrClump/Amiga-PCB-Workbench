AMIGA 600 REV 2A OFFLINE PCB EXPLORER — v0.9

START
1. Extract the complete ZIP, keeping its folder structure intact.
2. Double-click index.html.
3. No server, installation, network access, package manager or OS-specific launcher is required.

FIX IN v0.9 — HIDDEN-SIDE PAD HIT TARGETS
The previous build could allow a pad hit-target belonging to the hidden side of
the board to intercept a click. This happened because the side hit-target groups
and their children used pointer-events:all. SVG visibility:hidden did not reliably
remove those explicit child hit targets from pointer hit-testing.

The stylesheet now forces pointer-events:none on both each hidden-side interaction
group and all its descendants. Visible-side hit targets remain interactive. The
fix applies symmetrically to top and bottom, and includes CLT, CLB, CPT and CPB.

The application remains modular and local-file friendly:
- index.html — page structure and ordered script loading
- css/explorer.css — styles and SVG hit-testing rules
- js/app.js — application and interaction logic
- data/a600-rev2a/board.js — embedded SVG artwork
- data/a600-rev2a/pads.js — pad/via, component, pin and signal records
- data/a600-rev2a/traces.js — copper geometry per net
- data/a600-rev2a/components.js — component references, types and values

No ES modules, import/export, fetch(), XHR, workers, server or external resources
are required. Open index.html directly.

TEST SUMMARY
- 100/100 random screen-centre pad clicks selected the intended pad on the active
  side, returned the correct net, and highlighted the exact expected SVG geometry.
- The sample comprised 60 top-side and 40 bottom-side pads selected from 2,884
  selectable component pads, using random seed 20261213.
- Two explicit overlap probes confirmed that the hidden counterpart pad can no
  longer intercept the click, in both TOP and BOT view modes.
- 100/100 selected geometry lists matched the source LINE_DATA records exactly.
- No JavaScript page errors were recorded.
- Search, connected endpoint navigation, clearing, colours, zoom, pan and front/
  back switching were regression-tested after the change.
- All five JavaScript files pass Node.js syntax checks; every local asset path exists.
- ZIP integrity check passes.

The 100-row detailed evidence is in HIT_TEST_RESULTS.csv and the complete machine
readable test output is in HIT_TEST_RESULTS.json. See TEST_REPORT.txt for detail.

LIMITATION
The automated browser environment blocks direct file:// navigation with an admin
policy. The exact local files were therefore loaded as classic scripts/styles in
an isolated browser page for interactive testing; package paths were checked
separately. This cannot prove file-launch behaviour on every OS/browser combination.

The database source describes the Rev 2A layout as beta. Verify critical repairs
with a meter. This build contains no WebGL renderer.
