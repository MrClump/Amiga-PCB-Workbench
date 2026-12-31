#!/usr/bin/env python3
"""Build the ReAmiga 4000CR package (reamiga-4000cr) from its Sprint Layout file (issue #287).

The source is John Hertell and Róbert Tihanyi's ReAmiga4000CR.lay6, with the two inner-layer Gerber
files from the same download, committed unchanged inside docs/provenance/REAMIGA_4000CR.zip. See
licenses/reamiga-4000cr/NOTICE.txt for the terms. This builder needs only Python.

A Sprint Layout file holds shapes and text, not a netlist. So:
- Connections come from the copper: shapes that touch on a layer, and holes that join the layers.
- Connection names are the labels the designers put on the pads.
- The file does not number pins. PIN_ORDER holds the numbering that could be confirmed; every
  other pad is left without a number.
- The file does not name pins either. Pin names, and names for SIGNALS_FROM_REV2's unlabelled
  connections, come from the Amiga 4000D Rev 2 package, data/a4000d-rev2 (issue #295). For the pins
  it cannot name, they come from the chips' datasheets and Commodore's schematic: DOCUMENT_NAMES.
- The file does not store the inner-layer copper areas, only the settings to pour them. Their
  outlines are traced from the inner-layer Gerbers, which hold the poured result.

Every rule below was established by auditing these files (see docs/provenance/REAMIGA_4000CR_SOURCE.md).
The builder stops on anything it was not written for, instead of guessing a shape or dropping it.

SVG scale: 10 units per millimetre, rounded to 0.01 unit (1 micrometre).
"""
import collections
import hashlib
import json
import math
import re
import struct
import sys
import zipfile
from array import array
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import port_pins  # noqa: E402  (names of the port pins, issue #300)
import built_in_circuits  # noqa: E402  (the saved circuits every copy has, issue #371)
import probe_points  # noqa: E402  (where to hold a probe, issue #283)

ROOT = Path(__file__).resolve().parents[1]
BOARD_ID = "reamiga-4000cr"
ARCHIVE = "docs/provenance/REAMIGA_4000CR.zip"
LAYOUT = "ReAmiga4000CR.lay6"
GERBERS = {"IN1": "ReAmiga4000CR_copper_inner1.gl2", "IN2": "ReAmiga4000CR_copper_inner2.gl3"}
SOURCES = {     # every file in the archive: its size and SHA-256
    "AboutThis.txt": (1310, "a5efe51384a0608f4b9ff9788cc8b5c34cb2dc3323fb4c95fba6624cc3cfdff8"),
    "ReAmiga4000CR.lay6": (10155767, "74a31250a2a138d48efb200bef5122b7260a5c8d7a516e494f554c87c5992d70"),
    "ReAmiga4000CR_copper_inner1.gl2": (562199, "4e429eac63088fe8284375f63d42f9099ee69f23abc15589f165b0ffcbb65403"),
    "ReAmiga4000CR_copper_inner2.gl3": (656520, "f078a8ed42597f98d2c0f42331e9da77bd7cec1e83d69971a08067780d25bbb8"),
}
HOMEPAGE = "https://www.reamiga.info/?page_id=165"

SCALE = 10      # SVG units per millimetre
DECIMALS = 2    # 0.01 unit = 1 micrometre
FIT_MARGIN, CLIP_MARGIN = 10, 10
SIDES = {1: "TOP", 5: "IN1", 6: "IN2", 3: "BOT"}    # Sprint Layout's layer numbers, in the app's order
SILK_SIDES = {2: "TOP", 4: "BOT"}
OUTLINE_LAYER = 7
FIELD_PREFIX = {"TOP": "top", "IN1": "inner1", "IN2": "inner2", "BOT": "bottom"}
FIELDS = [p + kind for p in FIELD_PREFIX.values() for kind in ("Copper", "PadOverlay", "PadTargets")]

# Pour outlines: sampled every GRID mm and then thinned, moving no line by more than TOLERANCE mm.
GRID, TOLERANCE = 0.1, 0.003
SILK_TOLERANCE = 0.002

# What the audited files hold. A difference means they are not the files this builder was written for.
EXPECTED = {
    "components": 823, "holes": 4458, "unplatedHoles": 16, "pads": 7656, "vias": 3210, "numberedPins": 2970,
    "partPads": 4435, "tracks": 6002, "pourCutouts": 40, "copperTexts": 6, "copperAreas": 14,
    "pourAreas": 788, "silkTexts": 1620, "hiddenTexts": 67, "silkShapes": 3686, "connections": 1117,
    "namedConnections": 696, "singlePadConnections": 215, "labelConflicts": 7, "sharedNames": 79,
    "copperWithoutPads": 800, "padRecords": 20982, "namedPins": 2746, "namesFromDocuments": 538, "signalsFromRev2": 19,
}


def fail(message):
    raise SystemExit("ReAmiga 4000CR build stopped: " + message)


# --- Pin numbers ---------------------------------------------------------------------------------
# The layout lists a part's pads in the order its footprint was drawn, which is the pin order only for
# some footprints. Each rule was confirmed against the A4000D Rev 2 board, pin by pin, by signal name
# and by which parts each pin connects to; a part with no counterpart there is listed only if it uses
# the same footprint as a confirmed one. docs/provenance/REAMIGA_4000CR_SOURCE.md has the evidence.
#   an integer n: number the pads anticlockwise, seen from the top, starting at the n-th listed pad
#   "listed":     number the pads in the order they are listed
#   a list:       the listed position of pin 1, pin 2, ...
#   a dict:       the listed position of each pin number, for a part whose pads repeat a number
#   a function:   given the pads, return them in pin order

def rows(x_sign):
    """Rear connector pins in two rows: the row further from the board edge first. Shield pads have no number."""
    def order(pads):
        pins = [p for p in pads if p["out"] < 1.5]
        middle = (min(p["y"] for p in pins) + max(p["y"] for p in pins)) / 2
        return sorted(pins, key=lambda p: (p["y"] > middle, x_sign * p["x"]))
    return order


def pairs(pads):
    """A two-row header numbered across the rows, from the right-hand end: 1 and 2, then 3 and 4..."""
    return sorted(pads, key=lambda p: (-round(p["x"] / 0.7), -p["y"]))


def cpu_slot(pads):
    """The 200-pin CPU slot: four columns of 50, pin 1 at the bottom left, numbered across the columns."""
    pins = sorted((p for p in pads if p["out"] < 1), key=lambda p: (round(p["x"], 1), p["y"]))
    columns = [pins[i:i + 50] for i in range(0, 200, 50)]
    return [column[row] for row in range(50) for column in columns]


# U101 is a socket with staggered rows. Its numbers were confirmed against Commodore's 4000CR schematic: from
# the silkscreen's pin 1 mark, anticlockwise, outer row and inner row in turn, all 68 pads carry the right signal.
FPU_SOCKET = [50, 54, 49, 55, 61, 62, 64, 63, 65, 30, 5, 66, 4, 67, 29, 32, 28, 31, 68, 27, 26, 13, 8, 6, 25, 11, 9, 7, 10, 57, 12, 3, 14, 2,
              15, 1, 22, 19, 23, 18, 58, 17, 24, 34, 16, 33, 45, 35, 44, 36, 59, 39, 46, 40, 47, 41, 48, 37, 42, 38, 53, 43, 60, 20, 52, 21, 51, 56]
# U102 has the pads of two packages, for either form of the delay line. Both use some of the same numbers for
# different pins, so the package is part of the number. Each tap joins the same copper in both.
DELAY_LINE = {"DIP-1": 7, "DIP-4": 5, "DIP-6": 3, "DIP-7": 1, "DIP-8": 2, "DIP-10": 4, "DIP-12": 6, "DIP-14": 8,
              "SO-1": 15, "SO-2": 10, "SO-3": 11, "SO-4": 9, "SO-5": 12, "SO-6": 14, "SO-7": 13, "SO-8": 16}

# CN300 is a 26-pad header for a ribbon cable to the DB25 serial port, so its numbers are the port's: 1 to 13 along
# one row, 14 to 25 along the other, and one pad unused. The 12 signals and the 2 grounds are confirmed: each reaches
# the same filter part (ER300 to ER307, FB308, FB309, C317, C318) or ground as that pin of CN300 on the Rev 2. The
# other 11 pins connect to nothing and are numbered by their position.
SERIAL_HEADER = [*range(25, 0, -2), *range(26, 3, -2)]

