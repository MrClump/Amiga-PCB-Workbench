#!/usr/bin/env python3
"""Build the Amiga 4000T Rev 4 package from the committed, checksum-pinned SQL source (issue #27).

Reads committed files only and needs no network:

- docs/provenance/A4000T_REV4.7z, the AmigaPCB database dump. It draws all four signal layers, and the ground plane
  as a negative: a flash_GND circle is a clearance, so a plated hole without one joins the plane. Its +5V plane is a
  copy of the ground plane, so +5V rests on the source labels and shared holes;
- docs/provenance/locator2/a4000t-rev-4.geometry.json.xz, a Locator2 snapshot. Every net is compared with it, and
  outer copper that no source line lists is placed on ground only where Locator2 has ground too.

Source records are never rewritten. The adapter makes the corrections the owner approved on issue #27. They are listed
in QA_DATA and explained in docs/provenance/A4000T_REV4_SOURCE.md. The build stops if a source, a recorded count, a
correction or a difference from Locator2 changes.
"""
import collections
import hashlib
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import cd32_plane_nets as matcher  # noqa: E402  (shared Locator2 matcher)
import port_pins  # noqa: E402  (names of the port pins, issue #300)
import built_in_circuits  # noqa: E402  (the saved circuits every copy has, issue #371)
import probe_points  # noqa: E402  (where to hold a probe, issue #283)
import source_archive  # noqa: E402  (guarded source-archive extraction, issue #128)
from build_a1200_rev1d1 import COLS, GEOM, csv, line_sort, parse  # noqa: E402  (same source format)
from build_a1200_rev2b import expect, points  # noqa: E402
from build_a4000d_rev2 import Groups, capsules, cells, good, outline_path, touching  # noqa: E402

BOARD_ID = "a4000t-rev4"
ARCHIVE = "docs/provenance/A4000T_REV4.7z"
ARCHIVE_SHA256 = "af8056a8ff70e95867cd6dea0476498ef81406e8a0c0712e94f82cef03b89bdd"
SQL_SHA256 = "38898242263d610e405eb8f20d6d6577bfa7aabedae53faafc61690c5149f462"
SOURCE_COMMIT = "99438780fec17db029e924e88ed57f86008120b5"
SOURCE_BLOB = "b546b774a7c3853bdd3f0185293abc93e4995e64"
LOCATOR2_SNAPSHOT = "docs/provenance/locator2/a4000t-rev-4.geometry.json.xz"
LOCATOR2_JSON_SHA256 = "39e43d13c7c28671b9087b47620976fe660cb76d92fd006613333ce85980b245"
LOCATOR2_GROUND = 2

OUTLINE_ID = "915afd0c543600fe9baf6a61f8f6843a"
OUTLINE = "M100 2653.1 V50.5 H2600 V2653.1 Z"
VIEW_BOX = {"x": 90, "y": 40.5, "width": 2520, "height": 2622.6}
MARGIN = 50
AUDIO_AREA_ID = "8da128f3a91959a5bb9bb78b94c5185b"  # the edge of the AUDIO area in the ground plane

GROUND, POUR, NULL_PAD, V5, AUDIO = "LINE1", "POUR:GROUND", "NULL_PAD:", "PLANE:+5V", "LINE1126"
# The four signal layers: the source group and class that hold each.
LAYERS = {"TOP": ("layer_top", "draw"), "IN1": ("layer_top", "draw2"), "IN2": ("layer_bot", "draw2"), "BOT": ("layer_bot", "draw")}
INNER = {"IN1": ("inner1", "TOP"), "IN2": ("inner2", "BOT")}
SOURCE_FIELDS = list(GEOM)
FIELDS = SOURCE_FIELDS + ["inner1Copper", "inner1PadOverlay", "inner1PadTargets", "inner2Copper", "inner2PadOverlay", "inner2PadTargets"]
SAME_HOLE = 1.0  # artwork units. Pads sit up to 0.23 from the centre of their hole; the next hole is 9 or more away

# Second pads that the source draws across the pins next to them. Their contacts are not real.
OVERSIZED = {"flash_TOP_15932": "flash_TOP_15931", "flash_TOP_16413": "flash_TOP_16412", "flash_TOP_16097": "flash_TOP_16096"}

DSACK_LINE = "LINE1466"
EXTRA = "COPPER:" + DSACK_LINE  # one track that no line lists, between U300 pin 6 and its via

# Pads shown on another net than the source's own, by the net their copper is on, checked on every build.
CAPS = "The two pads of %s are labelled the wrong way round in the source. The tracks show which is which."
EXPECTED_MOVED = {
    "click_BOT_36890": ("LINE1540", CAPS % "C163B"),
    "click_BOT_36995": ("LINE768", CAPS % "C165A"),
    "click_BOT_36983": (GROUND, CAPS % "C165A"),
    "click_BOT_36084": (GROUND, "This via joins pad 2 of C165A to the ground plane. Nothing joins it to the rest of LINE768."),
    "click_TOP_14220": (GROUND, "This via joins pad 2 of C165A to the ground plane. Nothing joins it to the rest of LINE768."),
    "click_TOP_12846": (DSACK_LINE, "The other end of this via is on _DSACK0 (LINE271), and its hole has clearance in the ground plane."),
    "click_BOT_33543": (V5, "This is the bottom end of a +5V pin of CN160."),
    "click_BOT_33544": (V5, "This is the bottom end of a +5V pin of CN160."),
    "click_BOT_33545": (V5, "This is the bottom end of a +5V pin of CN160."),
}
EXPECTED_JOINED_LINES = {GROUND: 287, V5: 66, "signals": 44}
# Lines whose copper is in two pieces that nothing in the artwork joins.
IN_TWO_PIECES = ["LINE561", "LINE1052", "LINE1074", "LINE1130", "LINE1252", "LINE1361", "LINE1412", "LINE1512"]
EXPECTED_LEFT = {"copper that touches no pad and no listed track": 5107, "copper that touches ground and another net": 1326,
                 "copper that touches only ground, where Locator2 does not have ground": 206}

COVERING_TARGETS = ["click_BOT_36148", "click_BOT_36149", "click_TOP_11704", "click_TOP_14283", "click_TOP_14382"]
COUNTS = {"components": 745, "componentsShown": 767, "pads": 12715, "padsTop": 7208, "padsBottom": 5507, "innerPads": 9548, "vias": 5236, "lines": 1599,
          "svgElementsWithIds": 106422, "holes": 4781, "holesOnPlane": 577, "audioHoles": 8, "sourceGroundRecords": 1209, "clickTargetsWithoutRecord": 590,
          "outerCopperShapes": 45960, "unlistedOuterCopper": 27066, "unlistedPadShapes": 928, "groundCopperAttached": 19498, "unconnectedPads": 125, "unconnectedRecords": 226,
          "surfaceGroundPads": 19, "innerTracks1": 1215, "innerTracks2": 1288, "netsWithoutCopper": 216, "padsNotInLineLists": 855, "groundShown": 1510,
          "supplyShown": 1062}

