#!/usr/bin/env python3
"""Build the Amiga 1200 Rev 2B package from the committed, checksum-pinned SQL source (issue #28).

Reads two committed files and needs no network:

- docs/provenance/A1200_REV2B.7z, the AmigaPCB database dump;
- docs/provenance/locator2/a1200-rev-2b.geometry.json.xz, a Locator2 snapshot used as a second source.

Source records are never rewritten. Corrections the owner approved on issue #28 are generated into the
adapter, listed in QA_DATA, and explained in docs/provenance/A1200_REV2B_SOURCE.md. The build stops if the
source, the snapshot, or any recorded count, correction or disagreement changes.
"""
import collections
import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import cd32_plane_nets as matcher  # noqa: E402  (shared Locator2 matcher and plane resolver)
import port_pins  # noqa: E402  (names of the port pins, issue #300)
import built_in_circuits  # noqa: E402  (the saved circuits every copy has, issue #371)
import probe_points  # noqa: E402  (where to hold a probe, issue #283)
import source_archive  # noqa: E402  (guarded source-archive extraction, issue #128)
from build_a1200_rev1d1 import COLS, GEOM, csv, line_sort, parse  # noqa: E402  (same source format)

BOARD_ID = "a1200-rev2b"
ARCHIVE = "docs/provenance/A1200_REV2B.7z"
ARCHIVE_SHA256 = "ecf4677824eca05e4bcd1c1ea32664de6c124781d5d1084b148ec6adef5a63d0"
SQL_SHA256 = "2af981d340c72c52f215cf52cf6e6eaf7dde5ded648205738220a28490166815"
SOURCE_COMMIT = "99438780fec17db029e924e88ed57f86008120b5"
SOURCE_BLOB = "43cc054ded97acfd4d01ad22be08d25962438595"
LOCATOR2_SNAPSHOT = "docs/provenance/locator2/a1200-rev-2b.geometry.json.xz"
LOCATOR2_JSON_SHA256 = "b41081891ec456dcb5100123948d95872f0816b89b2c0d6c1e9d425998bfe834"

# The board edge, from the source's own edge lines (stroke width 20). The builder checks every edge.
OUTLINE = [(50, 108.8), (3103, 108.8), (3103, 904.4), (2830, 904.4), (2830, 697.2), (1984, 697.2), (1984, 753),
           (2054, 753), (2054, 1261.2), (1984, 1261.2), (1984, 1273), (2054, 1273), (2054, 1531.4),
           (1984, 1531.4), (1984, 1548.8), (50, 1548.8)]
MARGIN = 50
FIT_MARGIN = 10  # round the outline in the fit view (issue #313)

GROUND = "LINE1"
MAIN_VCC = "PLANE:VCC"
NULL_PAD = "NULL_PAD:"
FINGER_PREFIXES = ("click_TOP_CONNT", "click_BOT_CONNB")
PLANES = {MAIN_VCC: {"name": "VCC", "locator2Net": 14, "labels": ["VCC"]}}
EXPECTED_LABELLED_VCC_LINES = 169
EXPECTED_VCC_CONFLICTS = ["LINE34", "LINE639"]
FB401_LINE = "LINE639"
FB401_NAME = "VCC (after FB401)"
EXPECTED_INNER_LAYER_LINES = 26

# Trapdoor connector P1: 30 of the 149 finger records are on a net that does not match their copper.
VCC_PINS = [10, 20, 30, 40, 50, 60, 70, 80, 102, 120, 140]
SIGNAL_PINS = {91: ("LINE589", "_AS"), 135: ("LINE842", "_ZORRO")}
NC_PINS = [1, 2, 3, 4, 5, 6, 7, 8, 84, 87, 88, 95, 107, 108, 109, 110, 113]
MISSING_PIN = "click_TOP_CONNT150"
MONO_VIA = ("click_TOP_7896", "click_BOT_14043")
MONO_LINE = "LINE768"
U30_VIA = ("click_TOP_8084", "click_BOT_14231")
R205_LINE = "LINE903"
C2A_LINE = "LINE141"
# One part whose description ran into its name in the source. The source writes ohms with U+2126.
MALFORMED_NAME = "R954C Resistor 1k\u2126 Pin"
R954C = {"name": "R954C", "type": "Resistor 1k\u2126", "value": "1k\u2126", "pads": ["click_TOP_5900", "click_TOP_5905"]}

COUNTS = {"components": 704, "pads": 8146, "padsTop": 4640, "padsBottom": 3506, "lines": 938, "svgElementsWithIds": 54147,
          "groundRecords": 1193, "clickTargetsWithoutRecord": 39, "outerCopperShapes": 24293, "unlistedOuterCopper": 1177,
          "componentGaps": 25, "componentFootprintsWithoutArtwork": 5}

