#!/usr/bin/env python3
"""Build the Amiga 2000 Remake Rev 1.7 package (internal ID a2000-rev6a) from the supplied, checksum-pinned SQL source.

Every source anomaly below was established by auditing A2000_REV6A.sql itself
(see docs/provenance/A2000_REV6A_SOURCE.md). The builder stops if the source
differs from the audited dataset instead of silently adapting to it.
"""
import argparse
import collections
import hashlib
import json
import re
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import port_pins  # noqa: E402  (names of the port pins, issue #300)
import built_in_circuits  # noqa: E402  (the saved circuits every copy has, issue #371)
import probe_points  # noqa: E402  (where to hold a probe, issue #283)
import source_archive  # noqa: E402  (guarded source-archive extraction, issue #128)

ARCHIVE_SHA256 = "fd9c4a5e098d304a5872f7d4dddff4b3a628e8c917cf67ba758919e70cdbc30d"
SQL_SHA256 = "7c6cf07fd094391778b48f543c51ea6a8ae57074ab1e4f133916d72390a74b3d"
SQL_NAME = "A2000_REV6A.sql"
TABLES = {
    "COMPONENT": ["LAYER", "ID", "COMPONENT", "PART_VALUE", "FINGER"],
    "DATA_SVG": ["_LINE"],
    "FULL_SET": ["_DOT", "_NAME", "_PARTVALUE", "_PININFO", "_LAYER", "_FINGER", "_SIGNAL", "SIGNAL_LINE", "_LINE"],
    "LINE": ["_LINE", "LINETOP", "LINEBOT", "flash_BOT", "flash_TOP", "flash_SMT", "flash_SMB", "CPT", "CPB", "PAD_TOP", "PAD_BOT"],
}
EXPECTED_ROWS = {"COMPONENT": 544, "DATA_SVG": 56782, "FULL_SET": 10251, "LINE": 651}
GEOMETRY = {
    "topCopper": "LINETOP", "bottomCopper": "LINEBOT",
    "bottomFlash": "flash_BOT", "topFlash": "flash_TOP",
    "topSolderMask": "flash_SMT", "bottomSolderMask": "flash_SMB",
    "topPadOverlay": "CPT", "bottomPadOverlay": "CPB",
    "topPadTargets": "PAD_TOP", "bottomPadTargets": "PAD_BOT",
}
PAD_TARGET_FIELDS = {"topPadTargets", "bottomPadTargets"}
VIEW_WIDTH, VIEW_HEIGHT = 3350.0, 3050.0

# Packaging-only correction: DATA_SVG stops after the last layer group.
SVG_MISSING_CLOSE = "</g></svg>"
# The single board-outline path, verbatim from layer_all.
OUTLINE_D = "m1234.5 46.434h2003.1v2606.8h-3138v-2482.4m-0.29848 0h1134.9v-124.45"
CLIP_MARGIN = 10
# Issue #64: the fit view is the outline's bounding box plus an even margin, not
# the whole 3350 x 3050 source canvas (which left uneven strips, 397 units deep
# below the board). The margin must stay under the outline's 46.384-unit gap to
# the top of the source frame rect, or the view would show past the frame.
VIEW_MARGIN = 10
VIEW_BOX_REVISION = 3  # bump whenever the fit view changes, so stale saved views are discarded
# Audited source exceptions.
DUPLICATE_COMPONENT_IDS = {"CN203", "RP603", "RP604", "RP900"}
ABSENT_GEOMETRY = {("LINE271", "bottomFlash", "flash_TOP_914")}
UNMATCHED_CLICK_IDS = {"click_BOT_0712", "click_TOP_4937"}
GROUND_LINE = "LINE1"
NO_LINE_PREFIX = "NO_LINE:"
NUMBER = r"[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?"


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def unescape_sql_char(char):
    return {"n": "\n", "r": "\r", "t": "\t", "0": "\0", "b": "\b", "Z": "\x1a"}.get(char, char)


def parse_table(sql, table, columns):
    tick = "`"
    pattern = re.compile("INSERT INTO " + tick + re.escape(table) + tick + r" \([^\n]*?\) VALUES\s*", re.M)
    rows = []
    for match in pattern.finditer(sql):
        i = match.end()
        while i < len(sql):
            while i < len(sql) and (sql[i].isspace() or sql[i] == ","):
                i += 1
            if i >= len(sql) or sql[i] == ";":
                break
            if sql[i] != "(":
                raise ValueError("Malformed INSERT for " + table)
            i += 1
            values, chars, quoted = [], [], False
            while i < len(sql):
                char = sql[i]
                if quoted:
                    if char == "\\":
                        i += 1
                        if i >= len(sql):
                            raise ValueError("Trailing SQL escape in " + table)
                        chars.append(unescape_sql_char(sql[i]))
                        i += 1
                    elif char == "'":
                        if i + 1 < len(sql) and sql[i + 1] == "'":
                            chars.append("'")
                            i += 2
                        else:
                            quoted = False
                            i += 1
                    else:
                        chars.append(char)
                        i += 1
                elif char == "'":
                    quoted = True
                    i += 1
                elif char == ",":
                    values.append("".join(chars).strip())
                    chars = []
                    i += 1
                elif char == ")":
                    values.append("".join(chars).strip())
                    i += 1
                    break
                else:
                    chars.append(char)
                    i += 1
            if quoted or len(values) != len(columns):
                raise ValueError("Unexpected row format in " + table)
            rows.append(dict(zip(columns, values)))
            while i < len(sql) and sql[i].isspace():
                i += 1
            if i < len(sql) and sql[i] == ",":
                i += 1
            elif i < len(sql) and sql[i] == ";":
                break
            elif i < len(sql):
                raise ValueError("Unexpected data after row in " + table)
    return rows


def split_refs(value):
    return [part.strip() for part in value.split(",") if part.strip()]