PIN_ORDER = [
    ("listed", "U103 U150 U211 U212 U213 U300 U350 U450 U455 U456 U457 U458 U460 U700 U701 U704 U707 U708 U714 U801 "
               "U850 U852 U853 U854 U890 U891 U892 U893 U894 U901 U902 U903 U904 U-96 U198 "
               "CN452 CN600 RP176 RP351 RP461 RP462 RP463"),
    (1, "U178 U260 U261 U262 U263"),
    (2, "U175 U176 U250"),
    (6, "U106 U140 U141 U160 U205 U215 U304 U305 U311 U351 U352 U353 U355 U402 U459 U710 U711 U861"),
    (7, "U403 D507"),
    (14, "U400"),
    (15, "U177 U354 U907 U975"),
    (21, "U702 U703 U706"),
    (116, "U100"),      # not on Rev 2; the silkscreen triangle marks pin 1, as on every confirmed chip that has one
    (FPU_SOCKET, "U101"),
    (DELAY_LINE, "U102"),
    ([2, 3, 1], "D177 D178 D180 D181 D300 Q300 Q400 Q430 Q440 Q812 Q813 Q901"),
    ([3, 2, 1], "J100 J104 J151 J212 J352 J852"),
    ([3, 4, 1, 2], "U104 U121 U154"),
    ([3, 2, 1, 6, 5, 4], "CN160"),
    ([1, 3, 4, 5, 6, 2, 7, 8, 9], "CN975 CN976"),
    (rows(1), "CN350 CN352"),
    (SERIAL_HEADER, "CN300"),
    (rows(-1), "CN450"),
    (pairs, "CN351 CN900"),
    (cpu_slot, "CN651"),
]


def pin_numbers(reference, pads):
    """Return {id of pad: pin number} for one part's copper pads, listed in file order."""
    rule = next((rule for rule, names in PIN_ORDER if reference in names.split()), None)
    if rule is None:
        return {}
    if isinstance(rule, dict):
        if sorted(rule.values()) != list(range(1, len(pads) + 1)):
            fail(reference + " has other pads than its pin table")
        return {pads[i - 1]["id"]: number for number, i in rule.items()}
    if rule == "listed":
        ordered = pads
    elif isinstance(rule, list):
        ordered = [pads[i - 1] for i in rule]
    elif callable(rule):
        ordered = rule(pads)
    else:
        xs, ys = [p["x"] for p in pads], [p["y"] for p in pads]
        cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        ring = sorted(pads, key=lambda p: math.atan2(p["y"] - cy, p["x"] - cx))
        first = ring.index(pads[rule - 1])
        ordered = ring[first:] + ring[:first]
    return {p["id"]: str(n) for n, p in enumerate(ordered, 1)}


# --- Names from the Amiga 4000D Rev 2 (issue #295) -------------------------------------------------
# A pin's name belongs to the chip, so a part takes the names of the same pins of the same type of part.
# The part types, the power and ground pins, and what each pin connects to were compared on both boards.
REV2_PADS = "data/a4000d-rev2/pads.js"
REV2_NAMES_SHA256 = "09fa93e01de94232682b8d8ef03656b0c646a8814edf9c2ed1df57902ba6b067"     # of the names taken, as checked
# Parts whose names are not taken: another type of part here (U198, U212, U261, U460), or jumpers, whose
# "names" on the Rev 2 only repeat the pin number.
NOT_NAMED = set("U198 U212 U261 U460 J100 J104 J151 J212 J352 J852".split())
# The processor slot, the expansion riser and the video riser. The Rev 2 repeats the pin number as the name of each of
# their pins, so the name is the signal that the Rev 2 has on the pin. AUDIO there is the audio ground, AGND here.
REV2_CONNECTORS = {"CN651": 200, "CN600": 100, "CN452": 100}
CONNECTOR_WORDS = {"GROUND": "GND", "AUDIO": "AGND"}
# Parts without a counterpart there, and the Rev 2 part of the same type.
SAME_TYPE = {"U121": "U104", "U160": "U352", "U300": "U350", "U854": "U850", "U861": "U710"}
# Unlabelled connections that join the same parts on both boards, by one of their pins. Names that the
# designers use on another connection are left out, and so are connections that differ between the boards.
SIGNALS_FROM_REV2 = {
    "+M452": "CN450 23", "+M451": "CN450 22", "-M450": "CN450 21", "+M350": "CN350 14", "+W352": "CN352 12",
    "+W351": "CN352 23", "+5JOY": "CN975 7", "+W177": "U198 2", "+M178": "D177 1", "_CUTOFF": "U304 3",
    "+12V_USER": "U304 14", "-12V_USER": "U304 1", "+AV": "U402 4", "-AV": "U402 11", "_UDS": "U150 58",
    "_LDS": "U150 59", "_SBG": "U700 17", "_EBG_4": "U700 69", "_BLOCK": "U213 13",
}


# --- Names from datasheets and the schematic (issue #295) -------------------------------------------
# For the pins that the Rev 2 does not name. Only the names were taken, not the drawings or their text.
# docs/provenance/REAMIGA_4000CR_SOURCE.md records each document, and how its names were checked.
DOCUMENTS = {
    "schematic": ("Commodore's Amiga 4000CR schematic, 365412 Rev A, redrawn by amigawiki.org", "https://www.amigawiki.org/dnl/schematics/A4000CR_Rd.pdf"),
    "ds1000": ("Dallas Semiconductor DS1000 datasheet", "https://dtsheet.com/model/1465868"),
    "l79": ("STMicroelectronics L79 datasheet", "https://www.st.com/resource/en/datasheet/l79.pdf"),
    "gal16v8": ("Lattice GAL16V8 datasheet", "https://people.ece.ubc.ca/edc/485/gal16v8.pdf"),
    "f04": ("Texas Instruments SN74F04 datasheet", "https://www.ti.com/lit/ds/symlink/sn74f04.pdf"),
    "ls240": ("Texas Instruments SN74LS240 datasheet", "https://www.ti.com/lit/ds/symlink/sn74ls240.pdf"),
    "dram": ("OKI MSM514800 datasheet", "https://dtsheet.com/model/2708642"),
    "cia": ("8520 pin list, amiga-stuff.com", "https://amiga-stuff.com/hardware/8520.html"),
    "paula": ("Paula PLCC-52 pinout, nerdone.it", "https://www.nerdone.it/2025/04/07/pinout-csg-391077-01-8364r7pl-paula-plcc-52/"),
    "simm": ("Micron MT8D432 72-pin memory module datasheet", "https://www.pjrc.com/tech/mp3/simm/datasheet.html"),
    "bc856": ("onsemi BC856A datasheet", "https://www.onsemi.com/download/data-sheet/pdf/bc856alt1-d.pdf"),
}


def span(prefix, first, last):
    """span("D", 31, 28) is "D31 D30 D29 D28"."""
    return " ".join(f"{prefix}{n}" for n in range(first, last + (1 if last >= first else -1), 1 if last >= first else -1))


# Parts, document, and their names: all of them in pin order, or only the pins listed.
DOCUMENT_NAMES = [
    ("U100", "schematic",
     f"GND GND /DSACK0 VCC GND CLK /AVEC VCC FC2 FC1 GND FC0 /RMC /OCS /CIOUT /BG /BGACK VCC GND /BR A0 A1 A31 A30 GND {span('A', 29, 26)} VCC "
     f"{span('A', 25, 22)} GND {span('A', 21, 14)} GND {span('A', 13, 10)} VCC NC {span('A', 9, 4)} GND A3 A2 GND NC /IPEND VCC /RESET /MMUDIS GND GND "
     f"/IPL2 /IPL1 /IPL0 /CDIS VCC /REFILL /STATUS D0 D1 GND {span('D', 2, 7)} NC VCC {span('D', 8, 11)} GND {span('D', 12, 15)} GND {span('D', 16, 19)} GND "
     f"{span('D', 20, 23)} VCC {span('D', 24, 27)} GND {span('D', 28, 31)} VCC VCC R/W /ECS SIZ1 SIZ0 /DBEN /CIIN GND /DS /AS /CBREQ /CBACK VCC /HALT /BERR /STERM /DSACK1"),
    ("U101", "schematic",
     f"D2 D1 D0 /SENSE GND GND GND GND GND VCC CLK GND /RESET GND NC VCC VCC /SIZE GND /DS /AS {span('A', 4, 0)} VCC R/W /CS GND /DSACK0 /DSACK1 "
     f"{span('D', 31, 24)} GND D23 VCC {span('D', 22, 16)} GND VCC VCC {span('D', 15, 9)} VCC D8 GND {span('D', 7, 3)}"),
    ("U102", "ds1000", {"DIP-1": "IN", "DIP-4": "TAP2", "DIP-6": "TAP4", "DIP-7": "GND", "DIP-8": "TAP5", "DIP-10": "TAP3", "DIP-12": "TAP1", "DIP-14": "VCC",
                        "SO-1": "IN", "SO-2": "TAP2", "SO-3": "TAP4", "SO-4": "GND", "SO-5": "TAP5", "SO-6": "TAP3", "SO-7": "TAP1", "SO-8": "VCC"}),
    ("U198", "l79", "GND IN OUT"),
    ("U212 U-96", "gal16v8", "I/CLK I I I I I I I I GND I//OE" + " I/O/Q" * 8 + " VCC"),
    ("U215", "f04", {"8": "OUT", "9": "IN"}),
    ("U260 U261 U262 U263", "dram", "VCC DQ1 DQ2 DQ3 DQ4 NC /WE /RAS A9 A0 A1 A2 A3 VCC VSS A4 A5 A6 A7 A8 NC /OE /CAS DQ5 DQ6 DQ7 DQ8 VSS"),
    ("U300 U350", "cia", {"5": "NC", "6": "NC", "28": "NC", "40": "NC"}),
    ("U400", "paula", {"16": "NC", "17": "NC", "18": "NC", "47": "NC"}),
    ("U460", "schematic",
     f"GND GND {span('B', 0, 3)} CLOCK {span('R', 0, 3)} {span('G', 0, 3)} REFWHT COMP VREF FSA GND GND VAA VAA ISYNC GREEN RED BLUE GND /SYNC /BLANK "
     f"{span('G', 7, 4)} {span('R', 7, 4)} {span('B', 7, 4)} VAA VAA"),
    ("U801", "ls240", "/1G 1A1 2Y4 1A2 2Y3 1A3 2Y2 1A4 2Y1 GND 2A1 1Y4 2A2 1Y3 2A3 1Y2 2A4 1Y1 /2G VCC"),
    ("U850 U852 U853 U854", "simm", {"19": "MA10", "67": "PRD1", "68": "PRD2", "69": "PRD3", "70": "PRD4",
                                     **dict.fromkeys("29 35 36 37 38 46 48 66 71".split(), "NC")}),
    ("U890", "schematic", {"6": "/DSACK0"}),
    ("CN651", "schematic", {"121": "SIZ0", "129": "SIZ1", **dict.fromkeys("30 34 42 46 54 58 70 78 79 90 111 114 146 150 158 162 170 171".split(), "NC")}),
    ("CN600", "schematic", dict.fromkeys("11 40 42 44 91 96".split(), "NC")),
    ("Q812 Q813", "bc856", "B E C"),
]