# Where Locator2 and this package differ, checked on every build. Reasons are shown in the data-quality report.
INNER = "Part of the net runs on an inner layer. The snapshot lacks that copper, so it sees separate pieces."
EDGE = "Thin board-edge marks cross the connector fingers in the snapshot's artwork and join neighbouring pins. The source and the schematic keep them apart."
CUT = "The snapshot's artwork has a small cut at a via, which separates copper that the source artwork joins."
GROUND_PIECES = "The snapshot sees ground vias and copper islands that it cannot trace to the main ground plane as separate nets."
EXPECTED_SPLIT = {
    GROUND: GROUND_PIECES, FB401_LINE: INNER, "LINE599": INNER, "LINE542": INNER, MAIN_VCC: CUT, MONO_LINE: CUT,
    "LINE848": CUT, "LINE646": EDGE, "LINE529": EDGE, "LINE269": EDGE, "LINE539": EDGE, "LINE582": EDGE,
    **{line: INNER for line in ("LINE244", "LINE300", "LINE408", "LINE537", "LINE618", "LINE638", "LINE645", "LINE682",
                                "LINE687", "LINE692", "LINE701", "LINE716", "LINE751", "LINE805", "LINE833", "LINE835",
                                "LINE849", "LINE886", "LINE906", "LINE934", "LINE935", "LINE942", "LINE946")},
}
# Locator2 nets that hold pads of more than one net here: the edge-mark pins, the two cut or moved vias,
# and the unconnected fingers 1 and 3, and 2 and 4, which the edge marks also join.
EXPECTED_JOINED = {
    ("LINE1", "LINE698"): EDGE, ("LINE269", "LINE571"): EDGE, ("LINE277", "LINE529"): EDGE, ("LINE539", "LINE599"): EDGE,
    ("LINE542", "LINE582"): EDGE, ("LINE646", MAIN_VCC): EDGE, (NULL_PAD + "click_BOT_CONNB1", NULL_PAD + "click_BOT_CONNB3"): EDGE,
    (NULL_PAD + "click_TOP_CONNT2", NULL_PAD + "click_TOP_CONNT4"): EDGE,
    (GROUND, MAIN_VCC): "The snapshot follows the source and has the via near U30 on ground.",
}

ALLOWANCES = {"padLineMismatches": {
    "LINE768:click_TOP_7896": "The via beside C214 (top). FULL_SET puts it on LINE1 (GROUND), but LINE768 (MONO) lists it, and the "
        "only tracks that touch it, on both sides, are LINE768's. The adapter shows it on LINE768.",
    "LINE768:click_BOT_14043": "The bottom record of the same via beside C214. The adapter shows it on LINE768 (MONO).",
    "LINE903:click_BOT_13182": "R652 pin 2, which FULL_SET puts on LINE1 (GROUND). LINE903 also lists it, and both lines list the same "
        "two tracks, from R205 pin 1 to R656 and R652. The adapter joins LINE903 to GROUND.",
    "LINE903:click_BOT_13183": "R656 pin 2. The same shared tracks as R652 pin 2; the adapter joins LINE903 to GROUND.",
}}

pin_number = lambda pad: int(re.match(r"\s*(\d+)", pad["_PININFO"]).group(1))
points = lambda d: [(float(a), float(b)) for a, b in re.findall(r"(-?[\d.]+(?:e-?\d+)?)\s+(-?[\d.]+(?:e-?\d+)?)", d)]


def expect(what, got, wanted):
    if got != wanted:
        raise RuntimeError("Unexpected " + what + ": " + repr(got)[:1500] + ", expected " + repr(wanted)[:1500])


def groups_of(svg_root):
    """Every element with the ID of the layer group that holds it."""
    def walk(element, group):
        if element.tag.endswith("}g") and element.attrib.get("id"):
            group = element.attrib["id"]
        yield element, group
        for child in element:
            yield from walk(child, group)
    return list(walk(svg_root, None))


def check_outline(elements):
    """Every edge of OUTLINE must lie on board-edge lines in the source artwork."""
    segments = []
    for e, _ in elements:
        if e.tag.endswith("path") and e.attrib.get("class") == "board" and e.attrib.get("stroke-width") == "20":
            pts = points(e.attrib["d"])
            segments += list(zip(pts, pts[1:]))
    for p, q in zip(OUTLINE, OUTLINE[1:] + OUTLINE[:1]):
        axis = 1 if p[0] == q[0] else 0
        reach, end = min(p[axis], q[axis]), max(p[axis], q[axis])
        for a, b in sorted(tuple(sorted((s[axis], t[axis]))) for s, t in segments
                           if abs(s[1 - axis] - p[1 - axis]) < 1 and abs(t[1 - axis] - p[1 - axis]) < 1):
            if a <= reach + 1:
                reach = max(reach, b)
        if reach < end - 1:
            raise RuntimeError("Board edge not in the source artwork: " + repr((p, q)))


