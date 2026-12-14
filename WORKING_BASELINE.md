# Amiga PCB Prowler OTG — Working Project and Version-Control Baseline

- Canonical remote repository: `https://github.com/MrClump/Amiga-PCB-Prowler-OTG` (private).
- Stable branch: `main`.
- Current adopted application release: **v0.14.15**.
- Previous stable release / pre-rendering baseline: **v0.14.12**, tagged `v0.14.12`.
- Rendering experiment: `experiment/rendering-v0.14.13` (its approved optimisation was adopted in v0.14.14).
- Current board dataset: Amiga 600 Rev 2A only.

Use the GitHub repository as the shared source of truth. Start each task by checking the branch and working-tree state, then create a dedicated branch from the current `main`. Do not commit experimental or unreviewed work directly to `main`.

The adopted application baseline is v0.14.15. Board-agnostic engine work for GitHub issue #1 was merged into `main` as part of this release.

Build release ZIPs from the repository source only after validation. Keep `README.md` and `CHANGELOG.md` consolidated, and retain supporting reports under `docs/`. See `docs/development/GIT_WORKFLOW.md`.
