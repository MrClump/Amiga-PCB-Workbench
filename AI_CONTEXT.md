# Start here when using an AI assistant

Read [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) first. It is the concise, authoritative handover for the current application: supported boards, architecture, constraints, data caveats, test commands and development boundaries.

Then read [`docs/AI_DEVELOPMENT_GUIDE.md`](docs/AI_DEVELOPMENT_GUIDE.md) for task-based reading guidance and working practices. Consult [`docs/history/VERSION_HISTORY.md`](docs/history/VERSION_HISTORY.md) and [`docs/history/RECONSTRUCTION_NOTES.md`](docs/history/RECONSTRUCTION_NOTES.md) when historical snapshots or reconstructed Git history are relevant. Git tags and commit history identify version snapshots; the documentation explains their provenance and limitations.

The latest numbered application release is **v0.14.15**. The `main` branch contains subsequent, unreleased changes, including the Amiga 1200 Rev 1D.1 board package, multi-board integration, and A1200 P1/CN15 connector-hover improvements. Do not describe those changes as part of v0.14.15.

The supported boards on `main` are Amiga 600 Rev 2A and Amiga 1200 Rev 1D.1. CN15 is the A1200 PCMCIA connector; P1 is the trapdoor expansion connector. Do not infer physical electrical continuity or faults from imported connectivity records or QA warnings.

Do not change PCB electrical data, artwork, board revision, appearance or application behaviour without an explicit task and user approval. Work on a branch from current `main`, use a pull request, and never merge without the user's explicit approval. For detailed test-context and reporting rules, follow the AI development guide.
