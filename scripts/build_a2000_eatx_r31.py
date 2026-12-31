#!/usr/bin/env python3
"""Build the Amiga 2000 EATX Rev 3.1 package (a2000-eatx-r31) from its KiCad board file (issue #166).

The source is jasonsbeer's 2000ATX.kicad_pcb, GPL-3.0, committed unchanged inside
docs/provenance/A2000_EATX_R31.7z. This builder reads KiCad's text format directly, so it needs
only Python and the pinned py7zr. The one thing the board file does not hold, the shapes of the
silkscreen letters, comes from docs/provenance/A2000_EATX_R31_SILK_TEXT.json, which
scripts/extract_a2000_eatx_silk_text.py exported once from KiCad.

Every rule below was established by auditing this file (see
docs/provenance/A2000_EATX_R31_SOURCE.md). The builder stops on anything it was not written
for, instead of guessing a shape or dropping it.

SVG scale: 10 units per millimetre, rounded to 0.01 unit (1 micrometre).
"""
import collections
import hashlib
import json
import math
import re
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import port_pins  # noqa: E402  (names of the port pins, issue #300)
import built_in_circuits  # noqa: E402  (the saved circuits every copy has, issue #371)
import probe_points  # noqa: E402  (where to hold a probe, issue #283)
import source_archive  # noqa: E402  (guarded source-archive extraction, issue #128)

ROOT = Path(__file__).resolve().parents[1]
BOARD_ID = "a2000-eatx-r31"
ARCHIVE = "docs/provenance/A2000_EATX_R31.7z"
ARCHIVE_SHA256 = "11a2f76c6f3c86da075627b57bf9a932050cf995ec38aa72ec17ce6bbadee75e"
PCB_NAME = "2000ATX.kicad_pcb"
PCB_SHA256 = "6581dccb1db15d71f8b356d917788b1e13814758937d43f16dba868f226791c6"
SILK_TEXT = "docs/provenance/A2000_EATX_R31_SILK_TEXT.json"
UPSTREAM = "https://github.com/jasonsbeer/Amiga-2000-EATX"
UPSTREAM_COMMIT = "dfde4574396919e9cc51f5079ef054e4de3b9a07"

SCALE = 10      # SVG units per millimetre
DECIMALS = 2    # 0.01 unit = 1 micrometre
FIT_MARGIN, CLIP_MARGIN = 10, 10
LAYERS = {"F.Cu": "TOP", "In1.Cu": "IN1", "In2.Cu": "IN2", "B.Cu": "BOT"}
SILK_LAYERS = {"F.SilkS": "TOP", "B.SilkS": "BOT"}
FIELD_PREFIX = {"TOP": "top", "IN1": "inner1", "IN2": "inner2", "BOT": "bottom"}
FIELDS = [p + kind for p in FIELD_PREFIX.values() for kind in ("Copper", "PadOverlay", "PadTargets")]

# What the audited file holds. A difference means it is not the file this builder was written for.
EXPECTED = {
    "footprints": 614, "physicalPads": 3726, "vias": 1212, "namedNets": 858, "tracks": 13740,
    "zoneAreas": 366, "padRecords": 14223, "padsWithoutNet": 20, "netlessCopperShapes": 2, "silkTexts": 1007,
}


def fail(message):
    raise SystemExit("Amiga 2000 EATX build stopped: " + message)


# --- KiCad's text format -----------------------------------------------------------------------

TOKEN = re.compile(r'"((?:[^"\\]|\\.)*)"|([()])|([^\s()"]+)')
ESCAPES = {"n": "\n", "t": "\t", "r": "\r"}


def parse(text):
    """Return the file as nested lists: (at 1 2) becomes ["at", "1", "2"]."""
    stack = [[]]
    for m in TOKEN.finditer(text):
        if m[2] == "(":
            stack.append([])
        elif m[2] == ")":
            done = stack.pop()
            stack[-1].append(done)
        elif m[3] is not None:
            stack[-1].append(m[3])
        else:
            stack[-1].append(re.sub(r"\\(.)", lambda e: ESCAPES.get(e[1], e[1]), m[1]))
    if len(stack) != 1 or len(stack[0]) != 1:
        fail("the board file's brackets do not balance")
    return stack[0][0]


def every(node, name):
    return [x for x in node if isinstance(x, list) and x and x[0] == name]


def one(node, name, default=None):
    found = every(node, name)
    if len(found) > 1:
        fail("more than one (" + name + ") in (" + str(node[0]) + ")")
    return found[0][1:] if found else default


def floats(values):
    return [float(v) for v in values]


def prop(footprint, name):
    return next((p[2] for p in every(footprint, "property") if p[1] == name), "")


