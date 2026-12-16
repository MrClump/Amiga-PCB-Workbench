#!/usr/bin/env python3
"""Validate every registered board package against its SVG artwork."""
from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path


PACKAGE_FILES = ("board.js", "pads.js", "traces.js", "components.js", "qa.js", "adapter.js")
PAD_TARGET_FIELDS = {"PAD_TOP", "PAD_BOT", "topPadTargets", "bottomPadTargets"}


def assignment(source: str, name: str, kind: str = "json") -> object:
    if kind == "string":
        pattern = rf"const\s+{re.escape(name)}\s*=\s*(\".*\");\s*$"
    else:
        pattern = rf"const\s+{re.escape(name)}\s*=\s*(\{{.*\}}|\[.*\]);?\s*$"
    match = re.search(pattern, source, re.DOTALL)
    if not match:
        raise ValueError(f"Could not locate {name} assignment")
    return json.loads(match.group(1))


def registry_ids(root: Path) -> list[str]:
    source = (root / "js/board-registry.js").read_text(encoding="utf-8")
    ids = re.findall(r"\{\s*id:\s*'([a-z0-9]+(?:-[a-z0-9]+)*)'", source)
    if not ids:
        raise ValueError("No board IDs found in js/board-registry.js")
    duplicates = sorted(board_id for board_id, count in Counter(ids).items() if count > 1)
    if duplicates:
        raise ValueError("Duplicate registry board IDs: " + ", ".join(duplicates))
    return ids


def flatten_strings(value: object) -> set[str]:
    found: set[str] = set()
    if isinstance(value, str):
        found.add(value)
    elif isinstance(value, list):
        for item in value:
            found.update(flatten_strings(item))
    elif isinstance(value, dict):
        for item in value.values():
            found.update(flatten_strings(item))
    return found


