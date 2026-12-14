# Git workflow

## Current repository state

- `main` is the adopted development line.
- `v0.14.12` is the pre-rendering optimisation baseline.
- `experiment/rendering-v0.14.13` preserves the separate tested experiment before it was merged.
- `v0.14.14` identifies the adopted rendering optimisation release.

## Working rules

1. Make source changes in the authoritative working directory.
2. Before starting a risky or substantial change, create a named branch from `main`.
3. Commit each coherent change with a descriptive message.
4. Run relevant syntax checks and regression tests before merging.
5. Merge accepted work into `main`; tag an adopted release (for example `v0.14.15`).
6. Keep experimental work on its own branch until it is explicitly accepted.
7. Do not rewrite or delete release tags.

## Useful commands

```sh
git status --short --branch
git log --oneline --decorate --graph --all
git switch -c experiment/short-description
git add -A && git commit -m "Describe the change"
git switch main
git merge --no-ff experiment/short-description
git tag -a v0.14.15 -m "Release v0.14.15"
```

## Rollback

To inspect an earlier release without changing the current branch, use `git switch --detach v0.14.12`. To restore the current working tree to a tagged release, create a new rollback branch from that tag rather than deleting or rewriting history. For example:

```sh
git switch -c rollback/from-v0.14.12 v0.14.12
```

A rollback branch is intentionally separate from `main`; later recovery can merge or cherry-pick fixes without losing subsequent history.

## Backup note

The repository is local and has no remote configured. A Git bundle can be created with `git bundle create <file> --all` and restored with `git clone <file> <directory>`. Keep a copy of the bundle outside the working directory.


## Publishing the reconstructed history to GitHub

The full repository can be transferred using a Git bundle. Do not initialise a second history by uploading a ZIP as a file. Clone the bundle, add the empty GitHub repository as `origin`, then push all refs:

```sh
git clone Amiga_PCB_Prowler_OTG_Reconstructed_History.bundle Amiga-PCB-Prowler-OTG
cd Amiga-PCB-Prowler-OTG
git remote set-url origin https://github.com/MrClump/Amiga-PCB-Prowler-OTG.git
git push --all origin
git push --tags origin
```

The target GitHub repository must be empty for this first push. Authenticate using the user's normal Git credential manager or GitHub CLI; never place passwords or personal access tokens in the repository or scripts. After pushing, confirm that `main`, both experiment branches, the archive branches and all tags are visible on GitHub.
