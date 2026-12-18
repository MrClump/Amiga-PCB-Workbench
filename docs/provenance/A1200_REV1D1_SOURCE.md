# A1200 Rev 1D.1 source data provenance

- Source repository: https://github.com/MrClump/Amiga-PCB-explorer-Custom
- Pinned source commit: 99438780fec17db029e924e88ed57f86008120b5
- Database archive: db/A1200_REV1D1.7z
- Git blob SHA-1: 0084a783d517babcbc7249a17870b8e9fd250a97
- Archive SHA-256: bbac721e1597e82c474d46e9015d8555652b1689aad79bb22f1278eefd7b4139
- Extracted SQL SHA-256: 61e891546ed7fb47375d85c63843a289f08be57f64bb383247ac0dc2bcbefd82

The import uses the upstream SQL database, not the separate Gerber / .lay6 archive.

## Source tables

- DATA_SVG supplies board artwork.
- FULL_SET supplies pad IDs, component references, pin descriptions, signal labels, layers and trace IDs.
- LINE supplies copper, flash, solder-mask and pad-array geometry IDs.
- COMPONENT supplies the component index and footprint fingerprints.

## Board-specific convention

The upstream ReadMe.txt states that LINE1 always corresponds to GROUNDs, including all ground, video, audio and generic ground points. Workbench therefore normalises LINE1 to GROUND even though many per-pad SIGNAL labels say VIDEO.

The generated QA report records missing line rows, missing SVG click targets, incomplete pad arrays, component-index gaps and source nets without copper strokes. It does not fabricate trace geometry or component fingerprints.

## Source catch-all line LINE1345 (issue #82)

The LINE1345 row has every geometry field empty: no copper, flash, pad overlay or pad-target IDs. FULL_SET assigns 107 records to it, all vias, with blank or `null` signal labels. Matched by position against Locator2, 103 of them fall into 70 different Locator2 nets (GND 19, main VCC 6, and one or two on each of the rest), as the Locator2 audit (issue #99) recorded before this handling was added. LINE1345 is therefore a catch-all bucket, not a net, like the CD32 LINE0 null-copper sentinel. The [Locator2 audit report](../audits/locator2/a1200-rev1d1.md) now lists the isolated LINE1345 vias that sit on a Locator2 net with other pads, under "Isolated Workbench endpoints on Locator2 nets".

Workbench keeps `LINE1345` as each record's `sourceTraceId`, declares it in `PAD_LINE_INTEGRITY.nullCopperLines`, and never treats it as a net:

- **19 vias join GROUND (LINE1).** The builder reads the committed Locator2 snapshot (`docs/provenance/locator2/a1200-rev-1d1.geometry.json.xz`, used with its owner's permission) and matches pads by position with the shared matcher `scripts/cd32_plane_nets.py`. The Locator2 net that holds most of LINE1's pads (927 of 930 matched) is net 2, named GND. The 19 LINE1345 vias that match that net, including via #11869 (`click_BOT_11869`), are assigned to LINE1 for highlighting and navigation. The data-quality page lists them with the evidence, and the GROUND panel notes them. This is second-source evidence, not proof of physical continuity.
- **The other 88 records stay isolated.** Each has its own trace, `NULL_PAD:<pad id>`, with empty geometry. Two of them, `click_TOP_5405` and `click_TOP_5407`, have no SVG click target. Locator2 places some of them on VCC, VIDEO or nets that one other LINE holds; they are not reattached.

The builder stops if the LINE1345 row gains geometry, if the record count or kind changes, if Locator2's net for LINE1 is not a clear GND majority, or if the number of LINE1345 vias on it is no longer 19.

Three small A1200 lines without copper also have pads that Locator2 places on more than one net: LINE256 (2 pads), LINE282 (2 pads, on two separate Locator2 nets both named VIDEO) and LINE640 (3 records, no LINE row). They are listed in the Locator2 audit report and are not isolated.

## Rebuilding

Run python scripts/build_a1200_rev1d1.py with py7zr==0.22.0. The script downloads the archive from the pinned source commit, verifies its SHA-256, extracts the SQL dump and rebuilds the static offline package.

## P1 expansion edge connector

The A1200 P1 150-pin trapdoor expansion connector is not represented by ordinary COMPONENT / FULL_SET pad records in the pinned source database. Its contacts are represented as horizontal copper paths in the SVG and are indexed through the corresponding LINE records.

The verified path signature is X=1984 to X=2054, on a 10-unit Y pitch from 762.4 to 1522.4. The pinned artwork contains 140 matching paths: 67 top-copper and 73 bottom-copper paths, covering 75 distinct contact positions and 128 distinct nets. Two positions have no copper path in either side's source data. The adapter uses this signature only to enable hover preview on P1; ordinary copper paths remain click-only.