# Where Locator2 and this package differ, checked on every build. The reasons are shown in the data-quality report.
APART = "The source draws this line in two pieces that nothing joins. Locator2 numbers them separately, and the Workbench keeps the source's one line."
EXPECTED_SPLIT = {
    V5: (2, "The source draws a second pad on U600 pin 19 across the pins beside it, so Locator2 puts the pin on A_27."),
    GROUND: (14, "Locator2 keeps the lines of 12 ground holes apart. Their holes have no clearance in the source's ground plane. It also has U541 pin 8 on its own, "
                 "which a track joins to one of those holes."),
    "LINE1466": (3, "Locator2 leaves out the track from U300 pin 6 to its via, and does not join the two ends of that via to _DSACK0."),
    "LINE768": (2, "Locator2 names pad 1 of C165A from its label, GROUND. A track joins it to POWER_GOOD."),
    "LINE702": (2, "The oversized pad on U156 pin 8 overlaps this track, so Locator2 puts one end on _STERM."),
    "LINE1189": (2, "The oversized pad on U600 pin 19 overlaps U600 pin 20, so Locator2 puts the pin on A_27."),
    **{line: (2, APART) for line in ("LINE561", "LINE1052", "LINE1074", "LINE1130", "LINE1361", "LINE1412", "LINE1512")}}
EXPECTED_JOINED = {
    "+5V": (["LINE76", V5], 0, "U590 pin 15 meets +5V only through a second, oversized pad that the source draws on pin 16."),
    "GND": ([GROUND], 38, "Each of these vias has clearance in the source's ground plane. A copy of that plane in Gerber form has solid copper there, and Locator2 matches the copy."),
    "_STERM": ([GROUND, "LINE109", "LINE702", "LINE1064"], 0, "The oversized pad on U156 pin 8 overlaps pin 9 and a track of _IOW, so Locator2 joins them all."),
    "A_27": (["LINE1189", "LINE1357", V5], 0, "The oversized pad on U600 pin 19 overlaps the pins beside it, so Locator2 joins them all.")}


def shape_centre(e):
    a = e.attrib
    if "cx" in a:
        return float(a["cx"]), float(a["cy"])
    return float(a["x"]) + float(a["width"]) / 2, float(a["y"]) + float(a["height"]) / 2


