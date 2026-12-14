# Board-independent Explorer architecture (v0.14.0)

The generic UI/interaction engine is `js/app.js`. It consumes only the `window.PCB_BOARD` contract and does not parse the original A600 source schema.

Each board package lives in `data/<board-id>/` and supplies: raw source data, a `manifest` (viewBox, sides/layer groups, SVG root/runtime IDs, pad ID prefix, theme and report metadata), and an `adapter.js` that exposes the standard contract:

- `manifest` (including viewBox, side/layer mappings, geometry groups, pad-ID prefix, default theme and report metadata)
- `svg` (board artwork markup)
- `components`: canonical records `{id, fingerprint, type, value}`
- `pads`: canonical records `{id, traceId, name, value, pinInfo, layer, signal, signalLabel}`
- `traces`: canonical trace IDs mapped to geometry groups named by `manifest.geometryFields`
- `qa`: board-specific quality data interpreted by adapter methods
- `canonicalTraceId(id)` and `relatedTraceIds(id)`
- `isGroundLine(id)` and `signalName(padRecord)`
- `traceWarnings(lineId, relatedIds)`

The A600 adapter converts the original source fields (`_DOT`, `_LINE`, `_PININFO`, etc.) into the canonical records above. It contains the A600-specific source conventions: LINE129/LINE1 ground aliasing, the paired ground geometry, signal-label normalization, and A600 QA-warning interpretation. These do not live in the generic engine.

To add another motherboard, create a new `data/<board-id>/` package and adapter implementing the same contract, then select its script paths in `index.html`. No generic engine changes should be necessary for ordinary differences in dimensions, layer IDs, pad ID prefixes, source record formats or trace aliases.

The application remains classic-script based and launches from `file://`; no server, modules, fetch, network access or installation is required.

Known remaining board-specific presentation: `data-quality.html` and `js/data-quality.js` still contain A600-specific report narrative and need to become adapter-provided or board-specific report pages before the report UI itself is shared across multiple boards. This does not affect the main Explorer UI/data boundary.


## Opposite-side selection ghosting (v0.14.2)

The optional “Show opposite side” checkbox is implemented in the generic engine. The engine classifies SVG elements by walking their ancestors and consulting the manifest's `sides[*].groups` entries that are enabled (`true`) for each side. Groups enabled on both sides are treated as shared and are not ghosted. When enabled, selected-net and temporary pad-preview elements owned exclusively by the inactive side are made visible at reduced opacity and have pointer interaction disabled. The setting is unchecked by default and is not persisted. No board-specific IDs or source-database fields are hard-coded into this feature.
