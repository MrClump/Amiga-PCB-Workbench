#!/usr/bin/env python3
"""Build the Amiga 4000D Rev 2 package from the committed, checksum-pinned SQL source (issue #31).

Reads committed files only and needs no network:

- docs/provenance/A4000D_REV2.7z, the AmigaPCB database dump;
- docs/provenance/a4000d-rev-b/, the two inner planes and the drill file of the Rev B Gerber set. The source has no
  inner planes, so these decide which holes join ground, +5V, +AVID and AUDIO;
- docs/provenance/locator2/a4000d-rev-b.geometry.json.xz, a Locator2 snapshot. It is compared, never followed: its
  ground plane was patched to agree with the source's net list, so it cannot check that list.

Source records are never rewritten. The corrections the owner approved on issue #31 are generated into the adapter,
listed in QA_DATA and explained in docs/provenance/A4000D_REV2_SOURCE.md. The build stops if a source, a recorded
count, a correction or a difference from Locator2 changes.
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
import cd32_plane_nets as matcher  # noqa: E402  (shared Locator2 matcher and inner-layer list)
import port_pins  # noqa: E402  (names of the port pins, issue #300)
import built_in_circuits  # noqa: E402  (the saved circuits every copy has, issue #371)
import probe_points  # noqa: E402  (where to hold a probe, issue #283)
import source_archive  # noqa: E402  (guarded source-archive extraction, issue #128)
from build_a1200_rev1d1 import COLS, GEOM, csv, line_sort, parse  # noqa: E402  (same source format)
from build_a1200_rev2b import box_of, expect, points  # noqa: E402

BOARD_ID = "a4000d-rev2"
ARCHIVE = "docs/provenance/A4000D_REV2.7z"
ARCHIVE_SHA256 = "d55b988c1bce136af85767e95b1f10832da64b0631a81e04dc65058550a68eae"
SQL_SHA256 = "a0dcfee8056d78f064c626c700ffe73fafaf85f04b99fc504d1a95c4fcfeaf79"
SOURCE_COMMIT = "99438780fec17db029e924e88ed57f86008120b5"
SOURCE_BLOB = "62831052fe6acc09efd4821e90953517d52ea74f"
PLANES_FOLDER = "docs/provenance/a4000d-rev-b"
PLANES_COMMIT = "df6ada53efd15d95348455ce8302b40092d0e4f1"
PLANES_SHA256 = {
    "A4000D_RevB_GND.gbr": "9a699268a898edb83b75c484ed442a4330ecf4fb8db43bee471a64400e8bc2cc",
    "A4000D_RevB_OVV_VCC.gbr": "5c46b439dfc226c8bf22cb8fbe521c4d9c4e04757db2d7a0d303cf8b1ec85729",
    "A4000D_RevB_drill.drl": "817d01a265893fa82ba1f6bf8bcfb903e6d98a3bdf05d1b7c68c17ff61cf2cdd",
}
LOCATOR2_SNAPSHOT = "docs/provenance/locator2/a4000d-rev-b.geometry.json.xz"
LOCATOR2_JSON_SHA256 = "0f400052614ac0912e4a949b05fad3aee7acc166d61c7f050bbe99660e2ef838"

# The top side's own closed board-edge line, with the notches for CN402 and CN403.
OUTLINE_ID = "fc3b67e04772af9f15968ea9d54fcce3"
OUTLINE = "M50 2852 V130 H223 V146 H243 V130 H289 V146 H309 V130 H325 V146 H345 V130 H391 V146 H411 V130 H1964 V2852 Z"
VIEW_BOX = {"x": 40, "y": 120, "width": 1934, "height": 2742}
MARGIN = 50

# Artwork units to inches in the Rev B files: x / 200 + X_OFFSET, Y_OFFSET - y / 200.
X_OFFSET, Y_OFFSET = 0.4439, 16.1005
HOLE_TOLERANCE = 0.003
CLEARANCE_TOLERANCE = 0.003  # a hole's clearance dot is centred on it to 0.0002 in; the next nearest is 0.04 in away
ISLAND_LINE = 0.020005  # aperture that draws the edges of the separate areas in both planes
CONTACT_SLACK = 1.0  # artwork units by which two shapes must overlap to count as touching

GROUND = "LINE1"
POUR = "POUR:GROUND"
NULL_PAD = "NULL_PAD:"
V5, AVID, AUDIO = "PLANE:+5V", "PLANE:+AVID", "PLANE:AUDIO"
PLANE_NAMES = {V5: "+5V", AVID: "+AVID", AUDIO: "AUDIO"}
EXPECTED_PLANE_LINES = {GROUND: 19, V5: 42, AVID: 7, AUDIO: 13}
# Lines that join a plane although no pad on them has the plane's own label.
EXPECTED_UNLABELLED = {
    GROUND: ["LINE92", "LINE95", "LINE96", "LINE97", "LINE99", "LINE102", "LINE105", "LINE108", "LINE109", "LINE110", "LINE111",
             "LINE113", "LINE116", "LINE118", "LINE135", "LINE137", "LINE158", "LINE309", "LINE369"],
    V5: ["LINE117", "LINE833", "LINE894"], AVID: ["LINE609"], AUDIO: ["LINE151"]}
VIDEO_LINES = ["LINE97", "LINE369"]
CWE_LINE = "LINE117"
EXPECTED_INNER_LAYER_LINES = 87
BUSTER_LINE = "LINE881"
STRAYS = {"LINE39": ("LINE261", "_BHS"), "LINE40": ("LINE400", "CIADR_10"), "LINE41": ("LINE889", "_KBCLK"),
          "LINE42": ("LINE841", "A_2"), "LINE98": ("LINE384", "N$54461")}
RETIRED_VIAS = ["LINE93", "LINE94"]
EXPECTED_LEFT = {"copper that touches no pad and no listed copper": 556, "the pads of unconnected pins": 364,
                 "copper that touches more than one net, or a net that is not a plane": 304,
                 "copper that touches only ground pads not confirmed by the Rev B plane": 148}

COUNTS = {"components": 773, "pads": 10989, "padsTop": 6239, "padsBottom": 4750, "vias": 5788, "lines": 1054,
          "svgElementsWithIds": 70533, "groundRecords": 1545, "clickTargetsWithoutRecord": 33, "outerCopperShapes": 31222,
          "unlistedOuterCopper": 14301, "groundCopperAttached": 12809, "supplyCopperAttached": 120, "unconnectedRecords": 364,
          "unconnectedPads": 191, "unconnectedNamed": 61, "linesWithoutCopper": 97, "padsNotInLineLists": 1649,
          "componentsShown": 784, "holesNotInRevB": 7, "groundShown": 1222, "supplyShown": 939, "avidShown": 31, "audioShown": 54}

# Where Locator2 and this package differ, checked on every build. Reasons are shown in the data-quality report.
PATCHED = "The snapshot's ground plane was changed to follow the source's net list. The original Rev B plane has clearance around these holes."
SOCKETS = "The artwork joins these pads only through the audio sockets, whose pins have a pad on each side of the board edge."
EXPECTED_SPLIT = {
    GROUND: (12, "The snapshot keeps seven of the lines joined here apart, as the source does. The other four pieces are the shield pads of the audio "
                 "sockets CN402 and CN403, which touch ground copper in this source but nothing in the snapshot."),
    V5: (4, "The snapshot keeps LINE117, LINE833 and LINE894 apart, as the source does. Their vias join the original Rev B +5V plane."),
    AUDIO: (2, "The snapshot does not join LINE151 to the larger of the two AUDIO areas. Its via joins that area in the original Rev B plane."),
    BUSTER_LINE: (2, "Rev B wires U700 pin 11 to _CCS. This source wires it to _DSACK0."),
    "LINE384": (2, SOCKETS), "LINE506": (3, SOCKETS)}
LOCATOR2_UNMATCHED = ["click_TOP_13568", "click_TOP_13569", "click_TOP_13588", "click_TOP_13589", "click_TOP_13590", "click_TOP_13591"]
LOCATOR2_GROUNDED_PADS = 150


def flat(path):
    return path.read_text(encoding="ascii").replace("\r", "").replace("\n", "")


def read_plane(path):
    """Flash centres and island edges of a negative plane. What is drawn is where the copper is not."""
    text = flat(path)
    widths = {int(n): float(d) for n, d in re.findall(r"%ADD(\d+)C,([\d.]+)\*%", text)}
    flashes, edges, x, y, tool, mode = [], [], 0.0, 0.0, None, 2
    for word in re.sub(r"%[^%]*%", "", text).split("*"):
        select = re.fullmatch(r"(?:G54)?D([1-9]\d+)", word)
        if select:
            tool = int(select.group(1))
            continue
        move = re.fullmatch(r"(?:G\d\d)?(?:X(-?\d+))?(?:Y(-?\d+))?(?:D0([123]))?", word)
        if not move or not any(move.groups()):
            continue
        nx = int(move.group(1)) / 1e4 if move.group(1) else x
        ny = int(move.group(2)) / 1e4 if move.group(2) else y
        mode = int(move.group(3) or mode)
        if mode == 3:
            flashes.append((nx, ny))
        elif mode == 1 and widths[tool] == ISLAND_LINE:
            edges.append(((x, y), (nx, ny)))
        x, y = nx, ny
    return flashes, edges


def read_drill(path):
    out, x, y = set(), 0, 0
    for row in path.read_text(encoding="ascii").splitlines():
        move = re.fullmatch(r"(?:X(-?\d+))?(?:Y(-?\d+))?", row.strip())
        if move and any(move.groups()):
            x, y = int(move.group(1) or x), int(move.group(2) or y)
            out.add((x / 1e4, y / 1e4))
    return sorted(out)


class Near:
    """Distance from a point to the nearest of many, up to one grid cell away."""
    def __init__(self, places, cell=0.05):
        self.cell, self.grid = cell, collections.defaultdict(list)
        for p in places:
            self.grid[(int(p[0] // cell), int(p[1] // cell))].append(p)

    def distance(self, x, y):
        gx, gy = int(x // self.cell), int(y // self.cell)
        return min((math.hypot(p[0] - x, p[1] - y) for i in (gx - 1, gx, gx + 1) for j in (gy - 1, gy, gy + 1)
                    for p in self.grid.get((i, j), ())), default=math.inf)


def rings(edges):
    """Chains the island edges into rings. An open chain ends at the board edge and is closed along it."""
    links = collections.defaultdict(set)
    for a, b in edges:
        links[a].add(b)
        links[b].add(a)
    if any(len(v) > 2 for v in links.values()):
        raise RuntimeError("Island edges branch")
    out = []
    while links:
        start = next((p for p in sorted(links) if len(links[p]) == 1), min(links))
        ring, here = [start], start
        while links[here]:
            following = links[here].pop()
            links[following].discard(here)
            here = following
            if here != start:
                ring.append(here)
        for p in ring:
            del links[p]
        out.append(ring)
    return out


def capsules(element):
    """A shape as segments with a radius. A rectangle becomes its long axis, so its corners are left out."""
    if element.tag.endswith("path"):
        pts, r = points(element.attrib["d"]), float(element.attrib["stroke-width"]) / 2
        return [(*a, *b, r) for a, b in zip(pts, pts[1:])] or [(*pts[0], *pts[0], r)]
    x0, y0, x1, y1 = box_of(element)
    r, cx, cy = min(x1 - x0, y1 - y0) / 2, (x0 + x1) / 2, (y0 + y1) / 2
    return [(x0 + r, cy, x1 - r, cy, r) if x1 - x0 >= y1 - y0 else (cx, y0 + r, cx, y1 - r, r)]


def point_gap(px, py, s):
    dx, dy = s[2] - s[0], s[3] - s[1]
    length = dx * dx + dy * dy
    t = max(0.0, min(1.0, ((px - s[0]) * dx + (py - s[1]) * dy) / length)) if length else 0.0
    return math.hypot(s[0] + t * dx - px, s[1] + t * dy - py)


def touching(a, b):
    limit = a[4] + b[4] - CONTACT_SLACK
    if limit <= 0 or min(a[0], a[2]) - max(b[0], b[2]) > limit or min(b[0], b[2]) - max(a[0], a[2]) > limit \
            or min(a[1], a[3]) - max(b[1], b[3]) > limit or min(b[1], b[3]) - max(a[1], a[3]) > limit:
        return False
    side = lambda s, x, y: (s[2] - s[0]) * (y - s[1]) - (s[3] - s[1]) * (x - s[0])
    if side(a, b[0], b[1]) * side(a, b[2], b[3]) < 0 and side(b, a[0], a[1]) * side(b, a[2], a[3]) < 0:
        return True
    return min(point_gap(b[0], b[1], a), point_gap(b[2], b[3], a), point_gap(a[0], a[1], b), point_gap(a[2], a[3], b)) < limit


def cells(s, size=16):
    """Grid cells that a capsule's outline passes near."""
    steps = max(1, math.ceil(math.hypot(s[2] - s[0], s[3] - s[1]) / size))
    reach = math.ceil(s[4] / size)
    out = set()
    for i in range(steps + 1):
        gx = int((s[0] + (s[2] - s[0]) * i / steps) // size)
        gy = int((s[1] + (s[3] - s[1]) * i / steps) // size)
        out.update((gx + u, gy + v) for u in range(-reach, reach + 1) for v in range(-reach, reach + 1))
    return out


class Groups:
    def __init__(self):
        self.parent = {}

    def find(self, a):
        self.parent.setdefault(a, a)
        while self.parent[a] != a:
            self.parent[a] = self.parent[self.parent[a]]
            a = self.parent[a]
        return a

    def join(self, a, b):
        self.parent[self.find(a)] = self.find(b)


def trace_unlisted(shapes, owner):
    """Groups the copper that no LINE lists by contact, side by side, with the listed copper each group touches."""
    groups, contacts = Groups(), collections.defaultdict(set)
    for side in ("layer_top", "layer_bot"):
        grid = collections.defaultdict(list)
        ordered = sorted((i for i, (_, group) in shapes.items() if group == side), key=lambda i: i in owner)
        for ident in ordered:
            for s in capsules(shapes[ident][0]):
                seen = set()
                for cell in cells(s):
                    for other, t in grid[cell]:
                        if other == ident or (other, t) in seen:
                            continue
                        seen.add((other, t))
                        if ident in owner:
                            if owner[ident] not in contacts[groups.find(other)] and touching(s, t):
                                contacts[groups.find(other)].add(owner[ident])
                        elif groups.find(ident) != groups.find(other) and touching(s, t):
                            groups.join(ident, other)
                if ident not in owner:
                    groups.find(ident)
                    for cell in cells(s):
                        grid[cell].append((ident, s))
    return groups, contacts


def main():
    root = Path(__file__).resolve().parents[1]
    work = root / ".build" / BOARD_ID
    work.mkdir(parents=True, exist_ok=True)
    expect("source archive SHA-256", hashlib.sha256((root / ARCHIVE).read_bytes()).hexdigest(), ARCHIVE_SHA256)
    sql_bytes = source_archive.extract_sql(root / ARCHIVE, "A4000D_REV2.sql", work).read_bytes()
    expect("SQL SHA-256", hashlib.sha256(sql_bytes).hexdigest(), SQL_SHA256)
    sql = sql_bytes.decode("utf-8")
    tables = {name: parse(sql, name, columns) for name, columns in COLS.items()}
    source_components, pads, source_lines = tables["COMPONENT"], tables["FULL_SET"], tables["LINE"]

    # Artwork. The source leaves out the closing tag, which is the only thing added.
    raw = "\n".join(row["_LINE"] for row in tables["DATA_SVG"])
    expect("closing tag", "</svg>" in raw, False)
    svg = raw[raw.index("<svg"):].rstrip() + "</svg>"
    svg_root = ET.fromstring(svg)
    expect("board revision", svg_root.attrib.get("pcbrev"), "A4000D_REV2")
    expect("artwork size", (svg_root.attrib.get("xx"), svg_root.attrib.get("yy")), ("2114.5", "2902"))
    elements = []

    def walk(element, group):
        group = element.attrib.get("id", group) if element.tag == "g" else group
        elements.append((element, group))
        for child in element:
            walk(child, group)
    walk(svg_root, None)
    by_id = {e.attrib["id"]: e for e, _ in elements if "id" in e.attrib}
    expect("duplicate SVG IDs", sum("id" in e.attrib for e, _ in elements) - len(by_id), 0)
    edge = by_id[OUTLINE_ID]
    expect("board edge", (edge.attrib["class"], edge.attrib["stroke-width"], outline_path(points(edge.attrib["d"]))), ("board", "20", OUTLINE))

    # Records.
    pad_by_id = {p["_DOT"]: p for p in pads}
    expect("duplicate pad IDs", len(pads) - len(pad_by_id), 0)
    expect("pads without artwork", [p for p in pad_by_id if p not in by_id], [])
    line_data = {row["_LINE"]: {name: csv(row[source]) for name, source in GEOM.items()} for row in source_lines}
    expect("duplicate LINE rows", len(source_lines) - len(line_data), 0)
    expect("unresolved geometry", [i for g in line_data.values() for ids in g.values() for i in ids if i not in by_id], [])
    pads_by_line = collections.defaultdict(list)
    for p in pads:
        pads_by_line[p["_LINE"]].append(p)
    expect("pads on a missing LINE row", sorted(set(pads_by_line) - set(line_data)), [])
    expect("LINE rows without pads", sorted(set(line_data) - set(pads_by_line)), ["LINE0"])
    expect("LINE0 and LINE1 geometry", any(ids for line in ("LINE0", GROUND) for ids in line_data[line].values()), False)
    owner = {}
    for line, fields in line_data.items():
        for field in ("topCopper", "bottomCopper", "topFlash", "bottomFlash"):
            for ident in fields[field]:
                expect("lines that list " + ident, owner.setdefault(ident, line), line)
    clicks_without_record = sorted(i for i in by_id if i.startswith("click_") and i not in pad_by_id)
    layers = collections.Counter(p["_LAYER"] for p in pads)

    # Inner planes: which holes join ground, AUDIO, +5V and +AVID.
    folder = root / PLANES_FOLDER
    for name, digest in PLANES_SHA256.items():
        expect(name + " SHA-256", hashlib.sha256((folder / name).read_bytes()).hexdigest(), digest)
    drilled = Near(read_drill(folder / "A4000D_RevB_drill.drl"))
    centre = lambda e: tuple(round((box_of(e)[i] + box_of(e)[i + 2]) / 2, 1) for i in (0, 1))
    inches = lambda place: (place[0] / 200 + X_OFFSET, Y_OFFSET - place[1] / 200)
    place = {p["_DOT"]: centre(by_id[p["_DOT"]]) for p in pads}
    holes = {centre(e) for e, _ in elements if e.attrib.get("class") == "hole"} & set(place.values())
    not_in_rev_b = sorted(h for h in holes if drilled.distance(*inches(h)) > HOLE_TOLERANCE)
    net_at = collections.defaultdict(set)
    for name, main_net, island_net, count in (("GND", GROUND, AUDIO, 2), ("OVV_VCC", V5, AVID, 1)):
        flashes, edges = read_plane(folder / ("A4000D_RevB_" + name + ".gbr"))
        clearances, islands = Near(flashes), rings(edges)
        expect("separate areas in " + name, len(islands), count)
        for hole in holes:
            if hole not in not_in_rev_b and clearances.distance(*inches(hole)) > CLEARANCE_TOLERANCE:
                net_at[hole].add(island_net if any(matcher._inside(*inches(hole), [ring]) for ring in islands) else main_net)
    expect("holes that join two planes", [h for h, nets in net_at.items() if len(nets) > 1], [])
    net_at = {h: next(iter(nets)) for h, nets in net_at.items()}
    joined = collections.defaultdict(set)
    for p in pads:
        if p["_LINE"] != GROUND and place[p["_DOT"]] in net_at:
            joined[p["_LINE"]].add(net_at[place[p["_DOT"]]])
    expect("lines that join two planes", {line: sorted(nets) for line, nets in joined.items() if len(nets) > 1}, {})
    members = {net: sorted((line for line, nets in joined.items() if nets == {net}), key=line_sort) for net in EXPECTED_PLANE_LINES}
    expect("lines that join each plane", {net: len(lines) for net, lines in members.items()}, EXPECTED_PLANE_LINES)
    label_of = {GROUND: "GROUND", **PLANE_NAMES}
    labels = {line: {p["_SIGNAL"] for p in rows} for line, rows in pads_by_line.items()}
    expect("plane lines without the label", {net: [line for line in lines if label_of[net] not in labels[line]] for net, lines in members.items()},
           EXPECTED_UNLABELLED)
    expect("labelled lines outside their plane", sorted(line for line, names in labels.items() for net, name in label_of.items()
                                                      if name in names and line != net and line not in members[net]), [])
    expect("VIDEO lines", sorted((line for line, names in labels.items() if "VIDEO" in names), key=line_sort), VIDEO_LINES)
    canonical = {line: net for net, lines in members.items() for line in lines}

    # Copper that no LINE lists, grouped by contact, and what each LINE1 pad's own copper reaches.
    shapes = {e.attrib["id"]: (e, group) for e, group in elements
              if group in ("layer_top", "layer_bot") and e.attrib.get("class") == "draw"}
    unlisted = [i for i in shapes if i not in owner]
    groups, contacts = trace_unlisted(shapes, owner)
    flash_at = collections.defaultdict(list)
    for ident, (e, group) in shapes.items():
        if not e.tag.endswith("path"):
            flash_at[(group, centre(e))].append(ident)
    side = lambda p: "layer_top" if p["_LAYER"] == "TOP" else "layer_bot"
    pad_group = {}
    for p in pads:
        flashes = flash_at[(side(p), place[p["_DOT"]])]
        if not flashes:
            raise RuntimeError("No pad copper for " + p["_DOT"])
        if flashes[0] not in owner:
            pad_group[p["_DOT"]] = groups.find(flashes[0])
    size = collections.Counter(groups.find(i) for i in unlisted)
    pads_in, whole = collections.defaultdict(list), Groups()
    for dot, group in pad_group.items():
        pads_in[group].append(dot)
    first_at = {}
    # A LINE1 pad whose copper another line lists: that line must be one that joins ground.
    on_ground_lines = {p["_DOT"]: owner[flash_at[(side(p), place[p["_DOT"]])][0]] for p in pads_by_line[GROUND] if p["_DOT"] not in pad_group}
    expect("lines that own LINE1 pads", set(on_ground_lines.values()) - set(members[GROUND]), set())
    own_ground = [p for p in pads_by_line[GROUND] if p["_DOT"] not in on_ground_lines]
    for p in own_ground:
        other = first_at.setdefault(place[p["_DOT"]], pad_group[p["_DOT"]])
        if place[p["_DOT"]] in holes:
            whole.join(pad_group[p["_DOT"]], other)
    reaches, parts = collections.defaultdict(set), collections.defaultdict(set)
    for p in own_ground:
        group = whole.find(pad_group[p["_DOT"]])
        parts[group].add(pad_group[p["_DOT"]])
        if place[p["_DOT"]] in net_at:
            reaches[group].add(net_at[place[p["_DOT"]]])
    expect("LINE1 copper that joins another plane", [g for g, nets in reaches.items() if nets - {GROUND}], [])
    confirmed, unconnected, unsettled = set(on_ground_lines), [], []
    for p in own_ground:
        dot, group = p["_DOT"], whole.find(pad_group[p["_DOT"]])
        if reaches[group]:
            confirmed.add(dot)
        elif all(size[g] == len(pads_in[g]) == 1 and not contacts[g] for g in parts[group]) \
                and place[dot] not in not_in_rev_b and p["_SIGNAL"] != "GROUND":
            unconnected.append(p)
        else:
            unsettled.append(dot)
    kept = [d for d in unsettled if place[d] in set(not_in_rev_b)]
    expect("LINE1 pads that are neither confirmed nor unconnected", sorted(unsettled), sorted(kept))

    # A group joins a plane only if it touches confirmed pads of that plane and nothing else.
    attached, left = {GROUND: {"topCopper": [], "bottomCopper": []}, V5: {"topCopper": [], "bottomCopper": []}}, collections.Counter()
    verdict = {}
    nc = {p["_DOT"] for p in unconnected}
    for group in size:
        nets = {"ground" if canonical.get(line) == GROUND else canonical.get(line, line) for line in contacts[group]}
        nets |= {("ground" if dot in confirmed else "unconnected" if dot in nc else "unsettled") if pad_by_id[dot]["_LINE"] == GROUND
                 else canonical.get(pad_by_id[dot]["_LINE"], pad_by_id[dot]["_LINE"]) for dot in pads_in[group]}
        if "ground" in nets and nets <= {"ground", "unsettled"}:
            verdict[group] = GROUND
        elif nets == {V5}:
            verdict[group] = V5
        elif nets == {"unconnected"}:
            verdict[group] = "the pads of unconnected pins"
        elif not nets:
            verdict[group] = "copper that touches no pad and no listed copper"
        elif nets <= {"unsettled"}:
            verdict[group] = "copper that touches only ground pads not confirmed by the Rev B plane"
        else:
            verdict[group] = "copper that touches more than one net, or a net that is not a plane"
    for ident in unlisted:
        what = verdict[groups.find(ident)]
        if what in attached:
            attached[what]["topCopper" if shapes[ident][1] == "layer_top" else "bottomCopper"].append(ident)
        else:
            left[what] += 1
    expect("unlisted copper left out", dict(left), EXPECTED_LEFT)
    for fields in attached.values():
        for ids in fields.values():
            ids.sort()

    # Unconnected pads. The top and bottom pads of one plated hole are one endpoint.
    shared = collections.defaultdict(list)
    for p in unconnected:
        shared[place[p["_DOT"]] if place[p["_DOT"]] in holes else p["_DOT"]].append(p)
    trace_of, endpoints = {}, []
    for rows in shared.values():
        rows.sort(key=lambda p: (p["_LAYER"] != "TOP", p["_DOT"]))
        first = rows[0]
        trace = NULL_PAD + first["_DOT"]
        trace_of.update({p["_DOT"]: trace for p in rows})
        endpoints.append({"trace": trace, "component": first["_NAME"], "pin": first["_PININFO"], "hole": len(rows) > 1,
                          "sourceSignal": good(first["_SIGNAL"]), "layers": [p["_LAYER"] for p in rows], "padIds": [p["_DOT"] for p in rows]})
    endpoints.sort(key=lambda e: (e["component"] == "Via", e["component"], [int(n) for n in re.findall(r"^\d+", e["pin"])], e["padIds"]))
    expect("holes of unconnected pads", all(e["hole"] == (place[e["padIds"][0]] in holes) and len(e["padIds"]) < 3 for e in endpoints), True)
    for e in endpoints:
        line_data[e["trace"]] = {field: [] for field in GEOM}

    # Single pads that carry another line's label but have no track. They are reported, not joined.
    for line, (main_line, label) in STRAYS.items():
        rows = pads_by_line[line]
        expect(line, (len(rows), rows[0]["_SIGNAL"], bool(line_data[line]["topCopper"] or line_data[line]["bottomCopper"])), (1, label, False))
        expect("label on " + main_line, label in labels[main_line], True)
    for line in RETIRED_VIAS:
        expect(line, [(p["_NAME"], place[p["_DOT"]] in not_in_rev_b) for p in pads_by_line[line]], [("Via", True)] * 2)
    buster = [p for p in pads if p["_NAME"] == "U700" and p["_PININFO"].startswith("11 ")]
    expect("U700 pin 11", [p["_LINE"] for p in buster], [BUSTER_LINE])

    # Locator2: every net is compared, and only the listed differences are allowed.
    snapshot = matcher.load_snapshot(root / LOCATOR2_SNAPSHOT, LOCATOR2_JSON_SHA256)
    match = matcher.match_pads(pads, matcher.svg_pad_positions(svg_root), snapshot)
    no_hole = {d for d in match["unmatchedPads"] if place[d] in not_in_rev_b}
    expect("pads not matched to Locator2", (len(no_hole), sorted(set(match["unmatchedPads"]) - no_hole)), (14, LOCATOR2_UNMATCHED))
    net_of, net_names = match["nets"], snapshot["names"]
    trace = lambda p: trace_of.get(p["_DOT"], p["_LINE"])
    net_here = lambda p: canonical.get(trace(p), trace(p))
    here, there = collections.defaultdict(collections.Counter), collections.defaultdict(set)
    for p in pads:
        if p["_DOT"] in net_of:
            here[net_here(p)][net_of[p["_DOT"]]] += 1
            there[net_of[p["_DOT"]]].add(net_here(p))
    expect("nets that Locator2 splits", {n: len(c) for n, c in here.items() if len(c) > 1}, {n: v[0] for n, v in EXPECTED_SPLIT.items()})
    mixed = {net_names.get(str(n), str(n)): nets for n, nets in there.items() if len(nets) > 1}
    on_ground = sum(n.startswith(NULL_PAD) for n in mixed.get("GND", ()))
    expect("nets that Locator2 joins", ({k: sorted(n for n in v if not n.startswith(NULL_PAD)) for k, v in mixed.items()}, on_ground),
           ({"GND": [GROUND], "_CCS": ["LINE776", BUSTER_LINE]}, LOCATOR2_GROUNDED_PADS))

    # Component index: one part listed under another's name, and 11 parts that have pads but no COMPONENT row.
    components = [dict(c) for c in source_components]
    twins = [c for c in components if c["ID"] == "C456"]
    pads_of = lambda ref: [place[p["_DOT"]] for p in pads if p["_NAME"] == ref]
    outline_gap = lambda c, ref: min(math.dist(q, xy) for i in csv(c["FINGER"]) for q in points(by_id[i].attrib["d"]) for xy in pads_of(ref))
    expect("rows named C456", len(twins), 2)
    renamed = min(twins, key=lambda c: outline_gap(c, "C456B"))
    expect("C456 and C456B outlines", [round(outline_gap(c, r)) < 20 < round(outline_gap(c, o)) for c, r, o in
                                       ((renamed, "C456B", "C456"), (next(c for c in twins if c is not renamed), "C456", "C456B"))], [True, True])
    renamed["ID"] = "C456B"
    known = {c["ID"] for c in components}
    supplements = []
    for ref in sorted({p["_NAME"] for p in pads} - known - {"Via"}):
        rows = [p for p in pads if p["_NAME"] == ref]
        described = {p["_PARTVALUE"] for p in rows}
        if ref == "CN350":
            expect("descriptions of CN350", described, {"DB25F", "PIN"})
            described = {"DB25F"}
        (label,), sides_used = described, {p["_LAYER"] for p in rows}
        fingerprints = {p["_FINGER"] for p in rows}
        item = {"LAYER": sides_used.pop() if len(sides_used) == 1 else "BOTH", "ID": ref, "COMPONENT": label,
                "PART_VALUE": label.split(" ", 1)[1] if label.startswith("Resistor ") else "", "FINGER": fingerprints.pop() if len(fingerprints) == 1 else ""}
        components.append(item)
        supplements.append({"id": ref, "layer": item["LAYER"], "type": label, "padRecords": len(rows), "footprint": bool(item["FINGER"])})
    components.sort(key=lambda c: c["ID"])
    named_pads = {p["_NAME"] for p in pads}
    without_pads = sorted(c["ID"] for c in components if c["ID"] not in named_pads)

    no_copper = {line: rows for line, rows in pads_by_line.items()
                 if line != GROUND and not line_data[line]["topCopper"] and not line_data[line]["bottomCopper"]}
    listed_pads = {i for g in line_data.values() for f in ("topPadTargets", "bottomPadTargets") for i in g[f]}
    count_net = collections.Counter(net_here(p) for p in pads)
    counts = {"components": len(source_components), "pads": len(pads), "padsTop": layers["TOP"], "padsBottom": layers["BOT"],
              "vias": sum(p["_NAME"] == "Via" for p in pads), "lines": len(source_lines), "svgElementsWithIds": len(by_id),
              "groundRecords": len(pads_by_line[GROUND]), "clickTargetsWithoutRecord": len(clicks_without_record),
              "outerCopperShapes": len(shapes), "unlistedOuterCopper": len(unlisted),
              "groundCopperAttached": sum(map(len, attached[GROUND].values())), "supplyCopperAttached": sum(map(len, attached[V5].values())),
              "unconnectedRecords": len(unconnected), "unconnectedPads": len(endpoints), "unconnectedNamed": sum(e["component"] != "Via" for e in endpoints),
              "linesWithoutCopper": len(no_copper), "padsNotInLineLists": len(set(pad_by_id) - listed_pads), "componentsShown": len(components),
              "holesNotInRevB": len(not_in_rev_b), "groundShown": count_net[GROUND], "supplyShown": count_net[V5],
              "avidShown": count_net[AVID], "audioShown": count_net[AUDIO]}
    expect("counts", counts, COUNTS)

    # The 14 LINE1 pads that a ground stub also lists.
    allowances = {}
    for line, fields in line_data.items():
        for dot in fields["topPadTargets"] + fields["bottomPadTargets"]:
            p = pad_by_id.get(dot)
            if p and p["_LINE"] != line:
                expect("line that lists a pad of another", (p["_LINE"], canonical.get(line)), (GROUND, GROUND))
                allowances[line + ":" + dot] = ("%s pin %s. FULL_SET puts it on LINE1 (GROUND), but %s, the short track from it to a via, also lists it. "
                                                "The via joins the ground plane, and the adapter joins %s to GROUND." % (p["_NAME"], p["_PININFO"].split(" ")[0], line, line))
    expect("connectivity allowances", len(allowances), 14)
    allowances = dict(sorted(allowances.items(), key=lambda x: line_sort(x[0].split(":")[0])))

    stubs = sorted({key.split(":")[0] for key in allowances}, key=line_sort)
    planes_text = "The source has no inner planes, so the inner planes of the Rev B Gerber set decide which lines join it. "
    caution = "The inner copper is not drawn. This grouping is for navigation and does not establish physical continuity."
    number = lambda n: format(n, ",")
    notes = [
        {"net": GROUND, "title": "%d short source lines join GROUND." % len(members[GROUND]),
         "text": "%d are tracks from ground pads to vias, %d are vias and short tracks without a signal name, and 2 are the pins labelled VIDEO "
                 "(U460 pin 26 and J500 pin 1), which the schematic grounds. Their vias join the ground plane of the Rev B Gerber set."
                 % (len(stubs), len(members[GROUND]) - len(stubs) - 2)},
        {"net": GROUND, "title": "%d pads that the source records on GROUND are shown as not connected." % len(endpoints),
         "text": "Nothing in the artwork joins them, and the ground plane has clearance around their holes. Locator2 has %d of them on ground, "
                 "because its ground plane was changed to follow the source." % on_ground},
        {"net": GROUND, "title": "The ground copper on the outer layers belongs to no line in the source.",
         "text": "%s of its shapes are shown on GROUND, because they touch confirmed ground pads and no other net. The rest cannot be selected."
                 % number(counts["groundCopperAttached"])},
        {"net": V5, "title": "Plane net assembled from %d source LINE fragments." % len(members[V5]),
         "text": planes_text + "%d of the lines carry the source label +5V. " % (len(members[V5]) - len(EXPECTED_UNLABELLED[V5])) + caution},
        {"net": V5, "title": "%s is recorded as _CWE in the source." % CWE_LINE,
         "text": "It is one unnamed pad and its via. The via joins the +5V plane of the Rev B Gerber set, and nothing joins it to the rest of _CWE "
                 "(LINE673). Locator2 keeps it on its own."},
        {"net": AVID, "title": "Plane net assembled from %d source LINE fragments." % len(members[AVID]),
         "text": planes_text + "+AVID has a separate area in the +5V plane. " + caution},
        {"net": AUDIO, "title": "Plane net assembled from %d source LINE fragments." % len(members[AUDIO]),
         "text": planes_text + "AUDIO is the audio ground. It has two separate areas in the ground plane, joined to each other by LINE151, and nothing "
                 "in the artwork joins them to GROUND. " + caution},
        {"net": BUSTER_LINE, "title": "On Rev B boards, U700 pin 11 is wired to _CCS instead.",
         "text": "This source, marked Rev 2, joins the pin to _DSACK0 by a short track and a via. The Rev B Gerber set and schematic join it to _CCS. "
                 "Check which one a real board has before tracing a fault here."},
    ]
    notes += [{"net": line, "title": "This single pad has no track.",
               "text": "The source labels it %s, like %s, but nothing in the artwork joins them, so it is shown on its own." % (label, main_line)}
              for line, (main_line, label) in STRAYS.items()]
    notes += [{"net": line, "title": "This via is not in the Rev B drill file.",
               "text": "It has no signal name. The source draws it inside ground copper but gives it a line of its own, so it is not joined to GROUND."}
              for line in RETIRED_VIAS]
    part_names = lambda rows: sorted({p["_NAME"] + (" pin " + p["_PININFO"].split(" ")[0] if p["_PININFO"] else "") for p in rows if p["_NAME"] != "Via"})
    describe = lambda net: label_of.get(net) or next((x for x in (good(p["_SIGNAL"]) for p in pads_by_line.get(net, [])) if x), "")
    qa = {
        "source": {"repository": "MrClump/Amiga-PCB-explorer-Custom", "commit": SOURCE_COMMIT, "path": "db/A4000D_REV2.7z",
                   "gitBlob": SOURCE_BLOB, "archive": ARCHIVE, "archiveSha256": ARCHIVE_SHA256, "sqlSha256": SQL_SHA256},
        "revB": {"repository": "MrClump/Amiga-4000D-Rev-B", "commit": PLANES_COMMIT, "folder": PLANES_FOLDER, "sha256": PLANES_SHA256,
                 "holes": len(holes), "holesNotInRevB": [list(h) for h in not_in_rev_b]},
        "counts": counts,
        "netNotes": notes,
        "unconnected": endpoints,
        "groundLines": {"stubs": stubs, "video": VIDEO_LINES, "unnamed": [x for x in members[GROUND] if x not in stubs and x not in VIDEO_LINES]},
        "planeNets": [{"id": net, "name": PLANE_NAMES[net], "lines": members[net], "unlabelled": EXPECTED_UNLABELLED[net],
                       "padRecords": count_net[net]} for net in (V5, AVID, AUDIO)],
        "unlistedCopper": [{"what": what, "shapes": n} for what, n in left.most_common()],
        "groundLabels": dict(collections.Counter(good(p["_SIGNAL"]) or "(blank)" for p in pads_by_line[GROUND] if p["_DOT"] not in trace_of).most_common()),
        "innerLayerArtwork": matcher.inner_layer_artwork(
            svg_root, {k: v for k, v in line_data.items() if not k.startswith(NULL_PAD)}, EXPECTED_INNER_LAYER_LINES),
        "clickTargetsWithoutRecord": clicks_without_record,
        "linesWithoutCopper": [{"lineId": line, "padRecords": len(rows), "signal": describe(line), "parts": part_names(rows)}
                               for line, rows in sorted(no_copper.items(), key=lambda x: line_sort(x[0]))],
        "componentSupplements": supplements,
        "partCorrections": [{"id": "C456B", "sourceName": "C456", "type": renamed["COMPONENT"]}],
        "componentsWithoutPads": without_pads,
        "locator2": {"snapshot": LOCATOR2_SNAPSHOT, "jsonSha256": LOCATOR2_JSON_SHA256, "matchedPads": match["matchedPads"],
                     "unmatchedPads": len(match["unmatchedPads"]), "unmatchedVias": len(no_hole), "fitPins": match["fitPins"],
                     "medianResidualMm": round(match["fitMedianResidualMm"], 4), "furthestMatchMm": round(match["maxMatchDistanceMm"], 4),
                     "split": [{"net": n, "name": describe(n), "pieces": pieces, "reason": reason} for n, (pieces, reason) in EXPECTED_SPLIT.items()],
                     "joined": [{"net": GROUND, "with": "%d pads shown here as not connected" % on_ground, "reason": PATCHED},
                                {"net": "LINE776", "with": BUSTER_LINE + " (U700 pin 11)", "reason": "Rev B wires this pin to _CCS. This source wires it to _DSACK0."}]},
    }

    out = root / "data" / BOARD_ID
    out.mkdir(parents=True, exist_ok=True)

    def write(name, comment, variable, value):
        (out / name).write_text("// Amiga 4000D Rev 2 " + comment + ".\nconst " + variable + " = " + json.dumps(
            value, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8", newline="\n")
    empty = {field: [] for field in GEOM}
    line_data[POUR] = {**empty, **attached[GROUND]}
    line_data[V5] = {**empty, **attached[V5]}
    write("board.js", "SVG artwork, as in the source with its closing tag added", "SVG_MARKUP", svg)
    write("pads.js", "source pad and via records", "FULL_SET", pads)
    write("traces.js", "source trace geometry records, with the unlisted copper that was placed", "LINE_DATA", line_data)
    write("components.js", "component index with documented supplements", "COMPONENTS", components)
    write("qa.js", "source-data diagnostics", "QA_DATA", qa)

    dump = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    adapter = ADAPTER
    for key, value in {
        "ALLOWANCES": dump({"padLineMismatches": allowances}), "VIEWBOX": dump(VIEW_BOX), "CLIP": OUTLINE, "MARGIN": str(MARGIN),
        "GROUND": dump(members[GROUND] + [POUR]),
    }.items():
        expect("placeholder " + key, adapter.count("__" + key + "__"), 1)
        adapter = adapter.replace("__" + key + "__", value)
    (out / "adapter.js").write_text(built_in_circuits.add(probe_points.add(port_pins.add(adapter, "a4000d-rev2"), "a4000d-rev2"), "a4000d-rev2"), encoding="utf-8", newline="\n")
    print(json.dumps(counts, indent=1))
    print("Amiga 4000D Rev 2 package generated.")


def good(label):
    return "" if label in ("", "null", "-", "unknown", ",") else label


def outline_path(pts):
    out, (x, y) = ["M%g %g" % pts[0]], pts[0]
    for nx, ny in pts[1:-1]:
        out.append("V%g" % round(ny, 1) if abs(nx - x) < 1e-6 else "H%g" % round(nx, 1))
        x, y = nx, ny
    return " ".join(out) + " Z"


ADAPTER = r"""// Amiga 4000D Rev 2 adapter, generated by scripts/build_a4000d_rev2.py. Source conventions stay in this package.
const PAD_LINE_INTEGRITY = {"aliases":{},"nullCopperLines":[]};
const CONNECTIVITY_ALLOWANCES = __ALLOWANCES__;
(function(){
 const manifest={
  id:'a4000d-rev2',name:'Amiga 4000D',revision:'Rev 2',
  title:'Amiga PCB Workbench — Amiga 4000D Rev 2',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 4000D Rev 2 PCB',versionLabel:'A4000D REV 2',
  // The outline is the source's own board-edge line; the fit view is its bounding box plus 10 units.
  viewBox:__VIEWBOX__,viewBoxRevision:3,
  // Turned a quarter clockwise from the source, so CN651 is along the bottom on both sides.
  rotation:90,
  viewportClip:{d:'__CLIP__',margin:__MARGIN__},
  defaultSide:'TOP',defaultTheme:'green',
  geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],
  selectableGeometryFields:['topCopper','bottomCopper'],
  layerToSide:{TOP:'TOP',BOT:'BOT'},
  svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_CLT:true,layer_CLB:false,layer_CPT:true,layer_CPB:false,layer_all:true}},
   BOT:{button:'back',label:'Bottom',mirrored:true,groups:{layer_top:false,layer_bot:true,layer_CLT:false,layer_CLB:true,layer_CPT:false,layer_CPB:true,layer_all:true}}
  },
  themes:['green','black','white'],
  dataQualityReport:{script:'js/data-quality/data-quality-a4000d-rev2.js',title:'Amiga 4000D Rev 2 — Data Quality Report',subtitle:'Source database coverage and import diagnostics'}
 };
 // Issue #31: pads that the source records on GROUND although nothing joins them. The source line is kept as
 // sourceTraceId and its label as sourceSignal; QA_DATA.unconnected lists each one.
 const UNCONNECTED=new Map(QA_DATA.unconnected.flatMap(e=>e.padIds.map(id=>[id,e])));
 const ENDPOINTS=new Map(QA_DATA.unconnected.map(e=>[e.trace,e]));
 const NULL_PAD='NULL_PAD:',GROUND_LINE='LINE1',NET_NAMES=Object.fromEntries(QA_DATA.planeNets.map(n=>[n.id,n.name]));
 // Lines that join GROUND, with the outer ground copper that no source line lists, and the plane nets' lines.
 const CANONICAL=new Map(__GROUND__.map(line=>[line,GROUND_LINE]).concat(QA_DATA.planeNets.flatMap(n=>n.lines.map(line=>[line,n.id]))));
 const canonicalTraceId=id=>CANONICAL.get(id)||id;
 const members=new Map();
 for(const [line,net] of CANONICAL)members.set(net,(members.get(net)||[net]).concat(line));
 const relatedTraceIds=id=>{const net=canonicalTraceId(id);return members.get(net)||[net];};
 const pads=FULL_SET.map(r=>{
  const end=UNCONNECTED.get(r._DOT);
  return {id:r._DOT,traceId:end?end.trace:r._LINE,sourceTraceId:r._LINE,name:r._NAME,value:r._PARTVALUE,
   pinInfo:r._PININFO,layer:r._LAYER,signal:end?'N/C':r._SIGNAL,signalLabel:end?'N/C':r.SIGNAL_LINE,sourceSignal:r._SIGNAL};
 });
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 // A plane net has no tracks of its own: its LINE fragments supply them.
 const traces=Object.assign(Object.fromEntries(QA_DATA.planeNets.map(n=>[n.id,Object.fromEntries(manifest.geometryFields.map(f=>[f,[]]))])),LINE_DATA);
 const isGroundLine=id=>canonicalTraceId(id)===GROUND_LINE;
 const isUnconnectedTrace=id=>String(id).startsWith(NULL_PAD);
 const unconnectedTraceLabel=()=>'Nothing joins this pad in the artwork';
 const good=s=>s&&s!=='null'&&s!=='-'&&s!==','&&s!=='unknown'?s:'';
 const signalName=row=>{
  if(!row)return 'Unlabelled net';
  const net=canonicalTraceId(row.traceId);
  return net===GROUND_LINE?'GROUND':NET_NAMES[net]||good(row.signalLabel)||good(row.signal)||'Unlabelled net';
 };
 // Source-derived text is escaped before it joins the warning HTML (issue #129).
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const noCopper=new Set(QA_DATA.linesWithoutCopper.map(x=>x.lineId));
 function traceWarnings(id){
  if(isUnconnectedTrace(id)){
   const end=ENDPOINTS.get(id)||{};
   return ['<li><strong>Not connected (N/C).</strong> No track or via joins this pad, and '+(end.hole?'the inner planes of the Rev B Gerber set have clearance around its hole':'it has no hole')+'. The source records it on GROUND, '+(end.sourceSignal?'with the signal name '+esc(end.sourceSignal):'with no signal name')+'.</li>'];
  }
  const net=canonicalTraceId(id),out=[];
  // Issue #71: the app hides inner-layer artwork, so a net that uses it says so. The builder lists the lines.
  if(relatedTraceIds(net).some(line=>QA_DATA.innerLayerArtwork.lines[line]))out.push('<li>Part of this connection is on an inner layer, which is not shown.</li>');
  for(const note of QA_DATA.netNotes)if(note.net===net)out.push('<li><strong>'+esc(note.title)+'</strong> '+esc(note.text)+'</li>');
  if(noCopper.has(net))out.push('<li><strong>No top- or bottom-copper tracks are recorded.</strong> This source limitation does not establish a physical open circuit.</li>');
  return out;
 }
 // CN450 is the RGB video port. The source numbers its pins but does not name them; the names,
 // in pin order from 1, are recorded in docs/provenance/RGB_VIDEO_PORT.md.
 const RGB_PINS=['_XCLK','_XCLKEN','RED','GREEN','BLUE','DI','DB','DG','DR','_CSYNC','_HSYNC','_VSYNC','GNDRTN','_ZD','_C1','GND','GND','GND','GND','GND','-5V','+12V','+5V'];
 const sourceName=v=>!!v&&!['null','-','unknown'].includes(v)&&!/^N\$/.test(v);
 const namedNets=new Set(pads.filter(p=>sourceName(p.signalLabel)||sourceName(p.signal)).map(p=>p.traceId)),rgbNets=new Map();
 for(const p of pads){
  const pin=p.name==='CN450'&&String(p.pinInfo).match(/^((?:pin)?(\d+))(?!\d)/),name=pin&&RGB_PINS[pin[2]-1];
  if(!name)continue;
  p.pinInfo=pin[1]+' ('+name+')';
  if(!isGroundLine(p.traceId)&&!namedNets.has(p.traceId))rgbNets.set(p.traceId,name);
 }
 for(const p of pads){const name=rgbNets.get(p.traceId);if(name)p.signal=p.signalLabel=name;}
 const rgbNote=id=>rgbNets.has(id)?['<li><strong>The source does not name this connection.</strong> The name is that of the RGB video port pin it reaches.</li>']:[];
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,isUnconnectedTrace,unconnectedTraceLabel,signalName,traceWarnings:(...args)=>[...rgbNote(args[0]),...traceWarnings(...args)]};
})();
"""


if __name__ == "__main__":
    main()
