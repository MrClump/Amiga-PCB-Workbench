# Adding a board

This guide describes the implementation workflow for adding one exact Amiga PCB model and revision to Amiga PCB Workbench. The linked GitHub board issue is the work tracker: its checklist, manual acceptance table and completion criteria define what must be completed and where evidence is recorded. This guide explains how to carry out that work.

Do not treat this guide as permission to infer missing source data. Preserve provenance, report uncertainty and keep board-specific source conventions out of the shared viewer.

## Required issue checklist upkeep

The board issue is the live progress tracker, not just a final sign-off form. **Update its progress checklist as the work proceeds. Do not leave completed actions unticked until the end of the task.**

1. At the start, read the issue checklist and use it to structure the implementation.
2. As soon as an action is fully completed and its evidence exists, tick that exact item in the issue. Add a short note or link where useful, especially for source provenance, generated packages, QA findings and test results.
3. Leave an item unchecked if any part of it remains unverified. If an item combines automated and manual work, either leave it unchecked until both are complete or clarify in the issue which part is complete and which remains.
4. Keep CI status accurate: a workflow that is queued, running, awaiting approval or failed is not a passing workflow. Tick the CI item only after the required pull-request workflows have completed successfully.
5. Never tick manual acceptance based on automated tests, source inspection or an assistant's review. The person carrying out the manual test records Pass/Fail/N/A, browser/device and evidence in the issue's manual acceptance table.
6. Record source limitations, conversion decisions and validation evidence in the provenance/QA documentation and link or summarise them in the issue as they are established.
7. Keep the issue open until every required checklist item and completion criterion is satisfied. Do not merge or close it merely because the implementation package has been generated.

A useful rule: **tick completed implementation actions immediately; reserve visual/manual acceptance and final completion for the actual manual tester.**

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

