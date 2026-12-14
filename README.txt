Amiga 600 Rev 2A Offline PCB Explorer — v0.8 modular test build

START
1. Extract the complete ZIP, keeping the folder structure intact.
2. Open index.html directly in a modern browser (double-click it).
3. No server, installation, network access, package manager or OS-specific launcher is required.

This test build separates the original v0.8 application into ordinary local files:

index.html                         Page structure and ordered script loading
css/explorer.css                   All styles
js/app.js                          Existing application and interaction logic
data/a600-rev2a/board.js            Embedded SVG board artwork
 data/a600-rev2a/pads.js            Pad/via records and pin/signal metadata
 data/a600-rev2a/traces.js          Per-net copper geometry records
 data/a600-rev2a/components.js      Component references, types and values

The data files are classic JavaScript scripts that define top-level constants.
The page loads them synchronously in a fixed order before js/app.js. This is
intentional: the build does not use ES modules, import/export, fetch(), XHR,
Workers, or any runtime server, avoiding the local-file origin restrictions
that affect those mechanisms in some browsers.

FUNCTIONAL SCOPE
This is intended as a packaging/refactoring-only test. Board artwork, pad and
component databases, net geometry, search, click selection, trace highlighting,
front/back views, zoom/pan, PCB colour choices and black canvas background are
carried over from the supplied v0.8 build. No WebGL renderer is included.

TESTING
The build was checked through multiple automated rounds. See TEST_REPORT.txt
for the precise tests and any environment limitation. The test browser used a
local HTTP host because this execution environment blocks file:// navigation
with ERR_BLOCKED_BY_ADMINISTRATOR. That local host was used only as a test
harness; the delivered application itself does not start or require a server.

IMPORTANT
Keep the folder structure intact. Do not open app.js directly; open index.html.
