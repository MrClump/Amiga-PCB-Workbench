# A1200 Rev 1D.1 and multi-board manual acceptance test

Run these checks from the feature branch after opening `index.html` locally in a current desktop browser. Keep the test offline after the first page load. Record any failure with the browser name/version and a screenshot where useful.

## 1. Fresh start and board selection

- With no existing Workbench browser storage, open the app. It should start on **Amiga 600 — Rev 2A**.
- Confirm the Board selector is immediately before Search and contains exactly the two currently supported boards.
- Select **Amiga 1200 — Rev 1D.1**. The page should reload and show the A1200 board/version pill.
- Select the A600 again. It should reload and show the A600 artwork and label.
- Reload the page. It should reopen the last board selected.

## 2. A1200 artwork and board-side controls

- Switch to A1200 and click Fit board. Confirm the view is cropped to the physical board area rather than the larger reversed drawing/reference material, with the board outline and edge components still visible. This build increments the A1200 viewBox revision so any previously saved wider viewport is discarded.
- Check that the Top and Bottom buttons each show the correct side. Confirm hidden-side geometry does not intercept clicks.
- Confirm the board outline, copper, pads, vias, silkscreen and holes are visible and aligned.
- Use zoom, wheel zoom and drag-pan. Confirm the board remains inside the viewport and the toolbar controls remain responsive. Check at tablet CSS widths and a scaled 1920×1200 laptop desktop: toolbar controls should remain readable, touchable and must not be crushed into a single row.

## 3. Pads, search and trace highlighting

- Click several known component pads on both sides. Confirm the originating pad is highlighted and the connected pad list shows endpoints from the selected net.
- Search for a component reference, pin designation and a signal/net label. Confirm results select the correct pad/connection.
- Select a copper track directly and confirm the connected route is highlighted.
- In Search, enter `LINE1` and select any result. The Selected connection panel should show **PCB SIGNAL: GROUND** and `PCB net: GROUND · LINE1`, even if the selected pad's source signal label is VIDEO.
- To test a missing source LINE record, search for `E113C` pin `2` and select the pad. It belongs to `LINE328`; the panel should state that no LINE geometry record exists in the source database.
- To test a line with no copper strokes, search for `CN15` pin `37` and select the pad. It belongs to `LINE3`; the panel should say no top- or bottom-copper strokes are recorded and explicitly avoid implying a physical open circuit.
- Open the A1200 Data quality report and find **Pad records without SVG targets**. The row for `LINE1345` lists `click_TOP_5405` and `click_TOP_5407`. These identifiers are missing from the SVG, so they cannot be clicked on the artwork; the check is that the report documents them. They are two of the `LINE1345` catch-all vias described next.
- To test the `LINE1345` source catch-all (#82), select Bottom. Type `11877` in Search and select the via (`click_BOT_11877`, among the CN15 pins at the left edge of the board). Only that via should highlight, not about a hundred vias across the board. The panel should show **SOURCE PAD LABEL · NOT A NET**, `LINE1345 · isolated endpoint (source catch-all)` and `1 vias`, with a note that LINE1345 is a source catch-all record, not a net. Select another isolated `LINE1345` via, such as #11891, and confirm it replaces the first rather than joining it. Then select via #11869: it is one of the 19 `LINE1345` vias that Locator2 places on GND, so it should select **GROUND** (`LINE1`), with a note that 19 vias on this net come from the catch-all `LINE1345`. The report's **Source catch-all lines** section lists `LINE1345` with 107 via records, 19 joined to GROUND, 6 to plane nets and 82 isolated. Click U6A pin 14 and confirm it still shows D_16 · `LINE468` with its connected pads.
- To test the inner-layer plane nets (#81), select C216 pin 1 (Bottom, `click_BOT_12522`) and confirm the panel shows VCC · `PLANE:VCC` with 585 pad records across both sides and a note that the plane net is assembled from 172 source LINE fragments. U49 pin 2 (Top, `click_TOP_7234`) selects the same net. FB401A pin 2 (Top) selects only **VCC (after FB401)** · `PLANE:VCC_FB401`, while FB401A pin 1 is on main VCC. P9A pin 40 (Top) selects **+12V** · `PLANE:+12V`. CN12 pin 1 (Top, `click_TOP_5750`) shows `LINE510` on its own, with a note that it is not joined to the VCC plane net. The report's **Inner-layer plane nets** section lists the three groups and the two lines refused by the label guard. Searching for `LINE1345` finds nothing, because no pad's trace is `LINE1345` any more.

## 4. Switching and persisted state

- On A1200, zoom and pan to a recognisable area, select Bottom and highlight a pad. Switch to A600, then back to A1200. Confirm the A1200 viewport, side and its own highlighted pad are restored.
- Repeat for A600. Confirm its view state is independent of A1200.
- With a trace selected and search text/results visible, switch to the other board. Confirm it does not inherit the previous board's selection, hover, search text or results. If that board has its own saved selection from an earlier visit, confirm that selection is restored instead.
- Change PCB colour and opposite-side visibility. Change information-panel width, collapse state and toolbar collapse state. Switch boards and confirm these shared preferences follow the app.
- Close and reopen the browser tab on the same board. Confirm last-used board, each board view, interface preferences and the last highlighted pad persist when IndexedDB is available. Repeat by switching between boards: each board should restore its own last highlighted pad, while a board with no previously saved selection should open unselected.

## 5. Data-quality report and offline operation

- Open the Data quality report from each board. Confirm the report matches the selected board and the A1200 report lists its documented source-data limitations.
- Disconnect from the network and reload the application. Both board packages and their reports must still work.
- Check the status area for any storage-capability note. If IndexedDB is unavailable under the browser's `file://` handling, the app should state the fallback limitation rather than implying that projects or verification history can be stored.

## 6. Touch-device check

On the target Android tablet, repeat board selection, side switching, Fit board, pinch zoom, one-finger panning, pad selection and search. Hover tooltips should remain suppressed for touch input.

## Important scope boundary

The current branch implements board selection, interface preferences and per-board viewport persistence. The project, project-event, verified-trace and attachment stores are only the IndexedDB schema foundation; project editing, verification logging, export/import and backup are not implemented by this branch.
