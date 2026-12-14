# AI development guide — Amiga PCB Prowler OTG

This is a short entry point for anyone continuing development. The authoritative, current handover is [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md). Read it before changing code.

## Required reading

1. `PROJECT_CONTEXT.md` — implemented functionality, supported boards, architecture, storage boundaries, tests and current limitations.
2. `README.md` — application use and repository layout.
3. `CHANGELOG.md` — adopted releases and unreleased work.
4. `docs/architecture/ARCHITECTURE.md` and `docs/architecture/STORAGE_ARCHITECTURE.md` — implementation boundaries.
5. `docs/development/GIT_WORKFLOW.md` — branch and pull-request workflow.
6. Relevant source provenance and test reports before changing board data or previously problematic functionality.

## Non-negotiable project facts

- The current registered boards are Amiga 600 Rev 2A and Amiga 1200 Rev 1D.1. Amiga 600 Rev 1.5 is out of scope.
- CN15 is the A1200 PCMCIA connector. P1 is the 150-pin trapdoor expansion connector. Do not conflate them.
- The shared engine is `js/app.js`; board-specific source conventions belong in each board's adapter.
- The application is an offline, classic-script, SVG viewer. Do not introduce runtime network dependencies or replace SVG without explicit approval.
- The IndexedDB project/event/verified-trace/attachment stores are reserved schema only. Those user-facing features are not implemented.
- Treat source-data warnings as dataset limitations, not proof of physical electrical faults.
- The simulated-DOM rendering harness is not a real-browser performance benchmark.

## Development rules

- Inspect the live GitHub branch and current repository state before acting.
- Work on a named branch created from current `main`; do not commit directly to `main`.
- Run the relevant tests and state clearly which were run and which were not.
- Preserve the resting UI appearance and existing electrical data unless the requested change requires otherwise.
- Open a pull request for review. Do not merge it without the user's explicit approval.
- Keep `PROJECT_CONTEXT.md`, `README.md` and `CHANGELOG.md` aligned with the actual implementation.