def read_rev2():
    """Return {(part, pin number): (pin name, signal)} from the Rev 2 package."""
    text = (ROOT / REV2_PADS).read_text(encoding="utf-8")
    found = {}
    for row in json.loads(text[text.index("["):text.rindex("]") + 1]):
        number, _, name = row["_PININFO"].partition(" (")
        if row["_NAME"] == "Via" or not number:
            continue
        name = name[:-1] if name.endswith(")") and name[:-1] != number else ""
        key, entry = (row["_NAME"], number), (name, row["_SIGNAL"])
        if found.setdefault(key, entry)[0] != name:
            fail("the Rev 2 names a pin twice: " + " ".join(key))
    return found


# --- The Sprint Layout file ----------------------------------------------------------------------

PAD, POLYGON, CIRCLE, TRACK, TEXT, SURFACE_PAD = 2, 4, 5, 6, 7, 8
UNIT = 1e4      # the file counts in 1/10000 mm


class Reader:
    def __init__(self, data):
        self.data, self.at = data, 0

    def take(self, layout):
        values = struct.unpack_from("<" + layout, self.data, self.at)
        self.at += struct.calcsize("<" + layout)
        return values if len(values) > 1 else values[0]

    def text(self):
        length = self.take("I")
        if length > 10000:
            fail("a text in the layout file is too long")
        self.at += length
        return self.data[self.at - length:self.at].decode("cp1252")

    def count(self):
        count = self.take("I")
        if count > 1000000:
            fail("a list in the layout file is too long")
        return count


def read_object(r, inside_text=False):
    start = r.at
    o = {"type": r.take("B")}
    if o["type"] not in (PAD, POLYGON, CIRCLE, TRACK, TEXT, SURFACE_PAD):
        fail("unknown object type " + str(o["type"]))
    x, y, outer, inner = r.take("ffff")
    o.update(x=x / UNIT, y=y / UNIT, out=outer / UNIT, hole=inner / UNIT, w=r.take("I"))
    r.take("B")
    o["layer"], o["shape"] = r.take("BB")
    r.take("I")
    o["comp"] = r.take("H")
    rest = r.data[r.at:start + 77]
    o["flag"], o["stop"] = rest[10] == 1, struct.unpack_from("<I", rest, 1)[0]     # flag: a filled circle, or a visible text
    r.at = start + 77
    o["text"] = o["name"] = ""
    if not inside_text:
        o["text"], o["name"] = r.text(), r.text()
        for _ in range(r.count()):
            r.take("I")
    if o["type"] == TEXT:
        o["strokes"] = [read_object(r, True) for _ in range(r.count())]
        if o["shape"] == 1:     # a part's reference also carries its placement data
            r.take("ffBd")
            o["package"] = r.text()
            r.text()
            r.take("B")
    elif o["type"] != CIRCLE:
        o["points"] = [tuple(v / UNIT for v in r.take("ff")) for _ in range(r.count())]
    return o


def read_layout(data):
    if data[:4] != b"\x06\x33\xaa\xff" or struct.unpack_from("<I", data, 4)[0] != 1:
        fail("the layout file is not a Sprint Layout 6 file with one board")
    r = Reader(data)
    r.at = 8 + 530
    objects = [read_object(r) for _ in range(r.count())]
    for o in objects:
        if o["type"] in (PAD, SURFACE_PAD) and r.count():
            fail("the layout file holds connection lines")
    if len(data) - r.at > 400:
        fail("the layout file was not read to its end")
    return objects


# --- Geometry ------------------------------------------------------------------------------------
# Positions are in millimetres with y pointing up, as in the source, until num/steps write them.

def num(value):
    """A rounded SVG number without trailing zeros."""
    text = f"{value:.{DECIMALS}f}".rstrip("0").rstrip(".")
    return "0" if text in ("-0", "") else text


def short(units):
    """A whole number of 0.01-unit steps, as compactly as SVG path data allows."""
    return re.sub(r"^(-?)0\.", r"\1.", num(units / 10 ** DECIMALS))


def steps(mm):
    return round(mm * SCALE * 10 ** DECIMALS)


def path_data(runs, close=False):
    """Relative path data for runs of points; rounding never adds up along a run."""
    out = []
    for run in runs:
        points = [(steps(x), steps(-y)) for x, y in run]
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


def attrs(**values):
    return "".join(f' {k.replace("_", "-")}="{v}"' for k, v in values.items())


def to_segment(px, py, ax, ay, bx, by):
    """Distance from a point to a line segment."""
    dx, dy = bx - ax, by - ay
    length = dx * dx + dy * dy
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length)) if length else 0.0
    ex, ey = px - ax - t * dx, py - ay - t * dy
    return math.sqrt(ex * ex + ey * ey)


