# Amiga PCB Prowler OTG — Working Project and Version-Control Baseline

- Canonical remote repository: `https://github.com/MrClump/Amiga-PCB-Prowler-OTG` (private).
- Stable branch: `main`.
- Current adopted application release on `main`: **v0.14.15**.
- Previous stable release / pre-rendering baseline: **v0.14.12**, tagged `v0.14.12`.
- Current integration branch: `feature/a1200-rev1d1-integration`.
- Board packages on this feature branch: Amiga 600 Rev 2A and Amiga 1200 Rev 1D.1.

Use the GitHub repository as the shared source of truth. Start each task by checking the branch and working-tree state, then create a dedicated branch from the current `main`. Do not commit experimental or unreviewed work directly to `main`.

The current feature branch adds multi-board selection, per-board viewport persistence, shared interface preferences and a versioned browser storage service. Its storage schema establishes the boundary for future saved diagnostic projects, append-only project activity and verified-trace records. These future project features are not yet implemented.

The A1200 Rev 1D.1 dataset is generated from a pinned source archive. See `docs/provenance/A1200_REV1D1_SOURCE.md` and `scripts/build_a1200_rev1d1.py`. Its QA report must be reviewed alongside browser-based tests; source-data warnings must not be represented as confirmed physical faults.

Do not merge the integration branch until regression checks and manual browser testing have been completed and approved. Build release ZIPs from the repository source only after validation. Keep `README.md` and `CHANGELOG.md` consolidated, and retain supporting reports under `docs/`. See `docs/development/GIT_WORKFLOW.md`.