def outline_path():
    out, x, y = ["M%s %s" % OUTLINE[0]], *OUTLINE[0]
    for nx, ny in OUTLINE[1:]:
        out.append("H%s" % nx if ny == y else "V%s" % ny)
        x, y = nx, ny
    return " ".join(out) + " Z"


def tracks_at(elements, side, box, owners):
    """Lines that own a track ending inside, or running along, a box on one side, and the unlisted tracks there."""
    x0, y0, x1, y1 = box
    lines, unlisted = set(), 0
    for e, group in elements:
        if group != side or e.attrib.get("class") != "draw" or not e.tag.endswith("path"):
            continue
        pts = points(e.attrib["d"])
        if not any(x0 < x < x1 and y0 < y < y1 for x, y in (pts[0], pts[-1])) and \
                not any(abs(a[1] - b[1]) < .1 and y0 < a[1] < y1 and min(a[0], b[0]) < x0 + 5 and max(a[0], b[0]) > x1 - 5
                        for a, b in zip(pts, pts[1:])):
            continue
        if e.attrib["id"] in owners:
            lines |= owners[e.attrib["id"]]
        else:
            unlisted += 1
    return lines, unlisted


def box_of(element):
    a = element.attrib
    if "cx" in a:
        x, y, r = float(a["cx"]), float(a["cy"]), float(a["r"])
        return x - r, y - r, x + r, y + r
    x, y = float(a["x"]), float(a["y"])
    return x, y, x + float(a["width"]), y + float(a["height"])


