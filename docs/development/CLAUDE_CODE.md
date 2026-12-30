# Working with Claude Code

How to run Claude Code sessions on this project, with ready-to-use prompts. The rules themselves live in the root [`CLAUDE.md`](../../CLAUDE.md), which also gives the start-of-session reading order. Claude Code starts each session without memory of previous ones, so everything a session needs to resume must be in the repository or in a GitHub issue.

## Setup

1. Clone the repository and check that Node 22 or later is installed (`node --version`).
2. For browser tests: `npm ci` (installs the Playwright version pinned in `package-lock.json`) then `npx playwright install chromium firefox`.
3. After a new installation, run `npm run test:core` once to confirm that the tools work. Do not repeat it for each task.
4. Start Claude Code in the repository root so that `CLAUDE.md` is loaded.

## Session habits

- One task per session, on one branch. Clear the conversation, or start a new session, between tasks: everything already read is re-sent on every turn and counts against plan limits.
- Set the effort to suit the task: **low** for documentation, `STATUS.md`, `CHANGELOG.md`, branch clean-up and simple follow-ups; **medium** for UI and code changes, test scripts and manual test sheets; **high** for board data, adapters, connectivity and Loupe (`js/loupe.js`).
- `CHANGELOG.md` (over 40 KB) is append-only at the top: read only its top section when adding an entry.
- Read the end-of-task sections of the AI development guide (manual test spreadsheet, work record) only when that step is reached.
- Ask for a plan before code on anything that touches board data, the adapter contract or Loupe (`js/loupe.js`), and approve it first.
- Keep a progress log for long work. Board implementations use a temporary log (for example `docs/A2000_IMP.MD`, used on `feature/a2000-rev6a` and removed when the board was merged) that records what is done, what is verified and what is outstanding. Remove it when the work is complete, after moving durable findings into the provenance documentation and the issue.
- A plan documented on an issue for later implementation includes its own prompt to paste into a new chat. See "Planning work on an issue for later" in the [AI development guide](../AI_DEVELOPMENT_GUIDE.md#planning-work-on-an-issue-for-later).
- Update the log after each meaningful step, not only at the end, because a session can end at any time.
- Run only the one or two checks that cover your change, one test command at a time, and let CI run the full suites. See [Local testing](../testing/TESTING_GUIDE.md#local-testing) in the testing guide.
- Commit small, coherent steps with descriptive messages, and push the branch regularly so that work is not lost.

## Releasing

`/release` runs a release ([the skill](../../.claude/skills/release/SKILL.md); [the procedure](RELEASE_PROCESS.md)). Only the owner can start it: Claude does not load it by itself. `/release rehearsal` does the same work but merges, tags and publishes nothing.

1. Update your copy of `main`, so that the current skill is loaded, and start a new session in the repository root. It runs on your own computer, with your GitHub sign-in, not in a cloud session.
2. Have your manual checks done on the latest `main` commit. Use high effort.
3. Type `/release` and answer the questions: version, name, manual acceptance and the go-ahead.
4. Leave the computer awake with the Claude app open, and merge nothing else until the report arrives.

GitHub emails you when the release starts and when it finishes or stops. It also emails you if the release goes silent for 45 minutes. Close the report issue after reading it.

## Prompt: start a session

```text
Read CLAUDE.md, then STATUS.md, PROJECT_CONTEXT.md and the "Application requirements" section of docs/AI_DEVELOPMENT_GUIDE.md. Inspect the current branch, main, and the issue and pull request for this task; list all open issues and pull requests only if the task needs them, for example a release. Tell me which branch and commit you are on, and list anywhere the documentation disagrees with the code or with itself. Then propose a plan for this task and wait for my approval before changing anything.

Task: <describe the task or give the issue number>
```

## Prompt: resume the A2000 Rev 6A implementation

Use this in a new session. The A2000 work is on the branch `feature/a2000-rev6a`, tracked by issue #29.

```text
We are resuming the Amiga 2000 Rev 6A implementation (issue #29), which another AI started and could not finish.

1. Read CLAUDE.md, STATUS.md, PROJECT_CONTEXT.md and docs/development/ADDING_A_BOARD.md (including its Board facts section). The feature branch may not contain CLAUDE.md yet; if it does not, read it from main (git show origin/main:CLAUDE.md).
2. Check out the branch feature/a2000-rev6a. Read docs/A2000_IMP.MD in full; it records the source audit so far. Read issue #29 in full, including its checklist, acceptance table and completion criteria, and any comments.
3. Check whether the branch is behind main, and tell me before rebasing or merging anything.
4. The source SQL (A2000_REV6A.sql, or the A2000_REV6A.7z archive) may not be in the working tree. If it is not, ask me to supply it, and verify its SHA-256 against the values recorded in docs/A2000_IMP.MD before using it. Do not modify the original source file.
5. Use the most recent existing board builders (scripts/build_a500_rev8a.py and scripts/build_cd32_rev4_1.py) as the pattern. Do not copy geometry bounds, counts or conventions from another board; inspect this board's source.
6. Before writing any code, give me a short plan covering: how you will handle the source SVG's missing closing tags (a packaging-only correction that must be recorded), the duplicate component references, the TOP-only component table, the 160 pads with blank LINE values and the edge-connector hover check for every connector on both sides.
7. Work in small steps. After each step, update docs/A2000_IMP.MD with what was done, what was verified and what is outstanding, commit, and push the branch.
8. Run npm run test:core and report exactly what ran and the results. Run the browser tests if the environment allows, and say plainly if it does not.
9. Do not mark manual acceptance as complete, do not merge, and do not close issue #29. Open or update a draft pull request when there is something to review.
```

## Prompt: end of session handover

```text
We are ending this session. Update the progress log or issue so that a new session with no memory of this one can continue. Include: the branch and last commit, what was completed and verified, what is unfinished, decisions made and why, tests run with exact results (distinguishing simulated-DOM, real-browser and manual), known problems, and the next three steps. Commit and push. Then check whether any project documentation is now inaccurate because of today's work and list what needs updating.
```
