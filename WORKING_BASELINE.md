# Amiga PCB Prowler OTG — Working Project and Version-Control Baseline

- Authoritative working directory: `/mnt/data/Amiga_PCB_Prowler_OTG_Working`
- Current branch: `main`
- Current adopted release: **v0.14.14**
- Previous stable release / pre-rendering baseline: **v0.14.12**, tagged `v0.14.12`
- Rendering experiment: `experiment/rendering-v0.14.13`
- Current board dataset: Amiga 600 Rev 2A.

This directory is the authoritative project copy. Make subsequent source changes here and commit them to Git; do not make an unrelated duplicate the new source of truth. Do not reopen old release ZIPs for routine changes. Build release ZIPs from this directory only after validation.

Git records the baseline, experimental work and merge into `main`. Create a commit for each coherent change and a version tag for each adopted release. Keep `README.md` and `CHANGELOG.md` consolidated, and retain supporting reports under `docs/`. See `docs/development/GIT_WORKFLOW.md`.

The Git repository currently has no remote backup configured. The accompanying Git bundle provides a portable copy of the history as of v0.14.14.