def between(s, t):
    """Distance between two line segments."""
    (a, b), (c, d) = s, t
    cross = lambda p, q, r: (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    if cross(a, b, c) * cross(a, b, d) < 0 and cross(c, d, a) * cross(c, d, b) < 0:
        return 0.0
    return min(to_segment(*a, *c, *d), to_segment(*b, *c, *d), to_segment(*c, *a, *b), to_segment(*d, *a, *b))


def inside(point, polygon):
    x, y = point
    odd = False
    for (ax, ay), (bx, by) in zip(polygon, polygon[1:] + polygon[:1]):
        if (ay <= y) != (by <= y) and x < ax + (y - ay) * (bx - ax) / (by - ay):
            odd = not odd
    return odd


def area(points):
    total = 0.0
    for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
        total += ax * by - bx * ay
    return total / 2


def thin(points, tolerance):
    """Drop points of a closed loop that lie within tolerance of the line that replaces them."""
    far = max(range(len(points)), key=lambda i: (points[i][0] - points[0][0]) ** 2 + (points[i][1] - points[0][1]) ** 2)
    loop = points + points[:1]
    keep = {0, far, len(points)}
    todo = [(0, far), (far, len(points))]
    while todo:
        a, b = todo.pop()
        worst, at = tolerance * tolerance, None
        (ax, ay), (bx, by) = loop[a], loop[b]
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy or 1.0
        for i in range(a + 1, b):
            px, py = loop[i]
            px, py = px - ax, py - ay
            t = (px * dx + py * dy) / length
            t = 0.0 if t < 0 else 1.0 if t > 1 else t
            px, py = px - t * dx, py - t * dy
            d = px * px + py * py
            if d > worst:
                worst, at = d, i
        if at is not None:
            keep.add(at)
            todo += [(a, at), (at, b)]
    return [loop[i] for i in sorted(keep)[:-1]]


def grow(polygon, by):
    """A polygon whose corners are all square, with every side moved outwards."""
    if area(polygon) < 0:
        polygon = polygon[::-1]
    sides = []
    for (ax, ay), (bx, by_) in zip(polygon, polygon[1:] + polygon[:1]):
        dx, dy = bx - ax, by_ - ay
        length = math.sqrt(dx * dx + dy * dy)
        nx, ny = dy / length, -dx / length
        sides.append((nx, ny, nx * ax + ny * ay + by))
    out = []
    for (a, b, c), (d, e, f) in zip(sides[-1:] + sides[:-1], sides):
        det = a * e - b * d
        if abs(abs(det) - 1) > 1e-3:
            fail("a pad drawn as a copper area has a corner that is not square")
        out.append(((c * e - b * f) / det, (a * f - c * d) / det))
    return out


def arc_of(o):
    """(radius, width, start angle, end angle) of a circle or arc; it runs anticlockwise."""
    start, end = o["stop"] / 1000, o["w"] / 1000
    return (o["out"] + o["hole"]) / 2, o["out"] - o["hole"], start, end if end > start else end + 360


def on_circle(o, radius, degrees):
    return o["x"] + radius * math.cos(math.radians(degrees)), o["y"] + radius * math.sin(math.radians(degrees))


def arc_path(o):
    radius, width, start, end = arc_of(o)
    stops = [start, (start + end) / 2, end] if end - start > 180 else [start, end]
    points = [on_circle(o, radius, a) for a in stops]
    r = num(radius * SCALE)
    text = lambda p: num(p[0] * SCALE) + " " + num(-p[1] * SCALE)
    return "M" + text(points[0]) + "".join(f"A{r} {r} 0 0 0 {text(p)}" for p in points[1:]) + ("z" if end - start == 360 else "")


class Shape:
    """Copper for the touch test: round-ended strokes [((a, b), radius)], and a filled polygon if any."""

    def __init__(self, strokes, polygon=None, pour=False):
        self.strokes, self.polygon, self.pour = strokes, polygon, pour


def stroke_shape(points, width):
    segments = list(zip(points, points[1:])) or [(points[0], points[0])]
    return Shape([(s, width / 2) for s in segments])


def area_shape(polygon, width=0.0):
    return Shape([(s, width / 2) for s in zip(polygon, polygon[1:] + polygon[:1])], polygon)


# --- The poured inner layers ---------------------------------------------------------------------

GERBER_HEADER = ["FSLAX34Y34", "MOMM", None, "G71", "G01"]


def read_gerber(text):
    """Return [(dark, points, diameter or None for a filled area)] for the subset these files use."""
    tools, shapes, dark, x, y, tool, region, mode = {}, [], True, 0.0, 0.0, None, None, 0
    for m in re.finditer(r"%([^%]*)%|([^*%]*)\*", re.sub(r"[\r\n]", "", text)):
        if m[1] is not None:
            for code in filter(None, m[1].split("*")):
                a = re.fullmatch(r"ADD(\d+)C,([\d.]+)", code)
                if a:
                    tools[a[1]] = float(a[2])
                elif code in ("LPD", "LPC"):
                    dark = code == "LPD"
                elif code not in ("FSLAX34Y34", "MOMM") and not code.startswith("LN"):
                    fail("unknown Gerber setting " + code)
            continue
        code = m[2]
        if code == "G36":
            region = []
        elif code == "G37":
            if region[0] != region[-1]:
                fail("a Gerber area is not closed")
            shapes.append((dark, region[:-1], None))
            region = None
        elif re.fullmatch(r"G54D\d+", code):
            tool = tools[code[4:]]
        elif code not in ("", "G71", "G01", "M02"):
            a = re.fullmatch(r"(?:X(-?\d+)Y(-?\d+))?(?:D0([123]))?", code)
            if not a:
                fail("unknown Gerber code " + code)
            nx, ny = (int(a[1]) / 1e4, int(a[2]) / 1e4) if a[1] else (x, y)
            mode = int(a[3]) if a[3] else mode
            if region is not None:
                if mode == 3 or (mode == 2 and region):
                    fail("a Gerber area has more than one outline")
                region.append((nx, ny))
            elif mode == 1:
                shapes.append((dark, [(x, y), (nx, ny)], tool))
            elif mode == 3:
                shapes.append((dark, [(nx, ny)], tool))
            x, y = nx, ny
    return shapes


class Pour:
    """A poured layer: at each grid point, the distance to the nearest copper edge (positive in copper).

    Only distances near an edge matter, so each shape updates just the points around it. An edge is
    then placed between two neighbouring points by proportion, which is exact for a straight edge.
    """
    FAR = 9.0

    def __init__(self, outline):
        x1, y1, x2, y2 = outline
        self.x0, self.y0 = x1 - GRID * 1.5, y1 - GRID * 1.5
        self.nx, self.ny = int((x2 - x1) / GRID) + 5, int((y2 - y1) / GRID) + 5
        self.field = array("f", [self.FAR]) * (self.nx * self.ny)
        for j in range(self.ny):
            y = self.y0 + j * GRID
            dy = min(y - y1, y2 - y)
            row = j * self.nx
            for i in range(self.nx) if dy < 1 else (*range(12), *range(self.nx - 12, self.nx)):
                x = self.x0 + i * GRID
                self.field[row + i] = min(dy, x - x1, x2 - x, self.FAR)

    def span(self, low, high, origin, count):
        return range(max(0, math.ceil((low - origin) / GRID)), min(count - 1, math.floor((high - origin) / GRID)) + 1)

    def stroke(self, points, radius, dark, inner=False):
        """Add or clear a round-ended stroke. With inner, only its distances on the inside of an area count."""
        (ax, ay), (bx, by) = points[0], points[-1]
        reach = radius + 2 * GRID
        dx, dy = bx - ax, by - ay
        length2 = dx * dx + dy * dy
        length = math.sqrt(length2)
        field = self.field
        for j in self.span(min(ay, by) - reach, max(ay, by) + reach, self.y0, self.ny):
            y = self.y0 + j * GRID
            low, high = min(ax, bx) - reach, max(ax, bx) + reach
            if dx and dy:   # a diagonal: only the part of its box near the line
                middle, half = ax + (y - ay) * dx / dy, reach * length / abs(dy)
                low, high = max(low, middle - half), min(high, middle + half)
            row = j * self.nx
            for i in self.span(low, high, self.x0, self.nx):
                x = self.x0 + i * GRID
                t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / length2)) if length2 else 0.0
                ex, ey = x - ax - t * dx, y - ay - t * dy
                d = math.sqrt(ex * ex + ey * ey) - radius
                if dark:
                    if -d > field[row + i]:
                        field[row + i] = -d
                elif d < field[row + i]:
                    field[row + i] = d

    def add_quad(self, points):
        """Add a small filled convex area (a thermal spoke)."""
        if area(points) < 0:
            points = points[::-1]
        sides = []
        for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
            dx, dy = bx - ax, by - ay
            length = math.sqrt(dx * dx + dy * dy)
            sides.append((dy / length, -dx / length, (dy * ax - dx * ay) / length))
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        for j in self.span(min(ys) - 2 * GRID, max(ys) + 2 * GRID, self.y0, self.ny):
            y = self.y0 + j * GRID
            for i in self.span(min(xs) - 2 * GRID, max(xs) + 2 * GRID, self.x0, self.nx):
                x = self.x0 + i * GRID
                d = max(nx * x + ny * y - c for nx, ny, c in sides)
                if -d > self.field[j * self.nx + i]:
                    self.field[j * self.nx + i] = -d

    def clear_area(self, points, border):
        """Clear a filled area whose edge is also drawn with a stroke of the given radius."""
        edges = list(zip(points, points[1:] + points[:1]))
        ys = [p[1] for p in points]
        for j in self.span(min(ys), max(ys), self.y0, self.ny):
            y = self.y0 + j * GRID
            hits = sorted(ax + (y - ay) * (bx - ax) / (by - ay) for (ax, ay), (bx, by) in edges if (ay <= y) != (by <= y))
            near = [e for e in edges if min(e[0][1], e[1][1]) - 3 * GRID < y < max(e[0][1], e[1][1]) + 3 * GRID]
            for left, right in zip(hits[::2], hits[1::2]):
                for i in self.span(left, right, self.x0, self.nx):
                    x = self.x0 + i * GRID
                    d = -border - min((to_segment(x, y, *a, *b) for a, b in near), default=self.FAR)
                    if d < self.field[j * self.nx + i]:
                        self.field[j * self.nx + i] = d

    def islands(self):
        """Trace the copper edges: return [[outer loop, hole, hole...]], each loop thinned."""
        nx, field = self.nx, self.field
        zero = 0.0
        signs = [bytes(map(zero.__lt__, field[j * nx:(j + 1) * nx])) for j in range(self.ny)]
        # An edge between two grid points is named by the first point's index times two, plus one if it is upright.
        cells, across = set(), {}
        for j, row in enumerate(signs):
            hits = [m.start() for m in re.finditer(rb"(?=\x00\x01|\x01\x00)", row, re.S)]
            if hits:
                across[j] = hits
                for i in hits:
                    cells.update((((j - 1) * nx + i), (j * nx + i)))
            if j + 1 < self.ny:
                changed = (int.from_bytes(row, "big") ^ int.from_bytes(signs[j + 1], "big")).to_bytes(nx, "big")
                for m in re.finditer(rb"\x01", changed):
                    cells.update((j * nx + m.start() - 1, j * nx + m.start()))
        follow = {}
        for k in sorted(cells):
            j, i = divmod(k, nx)
            corners = (signs[j][i], signs[j][i + 1], signs[j + 1][i + 1], signs[j + 1][i])
            sides = (2 * k, 2 * (k + 1) + 1, 2 * (k + nx), 2 * k + 1)
            # Going round the cell anticlockwise, an edge line starts where copper ends, so copper is on its left.
            cross = [(s, corners[s]) for s in range(4) if corners[s] != corners[(s + 1) % 4]]
            joined = len(cross) == 4 and field[k] + field[k + 1] + field[k + nx] + field[k + nx + 1] > 0
            for n, (s, copper) in enumerate(cross):
                if copper:
                    follow[sides[s]] = sides[cross[(n + 1 if joined else n - 1) % len(cross)][0]]
        loops, loop_of = [], {}
        for first in follow:
            if first in loop_of:
                continue
            points, at = [], first
            while at not in loop_of:
                loop_of[at] = len(loops)
                k, upright = at >> 1, at & 1
                j, i = divmod(k, nx)
                a, b = field[k], field[k + (nx if upright else 1)]
                part = GRID * a / (a - b)
                points.append((self.x0 + i * GRID + (0 if upright else part), self.y0 + j * GRID + (part if upright else 0)))
                at = follow[at]
            loops.append(points)
        # A hole belongs to the same island as the edge that comes before it on a grid row.
        outer = [area(points) > 0 for points in loops]
        parent = [n if o else None for n, o in enumerate(outer)]
        for j in sorted(across):
            row = [loop_of[2 * (j * nx + i)] for i in across[j]]
            for before, n in zip(row, row[1:]):
                if parent[n] is None:
                    parent[n] = parent[before]
        if None in parent:
            fail("a hole in a poured layer has no copper around it")
        number = {n: k for k, n in enumerate(n for n in range(len(loops)) if outer[n])}
        self.crossings = {j: [(i, number[parent[loop_of[2 * (j * nx + i)]]]) for i in hits] for j, hits in across.items()}
        groups = {n: [points] for n, points in enumerate(loops) if outer[n]}
        for n, points in enumerate(loops):
            if not outer[n]:
                groups[parent[n]].append(points)
        return [[thin(points, TOLERANCE) for points in group] for group in groups.values()]


    def island_at(self, x, y):
        """The number of the island that covers a point, or None. Used after islands()."""
        i, j = round((x - self.x0) / GRID), round((y - self.y0) / GRID)
        if self.field[j * self.nx + i] <= 0:
            return None
        return [island for before, island in self.crossings[j] if before < i][-1]


