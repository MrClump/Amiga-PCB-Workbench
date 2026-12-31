# Browser storage architecture

## Purpose

Workbench keeps the bundled motherboard datasets separate from user-owned working data. Selecting a different board must not mix connection identities, project records or verification history.

The application currently persists interface state and saved sets of traces. The storage service is deliberately designed to support the later project and trace-verification features without scattering browser-storage calls through the PCB renderer.

## Storage backend

IndexedDB is the primary backend. The database retains the legacy name `amiga-pcb-prowler` and the fallback key prefix `amiga-pcb-prowler:v1:` for compatibility with existing browser data; these internal identifiers are not application branding and must not be renamed without a migration. Schema changes are versioned through the IndexedDB database version.

The initial object stores are:

| Store | Key | Intended content |
|---|---|---|
| `preferences` | `key` | Shared interface settings and last-used board |
| `boardViews` | `boardId` | Per-board viewport, selected PCB side, selected traces and opposite layer opacity |
| `projects` | `id` | Saved sets of traces (`kind` is `savedTraces`) and repair projects (`kind` is `repairProject`) |
| `projectEvents` | `id` | Append-only project activity and notes |
| `verifiedTraces` | `id` | User verification records for a specific board and trace |
| `attachments` | `id` | Project attachments and supporting files |

The project-related stores include indexes for project, board, trace and timestamp queries. New records should include a `schemaVersion` and stable IDs. Verification records must include the exact board ID and should also record the source-data/package version used when the trace was checked.

## Current behaviour