# --- Geometry ----------------------------------------------------------------------------------

def num(value):
    """A rounded SVG number without trailing zeros."""
    text = f"{value:.{DECIMALS}f}".rstrip("0").rstrip(".")
    return "0" if text in ("-0", "") else text


def short(units):
    """A whole number of 0.01-unit steps, as compactly as SVG path data allows."""
    text = num(units / 10 ** DECIMALS)
    return re.sub(r"^(-?)0\.", r"\1.", text)


def steps(mm):
    return round(mm * SCALE * 10 ** DECIMALS)


def path_data(runs, close=False):
    """Relative path data for runs of (x, y) millimetre points.

    Each step is the difference between two rounded absolute positions, so rounding never adds up.
    """
    out = []
    for run in runs:
        points = [(steps(x), steps(y)) for x, y in run]
        px, py = points[0]
        out.append("M" + short(px) + (" " if py >= 0 else "") + short(py))
        joined = False
        for x, y in points[1:]:
            dx, dy = x - px, y - py
            if not dx and not dy and len(points) > 2:
                continue
            a, b = short(dx), short(dy)
            out.append(("l" if not joined else "" if a[0] == "-" else " ") + a + ("" if b[0] == "-" else " ") + b)
            joined, px, py = True, x, y
        if close:
            out.append("z")
    return "".join(out)


def turn(x, y, degrees):
    """Rotate a point the way KiCad does: anticlockwise on screen, with y pointing down."""
    quarter = degrees / 90
    if quarter == int(quarter):
        c, s = ((1, 0), (0, 1), (-1, 0), (0, -1))[int(quarter) % 4]
    else:
        c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    return x * c + y * s, y * c - x * s


class Frame:
    """A footprint's position and rotation; the board itself is Frame(0, 0, 0)."""

    def __init__(self, x=0.0, y=0.0, angle=0.0):
        self.x, self.y, self.angle = x, y, angle

    def point(self, xy):
        dx, dy = turn(float(xy[0]), float(xy[1]), self.angle)
        return self.x + dx, self.y + dy


def signed_area(points):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1])) / 2


def split_holes(points):
    """Undo KiCad's joined holes: return the outer loop and each hole as separate loops.

    KiCad stores a filled area with holes as one loop that runs out to each hole and back along
    the same line. Drawn as stored, those double lines can show as hairlines across the copper.
    """
    if points[0] == points[-1]:
        points = points[:-1]
    points = [p for i, p in enumerate(points) if p != points[i - 1]]
    loops, pending = [], [points]
    while pending:
        loop = pending.pop()
        edges = {}
        for i, a in enumerate(loop):
            b = loop[(i + 1) % len(loop)]
            j = edges.get((b, a))
            if j is not None:
                # loop[j] -> loop[j+1] is retraced by loop[i] -> loop[i+1].
                pending += [loop[j + 1:i], loop[:j] + loop[i + 1:]]
                break
            edges[(a, b)] = i
        else:
            if len(loop) > 2:
                loops.append(loop)
    return loops


def attrs(**values):
    return "".join(f' {k.replace("_", "-")}="{v}"' for k, v in values.items())


# The one custom pad shape in the file: the rounded half of a solder jumper. Its flat side is 0.5 or
# 0.55 mm from the middle.
def jumper_pad(primitives, size, frame, angle):
    circles, polys = every(primitives, "gr_circle"), every(primitives, "gr_poly")
    centres = sorted(tuple(floats(one(c, "center"))) for c in circles)
    ends = [floats(one(c, "end")) for c in circles]
    points = {tuple(floats(p[1:])) for p in one(polys[0], "pts")} if len(polys) == 1 else set()
    flat = max((x for x, _ in points), key=abs, default=0.0)
    side = 1 if flat > 0 else -1
    expected = {(flat, 0.75), (0.0, 0.75), (0.0, -0.75), (flat, -0.75)}
    solid = all(float(one(p, "width")[0]) == 0 and one(p, "fill") == ["yes"] for p in circles + polys)
    if size != [1.0, 0.5] or abs(flat) not in (0.5, 0.55) or centres != [(0.0, -0.25), (0.0, 0.25)] or points != expected or not solid \
            or any(e[0] != 0.5 for e in ends) or len(primitives) != 3:
        fail("a custom pad is not the known solder-jumper shape")

    def at(x, y):
        dx, dy = turn(x, y, angle)
        return num((frame[0] + dx) * SCALE) + " " + num((frame[1] + dy) * SCALE)
    sweep = 0 if side == 1 else 1
    r = num(0.5 * SCALE)
    return (f"M{at(flat, -0.75)}L{at(0, -0.75)}A{r} {r} 0 0 {sweep} {at(-0.5 * side, -0.25)}"
            f"L{at(-0.5 * side, 0.25)}A{r} {r} 0 0 {sweep} {at(0, 0.75)}L{at(flat, 0.75)}z")


