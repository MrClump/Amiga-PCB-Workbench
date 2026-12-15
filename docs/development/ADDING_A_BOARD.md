# Adding a board

This guide describes the implementation workflow for adding one exact Amiga PCB model and revision to Prowler. The linked GitHub board issue is the work tracker: its checklist, manual acceptance table and completion criteria define what must be completed and where evidence is recorded. This guide explains how to carry out that work.

Do not treat this guide as permission to infer missing source data. Preserve provenance, report uncertainty and keep board-specific source conventions out of the shared viewer.

## 1. Establish the source and revision

1. Confirm the exact model and PCB revision from the supplied material. Record how the revision was identified; a filename alone is not sufficient evidence.
2. Preserve the original supplied archive unchanged. Record its filename, origin/source URL or repository, pinned commit/tag where available, and a SHA-256 checksum. Distinguish original source files from extracted, transformed and generated files.
3. Identify the source formats and what each actually contains (for example, SVG artwork, Gerber/Excellon, SQL/database tables, or a layout archive). Do not assume a visually similar board or schematic is the same revision.
4. If the source cannot establish the exact revision, stop and record the ambiguity in the issue before building a package.

## 2. Audit the source before transforming it

Inspect both PCB sides and all relevant source tables/files before writing conversion code. Establish the available mappings for:
- board outline, SVG groups/layers and element IDs;
- components, references, values and footprints;
- pads/vias, pin descriptions, layers and stable identifiers;
- nets/line IDs and their relationships to pad records;
- copper, flash, solder-mask, pad-array and other geometry references.

Check for duplicate IDs, missing rows, orphan references, geometry IDs absent from the SVG, inconsistent layer/side labels, ambiguous component records and nets with no rendered copper. Separate genuine source omissions from conversion defects.

Record findings in a board-specific provenance note and/or generated QA report. State what was not present in the source. Never invent pads, traces, component fingerprints, electrical connections or SVG geometry to make the package appear complete. A source-data warning is not proof of a physical fault or continuity.

## 3. Build a reproducible package

The shared loader expects a complete `data/<board-id>/` package containing these six classic scripts, loaded in this order:

1. `board.js` — `SVG_MARKUP`
2. `pads.js` — source-derived pad/via records
3. `traces.js` — source-derived trace geometry records
4. `components.js` — component records
5. `qa.js` — source-data diagnostics
6. `adapter.js` — publishes `window.PCB_BOARD`

Use a lowercase kebab-case board ID that is unique and stable (for example, `a1200-rev1d1`). Keep original source archives separate from generated package files. Put the builder and its pinned dependencies/configuration in the repository when generation is required; it must be possible to explain and repeat how the committed package was produced. Do not silently replace source files with processed output.

If the board source is already in a usable format, still document the package-generation or copy procedure and verify the resulting files. Avoid board-specific assumptions in generic build or loader code.

## 4. Implement the board adapter

The adapter translates the source format into the canonical `window.PCB_BOARD` contract consumed by `js/app.js`. Read [the architecture contract](../architecture/ARCHITECTURE.md) and inspect both existing adapters before implementation.

At minimum, verify and provide the contract's:
- `manifest`: exact board identity/labels, viewBox, sides, default view/theme, geometry field names, selectable geometry fields and SVG metadata;
- `svg`: board artwork;
- `components`, `pads`, `traces` and `qa`: canonical records and diagnostics;
- adapter methods such as `canonicalTraceId`, `relatedTraceIds`, `isGroundLine`, `signalName` and `traceWarnings`.

Map source-specific field names, aliases and exceptions inside this board's adapter. Do not copy A600 or A1200 source conventions into another board unless that board's own source proves the same convention. Keep the shared engine independent of source database schemas and board-specific SVG IDs.

Check that every canonical geometry reference resolves to the intended SVG element, and that all required semantic SVG classes and side/outline metadata are correct. Confirm top/bottom side visibility and board boundary/clipping at useful zoom levels, including stray artwork beyond the physical perimeter.

## 5. Register and load the board

Add one exact model/revision entry to `js/board-registry.js`. Use the same stable ID in the registry, package directory and body data attribute / loader path. Do not register a board until its package is complete.

Confirm that:
- the selector shows the exact model and revision;
- a fresh selection loads all six package scripts in order before the shared app;
- the app continues to work when opened locally via `file://`, without runtime network access;
- switching boards preserves only that board's saved view/selection and clears transient hover/search state;
- the existing boards still load and behave as before.

## 6. Validate the package

Add or adapt focused automated checks for the new board. Prefer reusable package/contract checks where possible, with board-specific source assertions kept separate. At minimum, check:
- source archive checksum and pinned source identity, where applicable;
- package files and registry entry;
- SVG parses and has the expected board identity, outline, sides and required IDs/classes;
- canonical pad/component/trace references resolve consistently;
- QA diagnostics are generated and known source gaps remain visible;
- representative pad/net selection and geometry highlighting;
- shared loader/rendering behaviour and existing-board regressions.

Run the relevant commands documented in `PROJECT_CONTEXT.md`, plus the new board's build and validation commands. Confirm the applicable GitHub Actions workflows pass. Distinguish simulated-DOM tests, real-browser automation and manual checks; one does not substitute for another.

## 7. Complete manual acceptance and record evidence

Work through the manual acceptance table in the board issue. Test the exact board in the app, including both sides, zoom/pan/clipping, representative selections/highlights, board switching and an existing board after the addition. Record Pass, Fail or N/A, browser/device, date, notes and evidence. Do not mark a manual check complete based only on an automated test.

Record source limitations, conversion adjustments, validation results and follow-up issues in the issue and relevant provenance documentation. Close the issue only when its completion criteria are met.

## Related project references

- [Project context](../../PROJECT_CONTEXT.md) — board contract, architecture boundaries and relevant test commands.
- [Architecture](../architecture/ARCHITECTURE.md) — package loading and canonical adapter contract.
- [AI development guide](../AI_DEVELOPMENT_GUIDE.md) — repository working and testing rules.
- [Git workflow](GIT_WORKFLOW.md) — branches, pull requests and merge approval.
- [Source provenance](../provenance/) — existing board-specific examples.

The board issue remains authoritative for scope, progress, acceptance results and completion. This guide is supporting implementation documentation, not a replacement checklist.
