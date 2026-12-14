Amiga 600 Rev 2A Offline PCB Explorer — v0.14.3 DEVELOPMENT BUILD

START
1. Extract the entire ZIP, preserving the folder structure.
2. Double-click index.html.
3. No server, installation, network connection or platform-specific launcher is required.

CURRENT INTERACTIONS
- Hover over a clickable component or connector pad to temporarily highlight its complete associated net. Moving off the pad removes the preview and restores any locked selection.
- Hovering directly over copper traces does nothing.
- Click a pad or copper trace to lock/select its complete net. Click the selected net again, or blank board space, to clear it.
- Use the combined search for component references, pin functions, signal names and PCB net IDs. Search results grow to use the available screen height; a scrollbar appears only when the result list exceeds that space. All matching records are included (no fixed 80-result cap).
- The right information panel can be collapsed to a narrow right-edge tab and reopened. Its left edge can be dragged to resize it.
- The top controls toolbar can be fully hidden. Its centred toggle now uses a compact horizontal tab styled to match the right-panel collapse/expand control. The arrow points up while the toolbar is open and down while it is collapsed; the toolbar disappears completely.
- PCB palettes: Green (default), Black and White. White uses blue/purple selection colours for contrast.

DATA QUALITY REPORT
Open the “Data quality report” link in the application header, or open data-quality.html directly. It contains the complete audit counts and source-data exceptions.

OFFLINE / PORTABILITY
The app uses classic external JavaScript files and external CSS files. It does not use ES modules, fetch(), XMLHttpRequest or a local server. All artwork and board data are included in the package. It is intended to run in current desktop browsers on Windows, Linux and macOS.

STABILITY
This is a development build. Keep v0.12 as the stable fallback until the newer interactions have been tested in your browsers. The v0.12 stable package has not been modified.

SOURCE DATA CAVEAT
The source A600 Rev 2A dataset is marked beta. Warnings identify source-data exceptions; they do not establish physical faults on a board. Verify critical connections with a continuity meter.

OPPOSITE-SIDE HIGHLIGHTING
- Enabled by default. Highlighted trace sections and pads on the other PCB side appear at 45% opacity.
- The “Show opposite side” checkbox is immediately to the right of the PCB colour dropdown and can be switched off at any time.
- Ghosted geometry cannot intercept mouse clicks.

Current release note (v0.14.5): GND reverse-side routing remains cyan/white at 18% opacity so it does not obscure the visible PCB side. The project is now named Amiga PCB Prowler OTG.