def pad_shape(pad, frame):
    """Return (tag, attributes, needs_fill_class) for a pad's copper."""
    kind, size = pad[3], floats(one(pad, "size"))
    at = floats(one(pad, "at"))
    angle = at[2] if len(at) > 2 else 0.0
    if angle % 90:
        fail(f"a pad is turned by {angle} degrees")
    x, y = frame.point(at)
    if kind == "custom":
        return "path", attrs(d=jumper_pad(one(pad, "primitives"), size, (x, y), angle)), True
    w, h = size if angle % 180 == 0 else size[::-1]
    if kind == "circle":
        if w != h:
            fail("a round pad has two different sizes")
        return "circle", attrs(cx=num(x * SCALE), cy=num(y * SCALE), r=num(w * SCALE / 2)), False
    corner = {"rect": 0.0, "oval": min(w, h) / 2}.get(kind)
    if kind == "roundrect":
        corner = min(w, h) * float(one(pad, "roundrect_rratio")[0])
    if corner is None or every(pad, "chamfer"):
        fail("unknown pad shape " + kind)
    box = attrs(x=num((x - w / 2) * SCALE), y=num((y - h / 2) * SCALE), width=num(w * SCALE), height=num(h * SCALE))
    return "rect", box + (attrs(rx=num(corner * SCALE)) if corner else ""), False


def arc_data(start, mid, end):
    """SVG path data for a KiCad arc given by three points."""
    (x1, y1), (x2, y2), (x3, y3) = start, mid, end
    cross = (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1)
    if abs(cross) < 1e-9:
        return path_data([[start, end]])
    a, b, c = math.dist(mid, end), math.dist(start, end), math.dist(start, mid)
    radius = a * b * c / (2 * abs(cross))
    # The arc is longer than half a circle when its middle point sees the chord at under 90 degrees.
    large = int(a * a + c * c < b * b) ^ 1
    return (f"M{num(x1 * SCALE)} {num(y1 * SCALE)}A{num(radius * SCALE)} {num(radius * SCALE)} 0 {large} "
            f"{int(cross > 0)} {num(x3 * SCALE)} {num(y3 * SCALE)}")


# --- The board ---------------------------------------------------------------------------------

