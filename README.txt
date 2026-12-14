AMIGA 600 REV 2A OFFLINE PCB EXPLORER — v0.10 AUDIT FIXES

START
1. Extract the complete ZIP, keeping its folder structure intact.
2. Double-click index.html.
3. No server, installation, network access, package manager or OS-specific launcher is required.

WHAT CHANGED FROM v0.9
1. GROUND handling and missing pad highlights
   - LINE1 and LINE129 now resolve to one GROUND selection.
   - Both source geometry records are highlighted together.
   - All endpoint click targets from FULL_SET are highlighted for every net,
     independently of the incomplete PAD_TOP/PAD_BOT arrays.
   - This restores the 70 ordinary P9 connector pads and 60 ground endpoints
     omitted from the source pad-highlight arrays.
   - Ground rows with blank or 'null' source signal strings are displayed as GROUND.

2. E588C fingerprint correction
   - Both E588C pad rows now use the canonical E588C component fingerprint from
     COMPONENT rather than E582C's fingerprint. Net assignments are unchanged.

3. Component index coverage
   - U7, X2, R951F and E524R have been added to the component index using the
     information present in FULL_SET.
   - The source doesn't provide body fingerprints for U7, X2 or E524R, so those
     are marked as unavailable rather than fabricated. R951F's fingerprint is
     populated from its FULL_SET pad records.

4. Non-destructive data-quality warnings
   - Global panel reports 57 one-sided via IDs, 39 single-pad nets without
     track strokes, 3 orphan pad-array IDs and the unresolved shared geometry
     conflict.
   - Selecting a net shows relevant warnings for one-sided vias, nets with no
     routed copper geometry, GROUND's special representation and the shared
     GROUND / /REGEN geometry object.
   - The GROUND / /REGEN shared path is deliberately left unchanged.

SOURCE-DATA LIMITATIONS RETAINED
- 57 vias have only one side represented in the source database. This does not
  establish that the physical features are unplated or open.
- 39 single-endpoint nets contain no LINETOP/LINEBOT strokes in the database.
  Some may be intentional no-connects; others may be incomplete source routes.
- The path a01b606ef791eae2fbb3f705eb945aba remains assigned to both LINE1
  (global GROUND) and LINE659 (/REGEN). The source conflict is shown as a warning;
  no automatic reassignment has been made.
- Three non-ground pad-array identifiers have no corresponding FULL_SET record:
  click_BOT_10709, click_BOT_10708 and click_BOT_10705. Three more extra IDs
  appear only in the LINE129 ground overlay. They are retained and identified in
  SOURCE_DATA_DIAGNOSTICS.json; no endpoint identities are invented.

FILE STRUCTURE
index.html                         Page structure and ordered script loading
css/explorer.css                   Styles, colours, warnings and SVG hit testing
js/app.js                          Application logic
 data/a600-rev2a/board.js           Embedded SVG board artwork
 data/a600-rev2a/pads.js            Pad/via, component, pin and signal records
 data/a600-rev2a/traces.js          Copper geometry per net
 data/a600-rev2a/components.js      Component index (with documented supplements)
 data/a600-rev2a/qa.js               Source-data diagnostics and warning metadata

No ES modules, import/export, fetch(), XHR, workers, server or external resources
are required. Open index.html directly.

TESTING
See TEST_REPORT.txt, AUDIT_CORRECTIONS.csv, SOURCE_DATA_DIAGNOSTICS.json and the regression JSON/CSV files.
The supplied archive's COMPONENT, FULL_SET and LINE tables were used as the source authority.
Automated Chromium checks passed 100 random pad selections and 100 paired v0.9/v0.10 regression
rounds, plus targeted ground, connector, via, conflict, U12/C222 and UI checks. See TEST_REPORT.txt
for the testing method and its file:// test-environment limitation.
The app remains an aid to board diagnosis; verify critical repairs with a meter.
