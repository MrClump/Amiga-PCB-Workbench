Amiga 600 Rev 2A Offline PCB Explorer — v0.13.7 DEVELOPMENT BUILD

START
1. Extract the entire ZIP, preserving the folder structure.
2. Double-click index.html.
3. No server, installation, network connection or platform-specific launcher is required.

CURRENT INTERACTIONS
- Hover over a clickable component or connector pad to temporarily highlight its complete associated net. Moving off the pad removes the preview and restores any locked selection.
- Hovering directly over copper traces does nothing.
- Click a pad or copper trace to lock/select its complete net. Click the selected net again, or blank board space, to clear it.
- Use the combined search for component references, pin functions, signal names and PCB net IDs.
- The right information panel can be collapsed to a narrow right-edge tab and reopened. Its left edge can be dragged to resize it.
- The top controls toolbar can be fully hidden. Its toggle remains centred in the fixed header, with the arrow pointing up while the toolbar is open and down while it is collapsed. The toolbar does not leave a tab or change shape.
- PCB palettes: Green (default), Black and White. White uses blue/purple selection colours for contrast.

DATA QUALITY REPORT
Open the “Data quality report” link in the application header, or open data-quality.html directly. It contains the complete audit counts and source-data exceptions.

OFFLINE / PORTABILITY
The app uses classic external JavaScript files and external CSS files. It does not use ES modules, fetch(), XMLHttpRequest or a local server. All artwork and board data are included in the package. It is intended to run in current desktop browsers on Windows, Linux and macOS.

STABILITY
This is a development build. Keep v0.12 as the stable fallback until the newer interactions have been tested in your browsers. The v0.12 stable package has not been modified.

SOURCE DATA CAVEAT
The source A600 Rev 2A dataset is marked beta. Warnings identify source-data exceptions; they do not establish physical faults on a board. Verify critical connections with a continuity meter.