class Board:
    def __init__(self, tree, silk_text):
        self.tree = tree
        self.copper = {side: {"zones": [], "tracks": [], "pads": [], "targets": []} for side in LAYERS.values()}
        self.silk = {"TOP": [], "BOT": []}
        self.holes, self.pads, self.components = [], [], []
        self.stats = collections.Counter()
        self.by_layer = {side: collections.Counter() for side in LAYERS.values()}
        self.netless, self.silk_index = [], 0
        self.net_names = {n[1]: n[2] for n in every(tree, "net") if n[1] != "0"}
        self.traces = {"NET" + code: {f: [] for f in FIELDS} for code in self.net_names}
        self.stats["namedNets"] = len(self.net_names)
        self.pads_without_net = []
        self.build(silk_text)

    def element(self, group, tag, element_id, css, geometry):
        group.append(f'<{tag} id="{element_id}" class="{css}"{geometry}/>')

    def link(self, trace, side, kind, element_id):
        self.traces[trace][FIELD_PREFIX[side] + kind].append(element_id)

    def pad_record(self, side, key, trace, shape, name, value, pin, net):
        tag, geometry, filled = shape
        art, target = f"art_{side}_{key}", f"click_{side}_{key}"
        self.element(self.copper[side]["pads"], tag, art, "pads filled" if filled else "pads", geometry)
        self.element(self.copper[side]["targets"], tag, target, "pads_click", geometry)
        self.link(trace, side, "PadOverlay", art)
        self.link(trace, side, "PadTargets", target)
        self.pads.append({"_DOT": target, "_LINE": trace, "_NAME": name, "_PARTVALUE": value,
                          "_PININFO": pin, "_LAYER": side, "_SIGNAL": net})
        self.by_layer[side]["padRecords"] += 1

    def hole(self, key, x, y, diameter):
        self.element(self.holes, "circle", "hole_" + key, "hole",
                     attrs(cx=num(x * SCALE), cy=num(y * SCALE), r=num(diameter * SCALE / 2)))

    def add_pad(self, pad, frame, reference, value, key):
        self.stats["physicalPads"] += 1
        if pad[2] not in ("smd", "thru_hole"):
            fail("unknown pad type " + pad[2])
        layers = one(pad, "layers")
        sides = [s for name, s in LAYERS.items() if name in layers or "*.Cu" in layers]
        drill = one(pad, "drill")
        if drill is not None:
            if len(drill) != 1 or pad[2] != "thru_hole":
                fail("a pad has a slotted or offset drill")
            if one(pad, "remove_unused_layers") != ["no"]:
                fail("a pad leaves out copper on unused layers")
        elif len(sides) != 1:
            fail("a surface pad is not on exactly one copper layer")
        net = one(pad, "net")
        if net:
            if self.net_names.get(net[0]) != net[1]:
                fail("a pad's net number and name disagree")
            trace, net_name = "NET" + net[0], net[1]
        else:
            trace, net_name = "NO_NET:" + key, ""
            self.traces[trace] = {f: [] for f in FIELDS}
            self.pads_without_net.append({"traceId": trace, "component": reference, "pin": pad[1], "layers": sides})
        function = one(pad, "pinfunction", [""])[0]
        pin = pad[1] + (f" ({function})" if function else "")
        shape = pad_shape(pad, frame)
        for side in sides:
            self.pad_record(side, key, trace, shape, reference, value, pin, net_name)
        if drill:
            self.hole(key, *frame.point(one(pad, "at")), float(drill[0]))

    def add_graphic(self, node, frame, owner, pads=()):
        """A drawn line, arc, circle, rectangle or polygon on a silkscreen, copper or outline layer."""
        layer, shape = one(node, "layer")[0], node[0].split("_", 1)[1]
        if layer == "Edge.Cuts":
            fail("the board outline has a shape inside a footprint" if owner else "unhandled board outline shape")
        if layer not in SILK_LAYERS and layer not in LAYERS:
            return  # fabrication, courtyard, paste, adhesive and comment layers are not shown
        stroke = one(node, "stroke")
        style = one(stroke, "type", ["solid"])[0]
        if style not in ("solid", "default"):
            fail("a drawn shape has line style " + style)
        width = float(one(stroke, "width")[0])
        filled = one(node, "fill", ["none"])[0] in ("solid", "yes")
        point = lambda name: frame.point(one(node, name))
        tag = "path"
        if shape == "line":
            geometry, filled = attrs(d=path_data([[point("start"), point("end")]])), False
        elif shape == "arc":
            geometry, filled = attrs(d=arc_data(point("start"), point("mid"), point("end"))), False
        elif shape == "circle":
            (cx, cy), end = point("center"), point("end")
            tag, geometry = "circle", attrs(cx=num(cx * SCALE), cy=num(cy * SCALE), r=num(math.dist((cx, cy), end) * SCALE))
        elif shape == "rect":
            (x1, y1), (x2, y2) = floats(one(node, "start")), floats(one(node, "end"))
            geometry = attrs(d=path_data([[frame.point(p) for p in ((x1, y1), (x2, y1), (x2, y2), (x1, y2))]], close=True))
        elif shape == "poly":
            points = one(node, "pts")
            if any(p[0] != "xy" for p in points):
                fail("a polygon has curved sides")
            geometry = attrs(d=path_data([[frame.point(p[1:]) for p in points]], close=True))
        else:
            fail("unknown drawn shape " + shape)
        geometry += attrs(stroke_width=num(width * SCALE))
        if layer in SILK_LAYERS:
            self.silk_index += 1
            self.element(self.silk[SILK_LAYERS[layer]], tag, f"silk_{self.silk_index}", "silk filled" if filled else "silk", geometry)
            return
        if shape != "poly" or not filled or width:
            fail("unknown copper shape")
        self.stats["netlessCopperShapes"] += 1
        element_id = f"copper_{LAYERS[layer]}_{self.stats['netlessCopperShapes']}"
        self.element(self.copper[LAYERS[layer]]["tracks"], tag, element_id, "zone", attrs(d=path_data(
            [[frame.point(p[1:]) for p in one(node, "pts")]], close=True)))
        self.netless.append({"id": element_id, "component": owner, "layer": LAYERS[layer], "joins": self.bridged_nets(node, pads)})

    def bridged_nets(self, node, pads):
        """The two nets a solder jumper's copper bridge joins: those of the pads it reaches."""
        xs = [float(p[1]) for p in one(node, "pts")]
        reached = []
        for pad in pads:
            x, half = float(one(pad, "at")[0]), 0.5  # every pad of these jumpers is 1 mm wide
            if x - half <= max(xs) and x + half >= min(xs):
                reached.append((pad[1], *one(pad, "net")))
        if len(reached) != 2 or reached[0][1] == reached[1][1]:
            fail("copper without a net does not bridge two nets")
        return [{"pin": pin, "traceId": "NET" + code, "net": name} for pin, code, name in reached]

    def visible_silk_text(self):
        """The uuids of every silkscreen text the board file marks as visible."""
        found = []
        for f in every(self.tree, "footprint"):
            for node in every(f, "property") + every(f, "fp_text"):
                hidden = one(node, "hide") == ["yes"] or "hide" in node
                if one(node, "layer", [""])[0] in SILK_LAYERS and not hidden:
                    found.append((one(node, "uuid")[0], one(node, "layer")[0]))
        return found + [(one(t, "uuid")[0], one(t, "layer")[0]) for t in every(self.tree, "gr_text")
                        if one(t, "layer")[0] in SILK_LAYERS]

    def add_silk_text(self, silk_text):
        exported = [(t["uuid"], t["layer"]) for t in silk_text["texts"]]
        if sorted(exported) != sorted(self.visible_silk_text()):
            fail("the exported silkscreen lettering does not match the board file's visible texts")
        for i, text in enumerate(silk_text["texts"], 1):
            runs = [[(r[j] / 1000, r[j + 1] / 1000) for j in range(0, len(r), 2)] for r in text["strokes"]]
            self.element(self.silk[SILK_LAYERS[text["layer"]]], "path", f"silk_text_{i}", "silk",
                         attrs(d=path_data(runs), stroke_width=num(text["width"] / 1000 * SCALE)))
        self.stats["silkTexts"] = len(exported)

    def build(self, silk_text):
        known = {"version", "generator", "generator_version", "general", "paper", "title_block", "layers", "setup",
                 "net", "footprint", "gr_text", "gr_line", "gr_circle", "gr_poly", "dimension", "segment", "via", "zone"}
        unknown = {n[0] for n in self.tree[1:] if isinstance(n, list)} - known
        if unknown:
            fail("unknown items in the board file: " + ", ".join(sorted(unknown)))
        board = Frame()

        outline = [n for n in every(self.tree, "gr_line") if one(n, "layer") == ["Edge.Cuts"]]
        corners = {tuple(floats(one(n, end))) for n in outline for end in ("start", "end")}
        xs, ys = sorted({c[0] for c in corners}), sorted({c[1] for c in corners})
        if len(outline) != 4 or len(corners) != 4 or len(xs) != 2 or len(ys) != 2:
            fail("the board outline is not one rectangle")
        self.outline = [v * SCALE for v in (xs[0], ys[0], xs[1], ys[1])]
        self.outline_width = float(one(one(outline[0], "stroke"), "width")[0]) * SCALE

        for i, f in enumerate(every(self.tree, "footprint")):
            self.stats["footprints"] += 1
            at = floats(one(f, "at"))
            frame = Frame(at[0], at[1], at[2] if len(at) > 2 else 0.0)
            reference, value = prop(f, "Reference"), prop(f, "Value")
            self.components.append({"ID": reference, "COMPONENT": f[1], "PART_VALUE": value,
                                    "LAYER": LAYERS[one(f, "layer")[0]]})
            for j, pad in enumerate(every(f, "pad")):
                self.add_pad(pad, frame, reference, value, f"{i}_{j}")
            for node in f:
                if isinstance(node, list) and node[0] in ("fp_line", "fp_arc", "fp_circle", "fp_rect", "fp_poly"):
                    self.add_graphic(node, frame, reference, every(f, "pad"))
        for kind in ("gr_line", "gr_circle", "gr_poly"):
            for node in every(self.tree, kind):
                if node not in outline:
                    self.add_graphic(node, board, "")

        for i, via in enumerate(every(self.tree, "via")):
            self.stats["vias"] += 1
            if one(via, "layers") != ["F.Cu", "B.Cu"]:
                fail("a via does not go right through the board")
            (x, y), size, code = floats(one(via, "at")), float(one(via, "size")[0]), one(via, "net")[0]
            shape = ("circle", attrs(cx=num(x * SCALE), cy=num(y * SCALE), r=num(size * SCALE / 2)), False)
            for side in LAYERS.values():
                self.pad_record(side, f"via_{i}", "NET" + code, shape, "Via", "", "", self.net_names[code])
            self.hole(f"via_{i}", x, y, float(one(via, "drill")[0]))

        for i, track in enumerate(every(self.tree, "segment")):
            side = LAYERS[one(track, "layer")[0]]
            data = path_data([[floats(one(track, "start")), floats(one(track, "end"))]])
            self.element(self.copper[side]["tracks"], "path", f"track_{i}", "draw",
                         attrs(d=data, stroke_width=num(float(one(track, "width")[0]) * SCALE)))
            self.link("NET" + one(track, "net")[0], side, "Copper", f"track_{i}")
            self.stats["tracks"] += 1
            self.by_layer[side]["tracks"] += 1

        for i, zone in enumerate(every(self.tree, "zone")):
            if every(zone, "keepout") or one(zone, "net_name")[0] != self.net_names[one(zone, "net")[0]]:
                fail("a copper area is a keep-out, or its net number and name disagree")
            for j, area in enumerate(every(zone, "filled_polygon")):
                side = LAYERS[one(area, "layer")[0]]
                points = [tuple(floats(p[1:])) for p in one(area, "pts")]
                loops = split_holes(points)
                if abs(sum(map(signed_area, loops)) - signed_area(points)) > 1e-6:
                    fail("separating a copper area's holes changed its size")
                self.element(self.copper[side]["zones"], "path", f"zone_{i}_{j}", "zone",
                             attrs(d=path_data(loops, close=True)))
                self.link("NET" + one(zone, "net")[0], side, "Copper", f"zone_{i}_{j}")
                self.stats["zoneAreas"] += 1
                self.by_layer[side]["zoneAreas"] += 1

        self.add_silk_text(silk_text)
        self.stats["padRecords"], self.stats["padsWithoutNet"] = len(self.pads), len(self.pads_without_net)
        found = {k: self.stats[k] for k in EXPECTED}
        if found != EXPECTED:
            fail("the board's contents changed: " + json.dumps(found))

    def svg(self):
        x1, y1, x2, y2 = self.outline
        m = FIT_MARGIN
        self.view_box = {"x": round(x1 - m, 4), "y": round(y1 - m, 4), "width": round(x2 - x1 + 2 * m, 4), "height": round(y2 - y1 + 2 * m, 4)}
        self.clip = "M{0} {1}L{2} {1}L{2} {3}L{0} {3}Z".format(*(round(v, 4) for v in self.outline))
        vb = self.view_box
        group = lambda gid, items: f'<g id="{gid}">' + "".join(items) + "</g>"
        parts = [
            f'<svg xmlns="http://www.w3.org/2000/svg" id="kicad_board" viewBox="{vb["x"]} {vb["y"]} {vb["width"]} {vb["height"]}">',
            '<g id="svg_drawbox">',
            f'<g id="pcb_board"><rect class="frame" x="{vb["x"]}" y="{vb["y"]}" width="{vb["width"]}" height="{vb["height"]}"/>'
            f'<path id="board_outline" class="board" d="{self.clip}" stroke-width="{num(self.outline_width)}"/></g>',
        ]
        for side, art in self.copper.items():
            parts.append(group("copper_" + side, art["zones"] + art["tracks"]))
            parts.append(group("pads_" + side, art["pads"]))
        parts.append(group("holes", self.holes))
        parts += [group("silk_" + side, items) for side, items in self.silk.items()]
        # The click targets are last, so a drilled hole never covers its own pad.
        parts += [group("targets_" + side, art["targets"]) for side, art in self.copper.items()]
        return "\n".join(parts) + "\n</g></svg>"


