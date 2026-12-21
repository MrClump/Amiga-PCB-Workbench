#!/usr/bin/env python3
"""Check repository-local Markdown links, links to this repository's own files on GitHub's
main branch, and project/test documentation references."""
from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit


REQUIRED_FILES = (
    "AI_CONTEXT.md",
    "PROJECT_CONTEXT.md",
    "WORKING_BASELINE.md",
    "STATUS.md",
    "docs/history/RELEASES.md",
    "docs/architecture/ARCHITECTURE.md",
    "docs/architecture/STORAGE_ARCHITECTURE.md",
    "docs/development/ADDING_A_BOARD.md",
    "docs/development/GIT_WORKFLOW.md",
    "docs/testing/TESTING_GUIDE.md",
)
# README.md and CHANGELOG.md ship in the release ZIP without docs/, so they link to repository
# files by GitHub address (issue #122). Such a link on main must name a file in this repository.
OWN_MAIN_URL = re.compile(
    r"https://(?:github\.com/MrClump/Amiga-PCB-Workbench/(?:blob|tree|raw)"
    r"|raw\.githubusercontent\.com/MrClump/Amiga-PCB-Workbench)/main/([^?#]*)",
    re.IGNORECASE,
)
PACKAGE_FILES = ("board.js", "pads.js", "traces.js", "components.js", "qa.js", "adapter.js")


def board_ids(root: Path) -> list[str]:
    source = (root / "js/board-registry.js").read_text(encoding="utf-8")
    return re.findall(r"\{\s*id:\s*'([a-z0-9]+(?:-[a-z0-9]+)*)'", source)


def markdown_files(root: Path):
    for path in root.rglob("*.md"):
        if any(part in {".git", "node_modules"} for part in path.parts):
            continue
        yield path


def check_links(root: Path) -> list[str]:
    failures: list[str] = []
    pattern = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")
    for markdown in markdown_files(root):
        source = markdown.read_text(encoding="utf-8")
        source = re.sub(r"(?ms)^\x60{3}.*?^\x60{3}[ \t]*$", "", source)
        source = re.sub(r"\x60[^\x60]*\x60", "", source)
        for raw in pattern.findall(source):
            target = raw.strip().split()[0].strip("<>")
            own = OWN_MAIN_URL.match(target)
            if own:
                if not (root / unquote(own.group(1))).exists():
                    failures.append(f"{markdown.relative_to(root)}: GitHub link to a missing repository file: {target}")
                continue
            parsed = urlsplit(target)
            if parsed.scheme or parsed.netloc or not parsed.path:
                continue
            decoded = unquote(parsed.path)
            resolved = (root / decoded.lstrip("/")) if decoded.startswith("/") else (markdown.parent / decoded)
            try:
                resolved.resolve().relative_to(root.resolve())
            except ValueError:
                failures.append(f"{markdown.relative_to(root)}: link escapes repository: {target}")
                continue
            if not resolved.exists():
                failures.append(f"{markdown.relative_to(root)}: missing local link target: {target}")
    return failures


def check_boards(root: Path) -> list[str]:
    failures: list[str] = []
    ids = board_ids(root)
    if not ids:
        failures.append("js/board-registry.js: no registered board IDs found")
    for board_id in ids:
        folder = root / "data" / board_id
        for filename in PACKAGE_FILES:
            if not (folder / filename).is_file():
                failures.append(f"{board_id}: missing registered package file {filename}")
    return failures


def check_testing_guide(root: Path) -> list[str]:
    guide = root / "docs/testing/TESTING_GUIDE.md"
    if not guide.is_file():
        return ["docs/testing/TESTING_GUIDE.md: missing testing guide"]
    source = guide.read_text(encoding="utf-8")
    failures: list[str] = []
    command_pattern = re.compile(r"\b(?:node|python3?)\s+([A-Za-z0-9_./-]+\.(?:js|py))")
    for script in command_pattern.findall(source):
        if not (root / script).is_file():
            failures.append(f"TESTING_GUIDE.md: command references missing script {script}")
    return failures


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    failures: list[str] = []
    for filename in REQUIRED_FILES:
        if not (root / filename).is_file():
            failures.append(f"missing required project document: {filename}")
    failures.extend(check_links(root))
    failures.extend(check_boards(root))
    failures.extend(check_testing_guide(root))
    if failures:
        print("Documentation consistency FAILED:")
        for failure in failures:
            print(f"- {failure}")
        return 1
    print(
        f"Documentation consistency PASS: {len(list(markdown_files(root)))} Markdown files, "
        f"{len(board_ids(root))} registered board packages, required references present."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
