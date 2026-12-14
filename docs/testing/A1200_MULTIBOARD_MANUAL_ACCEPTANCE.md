# A1200 Rev 1D.1 and multi-board manual acceptance test

Run these checks from the feature branch after opening `index.html` locally in a current desktop browser. Keep the test offline after the first page load. Record any failure with the browser name/version and a screenshot where useful.

## 1. Fresh start and board selection

- With no existing Prowler browser storage, open the app. It should start on **Amiga 600 — Rev 2A**.
- Confirm the Board selector is immediately before Search and contains exactly the two currently supported boards.
- Select **Amiga 1200 — Rev 1D.1**. The page should reload and show the A1200 board/version pill.
- Select the A600 again. It should reload and show the A600 artwork and label.
- Reload the page. It should reopen the last board selected.

## 2. A1200 artwork and board-side controls

- Switch to A1200, click Fit board and confirm the entire PCB fits the viewport without clipping.
- Check that the Top and Bottom buttons each show the correct side. Confirm hidden-side geometry does not intercept clicks.
- Confirm the board outline, copper, pads, vias, silkscreen and holes are visible and aligned.
- Use zoom, wheel zoom and drag-pan. Confirm the board remains inside the viewport and the toolbar controls remain responsive.

## 3. Pads, search and trace highlighting

- Click several known component pads on both sides. Confirm the originating pad is highlighted and the connected pad list shows endpoints from the selected net.
- Search for a component reference, pin designation and a signal/net label. Confirm results select the correct pad/connection.
- Select a copper track directly and confirm the connected route is highlighted.
- Verify a net on LINE1 is displayed as **GROUND**, even when the source pin label says VIDEO.
- Check at least one line listed as missing source geometry and one line with no copper strokes. The viewer should report a source-data limitation, not claim that the physical board has an open circuit.
- Confirm `click_TOP_5405` and `click_TOP_5407` are documented missing SVG targets; do not treat those two records as selectable on-artwork pads.

## 4. Switching and persisted state

- On A1200, zoom and pan to a recognisable area and select Bottom. Switch to A600, then back to A1200. Confirm the A1200 viewport and side are restored.
- Repeat for A600. Confirm its view state is independent of A1200.
- With a trace selected and search text/results visible, switch boards. Confirm the new board opens with no stale pad/trace highlight, hover, search text or results.
- Change PCB colour and opposite-side visibility. Change information-panel width, collapse state and toolbar collapse state. Switch boards and confirm these shared preferences follow the app.
- Close and reopen the browser tab. Confirm last-used board, each board view and interface preferences persist when IndexedDB is available.

## 5. Data-quality report and offline operation

- Open the Data quality report from each board. Confirm the report matches the selected board and the A1200 report lists its documented source-data limitations.
- Disconnect from the network and reload the application. Both board packages and their reports must still work.
- Check the status area for any storage-capability note. If IndexedDB is unavailable under the browser's `file://` handling, the app should state the fallback limitation rather than implying that projects or verification history can be stored.

## 6. Touch-device check

On the target Android tablet, repeat board selection, side switching, Fit board, pinch zoom, one-finger panning, pad selection and search. Hover tooltips should remain suppressed for touch input.

## Important scope boundary

The current branch implements board selection, interface preferences and per-board viewport persistence. The project, project-event, verified-trace and attachment stores are only the IndexedDB schema foundation; project editing, verification logging, export/import and backup are not implemented by this branch.
