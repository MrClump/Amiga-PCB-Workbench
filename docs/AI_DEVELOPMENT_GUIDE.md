# AI development guide — Amiga PCB Prowler OTG

Use this guide for working rules. **[PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) is the single source of truth** for the current implementation, supported boards, architecture, storage, tests and known limitations.

## Before changing anything

1. Check the live GitHub state: current `main`, open pull requests and relevant issues. Do not rely on old chat summaries or remembered branch state.
2. Read `PROJECT_CONTEXT.md` and the relevant source, tests and provenance documents.
3. Confirm the behaviour and scope of the requested change. Ask if a requirement is ambiguous; do not invent missing facts.

## Development rules

- Create a named branch from the latest `main`. Never commit directly to `main`.
- Keep each change focused. Preserve existing UI behaviour, PCB artwork and connectivity data unless the request requires a change.
- Keep board-specific source conventions in that board's adapter; avoid adding board-specific conditions to the shared engine.
- Treat imported connectivity and QA warnings as source-data evidence, not proof of physical electrical continuity or faults.
- Keep the application offline and compatible with its existing classic-script/SVG architecture. Do not add runtime network dependencies or replace SVG without explicit approval.
- Run the relevant automated tests and report exactly what passed, failed or was not run. Distinguish simulated-DOM tests, real-browser tests and manual device testing.
- Update the changelog and technical documentation when an adopted change makes them inaccurate.
- Open a pull request with a clear summary and test results. **Never merge without the user's explicit approval.**
