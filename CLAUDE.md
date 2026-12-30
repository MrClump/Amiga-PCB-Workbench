# Instructions for Claude Code — Amiga PCB Workbench

This file is a short entry point. It points to the project's handover documents and does not replace them. Do not copy release numbers, commit SHAs or board lists into this file; they go stale.

## Read first, in this order

1. [`STATUS.md`](STATUS.md) — the single source of truth for the current release and project status.
2. [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) — project at a glance, code map, architecture boundary and test commands.
3. The "Application requirements" section of [`docs/AI_DEVELOPMENT_GUIDE.md`](docs/AI_DEVELOPMENT_GUIDE.md), which applies to every change. Read its task reading map and other sections only when relevant: "Planning work on an issue for later", "Manual test spreadsheet for the owner" and "Recording completed work on the issue" when the task reaches that step.

[`AI_CONTEXT.md`](AI_CONTEXT.md) is an index of the other documents; it is not required reading. Board facts are in [`docs/development/ADDING_A_BOARD.md`](docs/development/ADDING_A_BOARD.md#board-facts), read only for board work.

Then inspect live state before changing anything: the current branch, `main`, and the issue and pull request being worked on. List all open issues and pull requests only when the task needs it, for example a release. Old chat summaries and branch maps may be stale. If the documents disagree with the code or with each other, say so before proceeding.

**Check the nightly tests at the start of every session**, and tell the user first if there is an open issue, or if the last run did not pass or is more than two days old:

```sh
gh issue list --label nightly-failure
gh run list --workflow=nightly.yml --branch=main --limit=1
```

## Rules that must not be broken

- Work on a named branch from current `main`. Never commit directly to `main`.
- Never merge a pull request, and never close an issue, without the user's explicit approval. The go-ahead given at the start of [`/release`](.claude/skills/release/SKILL.md) is that approval for merging that release's own two pull requests, and no others.
- Never rewrite shared commits or move or delete release tags.
- After a pull request is merged, delete its branch on GitHub and locally when it is safe to: fully merged into `main` (`git branch -d`, never forced), not used by another open pull request or branch, and not a `release/...`, `archive/...` or documented branch. Otherwise ask. See "Deleting branches that are no longer needed" in [`docs/development/GIT_WORKFLOW.md`](docs/development/GIT_WORKFLOW.md).
- Keep each change focused. Do not change PCB artwork, electrical or connectivity data, board revisions, appearance or application behaviour unless the task explicitly requires it.
- Missing source geometry is reported, never invented. Imported connectivity and QA warnings are source evidence, not proof of physical continuity or faults.
- Keep the app offline: it must work when `index.html` is opened from disk, with no server or network. Do not add runtime network dependencies. It does this with classic scripts and SVG artwork, normally drawn on a canvas; moving away from either needs the user's prior approval.
- Before starting an enhancement, check its `enhancement (offline)` or `enhancement (online)` label. If it is missing or the scope is unclear, ask.
- Assess the security of every change and record the assessment in the pull request, including whether the change affects offline operation.
- Keep board-specific conventions in that board's adapter, not in Loupe, the shared viewer engine (`js/loupe.js`).
- Do not mark manual desktop or tablet acceptance as complete; the user performs and records it. For a release, the user's explicit confirmation in chat counts, as set out in `docs/development/RELEASE_PROCESS.md`.

## Working on a board

Follow [`docs/development/ADDING_A_BOARD.md`](docs/development/ADDING_A_BOARD.md) and the edge-connector hover check in [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md). Preserve original source archives and record only provenance details you have actually verified.

## Tests

From the repository root (Node 22 or later):

```sh
npm run test:core      # syntax, simulated-DOM, package, SVG/data and documentation checks (no browsers)
npm run test:browser   # Playwright regressions in Chromium; add -- --browsers=chromium,firefox for both
```

Keep test runs on the owner's laptop small; CI runs the core suite on every pull request, and the browser suite, in Chromium and Firefox, on every one that changes more than documentation. A pull request uses three boards for the all-board tests and a small set of tests with **Accelerated rendering** off, unless it changes the drawing code; every push to `main` runs everything. Full rules: "Local testing" and "What a pull request runs" in [`docs/testing/TESTING_GUIDE.md`](docs/testing/TESTING_GUIDE.md).

- While working, run only the one or two checks that cover the change: the test's own script, or `node scripts/test.js --browser-only --only=<id>` in Chromium. Do not run any test for a change it cannot detect.
- Do not run `npm test`, the whole core suite or a wide set of browser tests locally unless the owner asks, it is a release, or a project document requires it for the task. Let CI run them.
- Let CI and the local checks run at the same time: open a draft pull request early, push when a change is ready to check, then run the local checks. Push at sensible points, because a new push cancels the pull request's unfinished runs.
- After a fix, rerun only the check that failed.
- Run one test command at a time on the laptop, counting other sessions' runs that you know of.
- Keep the browser tests that the owner waits for quick and reliable. Wait for the event itself, not a fixed time. Test shared behaviour on one board unless the board matters. Do not widen what a pull request runs without the owner's approval. How long a nightly run takes does not matter.

Before saying the work is ready, check that CI passed on the last commit. Report exactly what ran, what passed, what failed and what was not run. Distinguish simulated-DOM tests, real-browser tests and manual testing. Read [`docs/testing/TESTING_GUIDE.md`](docs/testing/TESTING_GUIDE.md) before changing tests. Do not weaken coverage to shorten output.

For any change the owner can see in the app, make a manual test spreadsheet for the owner to fill in and link it from the issue. It compares the latest release with the new version, check by check. See "Manual test spreadsheet for the owner" in [`docs/AI_DEVELOPMENT_GUIDE.md`](docs/AI_DEVELOPMENT_GUIDE.md). Fill in only its Automated columns, from a committed script that walks the checks in a headless browser; never write in the owner's result columns. Mark as Needed for the owner only the checks a headless browser cannot prove.

## Keeping context small

- The `data/<board-id>/*.js` files are several megabytes each. Never read them whole; search them, or inspect them with a script.
- Read test files and historical reports by section, not in full.
- For long tasks, keep a progress log in the repository or the issue as you go, so a new session can resume from it. See [`docs/development/CLAUDE_CODE.md`](docs/development/CLAUDE_CODE.md).

## Planning work for later

When the user asks for research and a project plan to be documented on an issue ahead of a future implementation, the plan must include a prompt to paste into a new chat to resume the work. See "Planning work on an issue for later" in [`docs/AI_DEVELOPMENT_GUIDE.md`](docs/AI_DEVELOPMENT_GUIDE.md).

## Pull requests

Open a pull request using the template, with a summary, the exact tests run and any limitations. Add the label `test on dev site` to every new pull request, so that the owner can test it on the development site; if another open pull request already has the label, ask the owner first which to show. The two pull requests that `/release` opens are the exception: they get no label. Update `CHANGELOG.md` for application changes and update any documentation your change makes inaccurate. See [`docs/development/GIT_WORKFLOW.md`](docs/development/GIT_WORKFLOW.md).

When the work on an issue is complete, post a work record on the issue, not just a link to the change. It leads with a full description of the root cause (how the problem was reproduced and how the cause was found), then a detailed description of the resolution (what changed, why it fixes the cause, and the options considered), followed by the tests and where to look if it regresses. See "Recording completed work on the issue" in [`docs/AI_DEVELOPMENT_GUIDE.md`](docs/AI_DEVELOPMENT_GUIDE.md).
