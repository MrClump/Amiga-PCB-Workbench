#!/usr/bin/env python3
"""Verify that every trace-geometry and pad ID referenced by the board data exists in its SVG."""
from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def extract_json_assignment(source: str, name: str) -> object:
    match = re.search(rf"const\s+{re.escape(name)}\s*=\s*(\{{.*\}}|\[.*\]);?\s*$", source, re.DOTALL)
    if not match:
        raise ValueError(f"Could not locate JSON assignment for {name}")
    return json.loads(match.group(1))


def main() -> int:
    project = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    data = project / "data" / "a600-rev2a"
    board_source = (data / "board.js").read_text(encoding="utf-8")
    match = re.search(r"const\s+SVG_MARKUP\s*=\s*(\".*\");\s*$", board_source, re.DOTALL)
    if not match:
        raise ValueError("Could not locate SVG_MARKUP in board.js")
    svg_markup = json.loads(match.group(1))
    svg_root = ET.fromstring(svg_markup)
    svg_ids = {element.attrib["id"] for element in svg_root.iter() if "id" in element.attrib}

    line_data = extract_json_assignment((data / "traces.js").read_text(encoding="utf-8"), "LINE_DATA")
    pad_data = extract_json_assignment((data / "pads.js").read_text(encoding="utf-8"), "FULL_SET")
    trace_ids = {element_id for line in line_data.values() for values in line.values() for element_id in values}
    pad_ids = {row["_DOT"] for row in pad_data}
    missing_trace = sorted(trace_ids - svg_ids)
    missing_pads = sorted(pad_ids - svg_ids)

    result = {
        "project": str(project),
        "svgElements": sum(1 for _ in svg_root.iter()),
        "svgElementsWithIds": len(svg_ids),
        "uniqueTraceGeometryIds": len(trace_ids),
        "traceGeometryIdsMissingFromSvg": len(missing_trace),
        "uniquePadIds": len(pad_ids),
        "padIdsMissingFromSvg": len(missing_pads),
        "status": "PASS" if not missing_trace and not missing_pads else "FAIL",
    }
    print(json.dumps(result, indent=2))
    if missing_trace:
        print("Missing trace IDs:", ", ".join(missing_trace[:30]))
    if missing_pads:
        print("Missing pad IDs:", ", ".join(missing_pads[:30]))
    return 0 if not missing_trace and not missing_pads else 1


if __name__ == "__main__":
    raise SystemExit(main())