ADAPTER = r"""// Amiga 2000 EATX Rev 3.1 adapter. Board data: jasonsbeer, GPL-3.0; see licenses/a2000-eatx-r31/NOTICE.txt.
// Generated by scripts/build_a2000_eatx_r31.py. KiCad conventions stay in this file.
(function(){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 // Each view shows its own layer's copper, pads and click targets. Drilled holes go right through, so every view shows them.
 const LAYERS=['TOP','IN1','IN2','BOT'];
 const groupsFor=side=>Object.fromEntries(LAYERS.flatMap(l=>['copper_','pads_','targets_'].map(g=>[g+l,l===side])).concat([['silk_TOP',side==='TOP'],['silk_BOT',side==='BOT'],['holes',true]]));
 const manifest={
  id:'__ID__',name:'Amiga 2000 EATX',revision:'Rev 3.1',
  title:'Amiga PCB Workbench — Amiga 2000 EATX Rev 3.1',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 2000 EATX Rev 3.1 PCB',versionLabel:'A2000 EATX REV 3.1',
  viewBox:__VIEWBOX__,viewBoxRevision:2,
  viewportClip:{d:'__CLIP__',margin:__MARGIN__},
  defaultSide:'TOP',defaultTheme:'green',
  geometryFields:__FIELDS__,
  selectableGeometryFields:__SELECTABLE__,
  layerToSide:{TOP:'TOP',IN1:'IN1',IN2:'IN2',BOT:'BOT'},
  svg:{rootId:'kicad_board',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',opposite:['BOT'],groups:groupsFor('TOP')},
   IN1:{label:'Inner 1',opposite:['TOP','BOT'],groups:groupsFor('IN1')},
   IN2:{label:'Inner 2',opposite:['TOP','BOT'],groups:groupsFor('IN2')},
   BOT:{button:'back',label:'Bottom',mirrored:true,opposite:['TOP'],groups:groupsFor('BOT')}
  },
  themes:['green','black','white'],
  dataQualityReport:{script:'js/data-quality/data-quality-__ID__.js',title:'Amiga 2000 EATX Rev 3.1 — Data Quality Report',subtitle:'Source board file coverage and import diagnostics'}
 };
 // KiCad gives a bare value ("470"); its footprint library says what the part is. The viewer's other
 // boards write "Resistor 470", which search and the pad tooltip rely on, so the type is put in front.
 const TYPES={Capacitor_SMD:'Capacitor',Resistor_SMD:'Resistor',Resistor_THT:'Resistor pack'};
 const types=new Map(COMPONENTS.map(c=>[c.ID,c.PART_VALUE==='Ferrite_Bead'?'':TYPES[c.COMPONENT.split(':')[0]]||'']));
 const partValue=(id,value)=>types.get(id)?types.get(id)+' '+value:value;
 // KiCad writes an active-low name as ~{Q}; it is shown as /Q.
 // Connector symbols often repeat the pin number as the function ("36 (36)", "5 (Pin_5)"), which says nothing.
 const pinInfo=text=>text.replace(/~\{([^}]*)\}/g,'/$1').replace(/^(\S+) \((?:Pin_)?\1\)$/,'$1');
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:r._LINE,name:r._NAME,value:partValue(r._NAME,r._PARTVALUE),pinInfo:pinInfo(r._PININFO),layer:r._LAYER,signal:r._SIGNAL,signalLabel:r._SIGNAL}));
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:'',type:c.COMPONENT,value:partValue(c.ID,c.PART_VALUE)}));
 const isGroundLine=id=>id==='__GROUND__';
 const isUnconnectedTrace=id=>String(id).startsWith('NO_NET:');
 const unconnectedTraceLabel=()=>'No net in the KiCad board · isolated endpoint';
 const signalName=row=>row&&isGroundLine(row.traceId)?'GROUND':row&&row.signal||(row&&isUnconnectedTrace(row.traceId)?'No source net':'Unlabelled source net');
 const unusedPins=new Set(QA_DATA.unusedPinNets.map(x=>x.traceId)),noCopper=new Set(QA_DATA.netsWithoutCopper.map(x=>x.traceId));
 const bridges=id=>QA_DATA.netlessCopper.flatMap(b=>b.joins.filter(j=>j.traceId!==id&&b.joins.some(k=>k.traceId===id)).map(j=>
  '<li><strong>Solder jumper '+esc(b.component)+' is bridged on the board, joining this connection to '+esc(j.net)+'.</strong> The source keeps them as two nets, so only this one is highlighted.</li>'));
 function traceWarnings(id){
  if(isUnconnectedTrace(id))return ['<li><strong>This pad has no net in the source KiCad board.</strong> It is shown as an isolated endpoint; no connection is inferred.</li>'];
  if(unusedPins.has(id))return ['<li><strong>The designer marked this pin as not connected.</strong> KiCad gives each such pin a net name of its own.</li>'];
  if(noCopper.has(id))return ['<li><strong>No tracks or copper areas are recorded for this net.</strong> This source limitation does not establish a physical open circuit.</li>'];
  return bridges(id);
 }
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces:LINE_DATA,qa:QA_DATA,canonicalTraceId:id=>id,relatedTraceIds:id=>[id],isGroundLine,isUnconnectedTrace,unconnectedTraceLabel,signalName,traceWarnings};
})();
"""