def write_js(path, comment, variable, value):
    path.write_text(
        "// " + comment + "\nconst " + variable + " = " +
        json.dumps(value, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8", newline="\n",
    )


def line_sort(value):
    match = re.fullmatch(r"LINE(\d+)", value)
    return (0, int(match.group(1))) if match else (1, value)


def path_points(d):
    """Return the points visited by an SVG path using m/l/h/v/a commands.

    Arc segments contribute their end point expanded by their radii, which is a
    conservative bounding approximation. Raises ValueError on malformed data.
    """
    tokens = re.findall(NUMBER + r"|[A-Za-z]", d)
    x = y = 0.0
    command = None
    points = []
    i = 0

    def take(count):
        nonlocal i
        values = tokens[i:i + count]
        if len(values) != count or any(re.fullmatch(r"[A-Za-z]", v) for v in values):
            raise ValueError("Malformed path data")
        i += count
        return [float(v) for v in values]

    while i < len(tokens):
        if re.fullmatch(r"[A-Za-z]", tokens[i]):
            command = tokens[i]
            i += 1
            continue
        if command is None:
            raise ValueError("Path data without a command")
        relative = command.islower()
        kind = command.upper()
        if kind in ("M", "L"):
            dx, dy = take(2)
            x, y = (x + dx, y + dy) if relative else (dx, dy)
            points.append((x, y))
            if kind == "M":
                command = "l" if relative else "L"
        elif kind == "H":
            (value,) = take(1)
            x = x + value if relative else value
            points.append((x, y))
        elif kind == "V":
            (value,) = take(1)
            y = y + value if relative else value
            points.append((x, y))
        elif kind == "A":
            rx, ry, _rotation, _large, _sweep, ex, ey = take(7)
            x, y = (x + ex, y + ey) if relative else (ex, ey)
            points.extend([(x - rx, y - ry), (x + rx, y + ry)])
        else:
            raise ValueError("Unsupported path command " + command)
    return points


def point_in_polygon(x, y, polygon):
    inside = False
    j = len(polygon) - 1
    for i, (xi, yi) in enumerate(polygon):
        xj, yj = polygon[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def distance_to_polygon_edge(x, y, polygon):
    best = float("inf")
    for i, (x1, y1) in enumerate(polygon):
        x2, y2 = polygon[(i + 1) % len(polygon)]
        dx, dy = x2 - x1, y2 - y1
        length = dx * dx + dy * dy
        t = 0 if length == 0 else max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / length))
        px, py = x1 + t * dx, y1 + t * dy
        best = min(best, ((x - px) ** 2 + (y - py) ** 2) ** 0.5)
    return best


def fmt(value):
    return ("%.5f" % value).rstrip("0").rstrip(".")


