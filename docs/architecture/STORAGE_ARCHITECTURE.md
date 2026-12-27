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
| `projects` | `id` | Saved sets of traces (`kind` is `savedTraces`); later, saved diagnostic projects |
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
- The current UI uses IndexedDB where available.
- Where IndexedDB cannot be opened, the service falls back to localStorage, then sessionStorage, then in-memory settings. These reduced modes support only small preferences and board views; structured project data requires IndexedDB.
- Stored records are treated as untrusted, because developer tools, an extension or another page in the same origin can write to the app's storage. Only plain objects are accepted as records: `get` and `getBoardView` return `null` for anything else, `getAll` skips anything else, and `getPreferences` also skips records without a string `key`. In the localStorage and sessionStorage fallbacks each record is parsed on its own, so a corrupt record is skipped with a console warning rather than hiding the records after it or stopping startup. Stored values are never inserted into the page as HTML, and callers validate the values they use ([#130](https://github.com/MrClump/Amiga-PCB-Workbench/issues/130)).
- Project records, verification history and attachments are not silently written to the reduced fallback. Those features must check `PCBStorage.describe().projectStorageAvailable` and explain the limitation to the user.

## Future safeguards

Browser storage is not a backup. Project export/import and a user-controlled backup format should be implemented before diagnostic projects become important. Avoid storing a single opaque project blob: keep searchable records and activity entries as structured data, with binary attachments stored separately.

The application is intended to remain usable offline. Browser behaviour for storage on `file://` URLs varies, so capability detection is required rather than assuming IndexedDB is always available. If a target browser does not provide reliable persistent storage from a local file, a small localhost-only static server is a possible future launch option; it would not require an internet connection.

## Design boundary

Application code should call the `PCBStorage` service rather than access IndexedDB or localStorage directly. Database migrations, export/import, backup and future synchronisation belong behind this boundary. Static files in `data/<board-id>/` remain read-only application data and are not part of the user's project database.
