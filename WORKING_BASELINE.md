# Amiga PCB Prowler OTG — Working Project and Version-Control Baseline

- Canonical remote repository: `https://github.com/MrClump/Amiga-PCB-Prowler-OTG` (private).
- Stable branch: `main`.
- Latest numbered application release: **v0.15.00**, published 2026-12-15 as **Amiga 1200 Goodness**.
- Release tag `v0.15.00` points to application source commit `e02ab55cabdaf97e4fab923b7df81d231ffbabbd`. The current `main` head is `bbb534e11fc1185277bec3a8c20c6367d0bea49f`, which includes the subsequent documentation-only PR #36; do not treat that later documentation merge as part of the released application ZIP.
- Previous stable release / pre-rendering baseline: **v0.14.12**, tagged `v0.14.12`.
- Current supported board packages on `main`: Amiga 600 Rev 2A and Amiga 1200 Rev 1D.1.

Use the GitHub repository as the shared source of truth. Start each task by checking the branch and working-tree state, then create a dedicated branch from the current `main`. Do not commit experimental or unreviewed work directly to `main`.

The multi-board integration is already merged into `main`. It provides board selection, per-board viewport persistence, shared interface preferences and a versioned browser storage service. The storage schema establishes the boundary for future saved diagnostic projects, append-only project activity and verified-trace records; those future project features are not yet implemented.

The A1200 Rev 1D.1 dataset is generated from a pinned source archive. See `docs/provenance/A1200_REV1D1_SOURCE.md` and `scripts/build_a1200_rev1d1.py`. Its QA report must be reviewed alongside browser-based tests; source-data warnings must not be represented as confirmed physical faults.

Before the next release, regression-test both A600 and A1200, including board-specific connector highlighting, shared functionality, offline operation and manual browser/device acceptance. Do not make code changes discovered during that testing without the user's approval. Build release ZIPs from the repository source only after validation. Keep `README.md` and `CHANGELOG.md` consolidated, and retain supporting reports under `docs/`. See `docs/development/GIT_WORKFLOW.md` and `docs/development/RELEASE_PROCESS.md`.