Check for duplicate IDs, missing rows, orphan references, geometry IDs absent from the SVG, inconsistent layer/side labels, ambiguous component records and nets with no rendered copper. Separate genuine source omissions from conversion defects. Run the [connectivity integrity checks](#connectivity-integrity-checks) on the first package build, before any connectivity fix, so you know what the source passed straight through looks like.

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

The application ZIP holds only the files listed in [`package-contents.txt`](../../package-contents.txt) ([#48](https://github.com/MrClump/Amiga-PCB-Workbench/issues/48)). It includes `data/` whole, so a new board's six package files are released without a list change, and the board's `data-quality-<board-id>.html` page and `js/data-quality-*.js` script are covered by the existing `data-quality*.html` and `js/` entries. Because whole folders are included, put only runtime files in `assets/`, `css/`, `js/` and `data/`. Source archives, snapshots, builders, notes and tests go under `docs/` or `scripts/`, which are never released. `npm run test:core` fails if one of those folders holds another file type, or if the app refers to a file the list leaves out.

## 4. Implement the board adapter

The adapter translates the source format into the canonical `window.PCB_BOARD` contract consumed by `js/app.js`. Read [the architecture contract](../architecture/ARCHITECTURE.md) and inspect both existing adapters before implementation.

At minimum, verify and provide the contract's:
- `manifest`: exact board identity/labels, viewBox, sides, default view/theme, geometry field names, selectable geometry fields and SVG metadata;
- `svg`: board artwork;
- `components`, `pads`, `traces` and `qa`: canonical records and diagnostics;
- adapter methods such as `canonicalTraceId`, `relatedTraceIds`, `isGroundLine`, `signalName` and `traceWarnings`.

Map source-specific field names, aliases and exceptions inside this board's adapter. Do not copy A600 or A1200 source conventions into another board unless that board's own source proves the same convention. Keep the shared engine independent of source database schemas and board-specific SVG IDs.

Check that every canonical geometry reference resolves to the intended SVG element, and that all required semantic SVG classes and side/outline metadata are correct. Confirm top/bottom side visibility and board boundary/clipping at useful zoom levels, including stray artwork beyond the physical perimeter.

## 5. Keep source structures separate from the canonical contract

The six package scripts contain source-derived data; they are not themselves Loupe's interface. The final `adapter.js` is the boundary between that board's source representation and the canonical `window.PCB_BOARD` contract. Follow the contract in [the architecture document](../architecture/ARCHITECTURE.md), and inspect both existing adapters before choosing how to map the new source.

### Package globals

The standard scripts publish these globals for the adapter:

| File | Global | Role |
| --- | --- | --- |
| `board.js` | `SVG_MARKUP` | SVG artwork markup |
| `pads.js` | `FULL_SET` | Source pad/via records |
| `traces.js` | `LINE_DATA` | Source trace/geometry records |
| `components.js` | `COMPONENTS` | Source component records |
| `qa.js` | `QA_DATA` | Board-specific source-data diagnostics |
| `adapter.js` | `window.PCB_BOARD` | Normalised interface consumed by the shared app |

Keep the package script names and globals compatible with the loader. The internal fields of `FULL_SET`, `LINE_DATA`, `COMPONENTS` and `QA_DATA` may reflect the supplied source and can differ between boards. Do not assume a new source database uses the A600 or A1200 field names.

### Canonical adapter output

The adapter must expose the following common shape:

```js
window.PCB_BOARD = {
  manifest,
  svg: SVG_MARKUP,
  components,
  pads,
  traces,
  qa: QA_DATA,
  canonicalTraceId,
  relatedTraceIds,
  isGroundLine,
  signalName,
  traceWarnings
};
```

The canonical records consumed by the shared app are:

```js
// One component
{ id, fingerprint, type, value }

// One pad or via
{ id, traceId, name, value, pinInfo, layer, signal, signalLabel }

// One trace: trace ID -> canonical geometry groups
{
  LINE_ID: {
    topCopper: [],
    bottomCopper: [],
    bottomFlash: [],
    topFlash: [],
    topSolderMask: [],
    bottomSolderMask: [],
    topPadOverlay: [],
    bottomPadOverlay: [],
    topPadTargets: [],
    bottomPadTargets: []
  }
}
```

The trace geometry arrays contain SVG element IDs, not SVG markup or electrical-net guesses. The keys are canonical names: use the names declared in `manifest.geometryFields`. `manifest.selectableGeometryFields` is the subset that can initiate a trace selection. Keep these names stable even when the source uses different names.

The manifest must provide the board-specific identity and presentation metadata required by the architecture contract: `id`, `name`, `revision`, `viewBox`, `defaultSide`, `defaultTheme`, `geometryFields`, `selectableGeometryFields`, `layerToSide`, `svg` metadata and `sides`. Supply the relevant title/labels and viewport clipping metadata used by the current app. Side keys and SVG group IDs are board-defined; the shared app must not depend on literal `TOP`/`BOT` keys or a particular board's element IDs.

The SVG must expose the shared semantic class vocabulary used by the renderer: `board`, `draw`, `pads`, `pads_click`, `silk` and `hole`. The adapter's manifest identifies the SVG root, runtime ID, outline group and pad ID prefix where applicable.

### What the existing boards demonstrate

- **A600 Rev 2A:** its source `LINE_DATA` uses fields such as `LINETOP`, `LINEBOT`, `flash_BOT`, `CPT` and `PAD_TOP`. Its adapter maps those fields into the canonical geometry names. It also handles A600-specific LINE1/LINE129 ground aliasing and paired geometry.
- **A1200 Rev 1D.1:** its `LINE_DATA` is already stored with canonical geometry names, so its adapter can pass the trace structure through. It has its own LINE1 ground convention and its own source-data diagnostics and P1 hover metadata.

Both adapters normalise pad records into the same canonical pad fields and component records into the same canonical component fields. Their raw source records and QA report shapes are not required to be identical.

### QA is deliberately board-specific

Pass the board's `QA_DATA` through as `window.PCB_BOARD.qa` and interpret it in that board's adapter methods, especially `traceWarnings`. Its warnings are HTML, so escape every source or QA value joined into them, with a small `esc` helper in the adapter as the existing adapters do, and escape source values on the board's data-quality page too. `docs/testing/source_text_escaping_test.js` checks both for the registered boards; add the new board's fields to its injection list (issue #129). The diagnostic schema should describe the actual source limitations and audit findings for that board. Do not force A600 and A1200 QA fields into a fabricated universal schema, and do not turn missing source geometry into invented records. A future shared QA schema would need a separately designed and tested contract; it is not a requirement for adding a board now.

## 6. Register and load the board

Add one exact model/revision entry to `js/board-registry.js`. Use the same stable ID in the registry, package directory and body data attribute / loader path. Do not register a board until its package is complete.

Confirm that:
- the selector shows the exact model and revision;
- a fresh selection loads all six package scripts in order before the shared app;
- the app continues to work when opened locally via `file://`, without runtime network access;
- switching boards preserves only that board's saved view/selection and clears transient hover/search state;
- the existing boards still load and behave as before.

### Update the README overview diagram

The README's "How it fits together" section shows every supported board as its own data pack in [`docs/architecture/how-it-fits-together.svg`](../architecture/how-it-fits-together.svg). **Whenever a board is added, update that diagram in the same pull request** so it lists the new board, and update the SVG's `<title>`/`<desc>` text and the README image's alt text to match. The diagram is a hand-written, self-contained SVG: keep its fixed logo colours and white background so it renders the same on GitHub in light and dark themes. Its 680-pixel width fits six board columns; a seventh board needs narrower columns or a second row rather than columns running off the edge. Open the SVG in a browser to check the layout before committing.

## 7. Validate the package

Add or adapt focused automated checks for the new board. Prefer reusable package/contract checks where possible, with board-specific source assertions kept separate. At minimum, check:
- source archive checksum and pinned source identity, where applicable;
- package files and registry entry;
- SVG parses and has the expected board identity, outline, sides and required IDs/classes;
- canonical pad/component/trace references resolve consistently;
- QA diagnostics are generated and known source gaps remain visible;
- representative pad/net selection and geometry highlighting;
- shared loader/rendering behaviour and existing-board regressions;
- the [connectivity integrity checks](#connectivity-integrity-checks), with the board's report committed and passing.

Run the relevant commands documented in `PROJECT_CONTEXT.md`, plus the new board's build and validation commands. Confirm the applicable GitHub Actions workflows pass. Distinguish simulated-DOM tests, real-browser automation and manual checks; one does not substitute for another.

## Connectivity integrity checks

The investigations in issues [#56](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56), [#81](https://github.com/MrClump/Amiga-PCB-Workbench/issues/81) and [#82](https://github.com/MrClump/Amiga-PCB-Workbench/issues/82) found connectivity problems in imported AmigaPCB data that the package validator does not catch. Every new board is checked for them during implementation ([#83](https://github.com/MrClump/Amiga-PCB-Workbench/issues/83)). Run the check from the repository root:

```sh
python3 scripts/check_connectivity.py                  # all boards; writes docs/audits/connectivity/
python3 scripts/check_connectivity.py --board <id>     # one board
python3 scripts/check_connectivity.py --check          # what npm run test:core runs
```

Each check runs twice: **before**, with the source passed straight through (every pad on its FULL_SET `_LINE`, every LINE its own net), and **after**, through the board's adapter. If the board has a committed Locator2 snapshot (see [`docs/provenance/locator2/`](../provenance/locator2/README.md); snapshots are committed with their SHA-256 and fetch date, and never fetched at runtime), it is also compared with it. Otherwise the check runs in source-only mode and its report says so. Locator2 may hold a different revision of a board; the A2000 Remake is an example, and is not compared.

| Check | What it finds | Policy |
|---|---|---|
| Pad assignment vs LINE pad lists | A pad whose FULL_SET `_LINE` differs from a LINE whose pad-target list names it, after `PAD_LINE_INTEGRITY.aliases`. Pads in a declared null line are counted separately (the #56 pattern). | **Fails** unless declared in `CONNECTIVITY_ALLOWANCES.padLineMismatches`. |
| Catch-all lines | A line with no geometry (or no LINE row) and at least 5 records, all vias (the #82 pattern). | **Fails** unless declared in `PAD_LINE_INTEGRITY.nullCopperLines`. |
| Fragmentation by source label | One power or ground label (GND, GROUND, VCC, +12V, +AV…) spread across 5 or more pieces, a pad in a null line counting as its own piece (the #56 and #81 pattern). Also: many pads with one label in a null line, and an empty `LINE1`. | Reported. |
| Fragmentation against Locator2 | One Locator2 net split into 5 or more pieces. | Reported. |
| Lines that mix nets | A source line whose pads Locator2 places on more than one net, compared by Locator2 net ID, because separate nets can share a name. | Reported; never altered. |

The thresholds and the fail/report split are the owner's decisions on #83. A label is only a sign: several separate nets can share a label (Locator2 has more than one net named VCC on the A1200), and a capacitor's NEG/POS pin labels are not net evidence.

**Fix or declare every finding.**

- Fix a finding in the board's builder and adapter, using the patterns from #56, #81 and #82: a null line declared in `PAD_LINE_INTEGRITY.nullCopperLines`, with its records isolated or following the one LINE that lists them; plane nets that join LINE fragments through `canonicalTraceId`/`relatedTraceIds`; and catch-all records isolated or joined only where a second source says so. Keep each pad's source line as `sourceTraceId`, never rewrite source records, and keep the warning that highlighting doesn't prove physical continuity.
- Or declare it as an allowance with its reason. `CONNECTIVITY_ALLOWANCES` is one line near the top of the adapter, next to `PAD_LINE_INTEGRITY`. It maps a kind (`padLineMismatches`, `fragmentation`, `mixedLines`) to finding keys and reasons. The keys are `<listing LINE>:<pad id>`, `label:<LABEL>`, `locator2:<net id>` and `mixed:<line>`, as the report shows them. Record the same reason in the board's provenance document. An allowance that matches no finding fails, so stale ones are removed.
- Put both in the **builder**, which generates the adapter. An edit to a generated adapter is lost on the next rebuild, and CI rebuilds the packages.

**A/B confirmation.** When any check differs between before and after, the report lists probe pads: 3–4 pads per finding, taken from different pieces, with the number of pad elements Loupe should highlight in each view. Then:

1. Run `node scripts/connectivity_ab_report.js <board-id>` (add `--browsers=chromium,firefox` for both). It serves the working tree twice: once as committed, and once with `scripts/connectivity_before_view.js` appended to the adapter response, which is the source passed straight through. It selects each probe pad in both, screenshots the board and the panel, compares the highlighted counts with the expected ones, and writes `.build/connectivity-ab/<board-id>/index.html`. The screenshots are not committed.
2. The owner reviews the page and checks a sample of the probe pads in the live app.
3. The owner records Pass or Fail per finding in the board issue's manual acceptance table, with browser/device, date and evidence. The screenshot report supports the manual check; it never replaces it.

## 8. Complete manual acceptance and record evidence

Work through the manual acceptance table in the board issue. Test the exact board in the app, including both sides, zoom/pan/clipping, representative selections/highlights, board switching and an existing board after the addition. Record Pass, Fail or N/A, browser/device, date, notes and evidence. Do not mark a manual check complete based only on an automated test.

Record source limitations, conversion adjustments, validation results and follow-up issues in the issue and relevant provenance documentation. Close the issue only when its completion criteria are met.

## Related project references

- [Project context](../../PROJECT_CONTEXT.md) — board contract, architecture boundaries and relevant test commands.
- [Architecture](../architecture/ARCHITECTURE.md) — package loading and canonical adapter contract.
- [AI development guide](../AI_DEVELOPMENT_GUIDE.md) — repository working and testing rules.
- [Git workflow](GIT_WORKFLOW.md) — branches, pull requests and merge approval.
- [Source provenance](../provenance/) — existing board-specific examples.

The board issue remains authoritative for scope, progress, acceptance results and completion. This guide is supporting implementation documentation, not a replacement checklist.