def main():
    root = Path(__file__).resolve().parents[1]
    work = root / ".build" / BOARD_ID
    work.mkdir(parents=True, exist_ok=True)
    expect("source archive SHA-256", hashlib.sha256((root / ARCHIVE).read_bytes()).hexdigest(), ARCHIVE_SHA256)
    sql_bytes = source_archive.extract_sql(root / ARCHIVE, "A1200_REV2B.sql", work).read_bytes()
    expect("SQL SHA-256", hashlib.sha256(sql_bytes).hexdigest(), SQL_SHA256)
    sql = sql_bytes.decode("utf-8")
    tables = {name: parse(sql, name, columns) for name, columns in COLS.items()}
    source_components, pads, source_lines = tables["COMPONENT"], tables["FULL_SET"], tables["LINE"]

    # Artwork.
    raw = "\n".join(row["_LINE"] for row in tables["DATA_SVG"])
    svg = raw[raw.index("<svg"):raw.rindex("</svg>") + 6]
    svg_root = ET.fromstring(svg)
    expect("board revision", svg_root.attrib.get("pcbrev"), "A1200_REV2B")
    expect("artwork size", (svg_root.attrib.get("xx"), svg_root.attrib.get("yy")), ("3253.4", "1686"))
    elements = groups_of(svg_root)
    by_id = {e.attrib["id"]: e for e, _ in elements if "id" in e.attrib}
    expect("duplicate SVG IDs", sum("id" in e.attrib for e, _ in elements) - len(by_id), 0)
    check_outline(elements)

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
    expect("LINE0 geometry", any(line_data["LINE0"].values()), False)
    owners = collections.defaultdict(set)
    for line, fields in line_data.items():
        for field in ("topCopper", "bottomCopper", "topFlash", "bottomFlash", "topSolderMask", "bottomSolderMask"):
            for ident in fields[field]:
                owners[ident].add(line)
    shared = {ident: sorted(lines) for ident, lines in owners.items() if len(lines) > 1}
    expect("tracks listed by two lines", sorted(shared.values()), [[GROUND, R205_LINE]] * 2)
    outer = [e.attrib["id"] for e, group in elements
             if group in ("layer_top", "layer_bot") and e.attrib.get("class") == "draw"]
    listed = {i for g in line_data.values() for ids in g.values() for i in ids}
    clicks_without_record = sorted(i for i in by_id if i.startswith("click_") and i not in pad_by_id)
    layers = collections.Counter(p["_LAYER"] for p in pads)

    # Approved corrections, each checked against the artwork before it is used.
    fingers = {pin_number(p): p for p in pads if p["_NAME"] in ("P1A", "P1B")}
    expect("trapdoor pins", sorted(fingers), list(range(1, 150)))
    side = lambda p: "layer_top" if p["_LAYER"] == "TOP" else "layer_bot"
    at_pin = {n: tracks_at(elements, side(p), box_of(by_id[p["_DOT"]]), owners) for n, p in fingers.items()}
    wrong = {n: lines for n, (lines, _) in at_pin.items() if lines != {fingers[n]["_LINE"]}}
    expect("trapdoor pins whose copper is on another net", sorted(wrong), sorted(VCC_PINS + list(SIGNAL_PINS) + NC_PINS))
    joins, signals, corrections = {}, {}, []

    def correct(pad, trace, signal):
        joins[pad["_DOT"]], signals[pad["_DOT"]] = trace, signal
        corrections.append({"padId": pad["_DOT"], "component": pad["_NAME"], "pin": pad["_PININFO"], "layer": pad["_LAYER"],
                            "sourceLine": pad["_LINE"], "sourceSignal": pad["_SIGNAL"], "viewerTrace": trace, "net": signal})
    for n in VCC_PINS:
        (line,) = wrong[n]
        expect("signal labels on " + line, {p["_SIGNAL"] for p in pads_by_line[line]}, {"VCC"})
        expect("trapdoor pin %d record" % n, (fingers[n]["_LINE"], fingers[n]["_SIGNAL"]), (GROUND, "VCC"))
        correct(fingers[n], line, "VCC")
    for n, (line, signal) in SIGNAL_PINS.items():
        expect("copper at trapdoor pin %d" % n, wrong[n], {line})
        expect("signal labels on " + line, {p["_SIGNAL"] for p in pads_by_line[line]}, {signal})
        correct(fingers[n], line, signal)
    finger_length = 70
    for n in NC_PINS:
        expect("listed copper at trapdoor pin %d" % n, wrong[n], set())
        expect("trapdoor pin %d record" % n, (fingers[n]["_LINE"], fingers[n]["_SIGNAL"]), (GROUND, "null"))
        x0, y0, x1, y1 = box_of(by_id[fingers[n]["_DOT"]])
        touching = [points(e.attrib["d"]) for e, group in elements if group == side(fingers[n]) and e.tag.endswith("path")
                    and e.attrib.get("class") == "draw"
                    and any(x0 < x < x1 and y0 < y < y1 or abs(x - x0 - 1) < 1 and y0 < y < y1 for x, y in points(e.attrib["d"]))]
        own = [t for t in touching if len(t) == 2 and abs(abs(t[0][0] - t[1][0]) - finger_length) < .1]
        expect("copper at unconnected trapdoor pin %d" % n, (len(own), len(touching)), (1, 1))
        correct(fingers[n], NULL_PAD + fingers[n]["_DOT"], "N/C")
        line_data[NULL_PAD + fingers[n]["_DOT"]] = {field: [] for field in GEOM}
    for dot in MONO_VIA:
        expect("copper at " + dot, tracks_at(elements, side(pad_by_id[dot]), box_of(by_id[dot]), owners), ({MONO_LINE}, 0))
        correct(pad_by_id[dot], MONO_LINE, "MONO")
    for dot in U30_VIA:
        expect("copper at " + dot, tracks_at(elements, side(pad_by_id[dot]), box_of(by_id[dot]), owners), (set(), 0))
        expect("record of " + dot, (pad_by_id[dot]["_LINE"], pad_by_id[dot]["_SIGNAL"]), (GROUND, "null"))
        correct(pad_by_id[dot], MAIN_VCC, "VCC")
    expect(C2A_LINE + " pads", sorted(p["_NAME"] for p in pads_by_line[C2A_LINE]), ["C2A", "Via", "Via"])
    expect(R205_LINE + " pads", sorted(p["_NAME"] for p in pads_by_line[R205_LINE]), ["R205", "Via", "Via"])
    ferrites = {(p["_NAME"], pin_number(p)): p["_LINE"] for p in pads if p["_NAME"] in ("FB401A", "FB401B")}
    expect("FB401 pins", ferrites, {("FB401A", 1): "LINE435", ("FB401A", 2): FB401_LINE,
                                    ("FB401B", 1): "LINE846", ("FB401B", 2): FB401_LINE})
    malformed = [p["_DOT"] for p in pads if p["_NAME"] == MALFORMED_NAME]
    expect("pads of the malformed part name", sorted(malformed), sorted(R954C["pads"]))
    expect("pin 150", (MISSING_PIN in clicks_without_record,
                       tracks_at(elements, "layer_top", box_of(by_id[MISSING_PIN]), owners)[0]), (True, {"LINE542"}))

    # Locator2: pad matching, the VCC plane, and a full comparison.
    snapshot = matcher.load_snapshot(root / LOCATOR2_SNAPSHOT, LOCATOR2_JSON_SHA256)
    match = matcher.match_pads(pads, matcher.svg_pad_positions(svg_root, FINGER_PREFIXES), snapshot)
    expect("pads not matched to Locator2", match["unmatchedPads"], [])
    net_of, net_names = match["nets"], snapshot["names"]
    corrected = [dict(p, _LINE=joins.get(p["_DOT"], p["_LINE"])) for p in pads
                 if not joins.get(p["_DOT"], "").startswith((NULL_PAD, "PLANE:"))]
    resolved = matcher.resolve(corrected, line_data, net_of, net_names, PLANES, None)
    expect("VCC-labelled lines left out", sorted(c["line"] for c in resolved["conflicts"]), EXPECTED_VCC_CONFLICTS)
    vcc_lines = resolved["planes"][MAIN_VCC]["lines"]
    expect("VCC-labelled lines in the plane", len(vcc_lines), EXPECTED_LABELLED_VCC_LINES)
    vcc_lines = sorted(vcc_lines + [C2A_LINE], key=line_sort)
    canonical = {**{line: MAIN_VCC for line in vcc_lines}, R205_LINE: GROUND}

    def net_here(pad):
        trace = joins.get(pad["_DOT"], pad["_LINE"])
        return canonical.get(trace, trace)
    here, there = collections.defaultdict(collections.Counter), collections.defaultdict(set)
    for p in pads:
        here[net_here(p)][net_of[p["_DOT"]]] += 1
        there[net_of[p["_DOT"]]].add(net_here(p))
    expect("nets that Locator2 splits", sorted(n for n, c in here.items() if len(c) > 1), sorted(EXPECTED_SPLIT))
    expect("nets that Locator2 joins", sorted(tuple(sorted(s)) for s in there.values() if len(s) > 1),
           sorted(tuple(sorted(k)) for k in EXPECTED_JOINED))
    vcc_records = sum(net_here(p) == MAIN_VCC for p in pads)

    # Component index: 24 parts that have pads but no COMPONENT row, and R954C's blank row.
    components = [dict(c) for c in source_components]
    known = {c["ID"] for c in components}
    gaps = sorted({p["_NAME"] for p in pads} - known - {"Via"})
    supplements = []
    for ref in gaps:
        if ref == MALFORMED_NAME:
            continue
        rows = [p for p in pads if p["_NAME"] == ref]
        (label,), sides_used = {p["_PARTVALUE"] for p in rows}, {p["_LAYER"] for p in rows}
        fingerprints = {p["_FINGER"] for p in rows}
        value = "" if label == "Mounting hole" else label.split(" ", 1)[-1]
        item = {"LAYER": sides_used.pop() if len(sides_used) == 1 else "BOTH", "ID": ref, "COMPONENT": label,
                "PART_VALUE": value, "FINGER": fingerprints.pop() if len(fingerprints) == 1 else ""}
        components.append(item)
        supplements.append({"id": ref, "layer": item["LAYER"], "type": label, "padRecords": len(rows),
                            "footprint": bool(item["FINGER"])})
    (blank,) = [c for c in components if c["ID"] == R954C["name"]]
    expect("R954C row", (blank["COMPONENT"], blank["PART_VALUE"]), ("", ""))
    blank["COMPONENT"], blank["PART_VALUE"] = R954C["type"], R954C["value"]
    components.sort(key=lambda c: c["ID"])
    without_artwork = sorted(c["ID"] for c in source_components if any(i not in by_id for i in csv(c["FINGER"])))

    counts = {"components": len(source_components), "pads": len(pads), "padsTop": layers["TOP"], "padsBottom": layers["BOT"],
              "lines": len(source_lines), "svgElementsWithIds": len(by_id), "groundRecords": len(pads_by_line[GROUND]),
              "clickTargetsWithoutRecord": len(clicks_without_record), "outerCopperShapes": len(outer),
              "unlistedOuterCopper": sum(i not in listed for i in outer), "componentGaps": len(gaps),
              "componentFootprintsWithoutArtwork": len(without_artwork)}
    expect("source counts", counts, COUNTS)
    listed_pads = {i for g in line_data.values() for f in ("topPadTargets", "bottomPadTargets") for i in g[f]}
    no_copper = {line: rows for line, rows in pads_by_line.items()
                 if not line_data[line]["topCopper"] and not line_data[line]["bottomCopper"]}
    counts.update({"componentsShown": len(components), "vias": sum(p["_NAME"] == "Via" for p in pads),
                   "padCorrections": len(corrections), "linesWithoutCopper": len(no_copper),
                   "padsNotInLineLists": len(set(pad_by_id) - listed_pads), "vccLines": len(vcc_lines), "vccRecords": vcc_records})

    pins = lambda numbers: ", ".join(map(str, numbers))
    notes = [
        {"net": MAIN_VCC, "title": "Plane net assembled from %d source LINE fragments." % len(vcc_lines),
         "text": "The source has only a little of the inner copper, so it splits VCC into many pieces. %d of the lines carry the source "
                 "signal label VCC, checked pad by pad against a Locator2 netlist snapshot. The inner-layer copper is not drawn. This "
                 "grouping is for navigation and does not establish physical continuity." % EXPECTED_LABELLED_VCC_LINES},
        {"net": MAIN_VCC, "title": "%d trapdoor connector pins are recorded on GROUND in the source." % len(VCC_PINS),
         "text": "P1 pins " + pins(VCC_PINS) + " are labelled VCC and their copper belongs to VCC lines, so they are shown on VCC. "
                 "Locator2 and the A1200 schematic agree."},
        {"net": MAIN_VCC, "title": "C2A pin 2 joins VCC without a source label.",
         "text": "The inner VCC layer in Locator2's archive connects to its via (LINE141), and the schematic shows C2A as a supply "
                 "capacitor. Locator2's own net list leaves it out, because its artwork has a small cut at that via."},
        {"net": MAIN_VCC, "title": "The via above U30 (#8084, #14231) is recorded on GROUND in the source.",
         "text": "It has no signal name and no track. A via in the same place on the A1200 Rev 1D.1 is labelled VCC, and the inner VCC "
                 "layer in Locator2's archive connects to it. It is still to be checked on a real board (issue #113)."},
        {"net": GROUND, "title": "R205 pin 1 (LINE903) joins GROUND.",
         "text": "The source keeps it as a separate net, N$38134, but the same tracks run on to R656 pin 2 and R652 pin 2, which it has on "
                 "GROUND. The schematic shows all three pins grounded."},
        {"net": MONO_LINE, "title": "The via beside C214 (#7896, #14043) is recorded on GROUND in the source.",
         "text": "The only tracks that touch it, on both sides, are MONO, so it is shown on MONO."},
        {"net": "LINE589", "title": "Trapdoor connector pin 91 is recorded on _DS (LINE252) in the source.",
         "text": "Its copper belongs to _AS, so it is shown on _AS. Locator2 and the A1200 schematic agree."},
        {"net": "LINE842", "title": "Trapdoor connector pin 135 is recorded on _WIDE (LINE551) in the source.",
         "text": "Its copper belongs to _ZORRO, so it is shown on _ZORRO. Locator2 and the A1200 schematic agree."},
        {"net": FB401_LINE, "title": "This is the output side of ferrites FB401A and FB401B.",
         "text": "The source labels it VCC, like the main VCC net on their input side. It is kept separate, because a ferrite can fail open."},
        {"net": "LINE34", "title": "Not joined to the VCC plane net.",
         "text": "This single via carries the source label VCC, but a Locator2 netlist snapshot shows nothing connected to it, so it is "
                 "shown on its own."},
    ]
    signal_names = {MAIN_VCC: "VCC", FB401_LINE: FB401_NAME}
    describe = lambda net: "GROUND" if net == GROUND else signal_names.get(net) or next(
        (s for s in [p["_SIGNAL"] for p in pads_by_line.get(net, [])] if s and s != "null"), "")
    qa = {
        "source": {"repository": "MrClump/Amiga-PCB-explorer-Custom", "commit": SOURCE_COMMIT, "path": "db/A1200_REV2B.7z",
                   "gitBlob": SOURCE_BLOB, "archive": ARCHIVE, "archiveSha256": ARCHIVE_SHA256, "sqlSha256": SQL_SHA256},
        "counts": counts,
        "netNotes": notes,
        "padCorrections": corrections,
        "partCorrections": [{"id": R954C["name"], "sourceName": MALFORMED_NAME, "type": R954C["type"], "padIds": sorted(malformed)}],
        "planeNet": {"id": MAIN_VCC, "lines": vcc_lines, "labelledLines": EXPECTED_LABELLED_VCC_LINES, "padRecords": vcc_records},
        "groundLabels": dict(collections.Counter(p["_SIGNAL"] or "(blank)" for p in pads_by_line[GROUND]).most_common()),
        "innerLayerArtwork": matcher.inner_layer_artwork(
            svg_root, {k: v for k, v in line_data.items() if not k.startswith(NULL_PAD)}, EXPECTED_INNER_LAYER_LINES),
        "clickTargetsWithoutRecord": clicks_without_record,
        "pinWithoutRecord": {"component": "P1A", "pin": 150, "svgId": MISSING_PIN, "copperLine": "LINE542", "copperSignal": "-12V"},
        "sharedTracks": [{"geometryId": i, "lineIds": lines} for i, lines in sorted(shared.items())],
        "linesWithoutCopper": [{"lineId": line, "padRecords": len(rows), "signal": describe(line),
                                "parts": sorted({p["_NAME"] + (" pin " + p["_PININFO"].split(" ")[0].split("(")[0] if p["_PININFO"] else "")
                                                 for p in rows if p["_NAME"] != "Via"})}
                               for line, rows in sorted(no_copper.items(), key=lambda x: line_sort(x[0]))],
        "componentSupplements": supplements,
        "componentsWithoutArtwork": without_artwork,
        "locator2": {"snapshot": LOCATOR2_SNAPSHOT, "jsonSha256": LOCATOR2_JSON_SHA256, "matchedPads": match["matchedPads"],
                     "fitPins": match["fitPins"], "medianResidualMm": round(match["fitMedianResidualMm"], 4),
                     "furthestMatchMm": round(match["maxMatchDistanceMm"], 4),
                     "split": [{"net": n, "name": describe(n), "pieces": len(here[n]), "reason": EXPECTED_SPLIT[n]}
                               for n in sorted(EXPECTED_SPLIT, key=line_sort)],
                     "joined": [{"nets": list(k), "names": [describe(n) or "N/C" for n in k], "reason": reason}
                                for k, reason in EXPECTED_JOINED.items()]},
    }

    out = root / "data" / BOARD_ID
    out.mkdir(parents=True, exist_ok=True)

    def write(name, comment, variable, value):
        (out / name).write_text("// Amiga 1200 Rev 2B " + comment + ".\nconst " + variable + " = " + json.dumps(
            value, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    write("board.js", "SVG artwork, as in the source", "SVG_MARKUP", svg)
    write("pads.js", "source pad and via records", "FULL_SET", pads)
    write("traces.js", "source trace geometry records", "LINE_DATA", line_data)
    write("components.js", "component index with documented supplements", "COMPONENTS", components)
    write("qa.js", "source-data diagnostics", "QA_DATA", qa)

    xs, ys = [p[0] for p in OUTLINE], [p[1] for p in OUTLINE]
    view_box = {"x": min(xs) - FIT_MARGIN, "y": round(min(ys) - FIT_MARGIN, 1), "width": max(xs) - min(xs) + 2 * FIT_MARGIN,
                "height": round(max(ys) - min(ys) + 2 * FIT_MARGIN, 1)}
    dump = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    adapter = ADAPTER
    for key, value in {
        "ALLOWANCES": dump(ALLOWANCES), "VIEWBOX": dump(view_box), "CLIP": outline_path(), "MARGIN": str(MARGIN),
        "JOINS": dump({dot: [trace, signals[dot]] for dot, trace in joins.items()}),
        "NAMES": dump({dot: {"name": R954C["name"], "value": R954C["type"]} for dot in sorted(malformed)}),
        "FB401": dump({FB401_LINE: FB401_NAME}), "R205": dump({R205_LINE: GROUND}),
    }.items():
        expect("placeholder " + key, adapter.count("__" + key + "__"), 1)
        adapter = adapter.replace("__" + key + "__", value)
    (out / "adapter.js").write_text(built_in_circuits.add(probe_points.add(port_pins.add(adapter, "a1200-rev2b"), "a1200-rev2b"), "a1200-rev2b"), encoding="utf-8")
    print(json.dumps(counts, indent=1))
    print("Amiga 1200 Rev 2B package generated.")


ADAPTER = r"""// Amiga 1200 Rev 2B adapter, generated by scripts/build_a1200_rev2b.py. Source conventions stay in this package.
const PAD_LINE_INTEGRITY = {"aliases":{},"nullCopperLines":[]};
const CONNECTIVITY_ALLOWANCES = __ALLOWANCES__;
(function(){
 const manifest={
  id:'a1200-rev2b',name:'Amiga 1200',revision:'Rev 2B',
  title:'Amiga PCB Workbench — Amiga 1200 Rev 2B',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 1200 Rev 2B PCB',versionLabel:'A1200 REV 2B',
  // The outline follows the source's own board-edge lines; the fit view is its bounding box plus 10 units.
  viewBox:__VIEWBOX__,viewBoxRevision:2,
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
  dataQualityReport:{script:'js/data-quality/data-quality-a1200-rev2b.js',title:'Amiga 1200 Rev 2B — Data Quality Report',subtitle:'Source database coverage and import diagnostics'}
 };
 // Issue #28: pads whose source line does not match their copper, as [trace, net name]. The source line is kept
 // as sourceTraceId and its label as sourceSignal; QA_DATA.padCorrections lists each one, and netNotes says why.
 const JOINS=__JOINS__;
 // One part's description ran into its name in the source.
 const PARTS=__NAMES__;
 const NULL_PAD='NULL_PAD:',GROUND_LINE='LINE1',VCC=QA_DATA.planeNet.id,NET_NAMES=__FB401__;
 const CANONICAL=new Map(Object.entries(__R205__).concat(QA_DATA.planeNet.lines.map(line=>[line,VCC])));
 const canonicalTraceId=id=>CANONICAL.get(id)||id;
 const members=new Map();
 for(const [line,net] of CANONICAL)members.set(net,(members.get(net)||[net]).concat(line));
 const relatedTraceIds=id=>{const net=canonicalTraceId(id);return members.get(net)||[net];};
 const pads=FULL_SET.map(r=>{
  const join=JOINS[r._DOT],part=PARTS[r._DOT];
  return {id:r._DOT,traceId:join?join[0]:r._LINE,sourceTraceId:r._LINE,name:part?part.name:r._NAME,value:part?part.value:r._PARTVALUE,
   pinInfo:r._PININFO,layer:r._LAYER,signal:join?join[1]:r._SIGNAL,signalLabel:join?join[1]:r.SIGNAL_LINE,sourceSignal:r._SIGNAL};
 });
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 // The VCC plane net has no geometry of its own: its LINE fragments supply it.
 const traces=Object.assign({[VCC]:Object.fromEntries(manifest.geometryFields.map(f=>[f,[]]))},LINE_DATA);
 const isGroundLine=id=>canonicalTraceId(id)===GROUND_LINE;
 const isUnconnectedTrace=id=>String(id).startsWith(NULL_PAD);
 const unconnectedTraceLabel=()=>'No track, via or hole in the artwork';
 const good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'?s:'';
 const signalName=row=>{
  if(!row)return 'Unlabelled net';
  const net=canonicalTraceId(row.traceId);
  return net===GROUND_LINE?'GROUND':net===VCC?'VCC':NET_NAMES[net]||good(row.signalLabel)||good(row.signal)||'Unlabelled net';
 };
 // Source-derived text is escaped before it joins the warning HTML (issue #129).
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const noCopper=new Set(QA_DATA.linesWithoutCopper.map(x=>x.lineId));
 function traceWarnings(id){
  if(isUnconnectedTrace(id))return ['<li><strong>Not connected (N/C).</strong> No track or via joins this pin, and it has no hole. The source records it on GROUND, with no signal name.</li>'];
  const net=canonicalTraceId(id),out=[];
  // Issue #71: the app hides inner-layer artwork, so a net that uses it says so. The builder lists the lines.
  if(relatedTraceIds(net).some(line=>QA_DATA.innerLayerArtwork.lines[line]))out.push('<li>Part of this connection is on an inner layer, which is not shown.</li>');
  for(const note of QA_DATA.netNotes)if(note.net===net)out.push('<li><strong>'+esc(note.title)+'</strong> '+esc(note.text)+'</li>');
  if(noCopper.has(net))out.push('<li><strong>No top- or bottom-copper tracks are recorded.</strong> This source limitation does not establish a physical open circuit.</li>');
  return out;
 }
 // CN9 is the RGB video port. The source numbers its pins but does not name them; the names,
 // in pin order from 1, are recorded in docs/provenance/RGB_VIDEO_PORT.md.
 const RGB_PINS=['_XCLK','_XCLKEN','RED','GREEN','BLUE','DI','DB','DG','DR','_CSYNC','_HSYNC','_VSYNC','GNDRTN','_ZD','_C1','GND','GND','GND','GND','GND','-12V','+12V','+5V'];
 const sourceName=v=>!!v&&!['null','-','unknown'].includes(v)&&!/^N\$/.test(v);
 const namedNets=new Set(pads.filter(p=>sourceName(p.signalLabel)||sourceName(p.signal)).map(p=>p.traceId)),rgbNets=new Map();
 for(const p of pads){
  const pin=p.name==='CN9'&&String(p.pinInfo).match(/^((?:pin)?(\d+))(?!\d)/),name=pin&&RGB_PINS[pin[2]-1];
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
