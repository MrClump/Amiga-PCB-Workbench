Amiga PCB Prowler OTG v0.14.0 — board-independent engine refactor

The main Explorer engine now consumes a standard PCB_BOARD contract with normalized component, pad, trace and layer records; it no longer reads the A600 source database field names. The A600 Rev 2A source schema, ground-line aliasing and source-data warning interpretation have been moved into data/a600-rev2a/adapter.js. Board dimensions, side-layer SVG groups, pad ID prefix and geometry field names are declared by the board manifest.

Launch index.html directly. All files are local. No server or installation required.

This is a development build. v0.13.11 remains the reference fallback.

See ARCHITECTURE.md for the board adapter contract and remaining limitation in the separate A600-specific data-quality report.