def load_sql(args, root):
    if args.sql:
        sql_path = Path(args.sql)
        if sha256(sql_path) != SQL_SHA256:
            raise RuntimeError("SQL SHA-256 mismatch: " + sha256(sql_path))
        return sql_path.read_text(encoding="utf-8")
    archive_path = Path(args.archive) if Path(args.archive).is_absolute() else root / args.archive
    if not archive_path.is_file():
        raise FileNotFoundError(
            "Source archive missing. Preserve A2000_REV6A.7z at docs/provenance/ "
            "or pass --archive /path/to/A2000_REV6A.7z."
        )
    actual_archive_hash = sha256(archive_path)
    if actual_archive_hash != ARCHIVE_SHA256:
        raise RuntimeError("Source archive SHA-256 mismatch: " + actual_archive_hash)
    with tempfile.TemporaryDirectory() as work:
        sql_path = source_archive.extract_sql(archive_path, SQL_NAME, work)
        actual_sql_hash = sha256(sql_path)
        if actual_sql_hash != SQL_SHA256:
            raise RuntimeError("SQL SHA-256 mismatch: " + actual_sql_hash)
        return sql_path.read_text(encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", default="docs/provenance/A2000_REV6A.7z")
    parser.add_argument("--sql", help="Use an already-extracted SQL dump instead of extracting the archive.")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]

    sql = load_sql(args, root)
    tables = {name: parse_table(sql, name, columns) for name, columns in TABLES.items()}
    for name, expected in EXPECTED_ROWS.items():
        if len(tables[name]) != expected:
            raise RuntimeError("Unexpected %s row count: %d" % (name, len(tables[name])))
    source_components = tables["COMPONENT"]
    pads = tables["FULL_SET"]
    source_lines = tables["LINE"]
    svg_rows = tables["DATA_SVG"]

    for name, rows, key in (("FULL_SET", pads, "_DOT"), ("LINE", source_lines, "_LINE")):
        values = [row[key] for row in rows]
        if len(values) != len(set(values)):
            raise RuntimeError("Duplicate " + key + " values in " + name)
    component_id_counts = collections.Counter(row["ID"] for row in source_components)
    duplicate_component_ids = {ident for ident, count in component_id_counts.items() if count > 1}
    if duplicate_component_ids != DUPLICATE_COMPONENT_IDS or any(
            component_id_counts[ident] != 2 for ident in duplicate_component_ids):
        raise RuntimeError("Duplicate COMPONENT references differ from the audit: " + repr(sorted(duplicate_component_ids)))
    if {row["LAYER"] for row in source_components} != {"TOP"}:
        raise RuntimeError("COMPONENT layers differ from the audited TOP-only table")

    # --- SVG artwork -----------------------------------------------------
    raw_svg = "\n".join(row["_LINE"] for row in svg_rows)
    start = raw_svg.find("<svg")
    if start < 0:
        raise RuntimeError("SVG root not found in DATA_SVG")
    svg = raw_svg[start:].rstrip()
    if "</svg>" in svg or not svg.endswith("</g>"):
        raise RuntimeError("SVG ending differs from the audited source; review before rebuilding")
    if svg.count("<g") - svg.count("</g>") != 1:
        raise RuntimeError("SVG group nesting differs from the audited source")
    try:
        ET.fromstring(svg)
    except ET.ParseError:
        pass
    else:
        raise RuntimeError("SVG unexpectedly parses without the closing-tag correction")
    svg += SVG_MISSING_CLOSE
    svg_root = ET.fromstring(svg)
    if (svg_root.attrib.get("pcbrev") != "A2000_REV6A" or svg_root.attrib.get("xx") != "3350"
            or svg_root.attrib.get("yy") != "3050"):
        raise RuntimeError("Unexpected A2000 Rev 6A SVG identity or dimensions")
    svg_ids_list = [element.attrib["id"] for element in svg_root.iter() if "id" in element.attrib]
    if len(svg_ids_list) != len(set(svg_ids_list)):
        raise RuntimeError("Duplicate SVG IDs")
    svg_ids = set(svg_ids_list)
    by_id = {element.attrib["id"]: element for element in svg_root.iter() if "id" in element.attrib}
    parent_of = {child: parent for parent in svg_root.iter() for child in parent}

    def source_group(element):
        parent = parent_of.get(element)
        while parent is not None:
            ident = parent.attrib.get("id", "")
            if ident.startswith("layer_"):
                return ident
            parent = parent_of.get(parent)
        return ""

    required_groups = {"svg_drawbox", "pcb_board", "layer_top", "layer_bot", "layer_all", "layer_XRT",
                       "layer_XRB", "layer_CPT", "layer_CPB", "layer_CLT", "layer_CLB"}
    if not required_groups.issubset(svg_ids):
        raise RuntimeError("Missing side or frame groups: " + repr(sorted(required_groups - svg_ids)))
    classes = {name for element in svg_root.iter() for name in element.attrib.get("class", "").split()}
    if not {"board", "draw", "pads", "pads_click", "silk", "hole"}.issubset(classes):
        raise RuntimeError("Missing required semantic SVG classes")

    # --- Board outline and viewport clip ----------------------------------
    outlines = [element for element in svg_root.iter() if "board" in element.attrib.get("class", "").split()]
    if len(outlines) != 1 or source_group(outlines[0]) != "layer_all" or outlines[0].attrib.get("d") != OUTLINE_D:
        raise RuntimeError("Board outline path differs from the audited source")
    outline_points = path_points(OUTLINE_D)
    start_point, end_point = outline_points[0], outline_points[-1]
    outline_gap = ((start_point[0] - end_point[0]) ** 2 + (start_point[1] - end_point[1]) ** 2) ** 0.5
    # The relative move inside the outline path shifts by 0.29848 units; the clip
    # uses the visited vertices in order, closed back to the first point.
    clip_polygon = [point for index, point in enumerate(outline_points)
                    if index == 0 or point != outline_points[index - 1]]
    clip_polygon = [clip_polygon[0]] + [p for p in clip_polygon[1:] if p != clip_polygon[0]]
    collapsed = []
    for point in clip_polygon:
        if collapsed and abs(point[0] - collapsed[-1][0]) < 0.5 and abs(point[1] - collapsed[-1][1]) < 0.5:
            continue
        collapsed.append(point)
    clip_polygon = collapsed
    clip_d = "M" + " L".join(fmt(x) + " " + fmt(y) for x, y in clip_polygon) + " Z"
    outline_min_x = min(x for x, _ in clip_polygon)
    outline_min_y = min(y for _, y in clip_polygon)
    outline_max_x = max(x for x, _ in clip_polygon)
    outline_max_y = max(y for _, y in clip_polygon)
    if outline_min_y - VIEW_MARGIN < 0 or outline_min_x - VIEW_MARGIN < 0 \
            or outline_max_x + VIEW_MARGIN > VIEW_WIDTH or outline_max_y + VIEW_MARGIN > VIEW_HEIGHT:
        raise RuntimeError("Fit view margin reaches past the source canvas")
    view_box = "{x:%s,y:%s,width:%s,height:%s}" % (
        fmt(outline_min_x - VIEW_MARGIN), fmt(outline_min_y - VIEW_MARGIN),
        fmt(outline_max_x - outline_min_x + 2 * VIEW_MARGIN), fmt(outline_max_y - outline_min_y + 2 * VIEW_MARGIN))

    malformed_paths = []
    outside_outline = collections.Counter()
    partly_outside_outline = collections.Counter()
    outside_view = collections.Counter()
    outside_view_ids = []
    outside_view_bounds = None
    element_points = {}
    for element in svg_root.iter():
        tag = element.tag.split("}")[-1]
        ident = element.attrib.get("id", "")
        if tag == "path":
            try:
                points = path_points(element.attrib.get("d", ""))
            except ValueError:
                malformed_paths.append({"id": ident, "class": element.attrib.get("class", ""),
                                        "group": source_group(element), "d": element.attrib.get("d", "")})
                continue
        elif tag == "circle":
            cx, cy, radius = (float(element.attrib.get(name, "0")) for name in ("cx", "cy", "r"))
            points = [(cx - radius, cy - radius), (cx + radius, cy + radius)]
        elif tag == "rect":
            x, y = float(element.attrib.get("x", "0")), float(element.attrib.get("y", "0"))
            width = float(element.attrib.get("width", "0").rstrip("px"))
            height = float(element.attrib.get("height", "0").rstrip("px"))
            points = [(x, y), (x + width, y + height)]
        else:
            continue
        if not points or ident == "pcb_board" or "frame" in element.attrib.get("class", "").split():
            continue
        element_points[ident] = points
        key = (tag, element.attrib.get("class", ""), source_group(element))
        if any(x < 0 or y < 0 or x > VIEW_WIDTH or y > VIEW_HEIGHT for x, y in points):
            if not all(x < 0 or y < 0 or x > VIEW_WIDTH or y > VIEW_HEIGHT for x, y in points):
                raise RuntimeError("Artwork partly overlaps the SVG canvas edge: " + ident)
            outside_view[key] += 1
            outside_view_ids.append(ident)
            xs, ys = [p[0] for p in points], [p[1] for p in points]
            box = (min(xs), min(ys), max(xs), max(ys))
            outside_view_bounds = box if outside_view_bounds is None else (
                min(outside_view_bounds[0], box[0]), min(outside_view_bounds[1], box[1]),
                max(outside_view_bounds[2], box[2]), max(outside_view_bounds[3], box[3]))
            continue
        inside = [point_in_polygon(x, y, clip_polygon) for x, y in points]
        if ident != outlines[0].attrib.get("id"):
            if not any(inside):
                outside_outline[key] += 1
            elif not all(inside):
                partly_outside_outline[key] += 1
    # 1,190 top-layer rect elements have negative y coordinates and no transform,
    # so they lie entirely above the canvas. None is referenced by a LINE or pad.
    if outside_view != collections.Counter({("rect", "silk", "layer_top"): 1183, ("rect", "pads", "layer_top"): 6,
                                           ("rect", "draw", "layer_top"): 1}):
        raise RuntimeError("Off-canvas artwork differs from the audit: " + repr(outside_view))
    if len(malformed_paths) != 3:
        raise RuntimeError("Malformed path count differs from the audit: %d" % len(malformed_paths))

    # --- LINE geometry -----------------------------------------------------
    line_map = {}
    absent_geometry = []
    geometry_owners = collections.defaultdict(lambda: {"lineIds": set(), "fields": set()})
    for row in source_lines:
        line_id = row["_LINE"]
        record = {}
        for canonical, source in GEOMETRY.items():
            refs = split_refs(row[source])
            if len(refs) != len(set(refs)):
                raise RuntimeError("Duplicate geometry reference in " + line_id + "." + source)
            kept = []
            for ref in refs:
                if ref not in svg_ids:
                    absent_geometry.append((line_id, canonical, ref))
                    continue
                kept.append(ref)
                if canonical not in PAD_TARGET_FIELDS:
                    geometry_owners[ref]["lineIds"].add(line_id)
                    geometry_owners[ref]["fields"].add(canonical)
            record[canonical] = kept
        line_map[line_id] = record
    if set(absent_geometry) != ABSENT_GEOMETRY:
        raise RuntimeError("Absent geometry references differ from the audit: " + repr(absent_geometry))
    if set(line_map) != {"LINE" + str(n) for n in range(651)}:
        raise RuntimeError("LINE IDs are not the audited contiguous LINE0..LINE650 range")
    if any(line_map["LINE0"][field] for field in GEOMETRY):
        raise RuntimeError("LINE0 unexpectedly has geometry")
    if any(line_map[line_id][field] for line_id in line_map for field in ("topPadOverlay", "bottomPadOverlay")):
        raise RuntimeError("CPT/CPB arrays are unexpectedly populated")

    off_canvas = set(outside_view_ids)
    off_canvas_line_refs = [(line_id, field, ref) for line_id, record in line_map.items()
                            for field, refs in record.items() for ref in refs if ref in off_canvas]
    if off_canvas_line_refs:
        raise RuntimeError("LINE geometry references off-canvas artwork: " + repr(off_canvas_line_refs[:5]))
    off_canvas_components = collections.Counter()
    for row in source_components:
        hits = sum(ref in off_canvas for ref in split_refs(row["FINGER"]))
        if hits:
            off_canvas_components[row["ID"]] += hits

    shared_geometry = [
        {"geometryId": ident, "lineIds": sorted(item["lineIds"], key=line_sort), "fields": sorted(item["fields"])}
        for ident, item in geometry_owners.items() if len(item["lineIds"]) > 1
    ]
    shared_geometry.sort(key=lambda item: (line_sort(item["lineIds"][0]), item["geometryId"]))
    shared_by_line = collections.defaultdict(list)
    for item in shared_geometry:
        for line_id in item["lineIds"]:
            shared_by_line[line_id].append(item["geometryId"])

    malformed_by_line = collections.defaultdict(list)
    malformed_ids = {item["id"] for item in malformed_paths}
    for line_id, record in line_map.items():
        for field, refs in record.items():
            for ref in refs:
                if ref in malformed_ids:
                    malformed_by_line[line_id].append({"field": field, "geometryId": ref})
    for item in malformed_paths:
        item["lineIds"] = sorted((line_id for line_id, refs in malformed_by_line.items()
                                  if any(x["geometryId"] == item["id"] for x in refs)), key=line_sort)

    # --- Pads --------------------------------------------------------------
    pads_by_line = collections.defaultdict(list)
    no_line_pads = []
    for pad in pads:
        if pad["_LAYER"] not in ("TOP", "BOT"):
            raise RuntimeError("Unexpected pad layer " + repr(pad["_LAYER"]))
        if pad["_DOT"] not in svg_ids:
            raise RuntimeError("Pad has no SVG target: " + pad["_DOT"])
        expected_group = "layer_CLT" if pad["_LAYER"] == "TOP" else "layer_CLB"
        if source_group(by_id[pad["_DOT"]]) != expected_group:
            raise RuntimeError("Pad target is outside its side's click layer: " + pad["_DOT"])
        if pad["_LINE"] == "":
            no_line_pads.append(pad)
            continue
        if pad["_LINE"] not in line_map:
            raise RuntimeError("Pad refers to missing LINE row: " + pad["_LINE"])
        pads_by_line[pad["_LINE"]].append(pad)
    if (len(no_line_pads) != 160 or any(p["_SIGNAL"] or p["SIGNAL_LINE"] for p in no_line_pads)
            or any(p["_NAME"] == "Via" for p in no_line_pads)):
        raise RuntimeError("Blank-LINE pad records differ from the audit")
    no_line_pairs = collections.defaultdict(list)
    for pad in no_line_pads:
        no_line_pairs[(pad["_NAME"], pad["_PININFO"].replace("\t", " "))].append(pad["_LAYER"])
    no_line_unpaired = [
        {"component": name, "pin": pin, "layers": sorted(layers)}
        for (name, pin), layers in sorted(no_line_pairs.items()) if sorted(layers) != ["BOT", "TOP"]
    ]

    pads_outside_clip = [pad["_DOT"] for pad in pads
                         if not all(point_in_polygon(x, y, clip_polygon) for x, y in element_points[pad["_DOT"]])]
    if pads_outside_clip:
        raise RuntimeError("Pad targets fall outside the source outline: " + repr(pads_outside_clip[:10]))

    lines_without_pads = sorted(set(line_map) - set(pads_by_line), key=line_sort)
    no_copper = {}
    for line_id, rows in pads_by_line.items():
        record = line_map[line_id]
        if not record["topCopper"] and not record["bottomCopper"]:
            no_copper[line_id] = {"lineId": line_id, "padCount": len(rows),
                                  "components": sorted({r["_NAME"] for r in rows if r["_NAME"] != "Via"})}

    # Ground convention established from this source: every GND-labelled pad is on LINE1.
    gnd_lines = {pad["_LINE"] for pad in pads if pad["_SIGNAL"] == "GND"}
    if gnd_lines != {GROUND_LINE}:
        raise RuntimeError("GND labels are not confined to LINE1: " + repr(sorted(gnd_lines)))
    ground_labels = collections.Counter(pad["_SIGNAL"] for pad in pads_by_line[GROUND_LINE])

    unusual_signal_labels = [
        {"padId": pad["_DOT"], "component": pad["_NAME"], "layer": pad["_LAYER"], "lineId": pad["_LINE"],
         "signal": pad["_SIGNAL"]}
        for pad in pads if re.search(r"click_(?:TOP|BOT)_|[0-9a-f]{32}", pad["_SIGNAL"] + pad["SIGNAL_LINE"])
    ]
    control_characters = [
        {"padId": pad["_DOT"], "component": pad["_NAME"], "field": field, "value": pad[field]}
        for pad in pads for field in ("_NAME", "_PARTVALUE", "_PININFO", "_SIGNAL", "SIGNAL_LINE")
        if re.search(r"[\x00-\x1f]", pad[field])
    ]

    pad_ids = {pad["_DOT"] for pad in pads}
    click_ids = {ident for ident in svg_ids if re.fullmatch(r"click_(?:TOP|BOT)_\d+", ident)}
    unmatched_click_targets = []
    for ident in sorted(click_ids - pad_ids):
        element = by_id[ident]
        unmatched_click_targets.append({
            "id": ident, "tag": element.tag.split("}")[-1], "class": element.attrib.get("class", ""),
            "group": source_group(element), "cx": element.attrib.get("cx"), "cy": element.attrib.get("cy"),
            "r": element.attrib.get("r"),
            "padArrayLines": sorted((line_id for line_id, record in line_map.items()
                                     if ident in record["topPadTargets"] + record["bottomPadTargets"]), key=line_sort),
        })
    if {item["id"] for item in unmatched_click_targets} != UNMATCHED_CLICK_IDS:
        raise RuntimeError("Unmatched SVG click targets differ from the audit: " + repr(unmatched_click_targets))

    pad_array_ids = {ref for record in line_map.values() for field in PAD_TARGET_FIELDS for ref in record[field]}
    pad_array_omissions = sorted(pad_ids - pad_array_ids)
    pad_array_orphans = sorted(pad_array_ids - pad_ids)
    if set(pad_array_omissions) != {pad["_DOT"] for pad in no_line_pads}:
        raise RuntimeError("Pad-array omissions differ from the blank-LINE records")

    # --- Components ----------------------------------------------------------
    components = sorted(source_components, key=lambda row: row["ID"])  # stable: duplicates keep source order
    component_ids = set(component_id_counts)
    pad_names = {pad["_NAME"] for pad in pads if pad["_NAME"] not in ("", "Via")}
    pad_names_not_in_index = sorted(pad_names - component_ids)
    if pad_names_not_in_index != ["C1 & R2", "FB906 & C1 & R2"]:
        raise RuntimeError("Component index gaps differ from the audit: " + repr(pad_names_not_in_index))
    components_without_pads = sorted(component_ids - pad_names)

    missing_fingerprints = []
    for row in source_components:
        absent = [ref for ref in split_refs(row["FINGER"]) if ref not in svg_ids]
        if absent:
            # COMPONENT.FINGER is varchar(255): a value at that limit whose final ID is
            # a prefix of a full FULL_SET fingerprint ID was truncated by the export.
            pad_fingerprints = {pad["_FINGER"] for pad in pads if pad["_NAME"] == row["ID"] and pad["_FINGER"]}
            truncated = (len(row["FINGER"]) == 255 and absent == [split_refs(row["FINGER"])[-1]]
                         and (not pad_fingerprints or all(fp.startswith(row["FINGER"]) for fp in pad_fingerprints)))
            if not truncated:
                raise RuntimeError("Unexplained missing component fingerprint ID for " + row["ID"])
            missing_fingerprints.append({"component": row["ID"], "missingIds": absent,
                                         "referenceCount": len(split_refs(row["FINGER"])),
                                         "cause": "COMPONENT.FINGER is truncated at its varchar(255) limit",
                                         "fullSetFingerprintAvailable": bool(pad_fingerprints)})
    duplicate_components = []
    for ident in sorted(DUPLICATE_COMPONENT_IDS):
        rows = [row for row in source_components if row["ID"] == ident]
        duplicate_components.append({
            "id": ident,
            "records": [{"componentType": row["COMPONENT"], "partValue": row["PART_VALUE"],
                         "fingerprint": row["FINGER"],
                         "padRecords": sum(pad["_NAME"] == ident and pad["_FINGER"] == row["FINGER"] for pad in pads)}
                        for row in rows],
        })
        if sum(record["padRecords"] for record in duplicate_components[-1]["records"]) != sum(
                pad["_NAME"] == ident for pad in pads):
            raise RuntimeError("Pads of duplicated reference " + ident + " are not separable by fingerprint")

    fingerprint_mismatches = []
    for ident in sorted(component_ids & pad_names):
        component_fingerprints = sorted({row["FINGER"] for row in source_components if row["ID"] == ident})
        pad_fingerprints = sorted({pad["_FINGER"] for pad in pads if pad["_NAME"] == ident and pad["_FINGER"]})
        if pad_fingerprints and pad_fingerprints != component_fingerprints:
            fingerprint_mismatches.append({"component": ident, "componentFingerprints": component_fingerprints,
                                           "padFingerprints": pad_fingerprints})

    side_coverage = collections.defaultdict(set)
    for pad in pads:
        if pad["_NAME"] not in ("", "Via"):
            side_coverage[pad["_NAME"]].add(pad["_LAYER"])
    single_side_pad_names = {name: sorted(layers)[0] for name, layers in sorted(side_coverage.items()) if len(layers) == 1}

    # --- Connectors ------------------------------------------------------------
    connector_ids = sorted({row["ID"] for row in source_components if row["COMPONENT"] == "connector"})
    connectors = []
    for ident in connector_ids:
        rows = [pad for pad in pads if pad["_NAME"] == ident]
        per_side = collections.Counter(pad["_LAYER"] for pad in rows)
        if per_side["TOP"] != per_side["BOT"] or not per_side["TOP"]:
            raise RuntimeError("Connector " + ident + " does not have matching TOP/BOT pad records")
        connectors.append({
            "id": ident, "values": sorted({row["PART_VALUE"] for row in source_components if row["ID"] == ident}),
            "padsTop": per_side["TOP"], "padsBottom": per_side["BOT"],
            "padsWithoutLine": sum(pad["_LINE"] == "" for pad in rows),
        })
    connector_pads_per_side = sum(item["padsTop"] for item in connectors)
    if len(connectors) != 31 or connector_pads_per_side != 1290:
        raise RuntimeError("Connector pad coverage differs from the audit")
    # Edge-connector check: card-edge fingers would be copper paths running to the
    # board edge. Find copper within 2 units of the outline (arc extents are
    # conservative bounding boxes, so arcs near the edge are also reported).
    edge_copper = []
    for line_id, record in line_map.items():
        for field in ("topCopper", "bottomCopper"):
            for ref in record[field]:
                points = element_points.get(ref)
                if points and min(distance_to_polygon_edge(x, y, clip_polygon) for x, y in points) <= 2:
                    d = by_id[ref].attrib.get("d", "")
                    edge_copper.append({"lineId": line_id, "field": field, "geometryId": ref,
                                        "arcOnly": bool(re.fullmatch(r"m[^A-Za-z]+a[^A-Za-z]+", d))})
    if len(edge_copper) != 4 or not all(item["arcOnly"] and item["lineId"] == GROUND_LINE for item in edge_copper):
        raise RuntimeError("Copper near the board edge differs from the audit; review for edge-connector fingers: "
                           + repr(edge_copper))

    # --- Trace records -------------------------------------------------------
    traces = dict(sorted(line_map.items(), key=lambda item: line_sort(item[0])))
    for pad in no_line_pads:
        traces[NO_LINE_PREFIX + pad["_DOT"]] = {field: [] for field in GEOMETRY}

    layers = collections.Counter(pad["_LAYER"] for pad in pads)

    def counter_rows(counter):
        return [{"tag": tag, "class": cls, "group": group, "count": count}
                for (tag, cls, group), count in sorted(counter.items())]

    qa = {
        "source": {
            "archive": "A2000_REV6A.7z", "archiveSha256": ARCHIVE_SHA256,
            "sql": SQL_NAME, "sqlSha256": SQL_SHA256,
            "archiveOrigin": "Supplied by project owner; upstream URL/commit/tool not supplied.",
            "revisionMarker": "A2000_REV6A", "svgDimensions": {"width": VIEW_WIDTH, "height": VIEW_HEIGHT},
            "svgClosingTagsAppended": SVG_MISSING_CLOSE,
        },
        "counts": {
            "componentRows": len(source_components), "distinctComponentReferences": len(component_ids),
            "componentsInApplicationIndex": len(components),
            "duplicateComponentReferences": len(DUPLICATE_COMPONENT_IDS),
            "componentFingerprintsMissingFromSvg": len(missing_fingerprints),
            "componentFingerprintMismatches": len(fingerprint_mismatches),
            "padNamesNotInComponentIndex": len(pad_names_not_in_index),
            "padsAndVias": len(pads), "padsTop": layers["TOP"], "padsBottom": layers["BOT"],
            "viaPadRecords": sum(pad["_NAME"] == "Via" for pad in pads),
            "padsWithoutLine": len(no_line_pads),
            "padsWithBlankSignal": sum(not pad["_SIGNAL"] for pad in pads),
            "lineRecords": len(source_lines), "lineRecordsWithoutPads": len(lines_without_pads),
            "linesWithoutCopperGeometry": len(no_copper),
            "svgRows": len(svg_rows), "svgElementsWithIds": len(svg_ids),
            "svgClickTargets": len(click_ids), "unmatchedSvgClickTargets": len(unmatched_click_targets),
            "missingSvgPadIds": 0,
            "sharedGeometryConflicts": len(shared_geometry),
            "missingGeometryReferences": len(absent_geometry),
            "malformedSvgPaths": len(malformed_paths),
            "fullSetPadsNotInPadArrays": len(pad_array_omissions), "orphanPadArrayIds": len(pad_array_orphans),
            "connectors": len(connectors), "connectorPadsPerSide": connector_pads_per_side,
            "edgeCopperPaths": len(edge_copper),
            "artworkOutsideOutline": sum(outside_outline.values()),
            "artworkPartlyOutsideOutline": sum(partly_outside_outline.values()),
            "offCanvasArtwork": len(outside_view_ids),
        },
        "sourceConventions": {
            "ground": "LINE1 has %d FULL_SET records; every GND-labelled pad (%d) is on LINE1, and no other LINE "
                      "carries a GND label. The adapter identifies LINE1 as GROUND." % (
                          len(pads_by_line[GROUND_LINE]), ground_labels["GND"]),
            "line0": "LINE0 has no pad records and no geometry.",
            "padsWithoutLine": "160 pad records have a blank _LINE and a blank signal; none are vias. Each is "
                               "isolated as its own NO_LINE endpoint; no connectivity is inferred.",
            "componentLayers": "Every COMPONENT row is TOP. 538 of 540 pad-bearing names have pads on both "
                               "sides, consistent with top-mounted parts; no bottom-side component rows are inferred.",
            "duplicateComponents": "CN203, RP603, RP604 and RP900 each have two COMPONENT rows. Both rows are "
                                   "kept; their pads are distinguished by fingerprint.",
            "outline": "The board outline is the single class=board path in layer_all. Its last point is %.3f "
                       "units from its first; the path is preserved unchanged. The viewport clip follows the "
                       "outline vertices with a %d-unit margin." % (outline_gap, CLIP_MARGIN),
            "svgStructure": "DATA_SVG omits the final </g></svg>; the builder appends exactly that text so the "
                            "markup is well-formed. No geometry is added.",
            "connectors": "All 31 connectors are through-hole FULL_SET pad records with SVG click targets on "
                          "both sides. The only copper within 2 units of the outline is four LINE1 arc "
                          "segments; no straight copper path reaches the board edge, so no copper-finger "
                          "hover geometry is declared.",
        },
        "edgeCopper": edge_copper,
        "ground": {"lineId": GROUND_LINE, "padRecords": len(pads_by_line[GROUND_LINE]),
                   "sourceLabels": [{"signal": k, "count": v} for k, v in sorted(ground_labels.items())]},
        "padsWithoutLine": [
            {"padId": pad["_DOT"], "traceId": NO_LINE_PREFIX + pad["_DOT"], "component": pad["_NAME"],
             "pin": pad["_PININFO"], "layer": pad["_LAYER"]} for pad in no_line_pads
        ],
        "padsWithoutLineUnpaired": no_line_unpaired,
        "duplicateComponents": duplicate_components,
        "componentFingerprintsMissingFromSvg": missing_fingerprints,
        "componentFingerprintMismatches": fingerprint_mismatches,
        "padNamesNotInComponentIndex": pad_names_not_in_index,
        "componentsWithoutPads": components_without_pads,
        "singleSidePadNames": single_side_pad_names,
        "unmatchedSvgClickTargets": unmatched_click_targets,
        "sharedGeometryConflicts": shared_geometry,
        "sharedGeometryConflictsByLine": dict(sorted(shared_by_line.items(), key=lambda item: line_sort(item[0]))),
        "missingGeometryReferences": [{"lineId": l, "field": f, "geometryId": g} for l, f, g in sorted(absent_geometry)],
        "malformedSvgPaths": malformed_paths,
        "malformedSvgPathsByLine": dict(sorted(malformed_by_line.items(), key=lambda item: line_sort(item[0]))),
        "noCopperGeometryByLine": dict(sorted(no_copper.items(), key=lambda item: line_sort(item[0]))),
        "lineRecordsWithoutPads": lines_without_pads,
        "padArrayCoverage": {"uniqueReferences": len(pad_array_ids), "fullSetPadsNotInArrays": len(pad_array_omissions),
                             "orphanReferences": pad_array_orphans},
        "unusualSignalLabels": unusual_signal_labels,
        "controlCharactersInPadFields": control_characters,
        "connectors": connectors,
        "offCanvasArtwork": {
            "elements": len(outside_view_ids), "byKind": counter_rows(outside_view),
            "bounds": {"minX": outside_view_bounds[0], "minY": outside_view_bounds[1],
                       "maxX": outside_view_bounds[2], "maxY": outside_view_bounds[3]},
            "referencedByLines": 0,
            "componentFingerprintReferences": dict(sorted(off_canvas_components.items())),
            "ids": sorted(outside_view_ids),
            "handling": "These top-layer rect elements have negative y coordinates and no transform, so they "
                        "lie wholly above the SVG canvas and are not drawn in the viewer. They are retained "
                        "unchanged; no corrected position is inferred.",
        },
        "outlineArtwork": {
            "clipPath": clip_d, "clipMargin": CLIP_MARGIN, "outlineGap": round(outline_gap, 5),
            "outsideOutline": counter_rows(outside_outline),
            "partlyOutsideOutline": counter_rows(partly_outside_outline),
        },
    }

    out = root / "data" / "a2000-rev6a"
    out.mkdir(parents=True, exist_ok=True)
    (out / "board.js").write_text(
        "// Amiga 2000 Remake Rev 1.7 SVG artwork; the source's missing closing </g></svg> tags appended (packaging only).\n"
        "const SVG_MARKUP = " + json.dumps(svg, ensure_ascii=False) + ";\n",
        encoding="utf-8", newline="\n",
    )
    write_js(out / "pads.js", "Amiga 2000 Remake Rev 1.7 source pad and via records", "FULL_SET", pads)
    write_js(out / "traces.js", "Amiga 2000 Remake Rev 1.7 source trace geometry and isolated blank-LINE endpoints", "LINE_DATA", traces)
    write_js(out / "components.js", "Amiga 2000 Remake Rev 1.7 source component index (duplicate references preserved)", "COMPONENTS", components)
    write_js(out / "qa.js", "Amiga 2000 Remake Rev 1.7 source-data diagnostics", "QA_DATA", qa)

    adapter = """// Amiga 2000 Remake Rev 1.7 adapter (Floppie209's re-trace of the Commodore B2000 Rev 6.2; internal ID a2000-rev6a is historical).
// A2000 source conventions remain board-specific.
(function(){
 const manifest={
  id:'a2000-rev6a',name:'Amiga 2000 Remake',revision:'Rev 1.7',
  title:'Amiga PCB Workbench — Amiga 2000 Remake Rev 1.7',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 2000 Remake Rev 1.7 PCB',versionLabel:'A2000 REMAKE REV 1.7',
  viewBox:__VIEWBOX__,viewBoxRevision:__VIEWBOX_REVISION__,
  viewportClip:{d:'__CLIP__',margin:__MARGIN__},
  defaultSide:'TOP',defaultTheme:'green',
  geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],
  selectableGeometryFields:['topCopper','bottomCopper'],
  layerToSide:{TOP:'TOP',BOT:'BOT'},
  svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_all:true,layer_XRT:true,layer_XRB:false,layer_CPT:true,layer_CPB:false,layer_CLT:true,layer_CLB:false}},
   BOT:{button:'back',label:'Bottom',mirrored:true,groups:{layer_top:false,layer_bot:true,layer_all:true,layer_XRT:false,layer_XRB:true,layer_CPT:false,layer_CPB:true,layer_CLT:false,layer_CLB:true}}
  },
  themes:['green','black','white'],
  dataQualityReport:{script:'js/data-quality/data-quality-a2000-rev6a.js',title:'Amiga 2000 Remake Rev 1.7 — Data Quality Report',subtitle:'Source database coverage and import diagnostics'}
 };
 const NO_LINE='__NO_LINE__';
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:r._LINE?r._LINE:NO_LINE+r._DOT,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r.SIGNAL_LINE}));
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 const traces=LINE_DATA;
 const isGroundLine=id=>id==='LINE1';
 const isUnconnectedTrace=id=>String(id).startsWith(NO_LINE);
 const unconnectedTraceLabel=()=>'No LINE record · isolated endpoint';
 const canonicalTraceId=id=>id;
 const relatedTraceIds=id=>[id];
 const good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'&&!/click_(TOP|BOT)_|[0-9a-f]{32}/.test(s)?s:'';
 const signalName=row=>row&&isGroundLine(row.traceId)?'GROUND':good(row&&row.signalLabel)||good(row&&row.signal)||(row&&isUnconnectedTrace(row.traceId)?'No source net':'Unlabelled source net');
 function traceWarnings(id){
  const qa=QA_DATA,out=[];
  if(isUnconnectedTrace(id)){out.push('<li><strong>This pad has no LINE (net) record in the source.</strong> It is shown as an isolated endpoint; no connection is inferred.</li>');return out;}
  const shared=qa.sharedGeometryConflictsByLine[id]||[];
  if(shared.length)out.push('<li><strong>'+shared.length+' geometry ID(s) are shared with other source lines.</strong> The source mapping is preserved and the lines are not merged.</li>');
  const missing=qa.missingGeometryReferences.filter(x=>x.lineId===id);
  if(missing.length)out.push('<li><strong>'+missing.length+' source geometry reference(s) are absent from the SVG and omitted.</strong> See the A2000 QA data.</li>');
  const malformed=qa.malformedSvgPathsByLine[id]||[];
  if(malformed.length)out.push('<li><strong>'+malformed.length+' copper path(s) on this line have malformed source path data.</strong> Browsers draw them only up to the error; the source data is preserved unchanged.</li>');
  if(qa.noCopperGeometryByLine[id])out.push('<li><strong>No top- or bottom-copper strokes are recorded for this line.</strong> This source limitation does not establish a physical open circuit.</li>');
  return out;
 }
 // CN202 is the RGB video port. The source numbers its pins but does not name them; the names,
 // in pin order from 1, are recorded in docs/provenance/RGB_VIDEO_PORT.md.
 const RGB_PINS=['_XCLK','_XCLKEN','RED','GREEN','BLUE','DI','DB','DG','DR','_CSYNC','_HSYNC','_VSYNC','GNDRTN','_ZD','_C1','GND','GND','GND','GND','GND','-5V','+12V','+5V'];
 const sourceName=v=>!!v&&!['null','-','unknown'].includes(v)&&!/^N\\$/.test(v);
 const namedNets=new Set(pads.filter(p=>sourceName(p.signalLabel)||sourceName(p.signal)).map(p=>p.traceId)),rgbNets=new Map();
 for(const p of pads){
  const pin=p.name==='CN202'&&String(p.pinInfo).match(/^((?:pin)?(\\d+))(?!\\d)/),name=pin&&RGB_PINS[pin[2]-1];
  if(!name)continue;
  p.pinInfo=pin[1]+' ('+name+')';
  if(!isGroundLine(p.traceId)&&!namedNets.has(p.traceId))rgbNets.set(p.traceId,name);
 }
 for(const p of pads){const name=rgbNets.get(p.traceId);if(name)p.signal=p.signalLabel=name;}
 const rgbNote=id=>rgbNets.has(id)?['<li><strong>The source does not name this connection.</strong> The name is that of the RGB video port pin it reaches.</li>']:[];
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,isUnconnectedTrace,unconnectedTraceLabel,signalName,traceWarnings:(...args)=>[...rgbNote(args[0]),...traceWarnings(...args)]};
})();
""".replace("__CLIP__", clip_d).replace("__MARGIN__", str(CLIP_MARGIN)) \
        .replace("__VIEWBOX_REVISION__", str(VIEW_BOX_REVISION)).replace("__VIEWBOX__", view_box).replace("__NO_LINE__", NO_LINE_PREFIX)
    (out / "adapter.js").write_text(built_in_circuits.add(probe_points.add(port_pins.add(adapter, "a2000-rev6a"), "a2000-rev6a"), "a2000-rev6a"), encoding="utf-8", newline="\n")
    print(json.dumps({"status": "PASS", "board": "a2000-rev6a", "counts": qa["counts"],
                      "clipPath": clip_d}, indent=2))


if __name__ == "__main__":
    main()
