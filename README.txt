Amiga 600 Rev 2A Offline PCB Explorer — v0.12

START
1. Extract the entire ZIP, preserving the folder structure.
2. Double-click index.html.
3. No server, installation, network connection or platform-specific launcher is required.

CHANGES IN v0.12
- Removed the global Database quality checks panel and Dataset statistics card from the main interface.
- Added a discreet “Data quality report” link in the header. It opens the standalone data-quality.html report in a separate browsing context.
- Trace-specific source-data warnings appear only when the selected connection is affected: one-sided via records, single-pad nets with no track strokes, pad overlay targets without pin records, and unresolved shared geometry assignments.
- Warnings are concise and link directly to the corresponding line in the separate report.
- Ground's normal LINE1/LINE129 implementation detail is no longer presented as a warning. Its genuine line-specific anomalies (one-sided vias/shared geometry) are still flagged.
- Main layout, selected connection display, connected pad list, SVG artwork, pad hit targets, renderer, colours, zoom, pan and electrical data are otherwise retained from v0.10.

DATA QUALITY REPORT
Open the report from the link in the application header or open data-quality.html directly. It contains the complete audit counts, via exceptions, single-pad/no-geometry list, shared geometry conflict, source pad-array exceptions and the application corrections.

OFFLINE / PORTABILITY
The app uses classic external JavaScript files and external CSS files. It does not use ES modules, fetch(), XMLHttpRequest or a local server. All artwork and board data are included in the package. It is intended to run in current desktop browsers on Windows, Linux and macOS.

SOURCE DATA CAVEAT
The source A600 Rev 2A dataset is marked beta. Warnings identify source-data exceptions; they do not establish physical faults on a board. Verify critical connections with a continuity meter.


CHANGES IN v0.12
- Added explicit, always-visible scrollbars to the right-hand sidebar and to the
  selected-connection, connected-pad and search-results areas. These panes scroll
  independently; the sidebar itself can also scroll when the display is shorter.
- Added visible scrollbars to the tables in the separate Data Quality Report.
- Suppressed the generic no-track warning for LINE10 (U7 pin 2, PA0) and LINE9
  (U13 pin 2, PD7). The user checked both against ACE and confirmed ACE shows no
  connecting trace. They remain documented in the report as ACE-reviewed no-route
  cases, rather than being presented as unresolved faults.

SCREEN LAYOUT
The right-hand content areas are independently scrollable. Scrollbars are styled
for visibility in current Chromium/Firefox browsers. The overall right sidebar also
scrolls if the combined panels exceed the available display height.