def quality_data(board, silk_text):
    ends = collections.defaultdict(set)
    for row in board.pads:
        ends[row["_LINE"]].add(row["_DOT"].split("_", 2)[2])
    entry = lambda code: {"traceId": "NET" + code, "net": board.net_names[code], "endpoints": len(ends["NET" + code])}
    copper = lambda code: any(board.traces["NET" + code][p + "Copper"] for p in FIELD_PREFIX.values())
    unused = [c for c, name in board.net_names.items() if name.startswith("unconnected-(")]
    connectors = []
    by_part = collections.defaultdict(collections.Counter)
    for row in board.pads:
        by_part[row["_NAME"]][row["_LAYER"]] += 1
    for c in board.components:
        if re.match(r"(CN|J|HY)\d", c["ID"]):
            connectors.append({"id": c["ID"], "value": c["PART_VALUE"], "padsByLayer": dict(by_part[c["ID"]])})
    return {
        "source": {
            "archive": Path(ARCHIVE).name, "archiveSha256": ARCHIVE_SHA256, "file": PCB_NAME, "fileSha256": PCB_SHA256,
            "repository": UPSTREAM, "commit": UPSTREAM_COMMIT, "licence": "GPL-3.0",
            "silkTextFrom": "KiCad " + silk_text["kicadVersion"],
        },
        "counts": {**{k: board.stats[k] for k in EXPECTED}, "traceRecords": len(board.traces), "unusedPinNets": len(unused)},
        "layers": {side: dict(c) for side, c in board.by_layer.items()},
        "sourceConventions": {
            "layers": "KiCad's F.Cu, In1.Cu, In2.Cu and B.Cu are shown as Top, Inner 1, Inner 2 and Bottom.",
            "records": "A through-hole pad or a via has one record on each of the four copper layers, so one physical pin is listed four times. The file keeps the pad copper on every layer.",
            "ground": "Net 1, GND, is ground. It is the only ground net in the file.",
            "planes": "Inner 1 is a GND plane. Inner 2 is split into +5V, +12V, -5V and -12V areas. Top and bottom also have GND areas. All are drawn as KiCad stored them.",
            "values": "A capacitor's or resistor's type is put in front of its value, from its KiCad footprint library. Ferrite beads use a capacitor footprint and keep their own value.",
            "activeLow": "KiCad writes an active-low pin function as ~{Q}; it is shown as /Q.",
            "pinNumbers": "Where the source gives a pin's own number as its function, such as 36 (36), only the number is shown.",
            "precision": "Positions are rounded to 1 micrometre.",
        },
        "padsWithoutNet": board.pads_without_net,
        "unusedPinNets": [entry(c) for c in unused],
        "netsWithoutCopper": [entry(c) for c in board.net_names if c not in unused and not copper(c)],
        "netlessCopper": board.netless,
        "connectors": sorted(connectors, key=lambda c: [int(p) if p.isdigit() else p for p in re.split(r"(\d+)", c["id"])]),
    }