- Global preferences are shared between boards.
- Viewport state is saved separately under each board ID.
- `oppositeLayerOpacity`, in the same `boardViews` record, is the board's **Opposite Transparency**: a number from 0 (off) to 1 ([#58](https://github.com/MrClump/Amiga-PCB-Workbench/issues/58)). Anything else is read as off. A changed `viewBoxRevision` does not discard it. Every save replaces the whole record, so `currentBoardView()` must include every field.
- On the website only, `online-only/online-update-notice.js` keeps the last used release in the `lastUsedVersion` preference. It writes it at startup when the release has changed, before showing its message ([#191](https://github.com/MrClump/Amiga-PCB-Workbench/issues/191)). **Reset view settings** leaves it alone.
- On the website, a board's own page writes its board to the `lastBoardId` preference as it opens, and the landing page reads it for **Continue with** ([#268](https://github.com/MrClump/Amiga-PCB-Workbench/issues/268)). The offline app opens the last board directly.
- Switching boards saves the current view and the selected board, then reloads the app. Reloading naturally clears search results and hover state.
- `selections`, in the same `boardViews` record, is the board's set of selected traces ([#254](https://github.com/MrClump/Amiga-PCB-Workbench/issues/254)): whether multi-select is on, which trace is active, and for each trace its ID, the pad or track picked, colour, whether it is kept as a card, and order of use. It comes back after a change of board or of **Accelerated rendering**, a reload, and closing the app. `restoreSelections()` checks every value against the board's own data and leaves out what does not fit. The board data, not the record, decides which trace a stored pad or track is on, because a later version can have moved it. `lastSelectedPad` is still written, and is used only when no stored trace comes back, for example from a view saved by an earlier version. With in-memory settings only, no selection survives a reload.
- A saved set of traces ([#278](https://github.com/MrClump/Amiga-PCB-Workbench/issues/278)) is a record in the `projects` store with `kind: 'savedTraces'`, `boardId`, `name`, `createdAt`, `updatedAt` and `traces`, which has the same form as `selections` above. Loupe reads the board's records each time the menu opens, through the `boardId` index, leaves out any that it cannot show, and brings a set back with `restoreSelections()`, so the same checks apply. The menu says how many traces could not be found. Anything else kept in this store must have another `kind`. The store already existed, so the database version did not change: a higher one would stop an older copy of the app that shares the database, such as another offline copy in the same browser, from opening it. **Reset view settings** leaves saved sets alone.
- The built-in circuits, listed below the user's in the same menu ([#371](https://github.com/MrClump/Amiga-PCB-Workbench/issues/371), [#373](https://github.com/MrClump/Amiga-PCB-Workbench/issues/373)), come from the board's adapter and are never stored, so they are not in `projects`, backups or a project's `savedTraceIds`. Saving one under a name makes an ordinary saved set.
- The current UI uses IndexedDB where available.
- Where IndexedDB cannot be opened, the service falls back to localStorage, then sessionStorage, then in-memory settings. These reduced modes support only small preferences and board views; structured project data requires IndexedDB.
- Stored records are treated as untrusted, because developer tools, an extension or another page in the same origin can write to the app's storage. Only plain objects are accepted as records: `get` and `getBoardView` return `null` for anything else, `getAll` skips anything else, and `getPreferences` also skips records without a string `key`. In the localStorage and sessionStorage fallbacks each record is parsed on its own, so a corrupt record is skipped with a console warning rather than hiding the records after it or stopping startup. Stored values are never inserted into the page as HTML, and callers validate the values they use ([#130](https://github.com/MrClump/Amiga-PCB-Workbench/issues/130)).
- Project records, verification history and attachments are not silently written to the reduced fallback. Those features must check `PCBStorage.describe().projectStorageAvailable` and explain the limitation to the user.

## Repair projects

Repair projects ([#282](https://github.com/MrClump/Amiga-PCB-Workbench/issues/282)) are made with the **Projects** button in the toolbar. `js/projects.js` has the window, the strip under the toolbar and the **Project** tab. A project has a name, a history, continuity tests ([#283](https://github.com/MrClump/Amiga-PCB-Workbench/issues/283)) and the saved sets of traces added to it. The app calls those **saved circuits**; the code and the stored data call them saved traces.

A project is a record in the `projects` store with `kind: 'repairProject'`, `id`, `boardId`, `name`, `createdAt`, `updatedAt` and:

| Field | Content |
|---|---|
| `schemaVersion` | `PROJECT_VERSION` in `js/backup-format.js`. A project with a higher one was made by a newer version of the app: it is listed, but not opened, changed, exported or imported. Raise it when a project can hold something that an older version would lose. Now `3`, for faults, repairs, component statuses and notes. An older project is read as it is, and gets this number when it is next saved |
| `revision` | Goes up by one at each save |
| `boardFingerprint` | That of the board when the project was made, from `js/board-fingerprints.js`, which `scripts/audit_repair_data.js` writes |
| `savedTraceIds` | The saved sets of traces added to it. One that has since been deleted is ignored |
| `unsavedTests` | Results of guided tests that the user has not saved yet, one entry for each net: `start`, the pad that the others are tested back to, or on ground and the main supplies any pad of the net; `results`, each with its `pad`, the pad it was tested `from` and `pass` or `fail`, in the order they were given; the pads `skipped`; and `note`. They are in the project itself, so they are still there after the app is closed |
| `probes` | Where the probes are, one entry for each net, so that a test can be carried on later: `net`, any pad of it; the pads `held`, `next`, `part` (one of the part that is being tested), `input` (where the user says that a supply comes in) and `doubt` (one to test again before it is relied on), or `null`; and `fixed`, whether the user chose the held pad |

- **Parts.** Its history is in `projectEvents`, and its tests are in `verifiedTraces`. Each part has the project's `projectId`, and an ID that is the project's ID, a colon, and an ID of its own. References between parts use the last piece only, so a copy of a project needs none of them changed.
- **Tests.** Each record in `verifiedTraces` is one result. What it may keep, and which results count, is in [What repair records rely on](ARCHITECTURE.md#what-repair-records-rely-on).

  | Field | Content |
  |---|---|
  | `scope`, `result` | `connection` or `net`, and `pass` or `fail`. A fail is always one connection between two pads |
  | `padIds` | Every pad that was tested. The first is the one that the others were tested back to |
  | `netFingerprint` | That of the net when it was tested |
  | `traceId` | Only a note of the net's ID then. The net is worked out from the pads |
  | `testedAt`, `note` | When, and what the user wrote, up to 2,000 characters |
  | `name`, `withdrawnAt` | A label that the user gave it, and when it was withdrawn; otherwise null. Nothing else is ever changed |
  | `ic` | The ID of the part, if the result came from testing its pins one after another (**Test the pins of an IC**), otherwise null. Only these can be deleted |
- **Faults, repairs, component statuses and notes** (issue [#284](https://github.com/MrClump/Amiga-PCB-Workbench/issues/284)) are lines of the history in `projectEvents`, of type `fault`, `repair`, `component` or `note`. Each has `refs` (the pads, nets and components that were recognised in it), the user's `note` and `details`. A change is a new line whose `details.updates` names the first one of the record, so the history keeps every version; a withdrawal is a line with `details.withdrawn`. `js/repair-records.js` works out what they amount to, and `RECORDS` in `js/backup-format.js` lists the kinds.
- **Saving.** `PCBStorage.saveProject(project, { events, tests, cleared })` writes the project and its new parts in one transaction, and deletes the tests whose IDs are in `cleared`, of that project only. Deleting is only for clearing an IC's results. It is given the revision that the page last saw. If the stored one differs, another tab has saved it since: nothing is written, and the error is a `ProjectChangedError`, or a `ProjectGoneError` if the project was deleted. **Every change to a project's parts must go through it**, because an import looks only at the projects to see whether anything has changed.
- **Saving from the page.** `js/projects.js` keeps each change to the open project as a function until it is stored, and saves it at once, one save at a time. The strip under the toolbar says how that went:
  - *The browser refused:* the change stays on screen, with **Try again**. The next change saves both.
  - *Changed in another tab:* nothing is written until the user chooses **Load the newer version and add my change**, which makes the change to the newer version.
  - *Deleted in another tab:* the project is not brought back.
  - Leaving the project, changing board or closing the page with a change that is not saved asks first.
  - With nothing to save, the project is read again when the user comes back to the tab, and after **Save and Import** closes.
- **Deleting.** `PCBStorage.deleteProject(id)` removes the project, its parts and the note that it was open, in one transaction. Saved sets of traces added to it are kept. The bin icon in the **Projects** window does this, after asking and offering **Export first**. It works for every project in the list, also one that cannot be opened.
- **Which one is open** is kept for each board, in the preference `openProject:` followed by the board's ID (`PCBStorage.OPEN_PROJECT`). The preference `panelTab` has the tab that was in view, `project` or `connection`.
- **The guided test.** The preferences `testWindow` and `testMapWindow` say whether the test and its map are in windows over the board, and where: `on`, `x`, `y` and `w`, in pixels of the board area. `powerPointsShown` says whether the verified power points are shown on the board, and `showVerified` whether **Show verified** is on, for every project; without it, it is on. **Reset all view settings** removes all four. The `sessionStorage` key `pcb-open-test` (`PCBStorage.OPEN_TEST`) says which test is open in this tab, so that it is opened again after a reload. It is deleted with the projects.
- **Board data that has changed.** If the project's `boardFingerprint` is not the one in `js/board-fingerprints.js`, the **Project** tab says that the app's data for the board has changed and that earlier results may no longer be valid. The project keeps its first fingerprint. **Dismiss** closes that note for the tab, in the `sessionStorage` key `pcb-project-notes`, by project ID. With the box ticked it also adds a `boardDataNoted` entry to the project's history, with the fingerprint of the data at that time, so the note stays closed until the data is different again. The entry goes with the project in a `.pcbproj` file. Which tests are affected will come from the fingerprint kept with each test ([#283](https://github.com/MrClump/Amiga-PCB-Workbench/issues/283)).
- **Reading.** `withParts()` in `js/backup-format.js` puts each project's history and tests into it, and `listProjects()` lists every project, with the reason if one cannot be opened.

## Backup files

**Settings → Save and Import** writes and reads `.pcbproj` files ([#280](https://github.com/MrClump/Amiga-PCB-Workbench/issues/280)). The format does not depend on IndexedDB. `js/backup-format.js` holds the format, the checks and the import rules, and has no page or storage access; `js/backup.js` is the window.

A file is JSON in UTF-8, for one item or the whole library:

| Field | Content |
|---|---|
| `format` | Always `amiga-pcb-workbench` |
| `formatVersion` | `1`. Separate from the database version. A file with a higher number is refused whole, with advice to update the app |
| `exportedAt`, `appVersion` | When, and by which version, the file was made. For people to read; nothing depends on them |
| `items` | 1 to 1,000 items. Each has `kind`, `id`, `boardId`, `name`, `createdAt`, `updatedAt` and, for `savedTraces`, `traces` in the form that `selectionsToSave()` writes. A `repairProject` has `schemaVersion`, `boardFingerprint`, `savedTraceIds`, `unsavedTests`, `probes`, `history` and `tests`, but not its `revision`, which is for one browser only |

**What goes together.** A project takes the saved sets of traces added to it with it: in **Save and Import** they stay ticked while the project is, and **Export first** adds them. A project for a board that this version does not have can be exported too, with its sets, but not imported here. One from a newer version of the app, or that is damaged, cannot be exported.

Settings and board views are never in a file, nor is anything about the user or the device.

**Layout.** The file is indented JSON with one line for each trace, so that it can be followed in a text editor. The layout means nothing to the app: any valid JSON with the same contents is read the same way.

**Checking.** A file can come from anyone. Its size (5 MB at most) is checked before it is read. Each item is then built again from a fixed list of fields, with the type and length of each checked; the object in the file is never copied or merged. Control and text-direction characters are removed from names. An item with anything that does not fit, or of a kind or board that this version does not know, is left out and reported. Stored records pass the same checks before they are listed or exported. An older version therefore skips a kind added later, so a new kind needs a higher `formatVersion` only if old versions must refuse the whole file.

**Importing** only adds to what is there, or replaces what the user chose to replace:

| Case | Result |
|---|---|
| New ID | Imported with its ID, unless the user unticks it |
| Same ID, board, name and traces | Skipped and reported. Dates do not count |
| Same ID, different contents | The user chooses: keep both, with a new ID (chosen to begin with), replace, or untick it to leave it out |
| Name already used on that board by something of the same kind | Imported under a free name, such as "Name (2)", which the user can change. Names are compared as the saved traces menu does, ignoring capitals. Two projects can share a name, so for a project any name the user types is accepted |
| ID of a record of another kind or board, or of one that cannot be read | Left out; that record is never replaced |

`PCBStorage.putAllIfUnchanged(store, records, seen)` writes all the records in one transaction or none. If the store no longer holds what the user was shown, it writes nothing, and the review is shown again. A project's parts are written with it, and replace those it had. If a set of traces gets a new ID, the projects in the file that have it follow it.

**Deleting.** `PCBStorage.deleteData(types)` deletes the types of data named, or everything. The types are `traces`, `projects`, `settings` and `views`; `typesOf()` in `js/storage.js` says which of them a record belongs to, and a new store must be added there. Saved traces and projects share a store, so they are told apart by `kind`: `traces` deletes only saved sets of traces, damaged ones included, and `projects` deletes everything else in that store, also of a kind that this version does not know, with every project's parts and the notes of which are open. It all happens in one transaction. Then the app's own keys for settings and board views, and no others, are removed from localStorage and sessionStorage. It does not delete the database, because another open tab could block that. After it, the page writes nothing more of those types until it is loaded again, so a save that was waiting cannot put old state back. Another open tab still can. In Chromium, pages opened from disk share one storage area whatever folder they are in, so clearing one offline copy clears the others in that browser; the window says so. The settings include the last board used, so deleting them starts the app as new; otherwise the page is loaded again on the same board.

**Adding a kind:** add its own fields to `KINDS` in `js/backup-format.js`, with limits, and make the import and the deletion cover every store that it uses.

## Future safeguards

Browser storage is not a backup. Anything added to it that matters to the user should also go into a backup file. Avoid storing a single opaque project blob: keep searchable records and activity entries as structured data, with binary attachments stored separately.

The application is intended to remain usable offline. Browser behaviour for storage on `file://` URLs varies, so capability detection is required rather than assuming IndexedDB is always available. If a target browser does not provide reliable persistent storage from a local file, a small localhost-only static server is a possible future launch option; it would not require an internet connection.

## Design boundary

Application code should call the `PCBStorage` service rather than access IndexedDB or localStorage directly. Database migrations and future synchronisation belong behind this boundary, and so do the all-or-nothing writes that import and deletion need. Static files in `data/<board-id>/` remain read-only application data and are not part of the user's project database.
