# Document index for AI assistants

[`CLAUDE.md`](CLAUDE.md) gives the reading order and the working rules. This file is only an index; it holds no facts or rules of its own.

| Document | Owns | Read when |
|---|---|---|
| [`STATUS.md`](STATUS.md) | Current release, known issues, supported boards | Every session |
| [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) | Project at a glance, code map, architecture boundary, test commands | Every session |
| [`docs/AI_DEVELOPMENT_GUIDE.md`](docs/AI_DEVELOPMENT_GUIDE.md) | Application requirements, task reading map, plans for later work, manual test sheets, work records | Requirements every session; the rest when needed |
| [`docs/development/ADDING_A_BOARD.md`](docs/development/ADDING_A_BOARD.md) | Board facts, edge-connector hover check, connectivity checks | Board, adapter or connectivity work |
| [`docs/history/RELEASES.md`](docs/history/RELEASES.md) | Per-release scope, asset checksums, verification, acceptance | Releases and release questions |
| [`WORKING_BASELINE.md`](WORKING_BASELINE.md) | Working-practice reminders | When needed |
| [`README.md`](README.md) | User-facing overview | When changing it |
| [`CHANGELOG.md`](CHANGELOG.md) | Release contents and Unreleased changes | Top section only, when adding an entry |
| [Online/offline specification](docs/architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md) and [roadmap](docs/development/ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md) | What the two versions and websites must do (implemented), and the order the work was done in | Changing the builds, websites or online-only code |
| [Online/offline configuration](docs/development/ONLINE_OFFLINE_CONFIGURATION.md) | How the two versions are configured, built, published and self-hosted | The same work |
| [`VERSION_HISTORY.md`](docs/history/VERSION_HISTORY.md), [`RECONSTRUCTION_NOTES.md`](docs/history/RECONSTRUCTION_NOTES.md) | Historical snapshots and reconstructed Git history | Historical questions |

At every release, refresh `STATUS.md`, `RELEASES.md` and the handover documents as set out in [`RELEASE_PROCESS.md`](docs/development/RELEASE_PROCESS.md).