def main():
    archive = ROOT / ARCHIVE
    if hashlib.sha256(archive.read_bytes()).hexdigest() != ARCHIVE_SHA256:
        fail("the source archive's SHA-256 is wrong")
    with tempfile.TemporaryDirectory() as temporary:
        raw = source_archive.extract_sql(archive, PCB_NAME, temporary).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PCB_SHA256:
        fail("the board file's SHA-256 is wrong")
    silk_text = json.loads((ROOT / SILK_TEXT).read_text(encoding="utf-8"))
    if silk_text["sourceSha256"] != PCB_SHA256:
        fail("the silkscreen lettering was exported from a different board file")

    board = Board(parse(raw.decode("utf-8")), silk_text)
    svg, qa = board.svg(), quality_data(board, silk_text)
    ground = [c for c, name in board.net_names.items() if name == "GND"]
    if ground != ["1"]:
        fail("GND is not net 1")
    adapter = ADAPTER
    for token, value in {
        "__ID__": BOARD_ID, "__VIEWBOX__": json.dumps(board.view_box), "__CLIP__": board.clip, "__MARGIN__": str(CLIP_MARGIN),
        "__FIELDS__": json.dumps(FIELDS, separators=(",", ":")), "__GROUND__": "NET1",
        "__SELECTABLE__": json.dumps([f for f in FIELDS if f.endswith("Copper")], separators=(",", ":")),
    }.items():
        adapter = adapter.replace(token, value)

    out = ROOT / "data" / BOARD_ID
    out.mkdir(parents=True, exist_ok=True)
    notice = "Amiga 2000 EATX Rev 3.1 %s. Derived from jasonsbeer's KiCad board, GPL-3.0; see licenses/a2000-eatx-r31/NOTICE.txt."
    for name, title, constant, value in (
        ("board.js", "artwork", "SVG_MARKUP", svg), ("pads.js", "pad and via records", "FULL_SET", board.pads),
        ("traces.js", "nets and their artwork", "LINE_DATA", board.traces), ("components.js", "components", "COMPONENTS", board.components),
        ("qa.js", "source-data notes", "QA_DATA", qa),
    ):
        text = f"// {notice % title}\nconst {constant} = {json.dumps(value, ensure_ascii=False, separators=(',', ':'))};\n"
        (out / name).write_text(text, encoding="utf-8", newline="\n")
    (out / "adapter.js").write_text(built_in_circuits.add(probe_points.add(port_pins.add(adapter, "a2000-eatx-r31"), "a2000-eatx-r31"), "a2000-eatx-r31"), encoding="utf-8", newline="\n")
    print(json.dumps({"status": "PASS", "board": BOARD_ID, "counts": qa["counts"], "layers": qa["layers"],
                      "bytes": {p.name: p.stat().st_size for p in sorted(out.iterdir())}}, indent=1))


if __name__ == "__main__":
    main()
