# Git and pull-request workflow

## Source of truth

- GitHub repository: `MrClump/Amiga-PCB-Workbench`.
- `main` is the adopted development line.
- Use GitHub branches and pull requests for all changes; do not assume a local-only repository or an unconfigured remote.
- Current release and development status: see [`STATUS.md`](../../STATUS.md). Always inspect the live branch head, release tag, open PRs and issues before working.

## Working rules

1. Inspect the current `main` head, open pull requests/issues and relevant files before starting.
2. Create a descriptive branch from the current `main`, for example `fix/...`, `feature/...` or `docs/...`.
3. Keep each branch focused on one coherent change.
4. Run the one or two checks that cover the change, and leave the full suites to CI. Push first, to a draft pull request, so that both run at the same time; see [Local testing](../testing/TESTING_GUIDE.md#local-testing). Record what ran locally and what was left to CI.
5. Commit changes with descriptive messages. Do not amend shared commits or rewrite/delete release tags.
6. Open a pull request targeting `main`, as a draft while work continues, summarising scope, implementation, tests and limitations.
   Add the label `test on dev site` to every new pull request as soon as it is open, so that the owner can test it on the development site. This needs no separate approval. The site shows one pull request at a time, so if another open one already has the label, ask the owner which to show before adding it. Check that the site really shows the branch, then tell the owner. It goes back to `main` by itself after the merge. See [Showing a branch](ONLINE_OFFLINE_CONFIGURATION.md#showing-a-branch). The two pull requests that [`/release`](../../.claude/skills/release/SKILL.md) opens get no label.
7. Keep the pull request open for review. Do not merge unless the user explicitly approves; for a release's own two pull requests, the go-ahead at the start of `/release` is that approval. Once it is merged, delete its branch if that is safe (see [Deleting branches that are no longer needed](#deleting-branches-that-are-no-longer-needed)).
   When the issue's work is complete, post a work record on the issue: a full description of the root cause (including how it was reproduced and found), then a detailed description of the resolution (including options considered), followed by tests and where to look if it regresses. A link to the pull request alone is not enough. See [the AI development guide](../AI_DEVELOPMENT_GUIDE.md#recording-completed-work-on-the-issue).
8. Update `CHANGELOG.md` for application changes. Keep `README.md`, `PROJECT_CONTEXT.md` and supporting docs aligned with the actual implementation.
9. Keep uncertain or experimental work separate until accepted.

## Deleting branches that are no longer needed

Once a pull request has been merged, delete its branch, both on GitHub and locally, as part of finishing the work. This needs no separate approval: the owner's approval of the merge covers it. Delete a branch only when it is safe, which means all of the following hold:

- Its pull request is merged, and every commit on the branch is in `main`. Check with `git branch -d <branch>`, which refuses a branch that is not fully merged. Never force a deletion with `git branch -D` or by any other means.
- No open pull request uses it as its head or its base, and no other open branch was built on top of it.
- It is not `main`, a `release/...` branch, an `archive/...` branch, or any branch that the project's documents name. Those are kept for the record; [RECONSTRUCTION_NOTES.md](../history/RECONSTRUCTION_NOTES.md), for example, relies on the `archive/...` branches.
- It is not checked out in another worktree or session that is still in use.

If any of these is not true, or you are unsure, leave the branch and ask the owner. In particular, ask before deleting the branch of a pull request that was closed without being merged: its work exists nowhere else.

Before deleting, switch to `main` and update it:

```sh
git switch main
git pull --ff-only
git branch -d <branch>
git push origin --delete <branch>
```

Say in the final report which branches were deleted. Deleting a branch never deletes or moves a tag.

## Useful local commands

```sh
git status --short --branch
git log --oneline --decorate --graph --all
git switch -c docs/short-description
git add -A
git commit -m "Describe the change"
git push -u origin docs/short-description
```

Run tests from the repository root. Consult `PROJECT_CONTEXT.md` for the current test inventory and commands.

## Pull-request review

A PR should make clear:
- What changed and why.
- Which files and user-visible behaviours are affected.
- Exact tests run, with outcomes.
- Tests not run, including any required browser/device checks.
- Any data provenance or electrical-data implications.

Review the diff and PR checks before merging. A ZIP download of a PR branch is a snapshot for testing; it is not a merge into `main`.

## Rollback and releases

- Use existing release tags to inspect known snapshots.
- Do not move or delete tags.
- For rollback, create a new branch from the desired tag and submit a reviewed PR; do not reset or force-push `main`.
- Create a new numbered release only when the user explicitly accepts the release and its scope.
- Follow [the release procedure](RELEASE_PROCESS.md). Use GitHub's **Generate release notes** feature by default; its PR and issue cross-links are the project's standard release-note format.
