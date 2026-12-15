# Amiga PCB Prowler OTG — Working Project and Version-Control Baseline

- Canonical remote repository: `https://github.com/MrClump/Amiga-PCB-Prowler-OTG` (private).
- Stable branch: `main`.
- Current release and development status: see [`STATUS.md`](STATUS.md). Do not copy release numbers or commit SHAs into this baseline; inspect the live repository when a task requires exact Git state.
- See `PROJECT_CONTEXT.md` for the authoritative supported-board list and technical boundaries.

Use the GitHub repository as the shared source of truth. `STATUS.md` is the single project-level record of the current release and development status; this file describes working practices, not a second version ledger. Start each task by checking the branch and working-tree state, then create a dedicated branch from the current `main`. Do not commit experimental or unreviewed work directly to `main`.

The multi-board integration is already merged into `main`. It provides board selection, per-board viewport persistence, shared interface preferences and a versioned browser storage service. The storage schema establishes the boundary for future saved diagnostic projects, append-only project activity and verified-trace records; those future project features are not yet implemented.

Run the standard automated regression suite with `npm test`; use `docs/testing/TESTING_GUIDE.md` for setup, browser coverage and manual acceptance boundaries. The A1200 Rev 1D.1 dataset is generated from a pinned source archive. See `docs/provenance/A1200_REV1D1_SOURCE.md` and `scripts/build_a1200_rev1d1.py`. Its QA report must be reviewed alongside browser-based tests; source-data warnings must not be represented as confirmed physical faults.

Before the next release, regression-test both A600 and A1200, including board-specific connector highlighting, shared functionality, offline operation and manual browser/device acceptance. Do not make code changes discovered during that testing without the user's approval. Build release ZIPs from the repository source only after validation. Keep `README.md` and `CHANGELOG.md` consolidated, and retain supporting reports under `docs/`. See `docs/development/GIT_WORKFLOW.md` and `docs/development/RELEASE_PROCESS.md`.