# --- The board -----------------------------------------------------------------------------------

class Board:
    def __init__(self, objects, gerbers):
        self.objects = objects
        self.copper = {side: {"zones": [], "tracks": [], "pads": [], "targets": []} for side in SIDES.values()}
        self.silk = {"TOP": [], "BOT": []}
        self.holes, self.pads, self.components = [], [], []
        self.stats = collections.Counter()
        self.by_layer = {side: collections.Counter() for side in SIDES.values()}
        self.shapes = {side: [] for side in SIDES.values()}     # (Shape, joint) for the touch test
        self.group = []     # union-find over everything that conducts
        self.pour_size = {}  # element id: (square millimetres, a point on its edge)
        self.art = []       # (joint, side, element id) of tracks and areas
        self.read_parts()
        self.read_outline()
        self.read_pads()
        self.read_copper()
        for side, text in gerbers.items():
            self.read_pour(side, read_gerber(text))
        self.read_silk()
        self.join()
        self.name_nets()
        self.name_from_rev2(read_rev2())
        self.name_from_documents()
        self.write_records()
        found = {k: self.stats[k] for k in EXPECTED}
        if found != EXPECTED:
            fail("the board's contents changed: " + json.dumps(found))

    # Union-find: a joint is one conducting item; joints that touch end up with the same root.
    def joint(self):
        self.group.append(len(self.group))
        return len(self.group) - 1

    def root(self, n):
        while self.group[n] != n:
            self.group[n] = self.group[self.group[n]]
            n = self.group[n]
        return n

    def connect(self, a, b):
        a, b = self.root(a), self.root(b)
        self.group[max(a, b)] = min(a, b)

    def element(self, group, tag, element_id, css, geometry):
        group.append(f'<{tag} id="{element_id}" class="{css}"{geometry}/>')

    def read_parts(self):
        self.parts = {}
        values = {o["comp"]: o["text"] for o in self.objects if o["type"] == TEXT and o["shape"] == 2}
        for o in self.objects:
            if o["type"] == TEXT and o["shape"] == 1:
                if o["comp"] in self.parts or not o["comp"]:
                    fail("a part has two references")
                self.parts[o["comp"]] = o["text"]
                self.components.append({"ID": o["text"], "COMPONENT": o["package"], "PART_VALUE": values.get(o["comp"], ""),
                                        "LAYER": SILK_SIDES[o["layer"]]})
        self.value = {c["ID"]: c["PART_VALUE"] for c in self.components}
        if len(self.value) != len(self.components):
            fail("two parts have the same reference")
        self.stats["components"] = len(self.components)

    def read_outline(self):
        found = [o for o in self.objects if o["layer"] == OUTLINE_LAYER]
        if len(found) != 1 or found[0]["type"] != TRACK:
            fail("the board outline is not one line")
        xs, ys = ({round(p[n], 5) for p in found[0]["points"]} for n in (0, 1))
        if len(xs) != 2 or len(ys) != 2 or found[0]["points"][0] != found[0]["points"][-1] or len(found[0]["points"]) != 5:
            fail("the board outline is not a rectangle")
        self.edge = (min(xs), min(ys), max(xs), max(ys))
        self.outline = [v * SCALE for v in (min(xs), -max(ys), max(xs), -min(ys))]
        self.outline_width = found[0]["w"] / UNIT * SCALE

    def read_pads(self):
        """Pads, vias and holes. A diode's pads are drawn as copper areas that belong to the part."""
        self.physical, by_part = [], collections.defaultdict(list)
        for o in self.objects:
            drilled = o["type"] == PAD
            if not drilled and o["type"] != SURFACE_PAD and not (o["type"] == POLYGON and o["layer"] in SIDES and o["comp"]):
                continue
            if drilled:
                if o["shape"] not in (1, 3) or not o["hole"]:
                    fail("unknown drilled pad")
                key = len(self.holes)
                self.element(self.holes, "circle", f"hole_{key}", "hole",
                             attrs(cx=num(o["x"] * SCALE), cy=num(-o["y"] * SCALE), r=num(o["hole"] * SCALE)))
                self.stats["holes"] += 1
                if o["out"] <= o["hole"]:
                    self.stats["unplatedHoles"] += 1
                    continue
            if drilled and o["shape"] == 1:
                points = [(o["x"], o["y"])]
                shape = Shape([((points[0], points[0]), o["out"])])
                art = ("circle", attrs(cx=num(o["x"] * SCALE), cy=num(-o["y"] * SCALE), r=num(o["out"] * SCALE)), False)
            else:
                points = grow(o["points"], o["w"] / UNIT / 2) if o["type"] == POLYGON else o["points"]
                shape = area_shape(points)
                xs, ys = sorted(p[0] for p in points), sorted(p[1] for p in points)
                if o["type"] == POLYGON:
                    art = ("path", attrs(d=path_data([points], close=True)), True)
                elif len(points) == 4 and max(xs[1] - xs[0], xs[3] - xs[2], ys[1] - ys[0], ys[3] - ys[2]) < 0.001:
                    art = ("rect", attrs(x=num(xs[0] * SCALE), y=num(-ys[3] * SCALE), width=num((xs[3] - xs[0]) * SCALE),
                                         height=num((ys[3] - ys[0]) * SCALE)), False)
                else:
                    fail("a pad is not an upright rectangle")
            xs, ys = [p[0] for p in points], [p[1] for p in points]
            pad = {"id": len(self.physical), "x": (min(xs) + max(xs)) / 2, "y": (min(ys) + max(ys)) / 2, "out": o["out"],
                   "label": o["name"], "part": self.parts.get(o["comp"], ""), "art": art, "joint": self.joint(),
                   "sides": list(SIDES.values()) if drilled else [SIDES[o["layer"]]]}
            if not pad["part"]:
                pad["free"] = "Mounting hole" if drilled and o["hole"] > 1 else "Via" if drilled else "Pad"
            for side in pad["sides"]:
                self.shapes[side].append((shape, pad["joint"]))
            self.physical.append(pad)
            by_part[pad["part"]].append(pad)
        self.stats["pads"] = len(self.physical)
        self.stats["vias"] = sum(p.get("free") == "Via" for p in self.physical)
        self.pins, self.without_pins, self.without_pads = {}, [], []
        for part in self.value:
            if part not in by_part:
                self.without_pads.append(part)
            numbers = pin_numbers(part, by_part[part])
            self.pins.update(numbers)
            if not numbers and len(by_part[part]) > 2:
                self.without_pins.append(part)
        listed = " ".join(names for _, names in PIN_ORDER).split()
        if len(set(listed)) != len(listed) or set(listed) - set(self.value):
            fail("the pin-number table names a part twice, or one that is not on the board")
        self.stats["numberedPins"] = len(self.pins)
        self.stats["partPads"] = sum(1 for p in self.physical if p["part"])

    def read_copper(self):
        """Tracks, curves, copper areas and copper lettering, except the inner-layer pour cut-outs."""
        for o in self.objects:
            if o["layer"] not in SIDES or o["type"] in (PAD, SURFACE_PAD) or (o["type"] == POLYGON and o["comp"]):
                continue
            side, joint = SIDES[o["layer"]], self.joint()
            if o["type"] == POLYGON:
                if side in GERBERS:
                    self.stats["pourCutouts"] += 1
                    continue
                if o["w"]:
                    fail("a copper area has a border")
                self.stats["copperAreas"] += 1
                element_id = f"zone_{side}_{self.stats['copperAreas']}"
                self.element(self.copper[side]["zones"], "path", element_id, "zone", attrs(d=path_data([o["points"]], close=True)))
                self.shapes[side].append((area_shape(o["points"]), joint))
            elif o["type"] == TEXT:
                if not o["flag"]:
                    fail("a hidden copper text")
                self.stats["copperTexts"] += 1
                element_id = f"copper_text_{self.stats['copperTexts']}"
                width = {s["w"] for s in o["strokes"]}
                if len(width) != 1 or any(s["type"] != TRACK for s in o["strokes"]):
                    fail("unknown lettering")
                width = width.pop() / UNIT
                self.element(self.copper[side]["tracks"], "path", element_id, "draw",
                             attrs(d=path_data([s["points"] for s in o["strokes"]]), stroke_width=num(width * SCALE)))
                self.shapes[side] += [(stroke_shape(s["points"], width), joint) for s in o["strokes"]]
            else:
                self.stats["tracks"] += 1
                self.by_layer[side]["tracks"] += 1
                element_id = f"track_{self.stats['tracks']}"
                if o["type"] == TRACK:
                    points, width, data = o["points"], o["w"] / UNIT, path_data([o["points"]])
                else:
                    if o["flag"]:
                        fail("a filled copper circle")
                    radius, width, start, end = arc_of(o)
                    count = max(4, math.ceil((end - start) / 3))
                    points, data = [on_circle(o, radius, start + (end - start) * n / count) for n in range(count + 1)], arc_path(o)
                self.element(self.copper[side]["tracks"], "path", element_id, "draw", attrs(d=data, stroke_width=num(width * SCALE)))
                self.shapes[side].append((stroke_shape(points, width), joint))
            self.art.append((joint, side, element_id))

    def read_pour(self, side, shapes):
        """Trace a poured inner layer. The Gerber paints it in order: the whole sheet, then what is cleared, then what is added."""
        order = [dark for dark, _, _ in shapes]
        clears = order.index(True, 1) - 1
        if not order[0] or order[1:] != [False] * clears + [True] * (len(order) - 1 - clears):
            fail("an inner-layer Gerber is not in the known order")
        sheet = shapes[0][1]
        if min(p[0] for p in sheet) > self.edge[0] or max(p[0] for p in sheet) < self.edge[2] \
                or min(p[1] for p in sheet) > self.edge[1] or max(p[1] for p in sheet) < self.edge[3]:
            fail("an inner-layer pour does not reach the board edge")
        pour = Pour(self.edge)
        cleared = shapes[1:1 + clears]
        borders = {(frozenset((tuple(p), tuple(q)))) for _, pts, d in cleared if d is not None and len(pts) == 2 for p, q in [pts]}
        for _, points, diameter in cleared:
            if diameter is None:
                edges = [frozenset(e) for e in zip(points, points[1:] + points[:1])]
                known = [e in borders for e in edges]
                if any(known) and not all(known):
                    fail("a cleared area has only part of its border")
                width = next((d for _, pts, d in cleared if d is not None and len(pts) == 2 and frozenset(pts) == edges[0]), 0.0)
                if not all(known):
                    for edge in zip(points, points[1:] + points[:1]):
                        pour.stroke(edge, 0.0, False)
                pour.clear_area(points, width / 2)
            else:
                pour.stroke(points, diameter / 2, False)
        # What is added back is the layer's own pads, tracks and lettering, which are already drawn, and the thermal spokes.
        known = collections.Counter()
        for shape, _ in self.shapes[side]:
            for ((ax, ay), (bx, by)), radius in shape.strokes if shape.polygon is None else ():
                known[(round(ax, 3), round(ay, 3), round(bx, 3), round(by, 3), round(radius * 2, 2))] += 1
        squares = [shape.polygon for shape, _ in self.shapes[side] if shape.polygon is not None]
        near = lambda p, q: abs(p[0] - q[0]) < 0.002 and abs(p[1] - q[1]) < 0.002
        added = collections.Counter()
        for _, points, diameter in shapes[1 + clears:]:
            if diameter is not None:
                added["strokes" if len(points) == 2 else "pads"] += 1
            elif any(all(any(near(p, q) for q in square) for p in points) for square in squares):
                added["pads"] += 1
            elif len(points) == 4:
                pour.add_quad(points)
                added["spokes"] += 1
            else:
                fail("an unknown area was added to an inner-layer pour")
        strokes = sum(len(s.strokes) for s, _ in self.shapes[side] if s.polygon is None and s.strokes[0][0][0] != s.strokes[0][0][1])
        pads = sum(1 for p in self.physical if side in p["sides"])
        if added["pads"] != pads or added["strokes"] != strokes:
            fail(f"the {side} Gerber and the layout differ: {dict(added)}, {pads} pads, {strokes} strokes")
        self.by_layer[side]["thermalSpokes"] = added["spokes"]
        joints = []
        for loops in pour.islands():
            self.by_layer[side]["pourAreas"] += 1
            self.stats["pourAreas"] += 1
            joint, element_id = self.joint(), f"pour_{side}_{self.by_layer[side]['pourAreas']}"
            self.element(self.copper[side]["zones"], "path", element_id, "zone", attrs(d=path_data(loops, close=True)))
            joints.append(joint)
            size = 0.0
            for loop in loops:
                size += area(loop)
            self.pour_size[element_id] = (round(size, 2), *loops[0][0])
            self.shapes[side].append((Shape([(e, 0.0) for loop in loops for e in zip(loop, loop[1:] + loop[:1])], pour=True), joint))
            self.art.append((joint, side, element_id))
        # Every pad and track was cleared first. One that joins the pour crosses the pour's edge, which join() finds,
        # unless its spokes cover it completely; then the pour covers its middle.
        for pad in self.physical:
            island = pour.island_at(pad["x"], pad["y"]) if side in pad["sides"] else None
            if island is not None:
                self.connect(pad["joint"], joints[island])

    def read_silk(self):
        n = 0
        for o in self.objects:
            if o["layer"] not in SILK_SIDES or o["type"] in (PAD, SURFACE_PAD):
                continue
            n += 1
            group, css = self.silk[SILK_SIDES[o["layer"]]], "silk"
            if o["type"] == TEXT:
                if not o["flag"]:
                    self.stats["hiddenTexts"] += 1
                    continue
                if not o["strokes"]:
                    fail("a visible text has no lettering")
                width = {s["w"] for s in o["strokes"]}
                if len(width) != 1 or any(s["type"] != TRACK for s in o["strokes"]):
                    fail("unknown lettering")
                width, data = width.pop() / UNIT, path_data([s["points"] for s in o["strokes"]])
                self.stats["silkTexts"] += 1
            elif o["type"] == CIRCLE:
                _, width, _, _ = arc_of(o)
                data, css = arc_path(o), "silk filled" if o["flag"] else "silk"
            elif o["type"] == TRACK:
                width, data = o["w"] / UNIT, path_data([o["points"]])
            else:
                points = [p for i, p in enumerate(o["points"]) if p != o["points"][i - 1]]
                width, data, css = o["w"] / UNIT, path_data([thin(points, SILK_TOLERANCE)], close=True), "silk filled"
            self.element(group, "path", f"silk_{n}", css, attrs(d=data, stroke_width=num(width * SCALE)))
        self.stats["silkShapes"] = n

    def join(self):
        """Connect everything on a layer whose copper overlaps. A drilled pad is one joint on all its layers."""
        cell = 2.0
        for shapes in self.shapes.values():
            grid, areas = collections.defaultdict(list), collections.defaultdict(list)
            for shape, joint in shapes:
                if shape.polygon:
                    xs, ys = [p[0] for p in shape.polygon], [p[1] for p in shape.polygon]
                    for i in range(math.floor(min(xs) / cell), math.floor(max(xs) / cell) + 1):
                        for j in range(math.floor(min(ys) / cell), math.floor(max(ys) / cell) + 1):
                            areas[i, j].append((shape.polygon, joint))
            for shape, joint in shapes:
                # A shape wholly inside a filled area does not cross its edge, so test one point of each.
                (x, y), _ = shape.strokes[0][0]
                for polygon, other in areas[math.floor(x / cell), math.floor(y / cell)]:
                    if other != joint and inside((x, y), polygon):
                        self.connect(joint, other)
                for segment, radius in shape.strokes:
                    (ax, ay), (bx, by) = segment
                    left, right = min(ax, bx) - radius, max(ax, bx) + radius
                    low, high = min(ay, by) - radius, max(ay, by) + radius
                    for i in range(math.floor(left / cell), math.floor(right / cell) + 1):
                        for j in range(math.floor(low / cell), math.floor(high / cell) + 1):
                            for l, r, b, h, other_segment, other_radius, other in grid[i, j]:
                                if l < right and r > left and b < high and h > low and self.root(other) != self.root(joint) \
                                        and between(segment, other_segment) < radius + other_radius - 1e-4:
                                    self.connect(joint, other)
                            if not shape.pour:      # pours are listed last, and never touch each other
                                grid[i, j].append((left, right, low, high, segment, radius, joint))

    def name_nets(self):
        """Name each connection from its pads' labels: the commonest label, or all of them if none is commonest."""
        members = collections.defaultdict(list)
        for pad in self.physical:
            members[self.root(pad["joint"])].append(pad)
        self.nets, self.conflicts, used = {}, [], collections.defaultdict(list)
        for n, (root, pads) in enumerate(sorted(members.items(), key=lambda e: e[1][0]["id"]), 1):
            labels = collections.Counter(p["label"] for p in pads if p["label"])
            ranked = sorted(labels.items(), key=lambda e: (-e[1], e[0]))
            tie = [label for label, count in ranked if count == ranked[0][1]]
            net = {"id": f"NET{n}", "name": " / ".join(tie), "pads": len(pads)}
            self.nets[root] = net
            if net["name"]:
                used[net["name"]].append(net)
            if len(labels) > 1:
                other = [{"label": p["label"], "pad": self.describe(p)} for p in pads if p["label"] and (len(tie) > 1 or p["label"] != tie[0])]
                self.conflicts.append({"traceId": net["id"], "name": net["name"], "labels": dict(ranked), "others": other})
        self.shared = [{"name": name, "traceIds": [n["id"] for n in nets]} for name, nets in sorted(used.items()) if len(nets) > 1]
        self.ground = max((n for n in self.nets.values() if n["name"] == "GND"), key=lambda n: n["pads"])["id"]
        self.stats["connections"] = len(self.nets)
        self.stats["namedConnections"] = sum(1 for n in self.nets.values() if n["name"])
        self.stats["singlePadConnections"] = sum(1 for n in self.nets.values() if n["pads"] == 1)
        self.stats["labelConflicts"], self.stats["sharedNames"] = len(self.conflicts), len(self.shared)

    def name_from_rev2(self, rev2):
        """Name pins, and the listed unlabelled connections, from the Amiga 4000D Rev 2."""
        self.pin_names, at = {}, {}
        for pad in self.physical:
            pin = self.pins.get(pad["id"])
            if pin:
                at[f"{pad['part']} {pin}"] = pad
                name, signal = ("", "") if pad["part"] in NOT_NAMED else rev2.get((SAME_TYPE.get(pad["part"], pad["part"]), pin), ("", ""))
                if pad["part"] in REV2_CONNECTORS and not signal.startswith("N$"):      # N$ is a signal without a name
                    name = CONNECTOR_WORDS.get(signal, signal)
                if name:
                    self.pin_names[pad["id"]] = name
        for part, count in REV2_CONNECTORS.items():
            if sum(place.startswith(part + " ") for place in at) != count or sum(key[0] == part for key in rev2) != count:
                fail(f"{part} does not have {count} pins on both boards")
        taken = sorted(f"{place} {self.pin_names[pad['id']]}" for place, pad in at.items() if pad["id"] in self.pin_names)
        digest = hashlib.sha256("\n".join(taken).encode()).hexdigest()
        if digest != REV2_NAMES_SHA256:
            fail(f"the pin names from the Rev 2 are not the ones that were checked: {len(taken)} names, SHA-256 {digest}")
        used = {net["name"] for net in self.nets.values()}
        self.from_rev2 = []
        for name, place in SIGNALS_FROM_REV2.items():
            net = self.nets[self.root(at[place]["joint"])]
            if net["name"] or name in used or rev2[tuple(place.split())][1] != name:
                fail(f"{place} can no longer take the name {name} from the Rev 2")
            net["name"] = name
            self.from_rev2.append({"traceId": net["id"], "name": name, "pin": place})
        self.names_from_rev2, self.stats["signalsFromRev2"] = len(taken), len(self.from_rev2)

    def name_from_documents(self):
        """Name the pins that the Rev 2 does not name, from DOCUMENT_NAMES. Every pin listed must exist, once, unnamed."""
        at = {(pad["part"], self.pins[pad["id"]]): pad["id"] for pad in self.physical if pad["id"] in self.pins}
        self.document_names, count = [], collections.Counter(part for part, _ in at)
        for parts, document, names in DOCUMENT_NAMES:
            for part in parts.split():
                if isinstance(names, str):
                    by_pin = {str(n): name for n, name in enumerate(names.split(), 1)}
                    if len(by_pin) != count[part]:
                        fail(f"{part} has {count[part]} pins, not the {len(by_pin)} that are named")
                else:
                    by_pin = names
                for pin, name in by_pin.items():
                    pad = at.get((part, pin))
                    if pad is None or pad in self.pin_names:
                        fail(f"{part} pin {pin} does not exist, or already has a name")
                    self.pin_names[pad] = name
            title, url = DOCUMENTS[document]
            self.document_names.append({"parts": parts.split(), "pins": "All" if len(by_pin) == count[part] else ", ".join(by_pin), "source": title, "url": url})
            self.stats["namesFromDocuments"] += len(by_pin) * len(parts.split())
        self.stats["namedPins"] = self.names_from_rev2 + self.stats["namesFromDocuments"]

    def describe(self, pad):
        pin = self.pins.get(pad["id"])
        place = pad["part"] + (f" pin {pin}" if pin else "") if pad["part"] else pad["free"]
        return f"{place} at {pad['x']:.1f}, {-pad['y']:.1f} mm"

    def write_records(self):
        self.traces = {n["id"]: {f: [] for f in FIELDS} for n in self.nets.values()}
        for pad in self.physical:
            net, (tag, geometry, filled) = self.nets[self.root(pad["joint"])], pad["art"]
            pin, pin_name = self.pins.get(pad["id"], ""), self.pin_names.get(pad["id"])
            for side in pad["sides"]:
                art, target = f"art_{side}_{pad['id']}", f"click_{side}_{pad['id']}"
                self.element(self.copper[side]["pads"], tag, art, "pads filled" if filled else "pads", geometry)
                self.element(self.copper[side]["targets"], tag, target, "pads_click", geometry)
                self.traces[net["id"]][FIELD_PREFIX[side] + "PadOverlay"].append(art)
                self.traces[net["id"]][FIELD_PREFIX[side] + "PadTargets"].append(target)
                self.pads.append({"_DOT": target, "_LINE": net["id"], "_NAME": pad["part"] or pad["free"],
                                  "_PARTVALUE": self.value.get(pad["part"], ""), "_PININFO": f"{pin} ({pin_name})" if pin_name else pin,
                                  "_LAYER": side, "_SIGNAL": net["name"]})
                self.by_layer[side]["padRecords"] += 1
        self.loose = []
        for joint, side, element_id in self.art:
            net = self.nets.get(self.root(joint))
            if net:
                self.traces[net["id"]][FIELD_PREFIX[side] + "Copper"].append(element_id)
            else:
                size, x, y = self.pour_size.get(element_id, (None, 0, 0))
                self.loose.append({"id": element_id, "layer": side, **({} if size is None else {"squareMm": size, "at": [round(x, 1), round(-y, 1)]})})
        self.stats["copperWithoutPads"] = len(self.loose)
        self.stats["padRecords"] = len(self.pads)

    def svg(self):
        x1, y1, x2, y2 = self.outline
        m = FIT_MARGIN
        self.view_box = {"x": round(x1 - m, 4), "y": round(y1 - m, 4), "width": round(x2 - x1 + 2 * m, 4), "height": round(y2 - y1 + 2 * m, 4)}
        self.clip = "M{0} {1}L{2} {1}L{2} {3}L{0} {3}Z".format(*(round(v, 4) for v in self.outline))
        vb = self.view_box
        group = lambda gid, items: f'<g id="{gid}">' + "".join(items) + "</g>"
        parts = [
            f'<svg xmlns="http://www.w3.org/2000/svg" id="reamiga_board" viewBox="{vb["x"]} {vb["y"]} {vb["width"]} {vb["height"]}">',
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


ADAPTER = r"""// ReAmiga 4000CR adapter. Board data: John Hertell and Róbert Tihanyi; see licenses/reamiga-4000cr/NOTICE.txt for the terms.
// Generated by scripts/build_reamiga_4000cr.py. Sprint Layout conventions stay in this file.
(function(){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 // Each view shows its own layer's copper, pads and click targets. Drilled holes go right through, so every view shows them.
 const LAYERS=['TOP','IN1','IN2','BOT'];
 const groupsFor=side=>Object.fromEntries(LAYERS.flatMap(l=>['copper_','pads_','targets_'].map(g=>[g+l,l===side])).concat([['silk_TOP',side==='TOP'],['silk_BOT',side==='BOT'],['holes',true]]));
 const manifest={
  id:'__ID__',name:'ReAmiga',revision:'4000CR',
  title:'Amiga PCB Workbench — ReAmiga 4000CR',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'ReAmiga 4000CR PCB',versionLabel:'REAMIGA 4000CR',
  viewBox:__VIEWBOX__,viewBoxRevision:3,
  // Turned a quarter clockwise from the source on every side, so CN651 is along the bottom, as on the Amiga 4000D.
  rotation:90,
  viewportClip:{d:'__CLIP__',margin:__MARGIN__},
  defaultSide:'TOP',defaultTheme:'green',
  geometryFields:__FIELDS__,
  selectableGeometryFields:__SELECTABLE__,
  layerToSide:{TOP:'TOP',IN1:'IN1',IN2:'IN2',BOT:'BOT'},
  svg:{rootId:'reamiga_board',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',opposite:['BOT'],groups:groupsFor('TOP')},
   IN1:{label:'Inner 1',opposite:['TOP','BOT'],groups:groupsFor('IN1')},
   IN2:{label:'Inner 2',opposite:['TOP','BOT'],groups:groupsFor('IN2')},
   BOT:{button:'back',label:'Bottom',mirrored:true,opposite:['TOP'],groups:groupsFor('BOT')}
  },
  themes:['green','black','white'],
  dataQualityReport:{script:'js/data-quality/data-quality-__ID__.js',title:'ReAmiga 4000CR — Data Quality Report',subtitle:'Source layout coverage and import diagnostics'}
 };
 // The layout gives a bare value ("4K7"); its reference says what the part is. The viewer's other boards write
 // "Resistor 4K7", which search and the pad tooltip rely on, so the type is put in front.
 const TYPES=[[/^E?R\d/,'Resistor'],[/^RP\d/,'Resistor pack'],[/^E?C\d/,'Capacitor'],[/^D\d/,'Diode']];
 const partValue=(id,value)=>{const type=TYPES.find(([re])=>re.test(id));return value&&type&&!/^(LED|LM385)$/.test(value)?type[1]+' '+value:value;};
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:r._LINE,name:r._NAME,value:partValue(r._NAME,r._PARTVALUE),pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r._SIGNAL}));
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:'',type:c.COMPONENT,value:partValue(c.ID,c.PART_VALUE)}));
 const isGroundLine=id=>id==='__GROUND__';
 const isUnconnectedTrace=()=>false;
 const unconnectedTraceLabel=()=>'';
 const signalName=row=>row&&isGroundLine(row.traceId)?'GROUND':row&&row.signal||'Unlabelled source net';
 const conflicts=new Map(QA_DATA.labelConflicts.map(c=>[c.traceId,c])),fromRev2=new Set(QA_DATA.signalsFromRev2.map(s=>s.traceId)),shared=new Map(QA_DATA.sharedNames.flatMap(s=>s.traceIds.map(id=>[id,s])));
 function traceWarnings(id){
  const out=[],conflict=conflicts.get(id),same=shared.get(id);
  if(conflict)out.push('<li><strong>The source labels disagree on this connection.</strong> '+conflict.others.map(o=>esc(o.pad)+' is labelled '+esc(o.label)).join('; ')+'. The copper joins them, so they are shown as one connection.</li>');
  if(same)out.push('<li><strong>'+same.traceIds.length+' separate connections are labelled '+esc(same.name)+'.</strong> No copper joins them; often a resistor or a jumper sits between them. Only this one is highlighted.</li>');
  if(fromRev2.has(id))out.push('<li><strong>The source does not name this connection.</strong> The name comes from the same pin on the Amiga 4000D Rev 2, which joins the same parts.</li>');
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
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces:LINE_DATA,qa:QA_DATA,canonicalTraceId:id=>id,relatedTraceIds:id=>[id],isGroundLine,isUnconnectedTrace,unconnectedTraceLabel,signalName,traceWarnings:(...args)=>[...rgbNote(args[0]),...traceWarnings(...args)]};
})();
"""


def natural(text):
    return [int(p) if p.isdigit() else p for p in re.split(r"(\d+)", text)]


def quality_data(board):
    unnumbered = sorted(board.without_pins, key=natural)
    connectors = []
    by_part = collections.defaultdict(collections.Counter)
    for row in board.pads:
        by_part[row["_NAME"]][row["_LAYER"]] += 1
    for c in board.components:
        if re.match(r"(CN|J)\d", c["ID"]):
            connectors.append({"id": c["ID"], "value": c["PART_VALUE"], "padsByLayer": dict(by_part[c["ID"]])})
    return {
        "source": {
            "archive": Path(ARCHIVE).name, "file": LAYOUT, "fileSha256": SOURCES[LAYOUT][1], "homepage": HOMEPAGE,
            "innerLayerFiles": list(GERBERS.values()), "designers": "John Hertell and Róbert Tihanyi",
        },
        "counts": {**{k: board.stats[k] for k in EXPECTED}, "traceRecords": len(board.traces)},
        "layers": {side: dict(c) for side, c in board.by_layer.items()},
        "sourceConventions": {
            "connections": "The layout file has no netlist. Connections are worked out from the copper: what touches on a layer, and what a plated hole joins.",
            "names": "Signal names are the labels the designers put on the pads. A connection takes the label most of its pads carry.",
            "addedNames": f"{len(board.from_rev2)} connections without a label take the name that the Amiga 4000D Rev 2 board data has for them, where both boards join the same parts. The panel says so when you select one.",
            "records": "A drilled pad or a via has one record on each of the four copper layers, so one physical pin is listed four times. The Gerbers have its copper on every layer.",
            "ground": board.ground + ", labelled GND, is ground.",
            "pours": "The layout file does not store the inner-layer copper areas. Their outlines are traced from the inner-layer Gerbers, to within about 0.01 mm on straight and curved edges; sharp corners are cut by up to 0.05 mm.",
            "pinNumbers": "The layout file does not number pins. A number is shown only where the pin order was confirmed against the A4000D Rev 2 board, or the part uses the same footprint as a confirmed one. The processor, U100, is numbered from the pin 1 mark on the silkscreen, and the maths chip, U101, against Commodore's schematic. The delay line, U102, has the pads of two packages, so its numbers start with DIP or SO.",
            "pinNames": "The layout file does not name pins. Pin names come from the Amiga 4000D Rev 2 board data, for parts of the same type. On the processor slot and the two risers, CN651, CN600 and CN452, a pin takes the name of its signal there. The pins it does not name take theirs from datasheets and from Commodore's schematic, listed below. The rest show only a number.",
            "values": "The part type is put in front of a resistor's, capacitor's or diode's value, from its reference.",
            "precision": "Positions are rounded to 1 micrometre.",
        },
        "partsWithoutPinNumbers": unnumbered,
        "partsWithoutPads": board.without_pads,
        "labelConflicts": board.conflicts,
        "sharedNames": board.shared,
        "signalsFromRev2": board.from_rev2,
        "pinNamesFromDocuments": board.document_names,
        "decorativeCopper": [c["id"] for c in board.loose if "squareMm" not in c],
        "unusedPourAreas": {
            "count": sum("squareMm" in c for c in board.loose),
            "underTenthSquareMm": sum(c.get("squareMm", 1) < 0.1 for c in board.loose),
            "overOneSquareMm": sorted((c for c in board.loose if c.get("squareMm", 0) > 1), key=lambda c: (-c["squareMm"], c["id"])),
        },
        "connectors": sorted(connectors, key=lambda c: natural(c["id"])),
    }


def read_sources():
    """Read the archive's files into memory, after checking that it holds exactly the audited ones."""
    with zipfile.ZipFile(ROOT / ARCHIVE) as archive:
        entries = {i.filename: i for i in archive.infolist()}
        if set(entries) != set(SOURCES) or len(archive.infolist()) != len(SOURCES):
            fail("the source archive holds other files than expected")
        files = {}
        for name, (size, digest) in SOURCES.items():
            if entries[name].file_size != size:
                fail(name + " is not the audited size")
            with archive.open(name) as f:
                files[name] = f.read(size + 1)      # never more than the audited size, whatever the header says
            if len(files[name]) != size or hashlib.sha256(files[name]).hexdigest() != digest:
                fail(name + "'s SHA-256 is wrong")
    return files


def main():
    files = read_sources()
    board = Board(read_layout(files[LAYOUT]), {side: files[name].decode("ascii") for side, name in GERBERS.items()})
    svg, qa = board.svg(), quality_data(board)
    adapter = ADAPTER
    for token, value in {
        "__ID__": BOARD_ID, "__VIEWBOX__": json.dumps(board.view_box), "__CLIP__": board.clip, "__MARGIN__": str(CLIP_MARGIN),
        "__FIELDS__": json.dumps(FIELDS, separators=(",", ":")), "__GROUND__": board.ground,
        "__SELECTABLE__": json.dumps([f for f in FIELDS if f.endswith("Copper")], separators=(",", ":")),
    }.items():
        adapter = adapter.replace(token, value)

    out = ROOT / "data" / BOARD_ID
    out.mkdir(parents=True, exist_ok=True)
    notice = "ReAmiga 4000CR %s. Derived from John Hertell and Róbert Tihanyi's layout; terms in licenses/reamiga-4000cr/NOTICE.txt."
    for name, title, constant, value in (
        ("board.js", "artwork", "SVG_MARKUP", svg), ("pads.js", "pad and via records", "FULL_SET", board.pads),
        ("traces.js", "connections and their artwork", "LINE_DATA", board.traces), ("components.js", "components", "COMPONENTS", board.components),
        ("qa.js", "source-data notes", "QA_DATA", qa),
    ):
        text = f"// {notice % title}\nconst {constant} = {json.dumps(value, ensure_ascii=False, separators=(',', ':'))};\n"
        (out / name).write_text(text, encoding="utf-8", newline="\n")
    (out / "adapter.js").write_text(built_in_circuits.add(probe_points.add(port_pins.add(adapter, "reamiga-4000cr"), "reamiga-4000cr"), "reamiga-4000cr"), encoding="utf-8", newline="\n")
    print(json.dumps({"status": "PASS", "board": BOARD_ID, "counts": qa["counts"], "layers": qa["layers"],
                      "bytes": {p.name: p.stat().st_size for p in sorted(out.iterdir())}}, indent=1))


if __name__ == "__main__":
    main()
