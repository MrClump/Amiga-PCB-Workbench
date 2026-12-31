# Board-independent architecture

**Loupe** is the name of the shared viewer engine, `js/loupe.js`. The file was called `js/app.js` until [#255](https://github.com/MrClump/Amiga-PCB-Workbench/issues/255), and older records use that name. Otherwise the name is used only in the documentation and code comments; no function or storage key is called Loupe. Loupe consumes the canonical `window.PCB_BOARD` adapter contract and does not parse an individual board's source-database schema or rely on that board's SVG element IDs.

## Content security policy

`index.html` carries a content security policy in a `<meta>` element, straight after the charset ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)). It limits a page to the application's own files, so new code must not use:

- inline scripts: a `<script>` with code in it, an `onclick="…"` attribute or a `javascript:` address;
- `eval` or `new Function`;
- `<style>` elements, `fetch`, frames, fonts or workers;
- any file from another address, or a `data:` or `blob:` image.

Setting `element.style` from a script and `style="…"` attributes both work. The text of the policy, and who may change it, is in [online/offline configuration](../development/ONLINE_OFFLINE_CONFIGURATION.md#security-policy).

## Loading a board package

`index.html` is the common application shell. It first loads `js/site-config.js`, which holds the settings someone hosting their own copy may change, and `js/environment.js`, which sets the single ONLINE/OFFLINE flag `window.PCB_ENVIRONMENT` before any other script runs ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148); see [online/offline configuration](../development/ONLINE_OFFLINE_CONFIGURATION.md)). The core application does not read the flag. `js/board-registry.js` lists supported board IDs and labels. `js/pad-label.js` holds the board-independent pad tooltip text rules (`window.PCBPadLabel`, issue #59), which Loupe uses when it shows the tooltip. `js/keyboard.js` holds the board-independent keyboard rules (`window.PCBKeyboard`, issues #93 and #124): the one list of board shortcuts, the focus rule that decides whether a key press is a shortcut, the search-result arrow and Enter rules, and the list of touch controls (issue #230). Loupe acts on a shortcut by pressing the matching toolbar button, so a key and a click always do the same thing. `js/bootstrap.js` initialises browser storage, selects the remembered board (A600 Rev 2A on a fresh installation) and sets `body[data-pcb-board]` before injecting `js/board-loader.js`. The loader validates that ID, then loads the package's standard classic scripts in order before starting `js/loupe.js`:

1. `board.js` — `SVG_MARKUP`
2. `pads.js` — source pad/via records
3. `traces.js` — source trace geometry records
4. `components.js` — source component records
5. `qa.js` — source-data diagnostics
6. `adapter.js` — publishes `window.PCB_BOARD`

This is deliberately compatible with local `file://` use. It uses sequential classic-script loading, not `fetch`, ES modules or a runtime network request. A further board requires a complete `data/<board-id>/` package with the six standard scripts, a registry entry, and its board-specific adapter. Provenance, QA reporting and appropriate tests must also be supplied; adding a registry entry alone does not make a board supported. The toolbar selector changes the remembered board and reloads the application. This reload-based switch is a deliberate first implementation; the selector / loader boundary should permit a later dynamic switch without redesigning the board package.

## Adapter contract

Each `data/<board-id>/adapter.js` converts its source format to a common contract:

- `manifest`: board identity and labels, viewBox, default side/theme, `geometryFields`, `selectableGeometryFields`, `layerToSide`, SVG metadata and optional QA-report metadata.
- `svg`: SVG artwork markup. It is inserted into the page as markup, so it must hold no active or external content; the board validator refuses `<script>`, `<foreignObject>`, `<use>`, `<style>`, `<iframe>`, `<object>` and `<embed>` elements, `on…` and `href` attributes, and `javascript:` or `url(` references (issue #129).
- `components`: canonical records `{id, fingerprint, type, value}`.
- `pads`: canonical records `{id, traceId, name, value, pinInfo, layer, signal, signalLabel}`.
- `traces`: canonical trace IDs mapped to geometry groups named by `manifest.geometryFields`.
- `qa`: board-specific diagnostic data interpreted by adapter methods.
- `canonicalTraceId(id)` and `relatedTraceIds(id)`.
- `isGroundLine(id)` and `signalName(padRecord)`.
- `traceWarnings(lineId, relatedIds)`: an array of `<li>` HTML strings, which may use `<strong>`. The engine inserts them as HTML, so the adapter must escape every value it takes from the source data or QA (labels, line IDs, component and pin names, net names) before joining it into a string (issue #129).
- `probePoints`: where a continuity test starts on each large net, as `{net, pads, verified, from, through}`. Those with `verified` need no test themselves, and any other is a power input. `from` is the connector that it comes from, if that is another part. `through` has the beads that join the net to the one that the pads are on, as on the CD32's audio ground (issue #283).
- `easyToHold(padRecord)`: `true` if a probe is easy to hold there, `'tested'` for a via or a bead, which is offered only once it has passed a test, and `false` for anything else.
- Optional `builtInCircuits`: the circuits listed first in the saved circuits menu, above the user's own, as `{name, pads}` with one pad ID for each net, twelve at most, in the order of their colours. `scripts/built_in_circuits.py` writes them ([#371](https://github.com/MrClump/Amiga-PCB-Workbench/issues/371)).
- Optional `isUnconnectedTrace(id)`: returns `true` for a trace ID that represents an isolated source endpoint rather than a net. The engine then labels the selection as a source pad label, not a PCB net.
- Optional `unconnectedTraceLabel(id)`: the text shown beside an isolated endpoint. If it is absent, the engine shows `LINE0 · isolated endpoint`, which is the CD32 Rev 4.1 wording. The A2000 Rev 6A adapter supplies `No LINE record · isolated endpoint` for its pads that have no source LINE.

Side keys are opaque to the engine. Each `manifest.sides` entry provides its own `button` element ID, optional `label`, and a map of SVG group IDs to visibility states. The engine sets each group's `visibility` attribute; a stylesheet rule then hides every descendant of a hidden side group, even one whose source gives it its own `visibility` attribute or inline style, except opposite-side ghosts (issue #63). The engine binds controls by iterating those entries; it does not assume side names such as `TOP` or `BOT`. A side entry may set `opposite` to a list of side keys: **Show opposite** then ghosts only those sides, instead of every other side (issue #166). A board with inner layers needs it. The sides that such a list leaves out are, to that side, the other inner layers, and **Show opposite** then has four steps instead of two: off, opposite, inner and both (issue #27). A side entry may set `mirrored: true` to draw that side flipped side to side, as the physical board looks when turned over. The engine applies the flip to the `#svg_drawbox` group around the vertical centre line of `manifest.viewBox`, so the fitted view is unchanged; switching between a mirrored and an unmirrored side mirrors the view, so the same area of the board stays on screen, seen from the other side. If the selected pad is in view it keeps its place on screen, but never by showing more space beyond the board's left or right edge than a plain mirror would, so a fitted view stays fitted; otherwise the centre of the view stays fixed. Saved board views store the viewBox in unmirrored board coordinates. Every current board marks its `BOT` side as mirrored (issue #44).

The manifest `viewBox` is the board's fit view: Fit returns to it, and the engine mirrors the Bottom view about its centre line (`2·x + width`). Every board has an edge: the outline that clips its artwork (`viewportClip.d`) or, where the artwork is not clipped, `boardEdge`, a path in the same coordinates. The engine draws the board colour in that edge only, by replacing the source's full-canvas frame rect in the outline group with the edge path, so everything outside the board is black (issue #313). The fit view is the edge's bounding box plus 10 units, so it is centred on the board and the mirrored view lines up with the other side. Bump `viewBoxRevision` whenever it changes, so views saved under the old fit are discarded. The engine also clips each artwork layer to `viewportClip.d`; as SVG and canvas clipping ignore strokes, the clip reaches exactly to that path, whatever `viewportClip.margin` says. The A500 Rev 8A has a `boardEdge`, joined up from the source's corner marks, and no `viewportClip`, because its mounting pads overlap the edge; its fit view has 40 units below the edge for them. `docs/testing/fit_view_margin_test.js` checks every board's fit view.

`manifest.rotation` is optional: 90, 180 or 270 degrees clockwise, 0 if absent. It shows a board turned from the way its artwork is drawn (issue #31). The engine turns the `#svg_drawbox` group round the centre of `manifest.viewBox`, by the same amount on every side, and then flips a mirrored side. So after a quarter turn the fitted view swaps its width and height, and turning the board over still flips it from side to side of the screen. The board data, `viewBox`, `viewportClip` and the canvas renderer's shape index stay in the artwork's own coordinates; `vb`, Fit and the zoom limits are as displayed. `viewBounds()` maps a shape's box from the first to the second. Saved views are stored as the unmirrored side shows them, so bump `viewBoxRevision` when `rotation` changes. Only the A4000D Rev 2 sets it.

`manifest.svg` provides the board's original root ID, runtime ID, optional outline-group ID and pad-ID prefix. The engine assigns the runtime SVG a shared `pcb-board-svg` class, marks the configured outline with `pcb-board-outline`, and marks every side group with `pcb-side-layer`. The stylesheet therefore does not depend on the current board's runtime SVG ID, outline ID or layer-group IDs.

The `selectableGeometryFields` list identifies which canonical geometry groups can initiate a trace selection when clicked; all fields in `geometryFields` can still be highlighted. The adapter must provide both lists so the engine does not assume copper-field names.

The SVG package must expose the shared artwork class vocabulary used by the renderer: `board`, `draw`, `pads`, `pads_click`, `silk`, and `hole`. A board with filled copper areas, such as a ground plane, also uses `zone` for them. The A1200 and CD32 sources also use `draw2`, for inner-layer copper stored with an outer side; the shared stylesheet hides it (issue #71). Adding `filled` to a `pads` or `silk` shape fills it, where the class alone would draw only its outline (issue #166). These are the renderer's semantic artwork classes, not board-specific IDs. The adapter maps source IDs and trace-field names to the canonical contract; board-specific source conventions remain in the adapter.

## Current A600 Rev 2A adapter

The A600 adapter converts source fields such as `_DOT`, `_LINE` and `_PININFO` into canonical records. It contains A600-specific source conventions: LINE129/LINE1 ground aliasing, paired ground geometry, signal-label normalization and interpretation of A600 QA warnings. These do not live in the generic engine.

## QA report boundary

The data-quality report is an optional board resource. `manifest.dataQualityReport` gives its `script`, `title` and `subtitle`; without it, Loupe hides the menu item and the link in source-data notes. A board can provide its own report or omit one without changing the tracing engine.

The report, the README and the changelog share one window, `#reportDialog` in `index.html`, run by `setupReadingWindow` in `js/loupe.js` (issue #164). Each has its own body element, and its script is loaded the first time it is shown, by adding a classic `<script>`, so it works from disk:

- A report script reads the `QA_DATA` the board package has already loaded and writes into `#report`. It shares the page with Loupe, so wrap it in a function, escape every source value, and give a net's row the ID `line-<trace ID>` so that **View details in data quality report** can open at it.
- `js/document-readme.js` and `js/document-changelog.js` hold the README and changelog as HTML. The app cannot read a `.md` file from disk, so `scripts/build_documents.js` converts them. Run it after changing either file; `npm run test:core` fails if they are out of date.

## Board-agnostic coupling addressed for issue #1

The source audit identified these remaining dependencies and the corresponding changes:

- Side-selection handlers formerly assumed fixed `front`/`back` buttons and `TOP`/`BOT` side keys; handlers now come from `manifest.sides`, including configurable labels. The two existing toolbar slots are only the UI slots, not side names.
- Blank-board click clearing formerly tested literal IDs `pcbSvg` and `pcb_board`; it now uses the configured runtime ID and optional `outlineId`.
- Shared SVG styling formerly targeted the literal runtime SVG ID and A600 group IDs. The engine now applies shared classes from manifest metadata and CSS targets those classes. Click-selectable geometry fields are also declared in the manifest.
- `index.html` formerly listed every A600 script path. The common board loader now loads the standard data-package filenames from the selected board ID.

Since issue #140 the shell has one side control (`#sideToggle`), which steps through `manifest.sides` in the order the board package lists them and is named after the side in view (its `label`, then "view"). Its icon is an up arrow for the first side, a down arrow for the last, and the layer number for an inner layer between them. It is updated by `setSide()`, so it stays correct when a search result or connected-pad jump changes side. The `button` key in each side entry is no longer used by the shell.

## Offline and rendering behaviour

The app remains classic-script based and runs by opening `index.html` locally. The artwork is supplied as SVG, so individual pads and trace geometry remain addressable for selection and highlighting; it is normally drawn on a canvas, as described below. Wheel zoom, drag-pan and pinch zoom batch viewport viewBox writes through `requestAnimationFrame`. They convert pointer positions with `viewScale()` and `zoomViewAt()`, which allow for the blank margins that `preserveAspectRatio="xMidYMid meet"` leaves when the view is not the viewer's shape (issue #73); a change to that attribute needs a matching change there. `zoomViewAt()` also stops zooming out at the fit view, and brings an off-centre board back to the middle on the way there. `viewerRect()` measures the viewer and, when its size has changed, resizes the view to match, so the board keeps its size on screen; anything that works from the viewer's size must call it rather than measure the SVG itself. Fullscreen and the connection details call `layoutChanged()`, which instead fits a board that was fitted or is smaller than it could be, and leaves one zoomed in on as it is (issue #197). A middle click (`auxclick`), or a 500 ms press on a touch screen, goes through `selectAndZoom()`: it selects a pad's or track's connection without ever clearing one, turns on **Show opposite** with any inner layers through `turnOnGhosts()`, and calls `zoomToSelection()`, which shows everything drawn of the connection, no wider than the fit view and no closer than a search result (issue #219). During active viewport movement, glow filters and the origin pulse are temporarily suppressed; static appearance returns after 140 ms idle.

### Several selected traces

`selections` in `js/loupe.js` lists every selected trace, at most twelve ([#236](https://github.com/MrClump/Amiga-PCB-Workbench/issues/236)). `selectedLine`, `selectedDot`, `selectedElements`, `selectedElementIds` and `selectedOriginElement` describe only the active one, which **Connection details** shows; use `findSelection()` to ask whether a shape or trace is selected at all. An item that is not `saved` is an ordinary single selection: it has no card, and the next click replaces it. `showSelections()` gives each trace's shapes a `trace-colour-<n>` class, which sets the highlight colours for both ways of drawing, and takes the glow off all but the active trace, because the glow is what makes many traces slow to draw as live SVG. Two traces can share a shape, so `dropSelection()` lights the shape again for the trace that is left. `pulseTrace()` lays a copy of a trace over the board and fades that, so the board is not redrawn for every step of the pulse; a net of more than 2,000 shapes does not pulse. The set is saved with the board view, by `selectionsToSave()`, and `restoreSelections()` brings it back whenever the page loads ([#254](https://github.com/MrClump/Amiga-PCB-Workbench/issues/254)). Anything that changes the set must end in `showSelections()` or `clearTrace()`, which save it.

### Canvas drawing

`js/canvas-renderer.js` draws the board with Canvas 2D ([#189](https://github.com/MrClump/Amiga-PCB-Workbench/issues/189)), because browsers are slow to move tens of thousands of live SVG elements. The lines are drawn by the graphics chip where the browser uses it, but by the processor in Firefox on Android, including its desktop site mode, whose graphics drawing put parts of the board in the wrong place.

The browser draws the board as live SVG instead when **Accelerated rendering** is unticked in Settings, or when Canvas fails. The setting is the shared preference `acceleratedRendering`; anything but `false` means on. Changing it saves everything and reloads the page. Without browser storage, `carrySettings()` puts `acceleratedRendering=0` in the address and `js/bootstrap.js` takes it out again. **Reset view settings** leaves it alone, and an automatic return to SVG does not change it. Every change to drawing must work both ways.

Adding `?benchmark` to the address opens the benchmark, `js/benchmark.js`, in the offline app and on the websites. Nothing in the app links to it, and its code is loaded only then. It times dragging, zooming, selecting ground and redrawing on the board in view, and its buttons reload the page with `?benchmark=svg`, `gpu` or `cpu` to compare the three ways of drawing. That choice applies to the page only: the saved setting is not changed, and its tick box is disabled meanwhile. Results are kept in `sessionStorage` and are not sent anywhere.

While Canvas drawing is new, `noteRendering()` writes what draws the board, and why, in `#renderingNote` at the foot of the Settings menu. To remove it later, delete that function and its calls, the element in `index.html`, the `.settings-rendering` rules, and the checks of it in the `rendering` and `canvas` browser tests.

- **The SVG remains the source.** The renderer reads `#svg_drawbox` once, draws it, and only then takes it out of the page. Loupe keeps the group in memory and goes on setting classes, `visibility` and `transform` on it; a `MutationObserver` turns those into redraws. The `<svg>` element stays on top, transparent, to receive pointer events.
- **In Loupe**, find, measure and point at a shape through `artworkElement()`, `artworkBounds()` and `artworkTarget()`. `document.getElementById()`, `getBBox()` and `event.target` do not work on artwork that is out of the page. Browser tests use `window.testArt`, from `docs/testing/ui_helpers.js`, for the same reason. A click uses the exact place where the button was released, because browsers report a click at whole pixels.
- **Styles come from the stylesheet**, through a small hidden sampler SVG, so there is no second list of colours or widths. After changing a style from a script, call `renderer.stylesChanged()`.
- **Movement moves pictures.** While `viewport-moving` is set, two finished pictures (the sharp view and a small one of the whole board) are moved with CSS transforms. The board is redrawn when movement stops, or during it when the sharp picture no longer covers half of the viewer.
- **Order is kept.** Shapes that look alike are joined into long paths, but only where nothing between them overlaps. Shapes with a fill and an outline, see-through shapes and filled areas are drawn in separate sets where they overlap one another.
- **Faulty path data is not repaired.** A path a browser would draw only up to a fault is drawn by itself, with the same result; joined to others it would hide them. The A2000 Remake has three.
- **Any error puts the SVG back**, at startup or later, with a message in `#status`.
- **It supports what the boards use:** `path`, `circle` and `rect` in unnested, untransformed groups. Anything else, such as `text` or `line`, is refused, so that board is drawn as SVG. Its board-independent comparison test fails if that happens.

### Opposite Transparency

The toolbar's **Opposite Transparency** slider draws the whole opposite layer over the side in view ([#58](https://github.com/MrClump/Amiga-PCB-Workbench/issues/58)). It is separate from **Show opposite**, which ghosts only the selected or hovered net; neither changes the other.

- **What is drawn:** every group shown on an opposite side and not on this one, found from the manifest by `overlayGroupIds()`. Which sides are opposite is the rule that **Show opposite** uses, so an inner view gets both faces. It never draws an inner layer over another side, whatever **Show opposite** is set to. Every shape has its ordinary look, highlighted or not, except that `.opposite-layer-overlay` in the stylesheet makes the copper orange.
- **Where:** over the copper and silkscreen of the side in view and under the first group that every side shows, normally the holes (`overlayAnchorId()`). Underneath, the side in view would hide most of it.
- **How:** `renderer.setOverlay()` draws it on a canvas of its own, then lays that on the board with one opacity, so overlapping shapes do not build up. The extra canvas is freed when the overlay is off.
- **Canvas only.** As live SVG it about halved the speed of dragging, so the button is hidden when the board is drawn as SVG. The saved value is kept.

One glow is drawn round the whole selected net, instead of one for each track; the owner accepted this difference.

A board package must keep the manifest, canonical records, geometry references and SVG IDs internally consistent. The A600-specific verification script under `docs/testing/` is a current-dataset check, not a universal board-package validator.


## Multi-board state

The toolbar selector is populated from `js/board-registry.js`. The last-used board is stored as a global preference, defaulting to `a500-rev8a` when no preference exists.

The storage service persists each board's `viewBox`, side and opposite layer opacity separately, keyed by board ID. Shared preferences store PCB colour, whether **Show opposite** shows the opposite side (`showOppositeSide`) and the inner layers (`showInnerSides`, used and changed only on a board that has them), accelerated rendering, panel width / height and panel collapse, and whether the panel is undocked (`panelUndocked`), where it is (`panelPosition`) and whether its list of connected pads is hidden (`padsCollapsed`). The toolbar no longer has a collapse preference. Switching board saves pending settings, then reloads the page. A reload deliberately clears temporary selection, hover and search state, apart from the selected traces when **Accelerated rendering** is changed; trace identities are not transferable between unrelated PCB revisions.

## What repair records rely on

Repair projects (#26) will keep users' tests and notes about pads and nets for years, while board data can be corrected at any time. The owner agreed these rules on 27 December 2026; the [audit](../audits/repair-data/README.md) has the reasons and the results for each board. `js/continuity.js` applies them to continuity tests (#283), with the routes from `js/copper-paths.js`.

**What a record may keep**

- The board ID and the IDs of pads and components. A record about a component keeps that part's pads as well. Pad names and pin numbers are for people to read: they are not unique on every board.
- Never copper IDs. A net ID may be kept only as a note of what it was; the net is worked out from the pads, through the adapter, whenever the record is opened.
- The fingerprint of the net (`js/net-fingerprint.js`), so that a test is marked for retest when the net's pads or copper change. The app must say why: its data for the board has changed, so the result may no longer be valid. **Retest** alone does not explain that (the owner's decision, 28 December 2026).

**What each board package must provide**

- Every pad has an ID that is unique on the board, and keeps it in every later release. A pad record that is corrected keeps its ID; a new pad gets a new one, and an ID is never used again for another pad.
- Every component in `components` has an ID that is unique on the board, keeps it in every later release, and is never used again for another component. The Amiga 2000 Remake Rev 1.7 gives four IDs to two parts each. `js/component-parts.js` tells those parts apart by their pads and gives each one a description, and the audit allows no other repeats.
- Every pad's `layer` is a key of `manifest.layerToSide`.
- Every pad's `traceId` leads, through `canonicalTraceId`, to a net in `traces` or to one that `isUnconnectedTrace` covers.
- `canonicalTraceId` gives the same answer when asked again about its own answer, and `relatedTraceIds` gives exactly the trace IDs that it joins.
- Every copper element listed in `traces` is in the SVG. Copper that the source lacks is left out, never invented.

**What may turn green**

- The route between two pads, if the drawn copper joins them and there is no other route. Only the route itself: a track often carries on to another pad.
- Only the pads, if there are two or more routes, a gap, or a filled area on the way. The app says which.
- When the whole net has been tested, all of its drawn copper that reaches one of its pads. A source can list one shape, such as the tracks of a bus, on several nets. If the drawing has a gap, the app says so.

**Which tests count**

Each guided test is saved as one pass for its good pads, and a failed test of its own for each bad one, back to the first pad. The results are never edited: a test can only be withdrawn or given a name. The one exception is **clearing an IC**: the results that testing its pins made (those whose `ic` is that part) are deleted for good, after a confirmation that names what else would lose a result (issue #284). `review()` in `js/continuity.js` works out what is shown from all of a project's tests, in order of time:

- The latest test of the same pads decides. A fail also stops counting at any later pass that has both its pads.
- A later fail on a net stops the whole net from being shown as verified, until the whole net passes again. It also stops an earlier pass that had both the failed pads in it, and no other.
- A partial test says nothing about pads that it did not include.
- A test whose net has another fingerprint now, or whose pads do not fit the net, is one to do again. It is never shown as verified, and like a withdrawn test it does not affect any other.

**Ground and the main supplies**

A net with more than 50 pins is tested one part at a time, from any point that can be relied on. `standing()` in `js/continuity.js` works out how its pads stand:

- The newest result of each pad counts, and vias can be tested too. A saved test is shown while one of its pads counts by it.
- A pass counts only while it leads back, through other passes, to one of the board's `probePoints`. When a pad fails, all that was tested only from it stops counting until that pad passes again.
- A verified point is relied on until it fails. A power input always is, but a pad must pass from it before anything is tested from that pad.
- A saved fail counts until that pad passes, whatever became of the pad it was tested from, so that a fault is never hidden.
- Only the pads turn green, because no route on such a net is certain.

Working out a net takes a few milliseconds, but the ground net of a large board can take over a second the first time. `boardNets()` therefore puts each net together only when it is asked for, and keeps it.

`node scripts/audit_repair_data.js --check` tests every registered board against the second list, as part of the core tests. That IDs stay the same between releases is compared with `--releases`, which needs the release tags.

**The guided test**

One probe is held on a pad that is joined to the first one, and the app says which pad to touch next with the other. The part that the user sees is in these files. None of them knows how a board is drawn: `testView()` in `js/loupe.js` gives them the selected net, the side in view, the place of each pad and a way to move the view.

| File | What it has |
| --- | --- |
| `js/guided-test.js` | The test in **Connection details**, the keys, the list of pads, and what turns and moves the board |
| `js/test-steps.js` | What each action does to a test, which pad comes next, and what is saved. No page or storage, so Node can test it |
| `js/supply-steps.js` | The same as `js/test-steps.js`, for ground and the main supplies |
| `js/supply-panel.js` | What the panel shows for those: how the held pad is proved, and what may be wrong with it |
| `js/power-points.js` | **Verified Ground and Power** in the **Project** tab |
| `js/test-marks.js` | The marks on the pads and the two probes, in `#testMarks`, an SVG over the board |
| `js/test-map.js` | The map of the net |
| `js/float-window.js` | The windows over the board that the test and the map can be taken out into |
| `js/test-button.js` | The continuity button beside the pin |

- **The marks** are drawn in screen pixels, so they are the same with **Accelerated rendering** on or off. Clicks go through them to the board, except on the tick, the cross and **Undo**.
- **Clicks and keys.** During a test, `js/loupe.js` offers each click to it first. A click on a pad of the net makes that pad the next one, and a second click takes back its result. A click on another net, or Esc, only says that the test has to be closed first. Pointing at a net does not highlight it. `TEST_KEYS` in `js/keyboard.js` has the keys.
- **The held probe.** When the next pad cannot be reached from the side that the held probe is on, the held probe moves to a pad that has passed there. Each result says which pad was held for it. It counts only while passes lead from that pad back to the first one. If one of those is taken back or fails, the results behind it are shown as **Not joined** until it passes again, and are saved as joined to each other only.
- **Choosing another pad to hold.** The results say nothing about a pad that has not passed, so the app asks whether to save them or clear them.
- **The board** turns over by itself when the next pad is on the other side. It does so once for each next pad, so the user can turn it back. The view moves only if one of the two pads is out of it, is under a window, or is too small to make out.
- **What is kept.** Each result goes in the project's `unsavedTests` at once, and the place of the probes in `probes`. **Save test** turns them into tests in the same save that removes them, so a save that fails loses nothing. A test that is open when the page is loaded again is opened again.
- **Ground and the main supplies** (`net.large` in `js/continuity.js`) are tested one part at a time. A via is a part by itself, and so is each of several mounting holes with the same name. The held pad has to be known to be good:
  - On ground, the points in the board's `probePoints` are verified from the start. On a supply, the point where it comes in is, and the held pad is tested against that first.
  - A result counts only while passes lead from it back to one of those points. The test cannot be saved while its results wait for the held pad to be tested again.
  - On ground, the app only ever suggests the closest of the board's `probePoints`, so that pads that pass do not make the probe move about. On a supply, it suggests the closest pad that has passed. The user can pick another pad. `easyToHold()` in the board's adapter says what a probe can rest on. A via or a bead can be held once it has passed.
  - A verified point that fails is not used any more in that project, until it passes again.
  - Each part is saved as a test of its own, so that a later fail on one part says nothing about the others.
  - On the map of a ground net, copper is green where the two closest parts have both passed. It shows how far the testing has come, not a route: most ground copper is a filled area, and some boards join it through planes that the data does not have.

**Show verified**

`js/verified-copper.js` shows all that the project's saved tests support at once. `review()` says which tests count and `verified()` what they turn green. The guided test calls it whenever something has changed, with the net that is being tested, if there is one.

- **Dimming.** `applyTheme()` in `js/loupe.js` mixes the board's own colours with black, or with white on the white PCB. The result is the same as laying a see-through sheet on the board, but what is selected or under the pointer keeps its colours. The board is dimmed only if something is verified, and never during a test.
- **The green** is a group of SVG shapes for the side in view: the certain routes, whole nets and pads. `showExtras()` puts it in the artwork under the holes, and the crosses of failed tests over everything. With **Accelerated rendering** on, `setExtras()` in `js/canvas-renderer.js` draws both groups. With it off, they are in the page. The pointer never sees them.
- **The other sides.** Those that **Show opposite** shows, with its inner layers, are drawn too, crosses included, under the side in view and at the opacity that a selected trace has there.
- **Pads.** A verified pad and its hole also have the class `is-verified`, for the rim of the hole and the edge of a selected pad.
- **A failed test** fills both its pads in red, because it does not say which one is at fault. On ground and the main supplies only the pad that failed has one.
- Copper on inner layers that the app does not show is left out, as it is everywhere else.

**The list of tests, retests and the history**

The **Project** tab has three sections: the tests, **Verified Ground and Power**, and the history. `js/test-list.js` has the list, where each test opens in its own card, one at a time, and **Tests on this net** in **Connection details**. `js/project-history.js` has the history. The card over the board of a net that has tests is green, red or amber for its result; `js/continuity.js` says which (`resultOf`).

- **A result never changes.** It can only be deleted, when an IC's results are cleared. Only two fields of a saved test change: `name`, which is only a label, and `withdrawnAt`. Both changes are made to the test as it is in the store at that time, so a change made in another tab is kept. Withdrawing asks first, in the card.
- **The history** is worked out from the tests, and from the project's own entries for everything else. So a test has no entry of its own.
- **Retest.** `review()` gives a test the state `retest` when its net's fingerprint has changed. It is `due` until every pad it tested has a later result. Only tests that are due are counted, and they are what the note in the **Project** tab and the message in the project's strip are about. A change to the board's data on other nets says nothing.
- **One test by itself.** `showOne()` in `js/projects.js` keeps the ID of the test. `js/verified-copper.js` then draws only that one, also if a later test has replaced it. One whose board data has changed has amber squares on its pads and nothing in green, because its result says nothing now. It ends when a continuity test is started, or when that test is withdrawn. The view is moved so that an undocked connection panel does not hide its pads.
- Both lists are written again only when something in them is different, so a button is never replaced between a press and its release.

## Persistent storage boundary

`js/storage.js` is the only application layer that accesses IndexedDB or its preference fallbacks. The benchmark's results go straight to `sessionStorage`, as they are for one tab only. IndexedDB is the primary backend. The initial database has stores for preferences, board views, projects, project events, verified traces and attachments. Preferences, board views, saved traces, projects, their events and their tests are used by the interface; saved traces are in the projects store. The attachment store establishes the future data model but does not yet implement that feature.

If IndexedDB is unavailable, the service falls back to localStorage, then sessionStorage, then in-memory preferences. The reduced modes do not claim to persist projects or verification history. Browser support for IndexedDB on `file://` URLs varies, so the service checks capabilities at runtime and exposes its storage mode. See `docs/architecture/STORAGE_ARCHITECTURE.md`.

## A1200 Rev 1D.1 package

The A1200 adapter maps the upstream SQL tables into the common contract. In particular, the upstream README defines `LINE1` as the shared GROUND connection, including ground points whose per-pad labels say VIDEO or audio. This rule is board-specific; it does not change A600's LINE1 / LINE129 ground mapping.

The generated A1200 QA data records missing source LINE rows, copper-free nets, pad-array omissions, orphan pad-array IDs and click targets missing from the SVG. The adapter preserves endpoint rows even when no LINE record exists by adding empty trace placeholders. It reports missing copper as a source-data limitation and never invents geometry. The board-specific report is drawn by `js/data-quality/data-quality-a1200-rev1d1.js`.


The A1200 Rev 2B has a package and adapter of its own, with its own report, `js/data-quality/data-quality-a1200-rev2b.js`. Its trapdoor connector pins are ordinary pad records, so it declares no `hoverablePadGeometry`. See `docs/provenance/A1200_REV2B_SOURCE.md`.

The A4000D Rev 2 also has its own package, adapter and report, `js/data-quality/data-quality-a4000d-rev2.js`. Its adapter joins ground lines and three plane nets through `canonicalTraceId` and `relatedTraceIds`, and declares no `hoverablePadGeometry`. See `docs/provenance/A4000D_REV2_SOURCE.md`.

The A4000T Rev 4 has its own package, adapter and report, `js/data-quality/data-quality-a4000t-rev4.js`. It has four views, like the A2000 EATX. Its source has no records for inner-layer pads, so the adapter makes one for each plated hole on each inner layer, copied from the hole's own record. See `docs/provenance/A4000T_REV4_SOURCE.md`.

The ReAmiga 4000CR has its own package, adapter and report, `js/data-quality/data-quality-reamiga-4000cr.js`, and four views. Its builder works out the connections from the copper, because the source has no net list. See `docs/provenance/REAMIGA_4000CR_SOURCE.md`.

## A1200 connector-specific hover behaviour

The A1200 Rev 1D.1 adapter declares a narrowly scoped `hoverablePadGeometry` signature for the P1 150-pin trapdoor expansion connector. P1 contacts are not ordinary FULL_SET/COMPONENT pad records in the pinned source database; matching edge-finger copper paths are associated with their source trace IDs. The shared engine allows hover preview only when a path matches this manifest signature. Ordinary copper-track hover remains disabled.

CN15 is a separate connector: the A1200 PCMCIA connector. The large-net hover regression test exercises CN15, including its high-fanout GROUND net. Do not describe CN15 as the trapdoor expansion connector. See `docs/provenance/A1200_REV1D1_SOURCE.md` and `PROJECT_CONTEXT.md`.
