# Start here when using an AI assistant

Read [`STATUS.md`](STATUS.md) first for the current release and development status. Then read [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) for the concise, authoritative handover covering supported boards, architecture, constraints, data caveats, test commands and development boundaries.

Then read [`docs/AI_DEVELOPMENT_GUIDE.md`](docs/AI_DEVELOPMENT_GUIDE.md) for task-based reading guidance and working practices. Consult [`docs/history/VERSION_HISTORY.md`](docs/history/VERSION_HISTORY.md) and [`docs/history/RECONSTRUCTION_NOTES.md`](docs/history/RECONSTRUCTION_NOTES.md) when historical snapshots or reconstructed Git history are relevant. Git tags and commit history identify version snapshots; the documentation explains their provenance and limitations.

Release version, publication date, tag target and current development status are maintained in [`STATUS.md`](STATUS.md). Always inspect the live `main` branch, open PRs/issues and release tag before starting work; do not assume the release snapshot and current `main` are identical.

The supported boards on `main` are Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1 and CD32 Rev 3. CN15 is the A1200 PCMCIA connector; P1 is the A1200 trapdoor expansion connector. The CD32 upper-right expansion connector also needs explicit hover-geometry handling. Do not infer physical electrical continuity or faults from imported connectivity records or QA warnings.

Do not change PCB electrical data, artwork, board revision, appearance or application behaviour without an explicit task and user approval. Work on a branch from current `main`, use a pull request, and never merge without the user's explicit approval. For every new board, check edge-connector hover on every finger and both PCB sides. Fingers may be SVG copper paths rather than pad targets; use the narrowly scoped `hoverablePadGeometry` pattern and source LINE mapping demonstrated by A1200 P1 and CD32 Rev 3. Check the entire connector range: CD32 initially hovered only on its right-hand section because `xFirst` was too far right. The CD32 fix uses 80 mapped fingers per side and an all-finger Chromium/Firefox regression. See the dedicated section in `PROJECT_CONTEXT.md`.

For detailed test-context and reporting rules, follow the [AI development guide](docs/AI_DEVELOPMENT_GUIDE.md) and [testing guide](docs/testing/TESTING_GUIDE.md).
