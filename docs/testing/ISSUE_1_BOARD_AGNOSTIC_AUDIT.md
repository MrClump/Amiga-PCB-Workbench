# GitHub issue #1 — board-agnostic coupling audit and implementation

## Scope

Issue #1 asks that the PCB database remain separate from the generic rendering and track-selection engine, with a board adapter as the boundary. The v0.14.0 architecture already established `window.PCB_BOARD`; this change is a targeted audit of residual dependencies, not a redesign of that architecture.

## Confirmed coupling in the v0.14.14 source

1. `js/app.js` bound the two side buttons directly to the `TOP` and `BOT` keys, despite already carrying side button IDs in the board manifest.
2. Blank-board clearing checked literal SVG IDs `pcbSvg` and `pcb_board`.
3. `css/explorer.css` targeted the literal runtime SVG ID `pcbSvg` and four A600 layer-group IDs (`layer_CLT`, `layer_CLB`, `layer_CPT`, `layer_CPB`).
4. `index.html` hard-coded the six A600 package script paths.
5. `js/app.js` assumed the click-selectable geometry fields were always named `topCopper` and `bottomCopper`.
6. QA warning markup always emitted a report link, even when a board might not provide a report page.

The A600 source schema, ground aliases and QA interpretation were already correctly contained in `data/a600-rev2a/adapter.js`; those mappings and the underlying A600 artwork/connectivity records were not rewritten.

## Changes made

- Side-button binding now iterates `manifest.sides`; side keys and displayed labels come from the adapter.
- The runtime SVG receives a shared `pcb-board-svg` class. The configured outline and all configured side groups receive `pcb-board-outline` and `pcb-side-layer` classes. Shared CSS no longer names A600 SVG IDs.
- Blank-board click clearing checks the actual runtime SVG element and the optional manifest `outlineId`.
- Click-selectable geometry fields are declared by `manifest.selectableGeometryFields` rather than embedded in the generic engine.
- `js/board-loader.js` loads the six standard package scripts sequentially, then starts `js/app.js`. `index.html` now selects a package with one `data-pcb-board` value.
- A QA report page is optional; both the header link and per-net warning link are omitted when the manifest does not supply one.
- Architecture, handover, README and changelog documentation now describe the package contract and loading path.

## Verification

- JavaScript syntax checks passed.
- The 2,000-round interaction regression harness passed against the real A600 electrical data while deliberately substituting non-A600 side keys (`COMPONENT_SIDE`, `SOLDER_SIDE`), SVG runtime ID, outline ID, side-group IDs and selectable-geometry field names. It exercised all 660 trace records and 40,951 geometry references in the exhaustive sweep, plus pad/track selection, clearing, connected-pad navigation, zoom, pan, pinch and requestAnimationFrame batching.
- The board-loader smoke test checks package script order, invalid IDs and missing package files.
- `verify_svg_data_ids.py` passed: 28,003 trace geometry IDs and 5,844 pad IDs, with no missing SVG references.
- `git diff --check` passed.

## Limits

There is still only one real board dataset in the repository. The synthetic manifest probe verifies that the shared engine does not require the A600's literal side keys or SVG identifiers, but it is not a substitute for integrating and testing a second actual motherboard package. Chromium was present in the environment but browser navigation was blocked by the execution policy, so no full browser or visual test was completed; the user should perform a desktop and Android tablet smoke test before merging.

The A600 data-quality report remains deliberately board-specific and is exposed as an optional adapter resource. The current shell retains two side-button slots for double-sided Amiga PCBs.