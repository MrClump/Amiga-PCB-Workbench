# Board-independent Explorer architecture

The shared Explorer engine is `js/app.js`. It consumes the canonical `window.PCB_BOARD` adapter contract and does not parse an individual board's source-database schema or rely on that board's SVG element IDs.

## Loading a board package

`index.html` is the common application shell. Its `body[data-pcb-board]` attribute names the active package (currently `a600-rev2a`). `js/board-loader.js` validates that ID, then loads the package's standard classic scripts in order before starting `js/app.js`:

1. `board.js` — `SVG_MARKUP`
2. `pads.js` — source pad/via records
3. `traces.js` — source trace geometry records
4. `components.js` — source component records
5. `qa.js` — source-data diagnostics
6. `adapter.js` — publishes `window.PCB_BOARD`

This is deliberately compatible with local `file://` use. It uses sequential classic-script loading, not `fetch`, ES modules, a server or network access. A second board is added under `data/<board-id>/` using the same filenames; selecting it requires changing the one board ID in the HTML shell, not editing script paths or the Explorer engine.

## Adapter contract

Each `data/<board-id>/adapter.js` converts its source format to a common contract:

- `manifest`: board identity and labels, viewBox, default side/theme, `geometryFields`, `selectableGeometryFields`, `layerToSide`, SVG metadata and optional QA-report metadata.
- `svg`: SVG artwork markup.
- `components`: canonical records `{id, fingerprint, type, value}`.
- `pads`: canonical records `{id, traceId, name, value, pinInfo, layer, signal, signalLabel}`.
- `traces`: canonical trace IDs mapped to geometry groups named by `manifest.geometryFields`.
- `qa`: board-specific diagnostic data interpreted by adapter methods.
- `canonicalTraceId(id)` and `relatedTraceIds(id)`.
- `isGroundLine(id)` and `signalName(padRecord)`.
- `traceWarnings(lineId, relatedIds)`.

Side keys are opaque to the engine. Each `manifest.sides` entry provides its own `button` element ID, optional `label`, and a map of SVG group IDs to visibility states. The engine binds controls by iterating those entries; it does not assume side names such as `TOP` or `BOT`.

`manifest.svg` provides the board's original root ID, runtime ID, optional outline-group ID and pad-ID prefix. The engine assigns the runtime SVG a shared `pcb-board-svg` class, marks the configured outline with `pcb-board-outline`, and marks every side group with `pcb-side-layer`. The stylesheet therefore does not depend on the current board's runtime SVG ID, outline ID or layer-group IDs.

The `selectableGeometryFields` list identifies which canonical geometry groups can initiate a trace selection when clicked; all fields in `geometryFields` can still be highlighted. The adapter must provide both lists so the engine does not assume copper-field names.

The SVG package must expose the shared artwork class vocabulary used by the renderer: `board`, `draw`, `pads`, `pads_click`, `silk`, and `hole`. These are the renderer's semantic artwork classes, not board-specific IDs. The adapter maps source IDs and trace-field names to the canonical contract; board-specific source conventions remain in the adapter.

## Current A600 Rev 2A adapter

The A600 adapter converts source fields such as `_DOT`, `_LINE` and `_PININFO` into canonical records. It contains A600-specific source conventions: LINE129/LINE1 ground aliasing, paired ground geometry, signal-label normalization and interpretation of A600 QA warnings. These do not live in the generic engine.

## QA report boundary

The data-quality report is a separate, optional board resource. `manifest.dataQualityPage` and `manifest.reportTarget` configure its link. The generic Explorer hides the link when no report page is supplied. The existing `data-quality.html` and `js/data-quality.js` remain A600-specific; a future board can provide its own report page or omit one without changing the tracing engine.

## Board-agnostic coupling addressed for issue #1

The source audit identified these remaining dependencies and the corresponding changes:

- Side-selection handlers formerly assumed fixed `front`/`back` buttons and `TOP`/`BOT` side keys; handlers now come from `manifest.sides`, including configurable labels. The two existing toolbar slots are only the UI slots, not side names.
- Blank-board click clearing formerly tested literal IDs `pcbSvg` and `pcb_board`; it now uses the configured runtime ID and optional `outlineId`.
- Shared SVG styling formerly targeted the literal runtime SVG ID and A600 group IDs. The engine now applies shared classes from manifest metadata and CSS targets those classes. Click-selectable geometry fields are also declared in the manifest.
- `index.html` formerly listed every A600 script path. The common board loader now loads the standard data-package filenames from the selected board ID.

The current shell provides two side-button slots (front and back), which is sufficient for the double-sided Amiga PCBs targeted by this project. The board package chooses which side keys and labels occupy those slots.

## Offline and rendering behaviour

The app remains classic-script based and runs by opening `index.html` locally. SVG is intentional: individual pads and trace geometry remain addressable for selection and highlighting. Wheel zoom, drag-pan and pinch zoom batch viewport viewBox writes through `requestAnimationFrame`. During active viewport movement, glow filters and the origin pulse are temporarily suppressed; static appearance returns after 140 ms idle.

A board package must keep the manifest, canonical records, geometry references and SVG IDs internally consistent. The A600-specific verification script under `docs/testing/` is a current-dataset check, not a universal board-package validator.