def validate_board(root: Path, board_id: str) -> dict[str, object]:
    folder = root / "data" / board_id
    missing_files = [name for name in PACKAGE_FILES if not (folder / name).is_file()]
    if missing_files:
        raise ValueError(f"{board_id}: missing package files: {', '.join(missing_files)}")

    board_source = (folder / "board.js").read_text(encoding="utf-8")
    svg_markup = assignment(board_source, "SVG_MARKUP", "string")
    if not isinstance(svg_markup, str):
        raise ValueError(f"{board_id}: SVG_MARKUP is not a string")
    svg_root = ET.fromstring(svg_markup)

    ids = [element.attrib["id"] for element in svg_root.iter() if "id" in element.attrib]
    counts = Counter(ids)
    duplicates = sorted(element_id for element_id, count in counts.items() if count > 1)
    if duplicates:
        raise ValueError(
            f"{board_id}: duplicate SVG IDs ({len(duplicates)}): " + ", ".join(duplicates[:20])
        )
    svg_ids = set(ids)

    pads = assignment((folder / "pads.js").read_text(encoding="utf-8"), "FULL_SET")
    traces = assignment((folder / "traces.js").read_text(encoding="utf-8"), "LINE_DATA")
    qa = assignment((folder / "qa.js").read_text(encoding="utf-8"), "QA_DATA")
    if not isinstance(pads, list) or not isinstance(traces, dict) or not isinstance(qa, dict):
        raise ValueError(f"{board_id}: unexpected source data structure")

    pad_ids = [row.get("_DOT") for row in pads if isinstance(row, dict)]
    if len(pad_ids) != len(pads) or any(not isinstance(value, str) for value in pad_ids):
        raise ValueError(f"{board_id}: one or more FULL_SET rows have no string _DOT ID")
    duplicate_pads = sorted(value for value, count in Counter(pad_ids).items() if count > 1)
    if duplicate_pads:
        raise ValueError(f"{board_id}: duplicate pad IDs: " + ", ".join(duplicate_pads[:20]))

    documented_missing_pads = flatten_strings(qa.get("missingSvgPadIdsByLine", {}))
    missing_pads = sorted(set(pad_ids) - svg_ids)
    unexplained_pads = sorted(set(missing_pads) - documented_missing_pads)
    if unexplained_pads:
        raise ValueError(
            f"{board_id}: pad IDs absent from SVG without QA explanation: "
            + ", ".join(unexplained_pads[:20])
        )

    documented_non_svg_targets = (
        flatten_strings(qa.get("orphanPadArrayIdsByLine", {}))
        | documented_missing_pads
    )
    missing_geometry: list[str] = []
    geometry_count = 0
    for line_id, line in traces.items():
        if not isinstance(line, dict):
            raise ValueError(f"{board_id}: trace {line_id} is not an object")
        for field, values in line.items():
            if not isinstance(values, list):
                raise ValueError(f"{board_id}: trace {line_id}.{field} is not an array")
            geometry_count += len(values)
            for element_id in values:
                if not isinstance(element_id, str):
                    raise ValueError(f"{board_id}: non-string geometry ID in {line_id}.{field}")
                if element_id in svg_ids:
                    continue
                if field in PAD_TARGET_FIELDS and element_id in documented_non_svg_targets:
                    continue
                missing_geometry.append(f"{line_id}.{field}:{element_id}")
    if missing_geometry:
        raise ValueError(
            f"{board_id}: geometry IDs absent from SVG without an allowed QA exception "
            f"({len(missing_geometry)}): " + ", ".join(missing_geometry[:20])
        )

    adapter = (folder / "adapter.js").read_text(encoding="utf-8")
    integrity_line = next(
        (line for line in adapter.splitlines() if line.startswith("const PAD_LINE_INTEGRITY = ")),
        None,
    )
    if integrity_line is None:
        raise ValueError(f"{board_id}: could not locate PAD_LINE_INTEGRITY metadata")
    integrity_json = integrity_line.split("=", 1)[1].strip()
    if integrity_json.endswith(";"):
        integrity_json = integrity_json[:-1]
    integrity = json.loads(integrity_json)
    if not isinstance(integrity, dict):
        raise ValueError(f"{board_id}: PAD_LINE_INTEGRITY must be an object")
    aliases = integrity.get("aliases", {})
    null_copper_lines = set(integrity.get("nullCopperLines", []))
    if not isinstance(aliases, dict) or not all(
        isinstance(key, str) and isinstance(value, str) for key, value in aliases.items()
    ):
        raise ValueError(f"{board_id}: PAD_LINE_INTEGRITY aliases must map strings to strings")
    if not all(isinstance(line_id, str) for line_id in null_copper_lines):
        raise ValueError(f"{board_id}: PAD_LINE_INTEGRITY nullCopperLines must contain strings")

    def canonical_line(line_id: str) -> str:
        seen: set[str] = set()
        while line_id in aliases and line_id not in seen:
            seen.add(line_id)
            line_id = aliases[line_id]
        return line_id

    pads_by_id = {row["_DOT"]: row for row in pads}
    assignment_mismatches: list[str] = []
    null_copper_target_conflicts: list[str] = []
    for line_id, line in traces.items():
        for field, values in line.items():
            if field not in PAD_TARGET_FIELDS:
                continue
            for pad_id in values:
                pad = pads_by_id.get(pad_id)
                if pad is None:
                    continue
                pad_line = pad.get("_LINE")
                if not isinstance(pad_line, str):
                    continue
                detail = f"{line_id}.{field}:{pad_id} (FULL_SET={pad_line})"
                if pad_line in null_copper_lines:
                    if canonical_line(line_id) != canonical_line(pad_line):
                        null_copper_target_conflicts.append(detail)
                elif canonical_line(pad_line) != canonical_line(line_id):
                    assignment_mismatches.append(detail)

    root_match = re.search(r"rootId\s*:\s*['\"]([^'\"]+)['\"]", adapter)
    outline_match = re.search(r"outlineId\s*:\s*['\"]([^'\"]+)['\"]", adapter)
    if not root_match or not outline_match:
        raise ValueError(f"{board_id}: adapter does not declare SVG rootId and outlineId")
    root_id, outline_id = root_match.group(1), outline_match.group(1)
    if root_id not in svg_ids:
        raise ValueError(f"{board_id}: manifest SVG root ID {root_id!r} is absent from SVG")
    if outline_id not in svg_ids:
        raise ValueError(f"{board_id}: manifest outline ID {outline_id!r} is absent from SVG")

    group_ids: set[str] = set()
    for group_block in re.findall(r"groups\s*:\s*\{([^{}]*)\}", adapter):
        group_ids.update(re.findall(r"([A-Za-z_][A-Za-z0-9_-]*)\s*:", group_block))
    missing_groups = sorted(group_ids - svg_ids)
    if missing_groups:
        raise ValueError(
            f"{board_id}: manifest side groups absent from SVG: " + ", ".join(missing_groups[:20])
        )

    return {
        "board": board_id,
        "svgIds": len(svg_ids),
        "pads": len(pad_ids),
        "traces": len(traces),
        "geometryReferences": geometry_count,
        "documentedMissingPadIds": len(set(missing_pads)),
        "padLineIntegrity": {
            "assignmentMismatches": len(assignment_mismatches),
            "nullCopperTargetConflicts": len(null_copper_target_conflicts),
            "assignmentMismatchExamples": assignment_mismatches[:20],
            "nullCopperConflictExamples": null_copper_target_conflicts[:20],
        },
        "status": "PASS",
    }


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    results = []
    try:
        for board_id in registry_ids(root):
            results.append(validate_board(root, board_id))
    except (OSError, ValueError, ET.ParseError, json.JSONDecodeError) as error:
        print(f"Board package validation FAILED: {error}", file=sys.stderr)
        return 1
    print(json.dumps({"status": "PASS", "boards": results}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