class Snap:
    """The nearest of many points, if it is within the limit."""
    def __init__(self, places, limit):
        self.limit, self.grid = limit, collections.defaultdict(list)
        for p in places:
            self.grid[(int(p[0] // limit), int(p[1] // limit))].append(p)

    def near(self, x, y):
        gx, gy = int(x // self.limit), int(y // self.limit)
        found = [(math.hypot(p[0] - x, p[1] - y), p) for i in (gx - 1, gx, gx + 1) for j in (gy - 1, gy, gy + 1) for p in self.grid.get((i, j), ())]
        return min(found)[1] if found and min(found)[0] <= self.limit else None


def contact_groups(shapes):
    """Groups the shapes of one layer that touch."""
    groups, grid = Groups(), collections.defaultdict(list)
    for ident, element in shapes:
        groups.find(ident)
        for s in capsules(element):
            here, seen = cells(s), set()
            for cell in here:
                for other, t in grid[cell]:
                    if (other, t) not in seen:
                        seen.add((other, t))
                        if groups.find(ident) != groups.find(other) and touching(s, t):
                            groups.join(ident, other)
            for cell in here:
                grid[cell].append((ident, s))
    return groups


class Copper:
    """The Locator2 net at a point of one layer. Edges are kept in thin strips, so a point is tested against few."""
    STRIP = 0.1

    def __init__(self, layer):
        self.strips = collections.defaultdict(list)
        for island in layer["islands"]:
            for ring in matcher._island_rings(island["d"]):
                for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
                    if y1 != y2:
                        for k in range(int(min(y1, y2) // self.STRIP), int(max(y1, y2) // self.STRIP) + 1):
                            self.strips[k].append((x1, y1, x2, y2, island["n"]))

    def nets(self, x, y):
        inside = set()
        for x1, y1, x2, y2, net in self.strips.get(int(y // self.STRIP), ()):
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                inside ^= {net}
        return inside


def main():
    root = Path(__file__).resolve().parents[1]
    work = root / ".build" / BOARD_ID
    work.mkdir(parents=True, exist_ok=True)
    expect("source archive SHA-256", hashlib.sha256((root / ARCHIVE).read_bytes()).hexdigest(), ARCHIVE_SHA256)
    sql_bytes = source_archive.extract_sql(root / ARCHIVE, "A4000T_REV4.sql", work).read_bytes()
    expect("SQL SHA-256", hashlib.sha256(sql_bytes).hexdigest(), SQL_SHA256)
    sql = sql_bytes.decode("utf-8")
    tables = {name: parse(sql, name, columns) for name, columns in COLS.items()}
    source_components, pads, source_lines = tables["COMPONENT"], tables["FULL_SET"], tables["LINE"]

    # Artwork.
    raw = "\n".join(row["_LINE"] for row in tables["DATA_SVG"])
    expect("closing tag", "</svg>" in raw, False)
    raw = raw[raw.index("<svg"):].rstrip()
    svg_root = ET.fromstring(raw + "</svg>")
    expect("board revision", svg_root.attrib.get("pcbrev"), "A4000T_REV4")
    expect("artwork size", (svg_root.attrib.get("xx"), svg_root.attrib.get("yy")), ("2700", "2703.1"))
    group_of, by_id, repeated = {}, {}, 0

    def walk(element, group):
        nonlocal repeated
        ident = element.attrib.get("id")
        group = ident or group if element.tag == "g" else group
        if ident:
            repeated += ident in by_id
            by_id[ident], group_of[ident] = element, group
        for child in element:
            walk(child, group)
    walk(svg_root, None)
    expect("duplicate SVG IDs", repeated, 0)
    kind = lambda i: by_id[i].attrib.get("class")
    is_path = lambda i: by_id[i].tag == "path"
    edge = by_id[OUTLINE_ID]
    expect("board edge", (kind(OUTLINE_ID), edge.attrib["stroke-width"], outline_path(points(edge.attrib["d"])[:5])), ("board", "16", OUTLINE))

    # Records.
    pad_by_id = {p["_DOT"]: p for p in pads}
    expect("duplicate pad IDs", len(pads) - len(pad_by_id), 0)
    expect("pads without artwork", [p for p in pad_by_id if p not in by_id], [])
    rows = {row["_LINE"]: {name: csv(row[source]) for name, source in GEOM.items()} for row in source_lines}
    expect("duplicate LINE rows", len(source_lines) - len(rows), 0)
    expect("unresolved geometry", [i for g in rows.values() for ids in g.values() for i in ids if i not in by_id], [])
    pads_by_line = collections.defaultdict(list)
    for p in pads:
        pads_by_line[p["_LINE"]].append(p)
    expect("pads on a missing LINE row", sorted(set(pads_by_line) - set(rows)), [])
    expect("LINE rows without pads", sorted(set(rows) - set(pads_by_line)), ["LINE0"])
    expect("LINE0 and LINE1 geometry", any(ids for line in ("LINE0", GROUND) for ids in rows[line].values()), False)
    owner = {}
    for line, fields in rows.items():
        for field in ("topCopper", "bottomCopper", "topFlash", "bottomFlash"):
            for ident in fields[field]:
                expect("lines that list " + ident, owner.setdefault(ident, line), line)

    # Holes, and which of them join the ground plane or its AUDIO area.
    centre = {i: shape_centre(e) for i, e in by_id.items() if e.tag in ("circle", "rect")}
    holes = Snap({centre[i] for i in centre if kind(i) == "hole"}, SAME_HOLE)
    hole_places = {p for ps in holes.grid.values() for p in ps}
    clear = {name: [i for i in centre if i.startswith("flash_" + name + "_")] for name in ("GND", "VCC")}
    plane_shape = lambda i: (centre[i], by_id[i].attrib["r"])
    expect("the +5V plane is a copy of the ground plane", collections.Counter(map(plane_shape, clear["GND"])) == collections.Counter(map(plane_shape, clear["VCC"])), True)
    clearances = Snap({centre[i] for i in clear["GND"]}, SAME_HOLE)
    on_plane = {h for h in hole_places if not clearances.near(*h)}
    area = [points(by_id[AUDIO_AREA_ID].attrib["d"])]
    audio_holes = {h for h in on_plane if matcher._inside(*h, area)}

    # Physical pieces: listed copper and pads that touch, on all four layers, joined through the plated holes.
    copper = {layer: [i for i in by_id if (group_of[i], kind(i)) == where] for layer, where in LAYERS.items()}
    unlisted = {layer: [i for i in copper[layer] if is_path(i) and i not in owner] for layer in LAYERS}
    pieces, on_layer = Groups(), {}
    for layer, shapes in copper.items():
        groups = contact_groups([(i, by_id[i]) for i in shapes if i not in OVERSIZED and (not is_path(i) or i in owner)])
        on_layer.update({i: layer for i in shapes})
        for i in groups.parent:
            pieces.join(i, groups.find(i))
    for wide, twin in OVERSIZED.items():
        expect("pad drawn twice", centre[wide], centre[twin])
        pieces.join(wide, twin)
    at_hole = collections.defaultdict(list)
    for shapes in copper.values():
        for i in shapes:
            if not is_path(i) and holes.near(*centre[i]):
                at_hole[holes.near(*centre[i])].append(i)
    for shapes in at_hole.values():
        for i in shapes[1:]:
            pieces.join(shapes[0], i)
    flash = lambda dot: dot.replace("click_", "flash_")
    expect("pads without copper", [d for d in pad_by_id if flash(d) not in on_layer or math.dist(centre[d], centre[flash(d)]) > 0.01], [])
    piece = lambda dot: pieces.find(flash(dot))
    pads_in, lines_in, holes_in = collections.defaultdict(list), collections.defaultdict(set), collections.defaultdict(set)
    for p in pads:
        pads_in[piece(p["_DOT"])].append(p["_DOT"])
        lines_in[piece(p["_DOT"])].add(p["_LINE"])
    for i, line in owner.items():
        if i in on_layer and i not in OVERSIZED:
            lines_in[pieces.find(i)].add(line)
    for h, shapes in at_hole.items():
        holes_in[pieces.find(shapes[0])].add(h)

    # Nets. A piece joins ground through a hole that joins the plane outside the AUDIO area.
    grounded = {g for g, hs in holes_in.items() if hs & (on_plane - audio_holes)}
    expect("lines of the AUDIO holes", {line for h in audio_holes for line in lines_in[pieces.find(at_hole[h][0])]}, {AUDIO})
    piece_of_line = collections.defaultdict(set)
    for g, lines in lines_in.items():
        for line in lines - {GROUND}:
            piece_of_line[line].add(g)
    ground_lines = {line for line, gs in piece_of_line.items() if gs <= grounded}
    divided = {line: gs for line, gs in piece_of_line.items() if gs & grounded and not gs <= grounded}
    nets = Groups()
    for g, lines in lines_in.items():
        if g not in grounded:
            members = sorted(lines - {GROUND}, key=line_sort)
            for line in members[1:]:
                nets.join(line, members[0])
    labels = {line: {p["_SIGNAL"] for p in ps} for line, ps in pads_by_line.items()}
    supply = sorted((line for line, names in labels.items() if "+5V" in names), key=line_sort)
    for line in supply[1:]:
        nets.join(line, supply[0])
    supply_net = nets.find(supply[0])
    signal_nets = collections.defaultdict(list)
    for line in piece_of_line:
        if line not in ground_lines:
            signal_nets[nets.find(line)].append(line)
    canonical = {line: GROUND for line in ground_lines}
    canonical.update({line: V5 for line in signal_nets.pop(supply_net)})
    labels_of = lambda lines: {good(s) for line in lines for s in labels[line]} - {""}
    joins = {}
    for lines in signal_nets.values():
        if len(lines) > 1:
            main_line = min(lines, key=lambda line: (not labels_of([line]), -len(pads_by_line[line]), line_sort(line)))
            joins[main_line] = sorted(set(lines) - {main_line}, key=line_sort)
            canonical.update({line: main_line for line in joins[main_line]})
    net_of_line = lambda line: canonical.get(line, line)

    # Records whose own copper is on another net than their line, and LINE1 pads that nothing joins.
    pour_groups, pour_touches = touching_pour(by_id, copper, unlisted, owner)
    touches_pour = {i for ids in pour_touches.values() for i in ids}
    trace_of, moved, endpoints, surface = {}, [], [], []
    for g, dots in pads_in.items():
        others = lines_in[g] - {GROUND}
        for dot in dots:
            line = pad_by_id[dot]["_LINE"]
            if g in grounded:
                target = GROUND if line == GROUND or net_of_line(line) != GROUND else line
            elif line == GROUND and others:
                target = max(others, key=lambda x: (len(pads_by_line[x]), x))
            else:
                target = line
            if target != line:
                trace_of[dot] = target
                moved.append(dot)
        if lines_in[g] == {GROUND} and g not in grounded:
            if any(flash(d) in touches_pour for d in dots):
                surface += dots
                continue
            dots.sort(key=lambda d: (pad_by_id[d]["_LAYER"] != "TOP", d))
            endpoints.append({"trace": NULL_PAD + dots[0], "hole": bool(holes_in[g]), "layers": sorted({pad_by_id[d]["_LAYER"] for d in dots}, reverse=True), "padIds": dots})
            trace_of.update({d: endpoints[-1]["trace"] for d in dots})
    endpoints.sort(key=lambda e: e["padIds"])
    expect("parts among the unconnected pads", {pad_by_id[d]["_NAME"] for e in endpoints for d in e["padIds"]}, {"Via"})
    trace = lambda dot: trace_of.get(dot, pad_by_id[dot]["_LINE"])
    net = lambda dot: net_of_line(trace(dot))

    # Copper listed by a divided line, but on the ground piece.
    moved_copper = sorted(i for i, line in owner.items() if i in on_layer and is_path(i) and pieces.find(i) in grounded and net_of_line(line) != GROUND)

    # Ids that a line lists although their copper is on another net. The adapter leaves them out of that line.
    left_out = collections.defaultdict(list)
    mask_at = {}
    for dot in pad_by_id:
        mask_at.setdefault((pad_by_id[dot]["_LAYER"], snap_key(centre[dot])), set()).add(net(dot))
    for line, fields in rows.items():
        for field, ids in fields.items():
            for i in ids:
                dot = i.replace("flash_", "click_")
                if dot in pad_by_id:
                    wrong = net(dot) != net_of_line(line)
                elif i in centre:
                    here = mask_at.get(("TOP" if field.startswith("top") else "BOT", snap_key(centre[i])), set())
                    wrong = bool(here) and net_of_line(line) not in here
                else:
                    wrong = i in moved_copper
                if wrong:
                    left_out[line].append(i)

    # Outer copper that no line lists, by what it touches.
    snapshot = matcher.load_snapshot(root / LOCATOR2_SNAPSHOT, LOCATOR2_JSON_SHA256)
    match = matcher.match_pads(pads, matcher.svg_pad_positions(svg_root), snapshot)
    expect("pads not matched to Locator2", match["unmatchedPads"], [])
    t = match["transform"]
    there = {l["name"]: Copper(l) for l in snapshot["layers"] if l["name"] in ("top", "bottom")}
    nets_at = lambda layer, x, y: there["top" if layer == "TOP" else "bottom"].nets(t["xScale"] * x + t["xOffsetMm"], t["yScale"] * y + t["yOffsetMm"])
    pour = {field: [] for field in FIELDS}
    left, extra = collections.Counter(), []

    def net_of_shape(i):
        if is_path(i):
            return GROUND if i in moved_copper else net_of_line(owner[i])
        dot = i.replace("flash_", "click_")
        return net(dot) if dot in pad_by_id else None
    for layer, field in (("TOP", "topCopper"), ("BOT", "bottomCopper")):
        for i in unlisted[layer]:
            reached = {net_of_shape(j) for j in pour_touches[pour_groups.find(i)]} - {None}
            if not reached:
                left["copper that touches no pad and no listed track"] += 1
            elif reached == {DSACK_LINE}:
                extra.append((i, field))
            elif reached != {GROUND}:
                left["copper that touches ground and another net"] += 1
            else:
                pts = points(by_id[i].attrib["d"])
                middles = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(pts, pts[1:])] or pts
                if all(nets_at(layer, *m) == {LOCATOR2_GROUND} for m in middles):
                    pour[field].append(i)
                else:
                    left["copper that touches only ground, where Locator2 does not have ground"] += 1
    pour["topCopper"] += [i for i in moved_copper if on_layer[i] == "TOP"]
    pour["bottomCopper"] += [i for i in moved_copper if on_layer[i] == "BOT"]
    # Outer pads that no line lists, and the inner pads, follow the pad record of their hole.
    record_at = {}
    for h, shapes in at_hole.items():
        dots = [d for d in (i.replace("flash_", "click_") for i in shapes) if d in pad_by_id]
        if dots:
            record_at[h] = min(dots, key=lambda d: (pad_by_id[d]["_NAME"] == "Via", pad_by_id[d]["_LAYER"] != "TOP", d))
            expect("nets of one hole", len({net(d) for d in dots}), 1)
    line_data = {line: {field: list(fields.get(field, ())) for field in FIELDS} for line, fields in rows.items()}
    for line, fields in line_data.items():
        for layer, (prefix, _) in INNER.items():
            source_field = "topCopper" if layer == "IN1" else "bottomCopper"
            fields[prefix + "Copper"] = [i for i in fields[source_field] if kind(i) == "draw2"]
            fields[source_field] = [i for i in fields[source_field] if kind(i) != "draw2"]
    line_data[POUR] = pour
    listed = lambda trace_id: POUR if trace_id == GROUND else None if trace_id.startswith(NULL_PAD) else trace_id
    for i in copper["TOP"] + copper["BOT"]:
        dot = i.replace("flash_", "click_")
        if not is_path(i) and i not in owner and dot in pad_by_id and listed(net(dot)) == POUR:
            pour["topFlash" if on_layer[i] == "TOP" else "bottomFlash"].append(i)
    targets, inner_marks = {layer: [] for layer in INNER}, collections.Counter()
    for layer, (prefix, _) in INNER.items():
        best = {}
        for i in copper[layer]:
            if is_path(i):
                continue
            h = holes.near(*centre[i])
            if h not in record_at:
                inner_marks[layer] += 1
                continue
            holder = listed(trace(record_at[h]))
            if holder:
                line_data[holder][prefix + "PadOverlay"].append(i)
            size = lambda j: float(by_id[j].attrib.get("r") or by_id[j].attrib["width"])
            if h not in best or size(i) > size(best[h]):
                best[h] = i
        expect("holes without a pad on " + layer, sorted(set(record_at) - set(best)), [])
        for h, i in sorted(best.items(), key=lambda x: record_at[x[0]]):
            geometry = " ".join('%s="%s"' % (k, tidy(v)) for k, v in by_id[i].attrib.items() if k not in ("class", "id"))
            targets[layer].append('<%s %s class="pads_click" id="%s"></%s>' % (by_id[i].tag, geometry, record_at[h].replace("click_", "click_" + layer + "_"), by_id[i].tag))
    for e in endpoints:
        line_data[e["trace"]] = {field: [] for field in FIELDS}
    line_data[V5] = {field: [] for field in FIELDS}
    for fields in line_data.values():
        for field in fields:
            if field not in SOURCE_FIELDS or fields is pour:
                fields[field].sort()

    # The inner layers get groups of their own, with their tracks, their pads and the board edge.
    moving, kept = {"IN1": [], "IN2": []}, []
    for row in raw.split("\n"):
        ident = re.search(r' id="([^"]+)"', row)
        layer = on_layer.get(ident.group(1)) if ident else None
        if layer in INNER:
            moving[layer].append(row.replace('class="draw2"', 'class="draw"'))
        else:
            kept.append(row)
    # Some click targets lie over the middle of another pad's own, so a click there would select nothing, or
    # the wrong net: four have no record, and three are the oversized pads. They are put underneath the
    # others on their side. Click targets are not visible.
    row_of = {m.group(1): k for k, row in enumerate(kept) if (m := re.search(r' id="(click_[^"]+)"', row))}
    stacks = collections.defaultdict(list)
    for i in row_of:
        if i in centre:
            stacks[(group_of[i], centre[i])].append(i)
    covering = {i for stack in stacks.values() for i in stack if i not in pad_by_id
                and any(j in pad_by_id and row_of[j] < row_of[i] for j in stack)}
    expect("click targets over a pad's own", sorted(covering), COVERING_TARGETS)
    lowered = sorted(covering | {i.replace("flash_", "click_") for i in OVERSIZED})
    first = {}
    for i, k in row_of.items():
        first[group_of[i]] = min(k, first.get(group_of[i], k))
    under = {k: [kept[row_of[i]] for i in lowered if group_of[i] == name] for name, k in first.items()}
    out_of_order = {row_of[i] for i in lowered}
    kept = [row for k, own in enumerate(kept) for row in under.get(k, []) + ([] if k in out_of_order else [own])]
    svg = "\n".join(kept)
    edge_row = next(row for row in kept if OUTLINE_ID in row)
    group = lambda name, items: '<g visibility="hidden" id="%s">\n%s\n</g>\n' % (name, "\n".join(items))
    marker = '<g visibility="visible" id="layer_all"'
    expect("place for the inner layers", (svg.count(marker), svg.endswith("</g></g>")), (1, True))
    svg = svg.replace(marker, "".join(group("layer_" + n, [edge_row.replace(OUTLINE_ID, "board_edge_" + n)] + moving[n]) for n in INNER) + marker)
    svg = svg[:-len("</g>")] + "\n" + "".join(group("layer_CL" + n, targets[n]) for n in INNER) + "</g></svg>"
    expect("hidden artwork left", "draw2" in svg, False)

    # Locator2: every net is compared, and only the listed differences are allowed.
    names, here, found = snapshot["names"], collections.defaultdict(set), collections.defaultdict(set)
    for p in pads:
        here[net(p["_DOT"])].add(match["nets"][p["_DOT"]])
        found[match["nets"][p["_DOT"]]].add(net(p["_DOT"]))
    split = {n: len(c) for n, c in here.items() if len(c) > 1}
    joined = {names.get(str(n), str(n)): (sorted((x for x in ns if not x.startswith(NULL_PAD)), key=line_sort), sum(x.startswith(NULL_PAD) for x in ns))
              for n, ns in found.items() if len(ns) > 1}

    # Component index: 22 parts have pads but no COMPONENT row.
    components = [dict(c) for c in source_components]
    expect("repeated components", len(components) - len({c["ID"] for c in components}), 0)
    known, supplements = {c["ID"] for c in components}, []
    for ref in sorted({p["_NAME"] for p in pads} - known - {"Via"}):
        own = [p for p in pads if p["_NAME"] == ref]
        (label,), sides_used = {p["_PARTVALUE"] for p in own}, {p["_LAYER"] for p in own}
        components.append({"LAYER": sides_used.pop() if len(sides_used) == 1 else "BOTH", "ID": ref, "COMPONENT": label, "PART_VALUE": "", "FINGER": ""})
        supplements.append({"id": ref, "layer": components[-1]["LAYER"], "type": label, "padRecords": len(own)})
    components.sort(key=lambda c: c["ID"])
    named = {p["_NAME"] for p in pads}

    # Pads that a line lists although FULL_SET puts them on another net.
    final = lambda line: canonical.get(line, line)
    allowances = {}
    for line in sorted(rows, key=line_sort):
        for dot in rows[line]["topPadTargets"] + rows[line]["bottomPadTargets"]:
            p = pad_by_id.get(dot)
            if p and final(p["_LINE"]) != final(line):
                expect("net of " + dot, net(dot) in (final(line), final(p["_LINE"])), True)
                allowances[line + ":" + dot] = "%s %s. FULL_SET puts it on %s, but %s also lists it. Its copper is on %s, so the adapter shows it there." % (
                    p["_NAME"], p["_PININFO"], p["_LINE"], line, describe_net(net(dot)))

    net_pads, net_lines = collections.Counter(net(d) for d in pad_by_id), collections.defaultdict(list)
    for line in sorted(pads_by_line, key=line_sort):
        net_lines[final(line)].append(line)
    drawn = lambda line: any(line_data[line][f] for f in ("topCopper", "bottomCopper", "inner1Copper", "inner2Copper"))
    bare = [n for n, lines in net_lines.items() if n != GROUND and not any(map(drawn, lines))]
    label = lambda n: {GROUND: "GROUND", V5: "+5V"}.get(n) or next(iter(sorted(labels_of(net_lines[n]))), "")
    part_names = lambda dots: sorted({pad_by_id[d]["_NAME"] + (" pin " + pad_by_id[d]["_PININFO"].split(" ")[0] if pad_by_id[d]["_PININFO"] else "")
                                      for d in dots if pad_by_id[d]["_NAME"] != "Via"})
    listed_pads = {i for g in rows.values() for f in ("topPadTargets", "bottomPadTargets") for i in g[f]}
    members = lambda n: sorted((line for line, c in canonical.items() if c == n), key=line_sort)
    layers = collections.Counter(p["_LAYER"] for p in pads)
    # Pins of plated holes whose pad on one side has a click target but no record.
    one_sided = collections.defaultdict(list)
    for h, dot in record_at.items():
        sides_here = {pad_by_id[d]["_LAYER"] for d in (i.replace("flash_", "click_") for i in at_hole[h]) if d in pad_by_id}
        if pad_by_id[dot]["_NAME"] != "Via" and len(sides_here) == 1:
            one_sided[pad_by_id[dot]["_NAME"]].append((pad_by_id[dot]["_PININFO"].split(" ")[0], ({"TOP", "BOT"} - sides_here).pop()))
    outer = copper["TOP"] + copper["BOT"]
    counts = {"components": len(source_components), "componentsShown": len(components), "pads": len(pads), "padsTop": layers["TOP"], "padsBottom": layers["BOT"],
              "innerPads": sum(map(len, targets.values())), "vias": sum(p["_NAME"] == "Via" for p in pads), "lines": len(source_lines), "svgElementsWithIds": len(by_id),
              "holes": len(hole_places), "holesOnPlane": len(on_plane), "audioHoles": len(audio_holes), "sourceGroundRecords": len(pads_by_line[GROUND]),
              "clickTargetsWithoutRecord": sum(i.startswith("click_") and i not in pad_by_id for i in by_id), "outerCopperShapes": len(outer),
              "unlistedOuterCopper": sum(i not in owner for i in outer), "unlistedPadShapes": sum(i not in owner and not is_path(i) for i in outer), "groundCopperAttached": len(pour["topCopper"] + pour["bottomCopper"]) - len(moved_copper),
              "unconnectedPads": len(endpoints), "unconnectedRecords": sum(len(e["padIds"]) for e in endpoints), "surfaceGroundPads": len(surface),
              "innerTracks1": sum(len(g["inner1Copper"]) for g in line_data.values()), "innerTracks2": sum(len(g["inner2Copper"]) for g in line_data.values()),
              "netsWithoutCopper": len(bare), "padsNotInLineLists": len(set(pad_by_id) - listed_pads),
              "groundShown": net_pads[GROUND], "supplyShown": net_pads[V5]}
    joined_lines = {GROUND: len(members(GROUND)), V5: len(members(V5)), "signals": sum(map(len, joins.values()))}
    moves = {d: net(d) for d in moved}
    two = sorted((line for line, gs in piece_of_line.items() if len(gs) > 1 and final(line) == line and line not in (AUDIO, DSACK_LINE, "LINE768")), key=line_sort)
    expect("counts", counts, COUNTS)
    expect("lines that join another", joined_lines, EXPECTED_JOINED_LINES)
    expect("joined lines without one label", [n for n in joins if len(labels_of(net_lines[n])) != 1], [])
    expect("+5V lines without another label", sorted(labels_of(members(V5))), ["+5V"])
    expect("lines on ground and another net", sorted(divided), ["LINE768"])
    expect("pads moved to another net", moves, {d: n for d, (n, _) in EXPECTED_MOVED.items()})
    expect("lines in two pieces", two, IN_TWO_PIECES)
    expect("unlisted copper left out", dict(left), EXPECTED_LEFT)
    expect("unlisted track on _DSACK0", [f for _, f in extra], ["topCopper"])
    expect("nets that Locator2 splits", split, {n: v[0] for n, v in EXPECTED_SPLIT.items()})
    expect("nets that Locator2 joins", joined, {n: v[:2] for n, v in EXPECTED_JOINED.items()})

    line_data[EXTRA] = {field: [i for i, f in extra if f == field] for field in FIELDS}
    canonical.update({POUR: GROUND, EXTRA: DSACK_LINE})
    smaller = {line: min((sorted(d for d in pads_in[g] if pad_by_id[d]["_LINE"] == line) for g in piece_of_line[line]), key=len) for line in two}
    number = lambda n: format(n, ",")
    caution = "This grouping is for navigation and does not establish physical continuity."
    notes = [
        {"net": GROUND, "title": "%d short source lines join GROUND." % joined_lines[GROUND],
         "text": "Each is a track or via with a hole that joins the ground plane. The source draws that plane as clearances round the holes that miss it, and these holes have none. The plane itself is not shown. " + caution},
        {"net": GROUND, "title": "%d vias that the source records on GROUND are shown as not connected." % len(endpoints),
         "text": "No track or ground copper touches them, and those with a hole have clearance in the source's own ground plane."},
        {"net": GROUND, "title": "The ground copper on the outer layers belongs to no line in the source.",
         "text": "%s of its tracks are shown on GROUND, because they touch ground, touch nothing else, and are ground in Locator2 too. The rest cannot be selected." % number(counts["groundCopperAttached"])},
        {"net": GROUND, "title": "Pad 1 of C163B and pad 2 of C165A are shown on GROUND.",
         "text": "The source labels them -5V and POWER_GOOD, and puts GROUND on the other pad of each. The tracks show that the two labels are swapped."},
        {"net": "LINE1540", "title": "Pad 2 of C163B is shown on -5V.", "text": "The source labels it GROUND, and its other pad -5V. The tracks show that the two labels are swapped."},
        {"net": "LINE768", "title": "Pad 1 of C165A is shown on POWER_GOOD.", "text": "The source labels it GROUND, and its other pad POWER_GOOD. The tracks show that the two labels are swapped."},
        {"net": V5, "title": "Plane net assembled from %d source LINE fragments." % joined_lines[V5],
         "text": "%d carry the source label +5V. The other %d are single vias that share a hole with one of those. The source's +5V plane cannot confirm this, because its drawing is a copy of the ground plane. %s"
                 % (len(supply), joined_lines[V5] - len(supply), caution)},
        {"net": AUDIO, "title": "The %d parts of this net are joined only inside the board." % len(piece_of_line[AUDIO]),
         "text": "AUDIO has a separate area in the ground plane. The source draws the edge of that area, and all %d plated holes inside it that join the plane are on this net. The area is not shown." % len(audio_holes)},
        {"net": DSACK_LINE, "title": "The track from U300 pin 6 to its via is on no line in the source.", "text": "It touches only _DSACK0 at both ends, so it is shown here."},
        {"net": "LINE109", "title": "The source draws a second, oversized pad on U156 pin 8.",
         "text": "It overlaps pin 9, which is on ground, and a track of _IOW (LINE702). The three are kept apart, as their labels say."},
        {"net": "LINE702", "title": "The source draws an oversized pad on U156 pin 8 across this track.", "text": "The two are kept apart, as their labels say."},
        {"net": "LINE76", "title": "Locator2 has this pin on +5V.", "text": "U590 pin 15 has no track. Here it meets only a second, oversized pad that the source draws on pin 16, so it is kept on its own."},
    ]
    notes += [{"net": line, "title": "The source draws this connection in two separate pieces.",
               "text": "They have one line and one name, but nothing in the artwork joins them. The smaller piece is %s." % (", ".join(part_names(smaller[line])) or "a single via")} for line in two]
    qa = {
        "source": {"repository": "MrClump/Amiga-PCB-explorer-Custom", "commit": SOURCE_COMMIT, "path": "db/A4000T_REV4.7z",
                   "gitBlob": SOURCE_BLOB, "archive": ARCHIVE, "archiveSha256": ARCHIVE_SHA256, "sqlSha256": SQL_SHA256},
        "counts": counts,
        "netNames": {V5: "+5V", **{n: label(n) for n in sorted(joins, key=line_sort)}},
        "netNotes": notes,
        "movedPads": [{"padId": d, "component": pad_by_id[d]["_NAME"], "pin": pad_by_id[d]["_PININFO"], "layer": pad_by_id[d]["_LAYER"], "sourceLine": pad_by_id[d]["_LINE"],
                       "sourceSignal": good(pad_by_id[d]["_SIGNAL"]), "trace": n, "reason": reason} for d, (n, reason) in EXPECTED_MOVED.items()],
        "leftOut": {line: ids for line, ids in left_out.items()},
        "unconnected": endpoints,
        "surfaceGroundPads": part_names(surface),
        "groundLines": members(GROUND)[:-1],
        "supply": {"id": V5, "labelled": supply, "unlabelled": [x for x in members(V5) if x not in supply]},
        "signalJoins": [{"net": n, "name": label(n), "lines": joins[n]} for n in sorted(joins, key=line_sort)],
        "inTwoPieces": [{"net": line, "name": label(line), "padRecords": net_pads[line], "smaller": part_names(smaller[line]), "smallerRecords": len(smaller[line])} for line in two],
        "oversizedPads": [{"padId": w.replace("flash_", "click_"), "component": pad_by_id[w.replace("flash_", "click_")]["_NAME"], "pin": pad_by_id[w.replace("flash_", "click_")]["_PININFO"]} for w in OVERSIZED],
        "unlistedCopper": [{"what": what, "shapes": n} for what, n in left.most_common()],
        "innerLayers": {"pads": sorted(record_at.values()), "marks": dict(inner_marks), "cropMarks": len(unlisted["IN1"] + unlisted["IN2"])},
        "netsWithoutCopper": [{"net": n, "padRecords": net_pads[n], "signal": label(n), "parts": part_names([d for d in pad_by_id if net(d) == n])} for n in sorted(bare, key=line_sort)],
        "oneSidedPins": [{"component": ref, "pins": sorted((n for n, _ in ps), key=lambda n: (len(n), n)), "missing": sorted({s for _, s in ps})} for ref, ps in sorted(one_sided.items())],
        "loweredTargets": lowered,
        "componentSupplements": supplements,
        "componentsWithoutPads": sorted(c["ID"] for c in components if c["ID"] not in named),
        "locator2": {"snapshot": LOCATOR2_SNAPSHOT, "jsonSha256": LOCATOR2_JSON_SHA256, "matchedPads": match["matchedPads"], "fitPins": match["fitPins"],
                     "medianResidualMm": round(match["fitMedianResidualMm"], 4), "furthestMatchMm": round(match["maxMatchDistanceMm"], 4),
                     "split": [{"net": n, "name": label(n), "pieces": k, "reason": reason} for n, (k, reason) in EXPECTED_SPLIT.items()],
                     "joined": [{"net": n, "with": ", ".join(lines) + (" and %d vias shown as not connected" % k if k else ""), "reason": reason} for n, (lines, k, reason) in EXPECTED_JOINED.items()]},
    }

    out = root / "data" / BOARD_ID
    out.mkdir(parents=True, exist_ok=True)
    dump = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))

    def write(name, comment, variable, value):
        (out / name).write_text("// Amiga 4000T Rev 4 " + comment + ".\nconst " + variable + " = " + dump(value) + ";\n", encoding="utf-8", newline="\n")
    write("board.js", "SVG artwork from the source, with its inner-layer copper in groups of its own", "SVG_MARKUP", svg)
    write("pads.js", "source pad and via records", "FULL_SET", pads)
    write("traces.js", "source trace geometry records, with the unlisted copper that was placed", "LINE_DATA", line_data)
    write("components.js", "component index with documented supplements", "COMPONENTS", components)
    write("qa.js", "source-data diagnostics", "QA_DATA", qa)
    adapter = ADAPTER
    for key, value in {"ALIASES": dump({"aliases": dict(sorted(canonical.items(), key=lambda x: line_sort(x[0]))), "nullCopperLines": []}),
                       "ALLOWANCES": dump({"padLineMismatches": allowances}), "VIEWBOX": dump(VIEW_BOX), "CLIP": OUTLINE, "MARGIN": str(MARGIN), "FIELDS": dump(FIELDS)}.items():
        expect("placeholder " + key, adapter.count("__" + key + "__"), 1)
        adapter = adapter.replace("__" + key + "__", value)
    (out / "adapter.js").write_text(built_in_circuits.add(probe_points.add(port_pins.add(adapter, "a4000t-rev4"), "a4000t-rev4"), "a4000t-rev4"), encoding="utf-8", newline="\n")
    print(json.dumps(counts, indent=1))
    print("Amiga 4000T Rev 4 package generated.")


def describe_net(net):
    return {GROUND: "GROUND", V5: "+5V", "LINE1540": "-5V", "LINE768": "POWER_GOOD", DSACK_LINE: "_DSACK0"}[net]


def snap_key(place):
    return round(place[0]), round(place[1])


def tidy(value):
    return "%g" % round(float(value), 3)


def touching_pour(by_id, copper, unlisted, owner):
    """Groups the outer copper that no line lists by contact, with the listed tracks and the pads that each group touches."""
    groups, touches = Groups(), collections.defaultdict(set)
    for layer in ("TOP", "BOT"):
        own = set(unlisted[layer])
        grid = collections.defaultdict(list)
        for i in sorted(copper[layer], key=lambda i: i not in own):
            for s in capsules(by_id[i]):
                here, seen = cells(s), set()
                for cell in here:
                    for other, u in grid.get(cell, ()):
                        if (other, u) in seen:
                            continue
                        seen.add((other, u))
                        if i in own:
                            if groups.find(i) != groups.find(other) and touching(s, u):
                                groups.join(i, other)
                        elif i not in touches[other] and touching(s, u):
                            touches[other].add(i)
                if i in own:
                    groups.find(i)
                    for cell in here:
                        grid[cell].append((i, s))
    merged = collections.defaultdict(set)
    for other, ids in touches.items():
        merged[groups.find(other)] |= ids
    return groups, merged

ADAPTER = r"""// Amiga 4000T Rev 4 adapter, generated by scripts/build_a4000t_rev4.py. Source conventions stay in this package.
const PAD_LINE_INTEGRITY = __ALIASES__;
const CONNECTIVITY_ALLOWANCES = __ALLOWANCES__;
(function(){
 // Each view shows its own layer's copper and click targets. Plated holes go right through, so every view shows them.
 const groupsFor=side=>({layer_top:side==='TOP',layer_IN1:side==='IN1',layer_IN2:side==='IN2',layer_bot:side==='BOT',layer_CLT:side==='TOP',layer_CLIN1:side==='IN1',layer_CLIN2:side==='IN2',layer_CLB:side==='BOT',layer_all:true});
 const manifest={
  id:'a4000t-rev4',name:'Amiga 4000T',revision:'Rev 4',
  title:'Amiga PCB Workbench — Amiga 4000T Rev 4',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 4000T Rev 4 PCB',versionLabel:'A4000T REV 4',
  // The outline is the source's own board-edge line; the fit view is its bounding box plus 10 units.
  viewBox:__VIEWBOX__,viewBoxRevision:2,
  viewportClip:{d:'__CLIP__',margin:__MARGIN__},
  defaultSide:'TOP',defaultTheme:'green',
  geometryFields:__FIELDS__,
  selectableGeometryFields:['topCopper','inner1Copper','inner2Copper','bottomCopper'],
  layerToSide:{TOP:'TOP',IN1:'IN1',IN2:'IN2',BOT:'BOT'},
  svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',opposite:['BOT'],groups:groupsFor('TOP')},
   IN1:{label:'Inner 1',opposite:['TOP','BOT'],groups:groupsFor('IN1')},
   IN2:{label:'Inner 2',opposite:['TOP','BOT'],groups:groupsFor('IN2')},
   BOT:{button:'back',label:'Bottom',mirrored:true,opposite:['TOP'],groups:groupsFor('BOT')}
  },
  themes:['green','black','white'],
  dataQualityReport:{script:'js/data-quality/data-quality-a4000t-rev4.js',title:'Amiga 4000T Rev 4 — Data Quality Report',subtitle:'Source database coverage and import diagnostics'}
 };
 const NULL_PAD='NULL_PAD:',GROUND_LINE='LINE1',NET_NAMES=QA_DATA.netNames;
 // Source lines that are one net: joined by the ground plane, a shared hole or touching copper.
 const CANONICAL=new Map(Object.entries(PAD_LINE_INTEGRITY.aliases));
 const canonicalTraceId=id=>CANONICAL.get(id)||id;
 const members=new Map();
 for(const [line,net] of CANONICAL)members.set(net,(members.get(net)||[net]).concat(line));
 const relatedTraceIds=id=>{const net=canonicalTraceId(id);return members.get(net)||[net];};
 // Pads whose copper is on another net than their source line, and vias that nothing joins. The source line is
 // kept as sourceTraceId and its label as sourceSignal; QA_DATA.movedPads and QA_DATA.unconnected list each one.
 const PLACED=new Map(QA_DATA.movedPads.map(m=>[m.padId,m.trace]).concat(QA_DATA.unconnected.flatMap(e=>e.padIds.map(id=>[id,e.trace]))));
 const ENDPOINTS=new Map(QA_DATA.unconnected.map(e=>[e.trace,e]));
 const good=s=>s&&s!=='null'&&s!=='-'&&s!==','&&s!=='unknown'?s:'';
 const labels=new Map();
 for(const r of FULL_SET)if(good(r._SIGNAL)&&!PLACED.has(r._DOT)&&!labels.has(r._LINE))labels.set(r._LINE,r._SIGNAL);
 const record=r=>{
  const traceId=PLACED.get(r._DOT)||r._LINE,open=traceId.startsWith(NULL_PAD),signal=open?'N/C':PLACED.has(r._DOT)?NET_NAMES[traceId]||labels.get(traceId)||'':r._SIGNAL;
  return {id:r._DOT,traceId,sourceTraceId:r._LINE,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal,signalLabel:PLACED.has(r._DOT)?signal:r.SIGNAL_LINE,sourceSignal:r._SIGNAL};
 };
 const pads=FULL_SET.map(record),byId=new Map(pads.map(p=>[p.id,p]));
 // The source draws a pad on both inner layers at every plated hole, but has no records for them. Each takes the
 // record of its hole; the builder lists the holes and draws the click targets.
 for(const layer of ['IN1','IN2'])for(const id of QA_DATA.innerLayers.pads)pads.push({...byId.get(id),id:id.replace('click_','click_'+layer+'_'),layer});
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 // A line does not light up shapes whose copper is on another net.
 const traces={...LINE_DATA,'PLANE:+5V':Object.fromEntries(manifest.geometryFields.map(f=>[f,[]]))};
 for(const [line,ids] of Object.entries(QA_DATA.leftOut)){const out=new Set(ids);traces[line]=Object.fromEntries(Object.entries(LINE_DATA[line]).map(([f,list])=>[f,list.filter(id=>!out.has(id))]));}
 const isGroundLine=id=>canonicalTraceId(id)===GROUND_LINE;
 const isUnconnectedTrace=id=>String(id).startsWith(NULL_PAD);
 const unconnectedTraceLabel=()=>'Nothing joins this via in the artwork';
 const signalName=row=>{
  if(!row)return 'Unlabelled net';
  const net=canonicalTraceId(row.traceId);
  return net===GROUND_LINE?'GROUND':NET_NAMES[net]||good(row.signalLabel)||good(row.signal)||'Unlabelled net';
 };
 // Source-derived text is escaped before it joins the warning HTML (issue #129).
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const noCopper=new Set(QA_DATA.netsWithoutCopper.map(x=>x.net)),signalJoins=new Map(QA_DATA.signalJoins.map(j=>[j.net,j.lines]));
 function traceWarnings(id){
  if(isUnconnectedTrace(id)){
   const end=ENDPOINTS.get(id)||{};
   return ['<li><strong>Not connected (N/C).</strong> No track or ground copper touches this via, and '+(end.hole?'the ground plane has clearance around its hole':'the source draws no hole for it')+'. The source records it on GROUND, with no signal name.</li>'];
  }
  const net=canonicalTraceId(id),out=[];
  for(const note of QA_DATA.netNotes)if(note.net===net)out.push('<li><strong>'+esc(note.title)+'</strong> '+esc(note.text)+'</li>');
  if(signalJoins.has(net))out.push('<li><strong>Joined with '+esc(signalJoins.get(net).join(' and '))+'.</strong> The source gives part of this connection a line of its own, but the artwork joins them at a hole or by touching copper.</li>');
  if(noCopper.has(net))out.push('<li><strong>No tracks are recorded for this connection on any layer.</strong> This source limitation does not establish a physical open circuit.</li>');
  return out;
 }
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,isUnconnectedTrace,unconnectedTraceLabel,signalName,traceWarnings};
})();
"""


if __name__ == "__main__":
    main()
