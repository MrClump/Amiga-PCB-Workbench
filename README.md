# Amiga PCB Workbench

An offline, browser-based Amiga PCB inspection tool for component, pad and electrical-net tracing. It contains eleven bundled boards: **Amiga 500 Rev 8A**, **Amiga 600 Rev 2A**, **Amiga 1200 Rev 1D.1**, **Amiga 1200 Rev 2B**, **Amiga 2000 Remake Rev 1.7** (listed as Amiga 2000 Rev 6A up to v0.17.01), **Amiga 2000 EATX Rev 3.1**, jasonsbeer's open-source motherboard, **Amiga 4000D Rev 2**, **Amiga 4000T Rev 4**, **Amiga CD32 Rev 3**, **Amiga CD32 Rev 4.1** and **ReAmiga 4000CR**, John Hertell and Róbert Tihanyi's Amiga 4000 motherboard. The Amiga 2000 EATX, Amiga 4000T and ReAmiga 4000CR also have views of their two inner copper layers.

![Amiga PCB Workbench showing the Amiga 1200 Rev 1D.1 with the CCK clock net traced across the board](assets/readme/a1200-overview.png)

*The Amiga 1200 Rev 1D.1 with the CCK clock net traced from U4 pin 10. The right-hand panel lists every pad on the net.*

## How to run

