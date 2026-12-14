# AI development guide — Amiga PCB Prowler OTG

Use this guide for working rules. [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) is the concise project handover and entry point. Load detailed references progressively using the task map below; do not read every document for every task.

## Before changing anything

1. Check live GitHub `main`, open pull requests and relevant issues. Do not rely on old chat summaries or remembered branch state.
2. Read `PROJECT_CONTEXT.md`.
3. Identify the affected code and tests, then consult only the relevant references in the task map.
4. Confirm the requested behaviour and scope. Ask if a requirement is ambiguous; do not invent missing facts.

## Task-based reading map

- **Viewer/UI/interaction:** inspect the relevant part of `js/app.js`, its CSS and focused regression tests. Read `ARCHITECTURE.md` when changing shared engine behaviour or the adapter contract.
- **Board artwork/connectivity/new board:** inspect that board's adapter and package; read its provenance, source/build scripts and data-validation tests. Preserve original source archives.
- **A1200 P1/CN15:** read `docs/provenance/A1200_REV1D1_SOURCE.md` and the relevant P1/CN15 tests before changing connector behaviour. CN15 is PCMCIA; P1 is the trapdoor expansion connector.
- **Storage/persistence:** inspect `js/storage.js` and read `STORAGE_ARCHITECTURE.md`.
- **Tests/CI:** inspect the specific test and workflow being changed. Read historical reports only when investigating the behaviour they cover.
- **Git/release operations:** read `GIT_WORKFLOW.md` and inspect live branch, PR, tag and check state.

## Development rules

- Create a named branch from the latest `main`. Never commit directly to `main`.
- Keep each change focused. Preserve existing UI behaviour, PCB artwork and connectivity data unless the request requires a change.
- Keep board-specific source conventions in that board's adapter; avoid adding board-specific conditions to the shared engine.
- Treat imported connectivity and QA warnings as source-data evidence, not proof of physical electrical continuity or faults.
- Keep the application offline and compatible with its existing classic-script/SVG architecture. Do not add runtime network dependencies or replace SVG without explicit approval.
- Run the relevant automated tests and report exactly what passed, failed or was not run. Distinguish simulated-DOM tests, real-browser tests and manual device testing.
- Update the changelog and technical documentation when an adopted change makes them inaccurate.
- Open a pull request with a clear summary and test results. **Never merge without the user's explicit approval.**
