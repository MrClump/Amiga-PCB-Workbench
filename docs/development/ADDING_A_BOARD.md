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
5. Establish the licence of every source before building a package: the author, the terms, where they are stated and the date checked. No licence file means no licence, so ask the owner how to proceed; do not choose a licence or assume permission. **A board is not merged until its licence is recorded** ([#60](https://github.com/MrClump/Amiga-PCB-Workbench/issues/60)):
   - a row for the board, and for any new source, in [the licence table](../provenance/LICENCES.md);
   - its data folder in a `NOTICE.txt` under `licenses/`, with the licence text if it has one, the authors and what was changed;
   - its row in the README's Licences table and its credit in the README's attribution line;
   - a Source and licence section in its data-quality report.

   `docs/testing/licences_test.js` checks that these are there, except the credit line.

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

The application ZIP holds only the files listed in [`package-contents.txt`](../../package-contents.txt) ([#48](https://github.com/MrClump/Amiga-PCB-Workbench/issues/48)). It includes `data/` whole, so a new board's six package files are released without a list change, and its data-quality report script is covered by the `js/` entry. Put that script in `js/data-quality/`, name it `data-quality-<board-id>.js` with the full board ID (for example, `js/data-quality/data-quality-a1200-rev1d1.js`), and give its path in the adapter's `manifest.dataQualityReport`. Never put a file in the root of the ZIP: only `index.html`, `README.md` and `CHANGELOG.md` belong there ([#222](https://github.com/MrClump/Amiga-PCB-Workbench/issues/222)). `docs/testing/package_contents_test.js` checks both rules. See [Architecture](../architecture/ARCHITECTURE.md) for what a report script must do. Put each board's licence text and notice in `licenses/<board-id>/`, or add it to a notice that already covers its sources; `licenses/` is also included whole. Because whole folders are included, put only runtime files in `assets/`, `css/`, `js/` and `data/`. Source archives, snapshots, builders, notes and tests go under `docs/` or `scripts/`, which are never released. `npm run test:core` fails if one of those folders holds another file type, or if the app refers to a file the list leaves out.

## 4. Implement the board adapter

The adapter translates the source format into the canonical `window.PCB_BOARD` contract consumed by `js/loupe.js`. Read [the architecture contract](../architecture/ARCHITECTURE.md) and inspect both existing adapters before implementation.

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
  traceWarnings,
  probePoints,   // written by scripts/probe_points.py
  easyToHold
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

The manifest must provide the board-specific identity and presentation metadata required by the architecture contract: `id`, `name`, `revision`, `viewBox`, `defaultSide`, `defaultTheme`, `geometryFields`, `selectableGeometryFields`, `layerToSide`, `svg` metadata and `sides`. Supply the relevant title/labels and viewport clipping metadata used by the current app. If the source draws the board on its end, set `rotation` instead of turning the source data; see [Architecture](../architecture/ARCHITECTURE.md). Every board needs an edge, so that only the board is drawn in board colour: `viewportClip.d`, which also clips the artwork, or `boardEdge` where the artwork must not be clipped. Take it from the source; never invent one. The `viewBox` is the edge's bounding box plus 10 units. Side keys and SVG group IDs are board-defined; the shared app must not depend on literal `TOP`/`BOT` keys or a particular board's element IDs.

The SVG must expose the shared semantic class vocabulary used by the renderer: `board`, `draw`, `pads`, `pads_click`, `silk` and `hole`. Inner-layer copper that a source stores with an outer side must not be drawn as `draw`; the A1200, A4000D and CD32 sources mark it `draw2`, which is hidden (issue #71). The A4000T source does too, but there it is complete enough to show, so its builder gives each inner layer a view of its own. Their builders list the lines that use it with `inner_layer_artwork` in `scripts/cd32_plane_nets.py`, and the adapter adds a note to those nets. The adapter's manifest identifies the SVG root, runtime ID, outline group and pad ID prefix where applicable.

### What the existing boards demonstrate

- **A600 Rev 2A:** its source `LINE_DATA` uses fields such as `LINETOP`, `LINEBOT`, `flash_BOT`, `CPT` and `PAD_TOP`. Its adapter maps those fields into the canonical geometry names. It also handles A600-specific LINE1/LINE129 ground aliasing and paired geometry.
- **A1200 Rev 1D.1:** its `LINE_DATA` is already stored with canonical geometry names, so its adapter can pass the trace structure through. It has its own LINE1 ground convention and its own source-data diagnostics and P1 hover metadata.

Both adapters normalise pad records into the same canonical pad fields and component records into the same canonical component fields. Their raw source records and QA report shapes are not required to be identical.

### QA is deliberately board-specific

Pass the board's `QA_DATA` through as `window.PCB_BOARD.qa` and interpret it in that board's adapter methods, especially `traceWarnings`. Its warnings are HTML, so escape every source or QA value joined into them, with a small `esc` helper in the adapter as the existing adapters do, and escape source values in the board's data-quality report too. `docs/testing/source_text_escaping_test.js` checks both for the registered boards; add the new board's fields to its injection list (issue #129). The diagnostic schema should describe the actual source limitations and audit findings for that board. Do not force A600 and A1200 QA fields into a fabricated universal schema, and do not turn missing source geometry into invented records. A future shared QA schema would need a separately designed and tested contract; it is not a requirement for adding a board now.

## 6. Register and load the board

Add one exact model/revision entry to `js/board-registry.js`, in its place in alphabetical order of the label, with numbers compared by size (Amiga 500, then 600, then 1200). The board menu and the website's front page show the boards as listed, and `docs/testing/board_order_test.js` fails if one is out of place. Use the same stable ID in the registry, package directory and body data attribute / loader path. Do not register a board until its package is complete.

Confirm that:
- the selector shows the exact model and revision;
- a fresh selection loads all six package scripts in order before the shared app;
- the app continues to work when opened locally via `file://`, without runtime network access;
- switching boards preserves only that board's saved view/selection and clears transient hover/search state;
- the existing boards still load and behave as before.

### Take the board's pictures

The board menu and the website's landing page show a picture of every registered board, in each PCB colour; the core tests and the online build fail without them ([#268](https://github.com/MrClump/Amiga-PCB-Workbench/issues/268), [#293](https://github.com/MrClump/Amiga-PCB-Workbench/issues/293)). Run `node scripts/capture_board_pictures.js --board=<id>`, check `assets/boards/<colour>/<id>.jpg` by eye for green, black and white, and commit them in the same pull request. The board's page, its address `board/<id>/` and its place in the sitemap then follow from the registry. Write the registry entry on one line, like the others, because the build reads it as text.

### Update the README overview diagram

The README's "How it fits together" section shows every supported board as its own data pack in [`assets/readme/how-it-fits-together.svg`](../../assets/readme/how-it-fits-together.svg). **Whenever a board is added, update that diagram in the same pull request** so it lists the new board, and update the SVG's `<title>`/`<desc>` text and the README image's alt text to match. The diagram is a hand-written, self-contained SVG: keep its fixed logo colours and white background so it renders the same on GitHub in light and dark themes. It has two full rows of five boards and a third row with one. Open the SVG in a browser to check the layout before committing.

## 7. Validate the package

Add or adapt focused automated checks for the new board. Prefer reusable package/contract checks where possible, with board-specific source assertions kept separate. At minimum, check:
- source archive checksum and pinned source identity, where applicable;
- package files and registry entry;
- SVG parses and has the expected board identity, outline, sides and required IDs/classes;
- canonical pad/component/trace references resolve consistently;
- QA diagnostics are generated and known source gaps remain visible;
- representative pad/net selection and geometry highlighting;
- shared loader/rendering behaviour and existing-board regressions;
- the [connectivity integrity checks](#connectivity-integrity-checks), with the board's report committed and passing;
- the [repair data checks](#repair-data-checks), with the results committed and passing.

The board's own browser test runs on every pull request that runs the browser tests. Look at how long it takes in CI. If it makes a job the longest one, give it a job of its own in `browser-tests.yml`, so that the wait does not grow ([keeping the wait short](../testing/TESTING_GUIDE.md#keeping-the-wait-short)).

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

## Probe points for continuity tests

A guided continuity test on ground or 5 V starts from points that the board's adapter gives. They are in one place for every board, `scripts/probe_points.py`.

1. **Ask the owner for the ground points.** They count as verified without a test, so never choose them yourself. Mounting holes are best, then vias, given by the number that the app's search shows.
2. **Find where 5 V comes in:** the part and pin that the power connector's 5 V reaches first, and the connector if that is another part. Have the owner confirm it.
3. Add the board to `POINTS`, call `probe_points.add()` around `port_pins.add()` in its builder, and run `python scripts/probe_points.py --write`.
4. Add what the owner gave to `docs/testing/probe_points_test.js`, and run it. It fails if a point is on the wrong net, or if a net of more than 50 pins has nowhere to start.

## Built-in circuits

Every board has these in its saved circuits menu: `_RESET` (issue #371), then `Clocks`, `RED`, `GREEN`, `BLUE`, `_HSYNC`, `_VSYNC`, `_CSYNC`, `Keyboard`, `Audio left` and `Audio right` (issue #373). A board with two independent oscillators has `CPU clock` after `Clocks`. Leave out any that the board data does not have. The pins are in one place for every board, `scripts/built_in_circuits.py`. For the circuits after `_RESET`, add the board to `OTHERS`, following the rules in [Built-in circuits](../provenance/BUILT_IN_CIRCUITS.md), add its net names to `OTHERS` in `docs/testing/built_in_circuits_test.js`, and record the sources in the same document. For `_RESET`:

1. Trace the reset from the part that makes it to the lines that reach the chips, from a schematic if there is one, and compare it with the board's nets. Never add a connection that the board data does not have.
2. Add the board to `RESET`, with one part and pin for each net and twelve at most. Call `built_in_circuits.add()` around `probe_points.add()` in its builder, and run `python scripts/built_in_circuits.py --write`.
3. Write the nets out again in `docs/testing/built_in_circuits_test.js`, from the schematic and not from the script, and run it. It also fails if the source has one of the nets in pieces and a piece is missing.
4. Record the source, and what was only read from the board data, in [Built-in reset circuits](../provenance/RESET_CIRCUITS.md).

## ICs that can be tested pin by pin

**Test the pins of an IC** (issue #284) takes every part whose name starts with `U`, every `Q` part and every `D` part with three or more pins. A board whose ICs have other names lists them in `board.icNames` in its adapter; `scripts/probe_points.py` writes it. `scripts/audit_repair_data.js` reports the names that do not start with `U`, and `docs/testing/ic_pins_test.js` checks that each listed one exists.

## Repair data checks

Users' repair records refer to a board's pads, nets and components, so its data must fit the [rules they rely on](../architecture/ARCHITECTURE.md#what-repair-records-rely-on). Once the board is registered, or whenever its data changes, run from the repository root:

```sh
node scripts/audit_repair_data.js                       # all boards; writes docs/audits/repair-data/RESULTS.md and js/board-fingerprints.js
node scripts/check_copper_paths.js <id>                 # checks the routes on one board by a second method
node scripts/audit_repair_data.js --releases <id>       # a board already released: what changed since each release
```

1. **Fix every FAIL line**, in the board's builder or adapter. It names the pads, nets, components or copper that break a rule. If the source gives one ID to two components, ask the owner: do not change the source data.
2. **Read the board's rows in RESULTS.md** and commit both files. Gaps, malformed paths, pads without artwork and copper left out of a whole net are reported, not failed. So are the figures under **Components**: how many can be outlined by the outline printed on the board, how many only by their pads, and which have no pads. Record the ones that come from the source in the board's provenance document, and never draw copper to close a gap.
3. **For a board already released,** no pad or component ID may be gone, no component ID may be on other pads, and no pad renamed or moved unless that is the correction being made. If fingerprints changed, users' tests on those nets will ask to be done again: say how many nets in the pull request.

The core tests run `node scripts/audit_repair_data.js --check`, which fails if a board breaks a rule or either file is out of date.

## 8. Complete manual acceptance and record evidence

Work through the manual acceptance table in the board issue. Test the exact board in the app, including both sides, zoom/pan/clipping, representative selections/highlights, board switching and an existing board after the addition. Record Pass, Fail or N/A, browser/device, date, notes and evidence. Do not mark a manual check complete based only on an automated test.

Record source limitations, conversion adjustments, validation results and follow-up issues in the issue and relevant provenance documentation. Close the issue only when its completion criteria are met.

## Board facts

Read this section for any board, adapter or connectivity work. It holds each board's source conventions and the edge-connector hover check every new board must pass.

### Critical board facts

- **CN15 is the A1200 PCMCIA connector.** The large-net hover regression test covers CN15 and its high-fanout GROUND net.
- **P1 is the A1200 150-pin trapdoor expansion connector.** On the Rev 1D.1, its contacts are represented by copper paths in the SVG, not ordinary COMPONENT/FULL_SET pad records. The adapter has a narrowly scoped geometry signature to allow hover preview on matching paths; ordinary copper-track hover remains disabled.
- **CD32 Rev 3 upper-right expansion connector:** its fingers are also copper paths rather than ordinary pad click-target records. The adapter uses a vertical-finger geometry signature and maps each path back to its source LINE/net. The documented mapping is 80 fingers on each PCB side.
- **CD32 Rev 4.1 upper-right expansion connector:** the source maps 79 top-copper fingers and 80 bottom-copper fingers. The adapter only enables hover for mapped paths matching the documented vertical-finger geometry; the unequal counts are preserved as a source limitation. Automated builder validation and Playwright browser tests cover every mapped finger on both sides in Chromium and Firefox.
- **A500 Rev 8A:** source `LINE1` is GROUND. The source contains 5,875 pad/via records and 491 LINE records; one pad ID (P9 pin 1, top) has no SVG target in the source, 154 SVG click targets have no FULL_SET record, 77 geometry IDs are shared across LINE records, and 37 pad-bearing lines have no copper strokes. The SVG has no separately identified physical board perimeter, so no viewport clip is inferred. The source artwork names the 38 pads of edge connector P1B differently from the pad records, and hides them; the builder matches them. It also adds, from the artwork, pad records for the 16 pins of P1 that the source has none for (12 on GROUND, one on D_5 and three not connected), seven for six vias, and P9 pin 1's top shape, so the package has 5,898 pads, 494 nets, no pad without a target, and 147 targets without a pad: the round ends of P1's fingers, and 14 mounting and tooling holes ([#321](https://github.com/MrClump/Amiga-PCB-Workbench/issues/321)). P1A pins 65, 67 and 69 are recorded on DRD_14, DRD_13 and DRD_12 but shown on D_14, D_13 and D_12, the nets of their copper ([#364](https://github.com/MrClump/Amiga-PCB-Workbench/issues/364)). See [A500 Rev 8A provenance](../provenance/A500_REV8A_SOURCE.md).
- **CD32 Rev 3 LINE0 and plane nets (issue #56):** the board has four copper layers, but the source captured only the outer two. The adapter keeps each pad's source line as `sourceTraceId`. LINE0 pads that exactly one copper-bearing LINE lists follow that LINE (170). Five virtual plane nets (`PLANE:GND`, `PLANE:VCC`, `PLANE:+AV`, `PLANE:+VID`, `PLANE:AUDIO`) join the LINE fragments of each power net through `canonicalTraceId`/`relatedTraceIds`, and `PLANE:GND` is ground. VCC and +AV membership comes from source labels checked against Locator2; GND, +VID and AUDIO membership comes from a committed Locator2 snapshot, used with its owner's permission, because no source label identifies them. The other 42 LINE0 endpoints stay isolated. The inner-layer copper is not drawn. See [CD32 Rev 3 provenance](../provenance/cd32-rev3.md#inner-layer-plane-nets-issue-56). CD32 Rev 4.1 has the same root cause and is tracked separately in #89.
- **CD32 Rev 4.1 LINE0 and plane nets (issue #89):** the same approach as CD32 Rev 3, using the shared `scripts/cd32_plane_nets.py`. 38 LINE0 pads follow the one LINE that lists them. Four plane nets (`PLANE:GND`, `PLANE:VCC`, `PLANE:+AV`, `PLANE:AUDIO`) join the fragments, and `PLANE:GND` is ground. GND and VCC membership comes from the source labels `GROUND` and `VCC`, checked against Locator2; +AV and AUDIO membership comes from a committed Locator2 snapshot. Locator2's separate small GND net 234 (R238 pin 1, `LINE65`) is kept out of `PLANE:GND`. The other 41 LINE0 endpoints stay isolated. On both CD32 boards, copper paths that no LINE lists (mostly the outer-layer GND pour) are attached to a plane net where Locator2's copper of that net covers them and nothing they touch disagrees. See [CD32 Rev 4.1 provenance](../provenance/cd32-rev4-1.md#inner-layer-plane-nets-issues-56-and-89).
- **CD32 Rev 4.1 LINE0/LINE1 convention:** the upstream README describes LINE0 as null copper and LINE1 as ground. The imported dump assigns 1,002 pad/via endpoints to LINE0 but supplies no copper geometry for them; the adapter isolates every LINE0 endpoint separately and does not treat source labels such as GROUND or VCC as connectivity. LINE1 has no pad records or geometry, so the adapter does not infer a CD32 ground net. See [CD32 Rev 4.1 provenance and data audit](../provenance/cd32-rev4-1.md).
- **A2000 Remake Rev 1.7 (`a2000-rev6a`):** source `LINE1` is GROUND; every GND-labelled pad is on LINE1. 160 pad records have no LINE; each is isolated as its own `NO_LINE:<pad>` endpoint, and no connectivity is inferred. All 31 connectors, including the Zorro II, CPU and ISA slots, are through-hole FULL_SET pad records on both sides (1,290 per side), and the board has no card-edge fingers, so no copper-finger hover geometry is declared. The SVG omits its closing `</g></svg>`, which the builder appends as a packaging-only correction. The viewport clip follows the source outline path. See [A2000 Rev 6A provenance](../provenance/A2000_REV6A_SOURCE.md).
- **A2000 EATX Rev 3.1 (`a2000-eatx-r31`, issue #166):** the source is a KiCad board file, not an SQL dump, so all four copper layers, planes and drills are in it. `NET1` is GND, the only ground net. A through-hole pad or via has one record per layer (TOP, IN1, IN2, BOT). 20 pads have no net; each is its own `NO_NET:<pad>` endpoint. J503 and J900 are bridged in copper, but their nets stay separate, with a note. All connectors are through-hole pads, so no finger geometry is declared. The silkscreen letter shapes were exported once from KiCad. The board data is GPL-3.0. See [A2000 EATX Rev 3.1 provenance](../provenance/A2000_EATX_R31_SOURCE.md).
- **ReAmiga 4000CR (`reamiga-4000cr`, issue #287):** the source is a Sprint Layout 6 file, which has no net list and no pin numbers. The builder works out the connections from the copper on all four layers, and traces the poured inner planes from the inner-layer Gerbers. `NET1` is GND, the only ground net. A pad or via that goes through the board has one record per layer. Pin numbers come from the builder's `PIN_ORDER` table, checked against the A4000D Rev 2; 14 parts have none, because their order could not be confirmed. U102, the delay line, has the pads of two packages, so its pin numbers start with `DIP-` or `SO-`. The source has no pin names: 2,208 come from the A4000D Rev 2, for the same type of part (on CN651, CN600 and CN452, the name of the pin's signal there), and so do the names of 19 unlabelled connections, which carry a note; 538 more come from datasheets and Commodore's schematic, in the builder's `DOCUMENT_NAMES` (issue #295). 7 connections carry labels that disagree and 79 names are used by separate connections; both are kept, with a note. All connectors are through-hole pads, so no finger geometry is declared. The designers' own terms apply. See [ReAmiga 4000CR provenance](../provenance/REAMIGA_4000CR_SOURCE.md).
- A600-specific source convention: LINE1 and LINE129 are ground aliases with companion geometry.
- A1200-specific source convention: LINE1 is GROUND, including records whose per-pad labels may say VIDEO or audio. Do not apply this rule to A600 or CD32.
- **A1200 LINE1345 catch-all (issue #82):** the source `LINE1345` row is empty, and its 107 records are vias that Locator2 places on about 70 different nets. It is not a net. The adapter keeps `LINE1345` as `sourceTraceId` and declares it in `PAD_LINE_INTEGRITY.nullCopperLines`. The 19 vias that the committed Locator2 snapshot places on GND (the Locator2 net holding 927 of LINE1's 931 matched pads) join `LINE1`, GROUND; the builder works this out with the shared matcher `scripts/cd32_plane_nets.py`. The 6 that it places on main VCC join `PLANE:VCC` (issue #81). Each of the other 82 has its own `NULL_PAD:<pad id>` trace with empty geometry and is an isolated endpoint. See [A1200 provenance](../provenance/A1200_REV1D1_SOURCE.md#source-catch-all-line-line1345-issue-82).
- **A1200 inner-layer plane nets (issue #81):** the board has four copper layers; the source has only the outer two, so VCC and +12V were split into LINE fragments. Three virtual plane nets join them through `canonicalTraceId`/`relatedTraceIds`: `PLANE:VCC` (172 lines and the 6 `LINE1345` VCC vias), `PLANE:VCC_FB401` ("VCC (after FB401)", 3 lines) and `PLANE:+12V` (4 lines). VCC and +12V membership comes from the source labels, checked against the committed Locator2 snapshot; Locator2 decides only the unlabelled `LINE157`, the catch-all vias and the FB401A/B output side, which shares the VCC label but is a separate net. `LINE510` and `LINE127` are labelled VCC but Locator2 puts them on other small nets, so they stay out. `isGroundLine` is still `LINE1`. The inner-layer copper is not drawn. See [A1200 provenance](../provenance/A1200_REV1D1_SOURCE.md#inner-layer-plane-nets-issue-81).
- **A1200 Rev 2B (issue #28):** source `LINE1` is GROUND, and there is no catch-all line. The trapdoor fingers are pad records with the class `pads`, so no finger geometry is declared; `scripts/audit_locator2.py` and the builder name them to the shared matcher by ID prefix. 30 of the 149 were on the wrong net in the source and follow their own copper: 11 to VCC, pin 91 to `_AS`, pin 135 to `_ZORRO`, and 17 shown as not connected. `PLANE:VCC` joins 170 lines; `LINE639`, the output side of ferrites FB401A/B, stays separate, and `LINE34` stays on its own. `LINE903` (R205 pin 1) is an alias of `LINE1`. The builder checks a full list of expected differences from Locator2. The via above U30 is on VCC until it is checked on a real board (#113). See [A1200 Rev 2B provenance](../provenance/A1200_REV2B_SOURCE.md).
- **A4000D Rev 2 (issue #31):** source `LINE1` is GROUND, holds 1,545 records and has no geometry. The source has no inner planes, so the builder reads the two planes and the drill file of the Rev B Gerber set in `docs/provenance/a4000d-rev-b/`: a hole with no clearance dot centred on it joins that plane. 19 lines join GROUND, 42 `PLANE:+5V`, 7 `PLANE:+AVID` and 13 `PLANE:AUDIO` (the audio ground, separate from GROUND). 191 pads that the source has on `LINE1` have nothing joined to them and are N/C; the pads of one hole share a `NULL_PAD:` trace. 12,809 of the outer copper shapes that no line lists are in `POUR:GROUND`, an alias of `LINE1`. All connectors are through-hole or surface pads, so no finger geometry is declared. Rev 2 and Rev B are not identical: U700 pin 11 is on `_DSACK0` here and on `_CCS` on Rev B. See [A4000D Rev 2 provenance](../provenance/A4000D_REV2_SOURCE.md).
- **A4000T Rev 4 (issue #27):** source `LINE1` is GROUND, holds 1,209 records and has no geometry. The source stores both inner signal layers as `draw2`; the builder gives them views of their own (Inner 1 from the top side, Inner 2 from the bottom), and the adapter makes 9,548 inner pad records from the plated holes. The source also holds its own ground plane, as a negative: `flash_GND_` circles are clearances, and a plated hole without one joins the plane. That puts 287 short lines on GROUND, and shows 125 vias on `LINE1` as N/C. The matching `flash_VCC_` circles are a copy of the ground ones and prove nothing. `PLANE:+5V` joins 66 lines, from labels. AUDIO is `LINE1126`, a separate area of the ground plane. 19,498 outer copper shapes that no line lists are in `POUR:GROUND`. U600 pin 19, U156 pin 8 and U590 pin 16 have a second, oversized pad that is not a connection. All connectors are through-hole pads, so no finger geometry is declared. See [A4000T Rev 4 provenance](../provenance/A4000T_REV4_SOURCE.md).
- **Check pads against the copper they sit on.** On the A1200 Rev 2B, the connectivity checks could not find the wrong trapdoor pins, because the source's own line lists leave those pads out. Comparing each finger with the line that owns the track under it found them.
- **Check that a second source is independent.** Locator2's A4000D ground plane was changed to follow the source's net list, so it "confirmed" 150 pads on ground that the original Rev B plane isolates. Compare a second source with its own originals where they exist.
- Imported connectivity and QA warnings describe the source dataset; they do not prove physical continuity or a physical fault. Missing source geometry must be reported, not fabricated.

For connector geometry, source-database details and board-specific QA evidence, read the relevant board adapter and provenance note: `docs/provenance/A1200_REV1D1_SOURCE.md`, `docs/provenance/A1200_REV2B_SOURCE.md`, `docs/provenance/A4000D_REV2_SOURCE.md`, `docs/provenance/A4000T_REV4_SOURCE.md`, `docs/provenance/cd32-rev3.md`, `docs/provenance/cd32-rev4-1.md`, `docs/provenance/A500_REV8A_SOURCE.md`, `docs/provenance/A2000_REV6A_SOURCE.md`, `docs/provenance/A2000_EATX_R31_SOURCE.md` and `docs/provenance/REAMIGA_4000CR_SOURCE.md`.

### Further board facts (moved from `AI_CONTEXT.md`)

- **Amiga 2000 Remake Rev 1.7** is Floppie209's CC0-1.0 re-trace of the Commodore B2000 Rev 6.2, not the B2000 EATX (Issue #80). Its source archive is committed at `docs/provenance/A2000_REV6A.7z`.
- **A500 Rev 8A** source archive is committed at `docs/provenance/A500_REV8A.7z`. Do not infer a physical outline or connector-finger hover mapping from the incomplete source geometry.
- **CD32 Rev 4.1** was merged in PR #43 (merge commit `b2822f06fe5119e3b8de5c436849418fd866381a`).

### Integration history and source preservation (moved from `PROJECT_CONTEXT.md`)

- CD32 Rev 3 and CD32 Rev 4.1 are integrated on `main`; their board-specific source audits, connector mappings and regression coverage are documented in the corresponding provenance and testing files. CD32 Rev 4.1 was merged in PR [#43](https://github.com/MrClump/Amiga-PCB-Workbench/pull/43).
- Amiga 2000 Remake Rev 1.7 is integrated on `main` (Issue [#29](https://github.com/MrClump/Amiga-PCB-Workbench/issues/29), PR [#62](https://github.com/MrClump/Amiga-PCB-Workbench/pull/62)); it was first released in v0.17.00, labelled Amiga 2000 Rev 6A, and relabelled in Issue [#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80). Its internal ID `a2000-rev6a`, folder and file names are historical and are kept because saved preferences, tests and CI use them; its owner-supplied source archive, reproducible builder, QA findings and limitations are documented in `docs/provenance/A2000_REV6A_SOURCE.md`.
- A600 Rev 2A was the project's first board and predates the builder rule. Its source archive, `docs/provenance/A600_REV2A.7z`, and its builder, `scripts/build_a600_rev2a.py`, were added later (Issue [#98](https://github.com/MrClump/Amiga-PCB-Workbench/issues/98)) and reproduced the published package exactly; the 26 component-index entries it lacked were then added through the builder ([#193](https://github.com/MrClump/Amiga-PCB-Workbench/issues/193)). The builder never writes `adapter.js`. The reviewed corrections are in `docs/provenance/SOURCE_DATA_PROVENANCE.md`.
- A500 Rev 8A is integrated on `main` (PR [#50](https://github.com/MrClump/Amiga-PCB-Workbench/pull/50)); its owner-supplied source archive, reproducible builder, QA findings and limitations are documented in `docs/provenance/A500_REV8A_SOURCE.md`.
- Preserve original PCB source material and provenance. Do not replace, regenerate or alter source archives, board artwork or connectivity data unless the task explicitly requires it.

### Edge-connector hover: mandatory check for every new board

Do not assume an edge connector will hover-highlight just because its fingers are visible or clickable. Some source datasets represent connector fingers as SVG copper paths, not normal `FULL_SET`/pad click-target records. In that case, pad click selection can work while hover preview is absent or only works over part of the connector.

When adding a board:

1. Inspect the actual SVG and source geometry/net tables for every edge connector. Determine whether fingers are ordinary pad targets or copper paths, and identify the source LINE/net mapping for each finger.
2. If fingers are copper paths, follow the narrow, board-specific `hoverablePadGeometry` approach used by A1200 P1 and the CD32 adapters. Match only the documented finger geometry and resolve each matched SVG path through the board's source geometry-to-LINE mapping. Do not enable general copper-track hover.
3. Verify the geometry bounds against the entire connector, not just one convenient finger. A wrong start/end coordinate can make one section hover correctly while the remaining fingers silently fail.
4. Test every mapped finger on both PCB sides in a real browser. Assert hover activation and clearing for each mapped finger, and retain the existing A1200 P1 and CD32 regression coverage. A single representative-finger test is insufficient. This applies to fingers matched by board-specific geometry (`hoverablePadGeometry`), where each finger depends on its own geometry match. Connectors made of ordinary pad records, such as the A2000 Rev 6A connectors, all use the same engine hover code. For those, check every pad in the page (topmost at its centre, plus a dispatched pointer event that must activate hover, show its details and clear), and make real pointer hovers on a sample: the first, middle and last pad of each connector plus every special case (isolated, ground). The owner approved this in issue #75.
5. Include manual inspection of both sides in the board issue's acceptance table.

If the source draws connector fingers as copper with no solder-mask openings over them, they look like covered tracks. Draw them as contacts with `scripts/connector_contacts.py`, which generates each one from its finger's own copper path, adds no connection and records them in `qa.js`. Say so in the board's data-quality report and provenance document, and add the board to `docs/testing/connector_contacts_test.js` (issue #217). Check too that the board outline cuts no finger off.

**CD32 Rev 3 lesson:** its first implementation used an incorrect horizontal range, so only part of the connector hovered. The corrected range covers 80 mapped fingers per side. **CD32 Rev 4.1 is a distinct source mapping:** 79 top and 80 bottom fingers, tested individually by its browser regression. Never copy geometry bounds or counts from one revision to another without inspecting that revision's source.

## Related project references

- [Project context](../../PROJECT_CONTEXT.md) — board contract, architecture boundaries and relevant test commands.
- [Architecture](../architecture/ARCHITECTURE.md) — package loading and canonical adapter contract.
- [AI development guide](../AI_DEVELOPMENT_GUIDE.md) — repository working and testing rules.
- [Git workflow](GIT_WORKFLOW.md) — branches, pull requests and merge approval.
- [Source provenance](../provenance/) — existing board-specific examples.

The board issue remains authoritative for scope, progress, acceptance results and completion. This guide is supporting implementation documentation, not a replacement checklist.
