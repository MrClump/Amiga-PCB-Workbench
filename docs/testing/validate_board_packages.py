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
PAD_TARGET_FIELDS = {"PAD_TOP", "PAD_BOT", "topPadTargets", "inner1PadTargets", "inner2PadTargets", "bottomPadTargets"}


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


def read_pad_line_integrity(board_id: str, adapter: str) -> tuple[dict[str, str], set[str]]:
    """Read the optional PAD_LINE_INTEGRITY declaration from the first lines of an adapter.

    It declares a board's documented source conventions: line aliases (A600
    LINE129 -> LINE1) and null-copper lines (CD32 LINE0). A board without the
    declaration has neither.
    """
    line = next((x for x in adapter.splitlines() if x.startswith("const PAD_LINE_INTEGRITY = ")), None)
    if line is None:
        return {}, set()
    value = json.loads(line.split("=", 1)[1].strip().rstrip(";"))
    aliases = value.get("aliases", {}) if isinstance(value, dict) else None
    null_lines = value.get("nullCopperLines", []) if isinstance(value, dict) else None
    if not isinstance(aliases, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in aliases.items()):
        raise ValueError(f"{board_id}: PAD_LINE_INTEGRITY aliases must map strings to strings")
    if not isinstance(null_lines, list) or not all(isinstance(x, str) for x in null_lines):
        raise ValueError(f"{board_id}: PAD_LINE_INTEGRITY nullCopperLines must be a list of strings")
    return aliases, set(null_lines)


def pad_line_findings(board_id: str, adapter: str, pads: list, traces: dict) -> dict[str, object]:
    """Every pad whose FULL_SET _LINE differs from a LINE record whose pad-target arrays list it.

    Returns the full lists. Each entry is a dict with the listing line, the
    field, the pad ID and the pad's FULL_SET line. Mismatches whose pad sits
    in a declared null-copper line are kept apart as null-copper conflicts.
    scripts/check_connectivity.py (issue #83) uses the full lists.
    """
    aliases, null_lines = read_pad_line_integrity(board_id, adapter)

    def canonical(line_id: str) -> str:
        seen: set[str] = set()
        while line_id in aliases and line_id not in seen:
            seen.add(line_id)
            line_id = aliases[line_id]
        return line_id

    pad_lines = {row.get("_DOT"): row.get("_LINE") for row in pads if isinstance(row, dict)}
    mismatches: list[dict[str, str]] = []
    null_conflicts: list[dict[str, str]] = []
    for line_id, line in traces.items():
        if not isinstance(line, dict):
            continue
        for field, values in line.items():
            if field not in PAD_TARGET_FIELDS:
                continue
            for pad_id in values:
                pad_line = pad_lines.get(pad_id)
                if not isinstance(pad_line, str) or canonical(pad_line) == canonical(line_id):
                    continue
                detail = {"line": line_id, "field": field, "pad": pad_id, "padLine": pad_line}
                (null_conflicts if pad_line in null_lines else mismatches).append(detail)
    return {"aliases": aliases, "nullCopperLines": sorted(null_lines),
            "mismatches": mismatches, "nullConflicts": null_conflicts}


def check_pad_line_integrity(board_id: str, adapter: str, pads: list, traces: dict) -> dict[str, object]:
    """Compare each pad's FULL_SET _LINE with the LINE records whose pad-target arrays list it.

    This reports source disagreements (issue #56); it does not fail the build
    or change any record. scripts/check_connectivity.py decides which
    disagreements must be declared (issue #83).
    """
    found = pad_line_findings(board_id, adapter, pads, traces)
    text = lambda d: f"{d['line']}.{d['field']}:{d['pad']} (FULL_SET={d['padLine']})"
    return {
        "aliases": found["aliases"],
        "nullCopperLines": found["nullCopperLines"],
        "assignmentMismatches": len(found["mismatches"]),
        "nullCopperTargetConflicts": len(found["nullConflicts"]),
        "assignmentMismatchExamples": [text(d) for d in found["mismatches"][:20]],
        "nullCopperConflictExamples": [text(d) for d in found["nullConflicts"][:20]],
    }


APP_VERSION_PATTERN = re.compile(r"\bv\d+\.\d+", re.IGNORECASE)


def check_version_label(board_id: str, adapter: str) -> None:
    """The header pill names the board only; an app version there goes stale (#106)."""
    for label in re.findall(r"versionLabel\s*:\s*['\"]([^'\"]*)['\"]", adapter):
        if not label.strip():
            raise ValueError(f"{board_id}: manifest versionLabel is empty")
        if APP_VERSION_PATTERN.search(label):
            raise ValueError(
                f"{board_id}: manifest versionLabel {label!r} contains an application "
                "version number; it should name the board and revision only"
            )


ACTIVE_SVG_ELEMENTS = {"script", "foreignobject", "use", "style", "iframe", "object", "embed"}
ACTIVE_SVG_TEXT = re.compile(r"javascript\s*:|url\s*\(", re.IGNORECASE)


def check_svg_active_content(board_id: str, svg_root: ET.Element) -> None:
    """Board artwork is inserted as markup, so it must carry no active content (#129).

    Element and attribute names are compared without namespace and case, as the
    browser's HTML parser treats them when the SVG is inserted into the page.
    """
    local = lambda name: name.rsplit("}", 1)[-1].lower()
    for element in svg_root.iter():
        tag = local(element.tag) if isinstance(element.tag, str) else ""
        if tag in ACTIVE_SVG_ELEMENTS:
            raise ValueError(f"{board_id}: SVG contains active or external content <{tag}>")
        for name, value in element.attrib.items():
            attribute = local(name)
            if attribute.startswith("on") or attribute == "href":
                raise ValueError(
                    f"{board_id}: SVG element <{tag}> has a forbidden {attribute!r} attribute"
                )
            if ACTIVE_SVG_TEXT.search(value):
                raise ValueError(
                    f"{board_id}: SVG attribute {attribute!r} on <{tag}> holds a script or URL reference"
                )
        for text in (element.text, element.tail):
            if text and ACTIVE_SVG_TEXT.search(text):
                raise ValueError(f"{board_id}: SVG text in <{tag}> holds a script or URL reference")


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
    check_svg_active_content(board_id, svg_root)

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
    pad_line_integrity = check_pad_line_integrity(board_id, adapter, pads, traces)
    root_match = re.search(r"rootId\s*:\s*['\"]([^'\"]+)['\"]", adapter)
    outline_match = re.search(r"outlineId\s*:\s*['\"]([^'\"]+)['\"]", adapter)
    if not root_match or not outline_match:
        raise ValueError(f"{board_id}: adapter does not declare SVG rootId and outlineId")
    check_version_label(board_id, adapter)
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
        "padLineIntegrity": pad_line_integrity,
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
