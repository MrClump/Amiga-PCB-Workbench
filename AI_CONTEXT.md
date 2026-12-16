# Start here when using an AI assistant

Read [`STATUS.md`](STATUS.md) first for the current release and development status. Then read [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) for the concise, authoritative handover covering supported boards, architecture, constraints, data caveats and test commands.

Then read [`docs/AI_DEVELOPMENT_GUIDE.md`](docs/AI_DEVELOPMENT_GUIDE.md) for task-based reading guidance and working practices. Consult [`docs/history/VERSION_HISTORY.md`](docs/history/VERSION_HISTORY.md) and [`docs/history/RECONSTRUCTION_NOTES.md`](docs/history/RECONSTRUCTION_NOTES.md) when historical snapshots or reconstructed Git history are relevant. Git tags and commit history identify version snapshots; the documentation explains their provenance and limitations.

Release version, publication date, tag target, candidate verification and current development status are maintained in [`STATUS.md`](STATUS.md). The latest published release is v0.17.00 (six boards, adding Amiga 2000 Rev 6A; 2026-12-16). Always inspect the live `main` branch, open PRs/issues and release tag before starting work; do not assume the release snapshot and current `main` are identical.

The supported boards on `main` are Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, Amiga 2000 Rev 6A, CD32 Rev 3 and CD32 Rev 4.1. CN15 is the A1200 PCMCIA connector; P1 is the A1200 trapdoor expansion connector. Both CD32 revisions have upper-right expansion connectors whose fingers require explicit hover-geometry handling. Do not infer physical electrical continuity or faults from imported connectivity records or QA warnings.

**Amiga 2000 Rev 6A** is integrated on `main` (Issue #29, PR #62); it was first released in v0.17.00. Its open display issues #63 and #64 are listed as v0.17.00 known issues. Its source archive is committed at `docs/provenance/A2000_REV6A.7z`; its source limitations and conversion decisions are in `docs/provenance/A2000_REV6A_SOURCE.md`.

**A500 Rev 8A source archive** is committed at `docs/provenance/A500_REV8A.7z`; its provenance and source limitations are documented in `docs/provenance/A500_REV8A_SOURCE.md`. Do not infer a physical outline or connector-finger hover mapping from the incomplete source geometry.

**CD32 Rev 4.1 is integrated on `main`** (PR #43, merge commit `b2822f06fe5119e3b8de5c436849418fd866381a`). Its source-data caveats, connector mapping and validation are documented in [`docs/provenance/cd32-rev4-1.md`](docs/provenance/cd32-rev4-1.md). In particular, LINE0 is a null-copper sentinel and every LINE0 endpoint is isolated; LINE1 has no pad records or geometry, so no CD32 ground net is inferred. The connector has 79 mapped top-copper fingers and 80 mapped bottom-copper fingers. Do not fabricate missing mappings.

Do not change PCB electrical data, artwork, board revision, appearance or application behaviour without an explicit task and user approval. Work on a branch from current `main`, use a pull request, and never merge without the user's explicit approval. For every new board, check edge-connector hover on every mapped finger and both PCB sides. Fingers may be SVG copper paths rather than pad targets; use the narrowly scoped `hoverablePadGeometry` pattern and source LINE mapping demonstrated by A1200 P1 and the CD32 adapters. Check the entire connector range: a wrong start/end coordinate can leave part of a connector non-interactive. Retain all-finger Chromium/Firefox regression coverage where implemented. See the dedicated section in [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md).

For detailed test-context and reporting rules, follow the [AI development guide](docs/AI_DEVELOPMENT_GUIDE.md) and [testing guide](docs/testing/TESTING_GUIDE.md).