**Online:** open [amigapcbworkbench.app](https://amigapcbworkbench.app). It always has the latest release. It opens on a page with a picture of every board to choose from, and each board has an address of its own that you can bookmark or share.

**Offline:**

1. Download a release archive and extract it. There are two: `Amiga_PCB_Workbench_vX.Y.Z.zip`, and the larger `..._with_walkthrough.zip`, which also has [the walkthrough](#repair-projects).
2. Open `index.html` in a modern browser.
3. No web server, network connection or installation is required.

The project is designed to run locally on desktop and touch devices. Browser behaviour can vary; mouse dragging, pinch-to-zoom and touch panning are implemented for the PCB viewport. Board artwork and diagnostic data are bundled locally; the application does not contact a server. Browser storage is capability-detected because IndexedDB support from a file:// URL varies between browsers.

## Main features

### Search

- Search components, pin functions and PCB net identifiers.
- Each pin or via is one result, with a button for each side it has: **Top** and **Bottom**, and the inner layers on boards that have them. Where there is more than one, choose the side.
- Results are under headings by type of part, such as **ICs**, **Connectors** and **Capacitors**. All the vias are under one **Vias** heading, which starts closed.
- Press **/** to go to the search box. Use **↑** and **↓** to move through the headings and results, **←** and **→** to open or close a heading or to choose a side, and **Enter** to confirm. When there is only one result with one side, **Enter** selects it straight away.

![Search results for /cas on the Amiga 500 Rev 8A](assets/readme/a500-search.png)

### Hover and trace nets

- Hover over a component pad to see its component designation, pin number and pin function in a pointer-following tooltip, such as **U16 · Pin 14 · A7**. Capacitors, resistors and diodes show their value instead of the function, such as **R111 · Pin 2 · 470Ω**; diodes and electrolytic capacitors also show which pin is positive or negative, such as **D573 · Pin 1 (POS) · 1N4001**.

![Pad tooltip on the Amiga 500 Rev 8A, with the hovered net previewed](assets/readme/a500-pad-tooltip.png)

- Select a pad or copper track to highlight its complete connected route and list connected pads and vias.
- Choose a board from the board menu. On computers and tablets it opens as a grid with a picture of each board in your PCB colour; phones and narrow windows show a list.
- Select up to twelve connections at once, each in its own colour: turn on **Select several traces** in the toolbar, or hold **Ctrl** (**Cmd** on a Mac), and click each one. Click one again to take it off. Turning it off keeps them. Each board remembers its own.
- Save the selected circuits under a name with the bookmark icon in the title bar of **Connection details**, once two or more are selected, for example to keep a signal you have followed through several parts. The same icon lists what you have saved on that board: click a name to bring it back, in place of the circuits selected now.
- Every board comes with built-in circuits in the same list, below your own, with a line between them: `_RESET`, `Clocks` (with `CPU clock` on the Amiga 4000D, 4000T and ReAmiga), `RED`, `GREEN`, `BLUE`, `_HSYNC`, `_VSYNC`, `_CSYNC`, `Keyboard`, `Audio left` and `Audio right`. Each lights the nets along that path, as far as the board data has them. They cannot be deleted; to change one or add it to a project, show it and save it under a name.
- Or click a trace as usual and then the pin that appears beside it, or the one under **Clear selection**, to keep it while you look at others.
- Each kept connection has a card over the board. Click it to show that connection in the panel, click it twice to go back to the pad you first clicked, middle-click it to zoom to the whole connection, and point at it or tap it to make the connection pulse. Its cross removes it, and the eraser after the cards removes them all.

![Four connections selected at once on the Amiga 500 Rev 8A, each in its own colour and with a card over the board](assets/readme/a500-several-traces.png)

- Middle-click a pad or copper track, or press and hold it on a touch screen, to select it and zoom to its whole connection on every side. This also turns on **Show opposite traces/pads**, with the inner layers on a board that has them. On a connection that is already selected, it only zooms.
- Click a connected pad in the right-hand list to centre it in the viewport without changing zoom; the viewer switches PCB side when necessary.

![The /CAS net traced through the Amiga 500 Rev 8A RAM bank, with its connected pads listed](assets/readme/a500-net-trace.png)

### Sides and appearance

- Switch between top and bottom PCB sides. On the Amiga 2000 EATX, Amiga 4000T and ReAmiga 4000CR, the same control also steps through the two inner copper layers.
- **Show opposite traces/pads** also shows the selected connection's tracks and pads on the opposite side. On a board with inner layers, each click steps through off, the opposite side, the inner layers, and both; the tooltip names the layers shown.
- **Opposite Transparency**, the button beside it, shows the whole opposite layer over the side in view, with its copper in orange. Set how strongly it shows with the slider, from Off to 100%. It is off to begin with, and is not available with **Accelerated rendering** off in Settings.

![Amiga CD32 Rev 4.1 bottom side with the black PCB colour](assets/readme/cd32-bottom-black.png)

*The Amiga CD32 Rev 4.1 bottom side, shown flipped as it looks on the bench, with the black PCB colour.*

### Navigation

- Zoom and pan using the toolbar icons, the mouse wheel, click-and-drag with the mouse, or touch gestures. Use the Fullscreen control to expand the entire application.
- Zooming out stops when the whole board is in view. Resizing the window or turning a phone or tablet does not change the zoom; use Fit to fit the board to the new size. Going fullscreen, or hiding or resizing the connection details, fits the board to the space unless you have zoomed in.
- To give the board more room, undock **Connection details** with the icon at the right of its title bar, then drag it by that bar. While it is undocked, the arrow beside **Connected pads** hides or shows the list. The same icon docks it again.

### Keyboard shortcuts

| Key | Action |
|---|---|
| Space | Switch to the other side |
| F | Fit the board to the window |
| + / − | Zoom in / out |
| Esc | Clear the selection, with every kept connection (in the search box: close the results) |
| Hold Ctrl (Cmd on a Mac) | Select several traces: each click adds one |
| / | Go to the search box |
| P / X | In a continuity test: pass or fail the pad |
| U | In a continuity test: undo |
| Enter | In a continuity test: save, once nothing is left to test |
| ? | Show the keyboard shortcuts |

The board shortcuts work when the search box and the board menu do not have the cursor, and not with Ctrl, Alt or Cmd held. After you pick a search result the cursor leaves the search box, so they work straight away. The toolbar tooltips name each key, and **Settings → Keyboard shortcuts** lists them all.

### Touch controls

| Gesture | Action |
|---|---|
| Tap a pad or track | Select its connection |
| Press and hold a pad or track | Select it and zoom to its whole connection |
| Tap an empty part of the board | Clear the selection, but not kept connections |
| Drag with one finger | Move the board |
| Pinch with two fingers | Zoom in or out |

On a device with a touch screen, **Settings → Touch controls** lists these, under **Keyboard shortcuts**.

### Boards and saved views

- Choose between Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 1200 Rev 2B, Amiga 2000 Remake Rev 1.7, Amiga 2000 EATX Rev 3.1, Amiga 4000D Rev 2, Amiga 4000T Rev 4, Amiga CD32 Rev 3, Amiga CD32 Rev 4.1 and ReAmiga 4000CR in the toolbar.
- The application remembers the last-used board. Each board retains its own zoom, position, selected side, selected traces and opposite transparency; PCB colour, the **Show opposite** choice and panel layout are shared.
- Saved circuits are kept in the browser, on your device, separately for the website and for each offline copy. Clearing the browser's data for the app deletes them, so keep a copy in a file, as below.

### Repair projects

A project groups the work for one Amiga, and belongs to one board type. You can have as many as you like. The viewer works the same without one.

- Click the orange folder in the toolbar to see your projects. The folder with a plus makes a new one: give it a name and choose the board. Beside each project are icons to open, rename and delete it.
- While a project is open, a strip under the toolbar shows its name, and the panel has a **Project** tab beside **Connection details**. It is still open when you come back to that board, until you click the × in the strip.
- In the **Project** tab, **Saved circuits** lists what you have saved on that board. Tick the ones that belong to the project. They stay available without it.
- Everything is saved as you go. If the browser cannot save a change, the strip says so and offers **Try again**. If you have the project open in two tabs, neither writes over the other's changes.
- If the app's data for the board has changed since you made the project, the **Project** tab says so. **Dismiss** closes that note until you next open the app, or, with the box ticked, until the data changes again.
- The **Project** tab has six buttons: **Tests**, **Verified Ground and Power**, **Faults and repairs**, **Components**, **Notes** and **History**.
- On a phone, projects are not shown: the screen is too small. Choose your browser's **desktop site** to use them, or use a tablet or computer. What you have saved is kept. The **Settings** menu says so.
- Projects stay in this browser until you delete them. **Export first**, in the window that asks before deleting, keeps a copy in a file.

| Your projects, by board | A new project |
|---|---|
| ![The Projects window, listing four made-up projects under their boards, each with open, rename and delete icons](assets/readme/projects-list.png) | ![The New project window, with a name and the board to choose](assets/readme/projects-new.png) |

An open project has its own strip under the toolbar and a **Project** tab:

![An open project on the Amiga 600, with its name in the strip under the toolbar and the Project tab in the panel](assets/readme/projects-tab.png)

Choose which of your saved circuits belong to it:

![The window of saved circuits in a project, with two of three sets ticked](assets/readme/projects-circuits.png)

**Take the tour**, in the Projects window and in **Settings**, opens a window that shows how it works: a walkthrough with a voice, one step at a time, with a list of chapters. **Forward** flashes when the next step is ready, and **Exit** leaves the chapter. It covers saved circuits and repair projects. It is on the website and in the offline download whose name ends `_with_walkthrough.zip`; the other download leaves it out, to stay small, and does not show the button. It is not offered on phones.

### Continuity tests

With a project open, you can record the continuity tests that you make on your own board with a multimeter. The app measures nothing: it guides you, and keeps what you tell it.

- Select a net and choose **Test this net** in **Connection details**, or click the continuity button beside a clicked pad.
- A black **HOLD** probe and a red **TOUCH** probe are drawn on the board. Keep the black one where it is, touch the red one, and press **Pass**, **Fail** or **Skip**. **Undo** takes a result back. When nothing is left to test, save the test, with a note if you like, or start it again. **Save what you have so far** saves it before that.
- Ground and 5 V are too large to test as one net, so they are tested one part at a time, from points that the app already treats as verified. Copper turns green on a map as parts pass.
- **Show verified**, in the strip, dims the board and shows what you have tested in green. A failed pad is filled in red. It stays on or off as you leave it.
- The **Project** tab lists your tests. Click one to see its note, show it on the board, test it again, rename it or withdraw it. The counts at the top filter the list. It also has **Verified Ground and Power** and a history.
- A net with tests has a card over the board in green (passed), red (failed) or amber (to be tested again, because the app's data for it has changed).
- A test only says what you checked. It is not proof that the whole board is good.

**Starting a test.** Click a pad, then the continuity button beside it:

![The continuity button beside a clicked pad, next to the pin button](assets/readme/test-button.png)

**Testing.** The black probe shows where to hold one end, and the red one which pad to touch next. The panel has a map of the net:

![A continuity test on the Amiga 600, with the HOLD and TOUCH probes on the board and the test in the panel](assets/readme/test-running.png)

| Part way through | Every pad tested |
|---|---|
| ![The test panel with one pad failed, a message to move the fixed probe, the progress bar and the map of the net](assets/readme/test-panel.png) | ![The finished test, with Save test where Pass and Fail were, a restart icon, a note of two lines and an all-green map](assets/readme/test-done.png) |

**Ground and 5 V** are tested one part at a time:

![A test of the ground pins of one chip, with a map of the board's ground copper](assets/readme/test-ground.png)

**Show verified** dims the board and leaves what you have tested in green:

![The Amiga 600 dimmed, with the tested copper in bright green, a failed pad in red and the list of tests in the panel](assets/readme/verified-board.png)

A net with tests has a coloured card:

![Cards over the board for three selected nets, coloured green for passed and red for failed](assets/readme/verified-cards.png)

Once the whole of a net has passed, the label over any of its pads turns green and says **Net verified**:

![The label over a pad, in green, saying Net verified](assets/readme/net-verified.png)

**The Project tab** keeps your tests, the history and the points that a probe can be held on:

| Your tests | History |
|---|---|
| ![The list of tests, with counts that filter it and one failed test open to show its note and icons](assets/readme/test-list.png) | ![The history of tests by day, with a filter for passes and fails](assets/readme/test-history.png) |

![Verified Ground and Power, listing the ground points and the 5 volt supply of the Amiga 600](assets/readme/test-points.png)

### Testing every pin of an IC

In the **Components** tab, **Test the pins of an IC** tests one pin after another, so that you do not have to pick each net yourself. It works on ICs, on transistors (Q parts) and on diode packages with three or more pins.

- Choose a part from the list, or pick it on the board. Its pins are listed, ground and supply first, and the pads that have a result are filled in green or red on the board.
- Each pin is tested to its first connection, and then the next one follows. The tick and cross are at the IC, on the board and in the panel. **Skip pin** leaves one until last, **Undo** takes back the last one, and **Stop and save** ends it. Each result is saved as you give it. When a test ends, the board goes back to where it began.
- Pins that need the other side of the board come together, and the app says when it turns the board over.
- A part that has a result for every pin, from any tests, is listed under **Components** and in the report.
- The bin icon clears the results of testing that IC. It asks first, names any other IC that would lose results too, and cannot be undone. Tests made in the **Tests** tab are kept, and where those are all there is, the bin is greyed out and says why.

| Choosing a part | Clearing its results |
|---|---|
| ![The list of ICs and transistors with how many pins of each are verified](assets/readme/ic-choose.png) | ![The question before clearing an IC's results, saying how many will be deleted](assets/readme/ic-clear.png) |

![The pins of one IC in the Project tab, each marked as verified or failed, with the pads filled in on the board](assets/readme/ic-pins.png)

![A pin of an IC being tested, with the tick and cross at the IC and the probes on the board](assets/readme/ic-testing.png)

### Faults, repairs, components and notes

The project also records what is wrong with the board and what you have done to it. Add each from its button in the **Project** tab.

- A **fault** has a kind, a place (pads, nets or components, chosen from a list or typed) and a note. It is open until a repair fixes it, or you mark it as fixed.
- A **repair** can name the fault that it fixes. It does not mark anything as tested: test the connection again.
- A **component** can have a condition (good, suspect or bad) and say whether the part is original or replaced. It is outlined on the board in its colour.
- While **Show verified** is on, each **open fault** has a dashed red outline round its components and pads. A fault on a net alone has no outline.
- A **Good** component with a failed pin or an open fault is shown in **amber**, and the list says why. You are warned when you choose Good, and can still save it. With **Show verified** off, no component is outlined in its status colour.
- A **note** is free text.
- Click a card to see it on the board. The pencil changes it, or withdraws it. Nothing is lost from the **History**.

| Faults and repairs | Adding a fault |
|---|---|
| ![The faults and repairs of a project, one fault open and one fixed by a wire link](assets/readme/records-repairs.png) | ![The window for adding a fault, with a list of components to choose as the place](assets/readme/records-fault.png) |

| Components | Notes |
|---|---|
| ![Two components with their condition, one with its pin results](assets/readme/records-components.png) | ![Two notes with their dates](assets/readme/records-notes.png) |

![The components with a status outlined on the board, with a count of each](assets/readme/records-board.png)

### The project report

**Create a report**, in the **Project** tab, makes one HTML file of the project. It opens in any browser, with no network and without the app, and you can print it or save it as a PDF from there.

- Tick what goes in: faults and repairs, components, continuity tests, notes, history and pictures of the board with the tested copper in green.
- It holds only what is in the project, and nothing about you or your computer. Anyone who has the file can read it.
- A report is for reading. To move a project to another computer, use **Save and Import**.

| Choosing what goes in | The saved file |
|---|---|
| ![The Create a report window, with a tick box for each section and a preview](assets/readme/report-window.png) | ![The saved report, with counts, tables of faults, repairs, components and tested ICs, and a picture of the board](assets/readme/report-file.png) |

### Backing up and moving to another computer

**Settings → Save and Import** copies your projects and saved circuits between browsers, computers, and the website and offline copies. Nothing is uploaded: the file goes only where you put it.

- Both windows list your projects and sets by board. Click a board's name to see them, or use the icon beside it to tick or untick them all.
- **Export** saves what you tick to one `.pcbproj` file. A project takes its history and the saved circuits added to it. Some browsers ask where to save it; the others put it in your downloads. In Firefox on a computer with a mouse or trackpad, to choose where it goes, right-click the link below the button and choose **Save Link As…**. To be asked every time, tick **Always ask you where to save files** in its settings, under **General → Files and Applications → Downloads**. The file is not encrypted, and your settings are not in it.
- **Import a file** checks the file first and shows what is new, already on the board, in conflict with what you have, or not usable. Nothing changes until you confirm. Untick anything you do not want. For a conflict, where the set in the file differs from yours, choose **Keep both** or **Replace board version**, or untick it to leave yours as it is. A set whose name is already used on its board gets a new one, which you can change.
- A file from a newer version of the app cannot be imported until you update.
- **Delete saved data** lets you choose what to remove: your saved circuits, your repair projects, your settings, the view remembered for each board, or all of them. It cannot be undone, so export first. Offline copies of the app opened in the same browser can share their storage, and would lose the same data.

Open it from the **Settings** menu:

![The Settings menu with Save and Import highlighted](assets/readme/backup-menu.png)

**Saving to a file.** Tick what to export:

![The Save and Import window, listing projects and saved circuits by board with all of them ticked](assets/readme/backup-export.png)

**Bringing a file in.** Nothing changes until you confirm, and a set that differs from yours is shown as a conflict:

![The check before an import, with one set in conflict, one new and one already on the board](assets/readme/backup-import.png)

**Deleting what is stored.** Export first if you want to keep it:

![The Delete saved data window, with a choice of saved circuits, repair projects, settings and board views](assets/readme/backup-delete.png)

### Settings

- Choose the board colour, green, black or white, with the three squares at the top of Settings. **Reset view settings** leaves your choice as it is.
- Choose the **Background** colour behind the board with the squares below them: green, black, white, near black, charcoal or slate. The one that matches the PCB colour cannot be chosen. Until you choose, it is black, or charcoal behind a black board. If you change the PCB colour to match your background, the background goes back to that default.
- Open Settings for the keyboard shortcuts, the touch controls (with a touch screen), the README, changelog, active board's data-quality report, application version and GitHub project.

### Data-quality reports

- Open the active board's data-quality report from the Settings menu. It opens in a window over the board; close it with the cross, **Esc** or a click outside. The Amiga 500 Rev 8A has no report.
- When a selected net has a source-data note, **View details in data quality report** opens the report at that net's row.

![The A1200 Rev 1D.1 data-quality report](assets/readme/a1200-data-quality.png)

## How it fits together

![Eleven board data packs, each with its own translator, feed one common format that the single Loupe viewer shows in your browser; the packs are built once, ahead of time, from the original board data](assets/readme/how-it-fits-together.svg)

*Each board's original data comes in its own format. Each board's datapack is prepared in advance from that original data; all are built by a reproducible script in `scripts/`. Inside each pack, a translator (the board's adapter) turns that board's data into one common format, so a single viewer, Loupe, works the same way for every board.*

## Documentation

This README, the changelog and the data-quality reports are in the release ZIP and work offline.

- [Changelog](CHANGELOG.md) — consolidated release history.
- Data-quality reports — open the active board's report from the Settings menu.

### Developer documents (online)

These are for people working on the project. They are not in the release ZIP and nothing in the application needs them; the links open the current versions on GitHub.

- [Project status](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/STATUS.md) — single source of truth for the current release and development status.
- [Project context](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/PROJECT_CONTEXT.md) — authoritative handover describing the implemented application, supported boards, architecture, storage boundaries, tests and limitations.
- [Working baseline](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/WORKING_BASELINE.md) — version-control and working-practice summary; defer to STATUS.md for release facts.
- [AI development guide](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/AI_DEVELOPMENT_GUIDE.md) — short entry point directing contributors to the current project context.
- [Reconstructed version history](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/history/VERSION_HISTORY.md) — release-by-release snapshot history.
- [History reconstruction notes](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/history/RECONSTRUCTION_NOTES.md) — import method, archive counts and limitations.
- [Source-data provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/SOURCE_DATA_PROVENANCE.md) — A600 Rev 2A source archive, reproducible package builder and electrical-data caveats.
- [A1200 Rev 1D.1 provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/A1200_REV1D1_SOURCE.md) — pinned database archive, import details and board-specific data limitations.
- [A1200 Rev 2B provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/A1200_REV2B_SOURCE.md) — source archive, reproducible package builder, the corrections made and their evidence, and source-data limitations.
- [A4000D Rev 2 provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/A4000D_REV2_SOURCE.md) — source archive, the Rev B inner planes, reproducible package builder, what differs from the source and why, and source-data limitations.
- [A4000T Rev 4 provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/A4000T_REV4_SOURCE.md) — source archive, the inner layers and ground plane, reproducible package builder, what differs from the source and why, and source-data limitations.
- [Amiga CD32 Rev 3 provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/cd32-rev3.md) — pinned source archive, connector mapping and source-data limitations.
- [Amiga CD32 Rev 4.1 provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/cd32-rev4-1.md) — pinned source archive, out-of-bounds artwork audit, connector mapping and source-data limitations.
- [ReAmiga 4000CR provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/REAMIGA_4000CR_SOURCE.md) — source files and terms, how connections and pin numbers were worked out and checked, reproducible package builder and limitations.
- [A2000 Remake Rev 1.7 provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/A2000_REV6A_SOURCE.md) — upstream identification, supplied source archive, SQL/SVG audit, reproducible package builder and conversion decisions.
- [A500 Rev 8A provenance](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/A500_REV8A_SOURCE.md) — supplied source archive, SQL/SVG audit, reproducible package builder and source-data limitations.
- [Storage architecture](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/architecture/STORAGE_ARCHITECTURE.md) — persistent preferences now and the planned project / trace-verification data model.
- [A1200 multi-board manual acceptance checklist](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/testing/A1200_MULTIBOARD_MANUAL_ACCEPTANCE.md) — real-browser and tablet checks required before merge.
- [Archive inventory](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/history/ARCHIVE_INVENTORY.csv) — SHA-256 fingerprints and provenance of historical supplied archives.
- [Testing and regression evidence](https://github.com/MrClump/Amiga-PCB-Workbench/tree/main/docs/testing/) — retained reports from previous releases and the v0.14.13 rendering test.
- [Rendering performance test report](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/testing/RENDERING_PERFORMANCE_TEST_v0.14.13.md) — changes, regression coverage and test limitations.
- [P1 expansion-connector browser test](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/testing/a1200_p1_expansion_hover_browser_test.js) — Playwright hover regression on Chromium and Firefox.
- [A1200 LINE1345 browser test](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/testing/a1200_line1345_browser_test.js) — Playwright regression for the `LINE1345` catch-all vias (#82) on Chromium and Firefox.
- [A1200 plane nets browser test](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/testing/a1200_plane_nets_browser_test.js) — Playwright regression for the VCC and +12V inner-layer plane groups (#81) on Chromium and Firefox.
- [SVG/data ID verification](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/testing/verify_svg_data_ids.py) — checks that source pad and trace references exist in the embedded SVG.
- [Architecture notes](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/architecture/ARCHITECTURE.md) — engine, loader and board-package contract.
- [Online/offline configuration](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/development/ONLINE_OFFLINE_CONFIGURATION.md) — the approved online addresses, the online/offline flag, online-only code, building each version and the security policy, for anyone hosting their own copy.
- [Issue #1 coupling audit](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/testing/ISSUE_1_BOARD_AGNOSTIC_AUDIT.md) — confirmed residual board dependencies and verification results.

The Settings menu provides links to this README, the changelog, the active board's data-quality report and the GitHub project, and shows the application version. All but the GitHub project open in a window over the board.

## Project layout

### Application

- `index.html` — the application shell; open it in a browser to run Workbench.
- `js/loupe.js` — Loupe, the shared board viewer. It draws the board and handles selection, highlighting, search and navigation the same way for every board.
- `js/site-config.js` — settings for someone hosting their own copy: the addresses at which the app counts as online, which of them is the development site, and which has visitor analytics.
- `js/environment.js` — decides at startup whether the app is online or offline; opened from disk it is always offline.
- `online-only/` — code for the hosted website only, left out of the offline ZIP; the landing page, the **Raise GitHub Issue** link, the feedback form and privacy statement, the notice that marks the development site, the message that says the site has been updated, and the public site's release links, analytics notice and not-found page.
- `js/version.js` — the app version shown beside the logo: the latest release, with `+dev` for a build that has changes since then.
- `js/pad-label.js` — the text of the pad tooltip: the pin function, or the value of a capacitor, resistor or diode.
- `js/keyboard.js` — the keyboard shortcuts and search-result keys: the one list of shortcuts, and which key does what with which control focused. Also the list of touch controls.
- `js/board-registry.js` — the list of supported boards and their names in the board selector.
- `js/bootstrap.js` — sets up storage and chooses which board to open, before anything else loads.
- `js/board-loader.js` — loads the chosen board's datapack, then starts Loupe.
- `js/storage.js` — saves preferences and each board's view in the browser.
- `js/document-readme.js` and `js/document-changelog.js` — this README and the changelog as the app shows them, made from the `.md` files by `scripts/build_documents.js`.
- `css/explorer.css` — styling for the application and the board.
- `assets/` — the project logo, this README's pictures (`assets/readme/`) and the favicon (`favicon.svg`, with PNG copies made by `scripts/build_favicons.js`).

### Board datapacks

Each board has a datapack in `data/<board-id>/` with the same six files: `board.js` (artwork), `pads.js`, `traces.js`, `components.js`, `qa.js` (source-data quality notes) and `adapter.js`, the translator that turns the board's data into Loupe's shared board data structure.

| Board | Datapack | Builder | Data-quality report |
| --- | --- | --- | --- |
| Amiga 500 Rev 8A | `data/a500-rev8a/` | `scripts/build_a500_rev8a.py` | None |
| Amiga 600 Rev 2A | `data/a600-rev2a/` | `scripts/build_a600_rev2a.py` | `js/data-quality/data-quality-a600-rev2a.js` |
| Amiga 1200 Rev 1D.1 | `data/a1200-rev1d1/` | `scripts/build_a1200_rev1d1.py` | `js/data-quality/data-quality-a1200-rev1d1.js` |
| Amiga 1200 Rev 2B | `data/a1200-rev2b/` | `scripts/build_a1200_rev2b.py` | `js/data-quality/data-quality-a1200-rev2b.js` |
| Amiga 2000 Remake Rev 1.7 | `data/a2000-rev6a/` | `scripts/build_a2000_rev6a.py` | `js/data-quality/data-quality-a2000-rev6a.js` |
| Amiga 2000 EATX Rev 3.1 | `data/a2000-eatx-r31/` | `scripts/build_a2000_eatx_r31.py` | `js/data-quality/data-quality-a2000-eatx-r31.js` |
| Amiga 4000D Rev 2 | `data/a4000d-rev2/` | `scripts/build_a4000d_rev2.py` | `js/data-quality/data-quality-a4000d-rev2.js` |
| Amiga 4000T Rev 4 | `data/a4000t-rev4/` | `scripts/build_a4000t_rev4.py` | `js/data-quality/data-quality-a4000t-rev4.js` |
| Amiga CD32 Rev 3 | `data/cd32-rev3/` | `scripts/build_cd32_rev3.py` | `js/data-quality/data-quality-cd32-rev3.js` |
| Amiga CD32 Rev 4.1 | `data/cd32-rev4-1/` | `scripts/build_cd32_rev4_1.py` | `js/data-quality/data-quality-cd32-rev4-1.js` |
| ReAmiga 4000CR | `data/reamiga-4000cr/` | `scripts/build_reamiga_4000cr.py` | `js/data-quality/data-quality-reamiga-4000cr.js` |

- The Amiga 2000 Remake's folder keeps its historical board ID, `a2000-rev6a`.
- Each builder rebuilds its datapack from the board's pinned or supplied source archive. The A1200, A4000D, A4000T and CD32 builders also use `scripts/cd32_plane_nets.py`, which joins the boards' power and ground plane nets from the source's own labels and a committed Locator2 snapshot; it never rewrites a source record.
- `licenses/` holds the licence texts and notices for the application and the board data; see [Licences](#licences).
- Each data-quality report is drawn by its own script in `js/data-quality/`, named after the board, which the app loads when the report is first opened.

### Tests and project files

These are in the [GitHub repository](https://github.com/MrClump/Amiga-PCB-Workbench), not in the release ZIP.

- `scripts/test.js` — the test runner behind `npm test`, `npm run test:core` and `npm run test:browser`.
- `.github/workflows/` — GitHub Actions: continuous integration for pull requests, per-board build workflows, and publishing the development and public sites.
- `deploy/wrangler/` — the locked version of the tool that uploads the public site; not part of the app.
- `docs/` — architecture, development guides, source provenance, testing, history and screenshots; see [Documentation](#documentation).
- `source_manifest.json` — a file manifest left over from the v0.14.4 package; it is no longer maintained.

## Electrical data

The displayed connectivity is derived from the bundled board dataset. Visual highlighting follows those net records; it does not independently prove the physical correctness of every board connection. Each board except the Amiga 500 Rev 8A has its own data-quality report. For the A1200 Rev 1D.1, the source defines LINE1 as the shared GROUND connection even though many per-pad signal labels say VIDEO. For Amiga CD32 Rev 4.1, LINE0 is the null-copper sentinel and LINE1 has no pad records or geometry; Workbench isolates each LINE0 endpoint and does not infer a ground net from the README convention. Missing source trace rows and copper strokes are reported as data limitations, not automatically treated as physical open circuits.

## Re-running the rendering regression harness

Node.js and a checkout of the GitHub repository are required; the tests are not in the release ZIP. From the root of the checkout run:

```sh
node docs/testing/rendering_performance_regression_harness.js . 2000
node docs/testing/board_loader_smoke_test.js
node docs/testing/a1200_large_net_hover_test.js .
node docs/testing/a1200_p1_expansion_hover_test.js .
python docs/testing/verify_svg_data_ids.py .
```

The rendering harness exercises the application engine with a lightweight simulated DOM, including non-A600 manifest identifiers. The CN15 test covers A1200 PCMCIA large-net hover batching; the P1 test validates the trapdoor expansion connector's source geometry. The P1 Playwright browser test is run separately by the GitHub Actions workflow (Chromium and Firefox). Simulated-DOM tests do not replace browser testing or manual acceptance on desktop and tablet devices.

## Version control and release discipline

The project is maintained in Git. The `main` branch is the current development line; release tags identify known-good versions. See [the Git workflow notes](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/development/GIT_WORKFLOW.md).

Each release must update the consolidated README and changelog and complete the handover-document checks in [the release procedure](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/development/RELEASE_PROCESS.md). Supporting test reports and architecture material belong under `docs/`, not as version-specific files cluttering the project root. Board artwork and connectivity data should only change when explicitly required and validated.

## Licences

Amiga PCB Workbench is an unofficial project. It is not affiliated with or endorsed by any rights holder. Amiga and Commodore are trademarks of their respective owners.

The licences given here cover the application and the board data as prepared by their authors. They do not cover Commodore's original board designs. This project claims no rights in those designs and cannot grant any.

If you hold rights in this material and have a concern, please [open an issue](https://github.com/MrClump/Amiga-PCB-Workbench/issues).

| Part | Licence | Notice |
| --- | --- | --- |
| Application code and documentation | [GPL-3.0-or-later](https://www.gnu.org/licenses/gpl-3.0.html) | `licenses/application/` |
| Amiga 500, 600, 1200, 4000D, 4000T and CD32 board data | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) for Chris's original data and this project's changes to it; other contributions as below | `licenses/commodore-boards/` |
| Amiga 2000 Remake Rev 1.7 board data | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) for Floppie209's design; the conversion as below | `licenses/a2000-rev6a/` |
| Amiga 2000 EATX Rev 3.1 board data | [GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html) | `licenses/a2000-eatx-r31/` |
| ReAmiga 4000CR board data | The designers' own terms, not the GPL; see below | `licenses/reamiga-4000cr/` |

- **Changes:** this project converted the board data for its viewer, repaired some artwork, corrected some pads and joined the pieces of ground and power nets. Each board's data-quality report lists its changes; the Amiga 500 has no report, and its [provenance note](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/A500_REV8A_SOURCE.md) describes them.
- **ReAmiga 4000CR:** the board data is shared on the terms set by its designers, John Hertell and Róbert Tihanyi. AmigaKit is not allowed to sell it, or any product that includes it. Other companies must contact John or Róbert before selling it; selling on a hobby basis is allowed. If you change it, your version must stay open.
- **benur75's additions** and conversions have no formal licence. This project relies on their ReadMe: "You can use it, improve it, change it."
- **Locator2's data** is used with John Hertell's permission, given for this project. It is not a licence for others.
- **aliastra's files** have no formal licence.
- **Pictures of a board**, including those in this README, have the same terms as that board's data.
- **The walkthrough's voice** is computer-generated: it was made with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad, a text-to-speech model licensed under Apache-2.0. Only the recordings are included, not the model or its software.
- **Names and logos** of Amiga and Commodore, including the Boing Ball, are not licensed here.

Everything is provided without warranty. The [licence table](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/provenance/LICENCES.md) lists every source, its terms and the evidence.

## AI disclosure, attribution and latest release

> **AI disclosure:** The application and project documentation are 100% AI-generated. The PCB source data is the exception and is attributed to the original repositories below. The walkthrough's spoken voice is also AI-generated, with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad.
>
> **PCB source data attribution:** Chris (Scrat), author of the original Amiga PCB Explorer at amigapcb.org: board artwork and connections of the eight Commodore boards, published by Stefan Skotte in [stefanskotte/amigapcb-data](https://github.com/stefanskotte/amigapcb-data) under CC BY-SA 4.0 · [benur75/Amiga-PCB-explorer-Custom](https://github.com/benur75/Amiga-PCB-explorer-Custom): the databases made from them, with additions, and the Amiga 2000 Remake's · [Locator2](https://locator2.reamiga.info/) by John Hertell: some ground and power connections, and checks, used with permission · [aliastra/Amiga-4000D-Rev-B](https://github.com/aliastra/Amiga-4000D-Rev-B): files used for the Amiga 4000D's inner planes · [aliastra/Amiga-600-Rev-2A](https://github.com/aliastra/Amiga-600-Rev-2A): files used by the earliest versions · [Floppie209/Amiga2000-remake](https://github.com/Floppie209/Amiga2000-remake) (Amiga 2000 Remake Rev 1.7 by Floppie209, a re-trace of the Commodore B2000 Rev 6.2, dedicated to the public domain under CC0-1.0) · [jasonsbeer/Amiga-2000-EATX](https://github.com/jasonsbeer/Amiga-2000-EATX) (Amiga 2000 EATX Rev 3.1 by jasonsbeer; design and board data licensed under GPL-3.0) · [ReAmiga 4000CR](https://www.reamiga.info/?page_id=165) by John Hertell and Róbert Tihanyi: layout and inner-layer files, on the designers' own terms

> **Latest published release:** [v0.90.00 — Probably the capacitors](https://github.com/MrClump/Amiga-PCB-Workbench/releases/tag/v0.90.00), published 2026-12-31: keep a repair project for each Amiga, with continuity tests, faults, repairs, a report and a voiced walkthrough; circuits built in for every board, and your own to save, back up and transfer; the ReAmiga 4000CR; port pin names; a board menu of pictures; grouped search results; and a background colour of your choice. See [project status](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/STATUS.md) for the authoritative release and development baseline.
