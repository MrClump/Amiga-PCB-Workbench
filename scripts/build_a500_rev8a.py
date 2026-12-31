#!/usr/bin/env python3
"""Build the Amiga 500 Rev 8A package from the supplied, checksum-pinned SQL source."""
import argparse
import collections
import hashlib
import json
import re
import sys
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import port_pins  # noqa: E402  (names of the port pins, issue #300)
import built_in_circuits  # noqa: E402  (the saved circuits every copy has, issue #371)
import probe_points  # noqa: E402  (where to hold a probe, issue #283)
import source_archive  # noqa: E402  (guarded source-archive extraction, issue #128)

ARCHIVE_SHA256 = "6de6a930f92b98f0bb12fcde189116d6356db7070e03593ea3bae183e2b3b898"
SQL_SHA256 = "c65b446884da8703dea4fc1eb207b4ae751ccfcfc1f935f26f96145e3a043fb5"
TABLES = {
    "COMPONENT": ["LAYER", "ID", "COMPONENT", "PART_VALUE", "FINGER"],
    "DATA_SVG": ["_LINE"],
    "FULL_SET": ["_DOT", "_NAME", "_PARTVALUE", "_PININFO", "_LAYER", "_FINGER", "_SIGNAL", "SIGNAL_LINE", "_LINE"],
    "LINE": ["_LINE", "LINETOP", "LINEBOT", "flash_BOT", "flash_TOP", "flash_SMT", "flash_SMB", "CPT", "CPB", "PAD_TOP", "PAD_BOT"],
}
GEOMETRY = {
    "topCopper": "LINETOP", "bottomCopper": "LINEBOT",
    "bottomFlash": "flash_BOT", "topFlash": "flash_TOP",
    "topSolderMask": "flash_SMT", "bottomSolderMask": "flash_SMB",
    "topPadOverlay": "CPT", "bottomPadOverlay": "CPB",
    "topPadTargets": "PAD_TOP", "bottomPadTargets": "PAD_BOT",
}
PAD_TARGET_FIELDS = {"topPadTargets", "bottomPadTargets"}
REPAIRED_ELEMENT_ID = "57c81de27993bcab4e37a4f7e8e160ce"
BAD_ATTRIBUTE = 'stroke-width="1""'
P1B_PIN = re.compile(r"click_BOT_CONNB(\d\d)")
P1B_HIDDEN = 'style="visibility: hidden; pointer-events: none;"'
P1B_SHOWN = 'style="visibility: visible; pointer-events: visible;"'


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
        encoding="utf-8",
    )


def match_p1b_pads(svg, pads, source_lines):
    """Give the shapes of edge connector P1B the IDs of their pads (issue #321).

    FULL_SET calls pin 6 click_BOT_CONNB06; the artwork calls it click_TOP_CONNB06, though it is in the bottom
    group, layer_CPB. A shape is renamed only if the source's own LINE record for the pad's net lists it, under
    either name, as bottom pad overlay (CPB). The shapes are also hidden by an inline style, which P1A's are not,
    so each one takes P1A's. Pad records are not changed. Returns the artwork and the renamed IDs, new to old.
    """
    group = re.search(r'<g [^>]*\bid="layer_CPB"[^>]*>(.*?)</g>', svg, re.S)
    if not group:
        raise RuntimeError("layer_CPB is missing")
    body = group.group(1)
    pad_ids = {pad["_DOT"] for pad in pads}
    overlay = {row["_LINE"]: split_refs(row["CPB"]) for row in source_lines}
    renamed = {}
    for pad in pads:
        if pad["_NAME"] != "P1B":
            continue
        pin = P1B_PIN.fullmatch(pad["_DOT"])
        if not pin or int(pin.group(1)) != int(pad["_PININFO"]) or pad["_LAYER"] != "BOT":
            raise RuntimeError("Unexpected P1B pad record " + repr(pad))
        old, new = "click_TOP_CONNB" + pin.group(1), pad["_DOT"]
        if old in pad_ids or 'id="' + new + '"' in svg:
            raise RuntimeError("The P1B IDs have changed; review the source before rebuilding: " + new)
        if not {old, new} & set(overlay[pad["_LINE"]]):
            raise RuntimeError("The net of " + new + " does not list its shape")
        shape = P1B_HIDDEN + ' class="pads" id="' + old + '"'
        if body.count(shape) != 1:
            raise RuntimeError("Unexpected P1B shape for " + new)
        body = body.replace(shape, P1B_SHOWN + ' class="pads" id="' + new + '"')
        renamed[new] = old
    if len(renamed) != 38:
        raise RuntimeError("Expected 38 P1B pads, found " + str(len(renamed)))
    return svg[:group.start(1)] + body + svg[group.end(1):], renamed


# Fingers of edge connector P1 that the source draws but has no pad record for (issue #321). P1A has the odd pins, on the
# top, and P1B the even ones. Each one's net is that of the copper drawn in it. The copper of pins 9, 11 and 20 is listed
# on GROUND, but no track, via or other copper touches it, and Locator2 has each on a net of its own. So they are not
# connected, as the same kind of pin is on the Amiga 1200 Rev 2B.
NULL_PAD = "NULL_PAD:"
ADDED_PINS = {
    # pin: (net of its copper in the source, copper). The flashes are numbered in order down the connector.
    1: ("LINE1", "9100b32598b226866bf24465ab9a6113"),
    2: ("LINE1", "6dd30b32b6613657357c55dbf01c3b53"),
    3: ("LINE1", "9b7f6b195b87c5dcc3329c133dccbd77"),
    4: ("LINE1", "abfee24a7b4c6b732e08de6ddabe21af"),
    9: ("LINE1", "829316f15655b502549f3f0218336f8f"),
    11: ("LINE1", "d06aa54b689517d4f1effeae08a21c62"),
    12: ("LINE1", "255a949e3ce0cd42e31b1012297ece03"),
    13: ("LINE1", "da016901d3374d9d69aa4aa1be03f91d"),
    20: ("LINE1", "e12090ba2ca1dccc3b2cede897d07faf"),
    25: ("LINE1", "5da129d33cb4910e23bc38d65b9a1b74"),
    37: ("LINE1", "ee6f47534785a6409bd705987361d746"),
    49: ("LINE1", "9802e009b5cc79591f89420a76ff0662"),
    61: ("LINE1", "ea8aa0fff708b77d95ae69fb254141d1"),
    73: ("LINE1", "7959cf4bc5727653995c5bdb0054b51e"),
    85: ("LINE1", "160e7329fc410e2c77a39f50589acf9c"),
    86: ("LINE441", "e65d6fe100304b86471370a4d74f2c0e"),
}
UNCONNECTED_PINS = (9, 11, 20)
DRAWN_P1B_SHAPES = (12, 20, 86)  # The source has a hidden shape for these; the other pins have none.
NET_LABELS = {"LINE1": ("GROUND", ""), "LINE441": ("D_5", "D_5")}


def add_missing_pins(svg, pads, source_lines):
    """Add the pads of edge connector P1 that the source has no record for, and P9 pin 1's top click shape (issue #321).

    Returns the artwork and what was added, for the QA data. pads and source_lines are added to in place.
    """
    lines = {row["_LINE"]: row for row in source_lines}

    def drawn(layer):
        """The corners and ends of the copper drawn in a layer, by ID."""
        found = {}
        group = re.search(r'<g [^>]*\bid="' + layer + r'"[^>]*>(.*?)</g>', svg, re.S).group(1)
        for tag, text in re.findall(r"<(path|circle)\b([^>]*)>", group):
            ident = re.search(r'\bid="([^"]+)"', text)
            if not ident or 'class="draw' not in text:
                continue
            if tag == "circle":
                found[ident.group(1)] = [tuple(float(re.search(r'\b' + k + '="([^"]+)"', text).group(1)) for k in ("cx", "cy"))]
            else:
                path = re.search(r'\bd="([^"]+)"', text).group(1)
                found[ident.group(1)] = [(float(x), float(y)) for x, y in re.findall(r"(-?[\d.]+)[ ,]+(-?[\d.]+)", path)]
        return found

    def box(ident):
        text = re.search(r'<rect ([^>]*)\bid="' + ident + '"', svg).group(1)
        return [re.search(r'\b' + k + '="([^"]+)"', text).group(1) for k in ("x", "y", "width", "height")]

    def add_shape(group, shape):
        result, count = re.subn(r'(<g [^>]*\bid="' + group + r'"[^>]*>)', lambda m: m.group(1) + "\n" + shape, svg)
        if count != 1:
            raise RuntimeError(group + " is missing")
        return result

    def add_refs(row, field, refs):
        row[field] = ",".join(split_refs(row[field]) + [ref for ref in refs if ref not in split_refs(row[field])])

    points = {"TOP": drawn("layer_top"), "BOT": drawn("layer_bot")}
    # The fingers with a record, and those added here, must be all 86.
    recorded = {int(pad["_PININFO"]) for pad in pads if pad["_NAME"] in ("P1A", "P1B")}
    if recorded & set(ADDED_PINS) or recorded | set(ADDED_PINS) != set(range(1, 87)):
        raise RuntimeError("The pins of P1 without a record have changed")
    added = []
    for pin, (source_net, copper) in ADDED_PINS.items():
        top, place = pin % 2 == 1, (pin - 1) // 2
        side, part, group, line_field, flash_field, mask_field, overlay = (
            ("TOP", "P1A", "layer_CPT", "LINETOP", "flash_TOP", "flash_SMT", "CPT") if top else
            ("BOT", "P1B", "layer_CPB", "LINEBOT", "flash_BOT", "flash_SMB", "CPB"))
        new = ("click_TOP_CONNT%02d" if top else "click_BOT_CONNB%02d") % pin
        end_pad = "flash_%s_%d" % (side, (3366 if top else 9830) + place)
        mask = "%s_%d" % (mask_field, (6874 if top else 13296) + place)
        y = 902.9 + place * 20
        # Everything drawn with a corner or an end in the finger: its own copper and end pad, and any track to it.
        touching = {ident for ident, at in points[side].items() if any(41 < px < 116 and abs(py - y) < 7 for px, py in at)}
        owners = {line for ident in touching - {end_pad} for line, row in lines.items() if ident in split_refs(row[line_field])}
        opening = [float(value) for value in box(mask)]
        if (not {copper, end_pad} <= touching or owners != {source_net} or (touching == {copper, end_pad}) != (pin in UNCONNECTED_PINS)
                or any(abs(a - b) > .01 for a, b in zip(opening, (47.4, y - 5, 60, 10)))):
            raise RuntimeError("The copper of P1 pin %d has changed; review the source before rebuilding" % pin)
        if any(pad["_DOT"] == new for pad in pads) or 'id="' + new + '"' in svg:
            raise RuntimeError("Unexpected shape or record for P1 pin %d" % pin)
        old = "click_TOP_CONNB%02d" % pin
        hidden = P1B_HIDDEN + ' class="pads" id="' + old + '"'
        if svg.count(hidden) != (pin in DRAWN_P1B_SHAPES):
            raise RuntimeError("Unexpected source shape for P1 pin %d" % pin)
        if pin in DRAWN_P1B_SHAPES:
            svg = svg.replace(hidden, P1B_SHOWN + ' class="pads" id="' + new + '"')
        else:
            # The other fingers' shapes are exactly their solder-mask openings, so this one is too.
            svg = add_shape(group, '<rect x="%s" y="%s" width="%s" height="%s" ' % tuple(box(mask)) + P1B_SHOWN + ' class="pads" id="' + new + '"></rect>')
        net, (signal, label) = source_net, NET_LABELS[source_net]
        if pin in UNCONNECTED_PINS:
            net, signal, label = NULL_PAD + new, "N/C", ""
            lines[net] = dict.fromkeys(source_lines[0], "")
            lines[net]["_LINE"] = net
            source_lines.append(lines[net])
            source = lines[source_net]
            source[line_field] = ",".join(ref for ref in split_refs(source[line_field]) if ref != copper)
        row = lines[net]
        row[overlay] = ",".join(new if ref == old else ref for ref in split_refs(row[overlay]))
        for field, refs in ((line_field, [copper]), (flash_field, [end_pad]), (mask_field, [mask]), (overlay, [new] if top else [new, old + "C"])):
            add_refs(row, field, refs)
        pads.append({"_DOT": new, "_NAME": part, "_PARTVALUE": "CONN", "_PININFO": str(pin), "_LAYER": side,
                     "_FINGER": "", "_SIGNAL": signal, "SIGNAL_LINE": label, "_LINE": net})
        added.append({"padId": new, "component": part, "pin": str(pin), "lineId": net, "sourceLineOfCopper": source_net,
                      "copper": copper, "shape": "source" if pin in DRAWN_P1B_SHAPES else mask})

    # P9 pin 1 is a through-hole pad: its bottom click shape is over the same copper, so the top one is a copy of it.
    if box("flash_TOP_3300") != box("flash_BOT_9797") or 'id="click_TOP_3300"' in svg:
        raise RuntimeError("P9 pin 1 has changed; review the source before rebuilding")
    shape = re.search(r'<rect [^>]*\bid="click_BOT_9797"[^>]*></rect>', svg).group(0).replace("click_BOT_9797", "click_TOP_3300")
    svg = add_shape("layer_CLT", shape)
    return svg, {"pads": added, "clickShapes": [{"padId": "click_TOP_3300", "component": "P9", "pin": "1", "copiedFrom": "click_BOT_9797"}]}


# Vias that the source draws, with click shapes, but has no pad record for (issue #321): one on both sides, and the bottom
# of five in the pads of jumpers, whose top pads do have records.
ADDED_VIAS = {
    # bottom shape: (top shape, drilled hole, net, the top pad's part and pin, or None if the top has no record either)
    "click_BOT_7557": ("click_TOP_1063", "flash_DRL_1221", "LINE62", None),
    "click_BOT_7337": ("click_TOP_3307", "flash_DRL_89", "LINE157", ("JP3B", "1 (A)")),
    "click_BOT_7338": ("click_TOP_3306", "flash_DRL_90", "LINE374", ("JP3", "1 (A)")),
    "click_BOT_8214": ("click_TOP_3321", "flash_DRL_444", "LINE302", ("JP10A", "2 (B)")),
    "click_BOT_8215": ("click_TOP_3320", "flash_DRL_445", "LINE303", ("JP10A", "1 (A)")),
    "click_BOT_9552": ("click_TOP_3339", "flash_DRL_871", "LINE254", ("JP11", "3 (C)")),
}


def add_missing_vias(svg, pads, source_lines):
    """Add pad records for the six vias in ADDED_VIAS. Returns what was added, for the QA data. pads is added to in place."""
    lines = {row["_LINE"]: row for row in source_lines}
    records = {pad["_DOT"]: pad for pad in pads}

    def centre(ident):
        tag, text = re.search(r'<(circle|rect) ([^>]*\bid="' + ident + r'"[^>]*)>', svg).groups()
        value = lambda k: float(re.search(r'(?:^|\s)' + k + '="([^"]+)"', text).group(1))
        return (value("cx"), value("cy")) if tag == "circle" else (value("x") + value("width") / 2, value("y") + value("height") / 2)

    added = []
    for bottom, (top, hole, net, pin) in ADDED_VIAS.items():
        x, y = centre(hole)
        record, flash = records.get(top), bottom.replace("click", "flash")
        if (any(abs(a - x) > .1 or abs(b - y) > .1 for a, b in (centre(top), centre(bottom), centre(flash)))
                or bottom in records or flash not in split_refs(lines[net]["flash_BOT"])
                or (record and (record["_LINE"], (record["_NAME"], record["_PININFO"]))) != (record and (net, pin))
                or (record is None) != (pin is None)):
            raise RuntimeError("The via at " + bottom + " has changed; review the source before rebuilding")
        labels = {(pad["_SIGNAL"], pad["SIGNAL_LINE"]) for pad in pads if pad["_LINE"] == net}
        if len(labels) != 1:
            raise RuntimeError("The labels of " + net + " have changed")
        if pin is None:
            # Nothing but this via's own net may be drawn at it on the top, and its track on the bottom must be on that net.
            owners = {line for line, row in lines.items() if {flash, top.replace("click", "flash")} & set(split_refs(row["flash_BOT"]) + split_refs(row["flash_TOP"]))}
            if owners != {net}:
                raise RuntimeError("The net of the via at " + bottom + " has changed")
        (signal, label), = labels
        for ident, side in ([(top, "TOP")] if pin is None else []) + [(bottom, "BOT")]:
            # The source numbers a via, on both sides, by its top shape.
            pads.append({"_DOT": ident, "_NAME": "Via", "_PARTVALUE": "#" + top.rsplit("_", 1)[1], "_PININFO": "", "_LAYER": side,
                         "_FINGER": "", "_SIGNAL": signal, "SIGNAL_LINE": label, "_LINE": net})
            added.append({"padId": ident, "lineId": net, "hole": hole, "topPad": " ".join(pin) if pin else ""})
    return added


# Fingers of P1A that the source records on the wrong net (issue #364): _SIGNAL names the net of the copper in the finger,
# but _LINE and SIGNAL_LINE name another. The owner approved the corrections on issue #364.
P1A_CORRECTIONS = {
    # pin: (source net, its label, net of the copper, its label)
    65: ("LINE243", "DRD_14", "LINE363", "D_14"),
    67: ("LINE340", "DRD_13", "LINE309", "D_13"),
    69: ("LINE397", "DRD_12", "LINE327", "D_12"),
}


def correct_p1a_pads(svg, pads, source_lines):
    """Check every P1A finger against the copper drawn in it, and correct the three that differ (issue #364).

    The pad records are not changed: the adapter applies the corrections returned here. The fingers' own shapes (CPT)
    are moved to the right net in source_lines, in place, so that each lights up with it.
    """
    lines = {row["_LINE"]: row for row in source_lines}
    top = re.search(r'<g [^>]*\bid="layer_top"[^>]*>(.*?)</g>', svg, re.S).group(1)
    owners = collections.defaultdict(set)
    for line, row in lines.items():
        for ref in split_refs(row["LINETOP"]):
            owners[ref].add(line)
    points = []
    for text in re.findall(r"<path\b([^>]*)>", top):
        ident, path = re.search(r'\bid="([^"]+)"', text), re.search(r'\bd="([^"]+)"', text)
        if ident and path and 'class="draw' in text:
            points += [(float(x), float(y), ident.group(1)) for x, y in re.findall(r"(-?[\d.]+)[ ,]+(-?[\d.]+)", path.group(1))]
    corrections, wrong = [], {}
    for pad in (pad for pad in pads if pad["_NAME"] == "P1A"):
        shape = re.search(r'<rect ([^>]*)\bid="' + pad["_DOT"] + '"', svg).group(1)
        x, y, width, height = (float(re.search(r'\b' + k + '="([^"]+)"', shape).group(1)) for k in ("x", "y", "width", "height"))
        nets = set().union(*(owners[ident] for px, py, ident in points if x - 1 < px < x + width + 1 and y < py < y + height))
        if nets != {pad["_LINE"]}:
            wrong[int(pad["_PININFO"])] = (pad, nets)
    if set(wrong) != set(P1A_CORRECTIONS):
        raise RuntimeError("P1A pins whose copper is on another net have changed: " + repr(sorted(wrong)))
    for pin, (source_net, source_label, net, label) in P1A_CORRECTIONS.items():
        pad, nets = wrong[pin]
        if (pad["_LINE"], pad["SIGNAL_LINE"], pad["_SIGNAL"], nets) != (source_net, source_label, label, {net}):
            raise RuntimeError("P1A pin %d has changed; review the source before rebuilding" % pin)
        if {row["SIGNAL_LINE"] for row in pads if row["_LINE"] == net} != {label}:
            raise RuntimeError("The labels of " + net + " have changed")
        shapes = [pad["_DOT"], pad["_DOT"] + "C"]
        source, target = split_refs(lines[source_net]["CPT"]), split_refs(lines[net]["CPT"])
        if source != shapes or target:
            raise RuntimeError("The shapes of P1A pin %d have changed; review the source before rebuilding" % pin)
        lines[source_net]["CPT"], lines[net]["CPT"] = "", ",".join(shapes)
        corrections.append({"padId": pad["_DOT"], "component": "P1A", "pin": str(pin), "layer": "TOP", "sourceLine": source_net,
                            "sourceSignal": source_label, "viewerTrace": net, "net": label})
    return corrections


def line_sort(value):
    match = re.fullmatch(r"LINE(\d+)", value)
    return (0, int(match.group(1))) if match else (1, value)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", default="docs/provenance/A500_REV8A.7z")
    parser.add_argument("--sql", help="Use an already-extracted SQL dump instead of extracting the archive.")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    work = root / ".build" / "a500-rev8a"
    work.mkdir(parents=True, exist_ok=True)

    if args.sql:
        sql_path = Path(args.sql)
    else:
        archive_path = Path(args.archive)
        if not archive_path.is_file():
            raise FileNotFoundError(
                "Source archive missing. Preserve A500_REV8A.7z at docs/provenance/ "
                "or pass --archive /path/to/A500_REV8A.7z."
            )
        actual_archive_hash = sha256(archive_path)
        if actual_archive_hash != ARCHIVE_SHA256:
            raise RuntimeError("Source archive SHA-256 mismatch: " + actual_archive_hash)
        sql_path = source_archive.extract_sql(archive_path, "A500_REV8A.sql", work)

    actual_sql_hash = sha256(sql_path)
    if actual_sql_hash != SQL_SHA256:
        raise RuntimeError("SQL SHA-256 mismatch: " + actual_sql_hash)
    sql = sql_path.read_text(encoding="utf-8")
    tables = {name: parse_table(sql, name, columns) for name, columns in TABLES.items()}
    source_components = tables["COMPONENT"]
    pads = tables["FULL_SET"]
    source_lines = tables["LINE"]
    svg_rows = tables["DATA_SVG"]

    for name, rows, key in (
        ("COMPONENT", source_components, "ID"),
        ("FULL_SET", pads, "_DOT"),
        ("LINE", source_lines, "_LINE"),
    ):
        values = [row[key] for row in rows]
        if len(values) != len(set(values)):
            raise RuntimeError("Duplicate " + key + " values in " + name)

    raw_svg = "\n".join(row["_LINE"] for row in svg_rows)
    start, end = raw_svg.find("<svg"), raw_svg.rfind("</svg>")
    if start < 0 or end < start:
        raise RuntimeError("Complete SVG root not found in DATA_SVG")
    svg = raw_svg[start:end + 6]
    if svg.count(BAD_ATTRIBUTE) != 1 or REPAIRED_ELEMENT_ID not in svg:
        raise RuntimeError("The documented single malformed SVG attribute has changed")
    svg = svg.replace(BAD_ATTRIBUTE, 'stroke-width="1"', 1)
    board_group = re.search(r'<g id="pcb_board"([^>]*)>', svg)
    if not board_group:
        raise RuntimeError("pcb_board frame group is missing")
    if re.search(r'\bclass\s*=', board_group.group(1)):
        raise RuntimeError("pcb_board already has a class; review the source before rebuilding")
    svg = svg[:board_group.start()] + '<g id="pcb_board" class="board"' + board_group.group(1) + ">" + svg[board_group.end():]

    svg, p1b_renamed = match_p1b_pads(svg, pads, source_lines)
    p1b_new_ids = {old: new for new, old in p1b_renamed.items()}
    svg, added_pins = add_missing_pins(svg, pads, source_lines)
    added_pins["vias"] = add_missing_vias(svg, pads, source_lines)
    pad_corrections = correct_p1a_pads(svg, pads, source_lines)

    svg_root = ET.fromstring(svg)
    if svg_root.attrib.get("pcbrev") != "A500_REV8A":
        raise RuntimeError("Unexpected SVG revision marker")
    if svg_root.attrib.get("xx") != "3080.5" or svg_root.attrib.get("yy") != "2170.5":
        raise RuntimeError("Unexpected A500 Rev 8A SVG dimensions")
    svg_ids_list = [element.attrib["id"] for element in svg_root.iter() if "id" in element.attrib]
    if len(svg_ids_list) != len(set(svg_ids_list)):
        raise RuntimeError("Duplicate SVG IDs")
    svg_ids = set(svg_ids_list)
    groups = {element.attrib.get("id") for element in svg_root.iter()
              if element.tag.endswith("g") and element.attrib.get("id")}
    required_groups = {"pcb_board", "layer_top", "layer_bot", "layer_all", "layer_XRT",
                       "layer_XRB", "layer_CPT", "layer_CPB", "layer_CLT", "layer_CLB"}
    if not required_groups.issubset(groups):
        raise RuntimeError("Missing side or frame groups: " + repr(sorted(required_groups - groups)))
    classes = {name for element in svg_root.iter()
               for name in element.attrib.get("class", "").split()}
    if not {"board", "draw", "pads", "pads_click", "silk", "hole"}.issubset(classes):
        raise RuntimeError("Missing required semantic SVG classes")

    line_map = {}
    for row in source_lines:
        ident = row["_LINE"]
        line_map[ident] = {canonical: [p1b_new_ids.get(ref, ref) for ref in split_refs(row[source])] for canonical, source in GEOMETRY.items()}
    if len(line_map) != 494:  # 491 in the source, and those of P1 pins 9, 11 and 20
        raise RuntimeError("Unexpected LINE row count")

    pads_by_line = collections.defaultdict(list)
    for pad in pads:
        if pad["_LAYER"] not in ("TOP", "BOT"):
            raise RuntimeError("Unexpected pad layer " + repr(pad["_LAYER"]))
        if pad["_LINE"] not in line_map:
            raise RuntimeError("Pad refers to missing LINE row: " + pad["_LINE"])
        pads_by_line[pad["_LINE"]].append(pad)

    missing_svg_pads = [pad for pad in pads if pad["_DOT"] not in svg_ids]
    missing_svg_pad_ids = {pad["_DOT"] for pad in missing_svg_pads}
    missing_svg_pads_by_line = collections.defaultdict(list)
    for pad in missing_svg_pads:
        missing_svg_pads_by_line[pad["_LINE"]].append({
            "padId": pad["_DOT"], "component": pad["_NAME"], "pin": pad["_PININFO"],
            "layer": pad["_LAYER"], "signal": pad["_SIGNAL"],
        })

    duplicate_geometry = []
    missing_geometry = []
    geometry_owners = collections.defaultdict(lambda: {"lineIds": set(), "fields": set()})
    for line_id, record in line_map.items():
        for field, refs in record.items():
            seen = set()
            unique = []
            for ref in refs:
                if ref in seen:
                    duplicate_geometry.append({"lineId": line_id, "field": field, "geometryId": ref})
                    continue
                seen.add(ref)
                if ref not in svg_ids:
                    if ref in missing_svg_pad_ids:
                        missing_geometry.append({"lineId": line_id, "field": field, "geometryId": ref})
                        continue
                    if field in PAD_TARGET_FIELDS:
                        continue
                    raise RuntimeError("Unexplained missing SVG geometry: " + line_id + "." + field + ":" + ref)
                unique.append(ref)
                if field not in PAD_TARGET_FIELDS:
                    geometry_owners[ref]["lineIds"].add(line_id)
                    geometry_owners[ref]["fields"].add(field)
            record[field] = unique

    shared_geometry = [
        {"geometryId": ident, "lineIds": sorted(item["lineIds"]),
         "fields": sorted(item["fields"])}
        for ident, item in geometry_owners.items() if len(item["lineIds"]) > 1
    ]
    shared_by_line = collections.defaultdict(list)
    for item in shared_geometry:
        for line_id in item["lineIds"]:
            shared_by_line[line_id].append(item["geometryId"])

    no_copper = {}
    for line_id, rows in pads_by_line.items():
        record = line_map[line_id]
        if not record["topCopper"] and not record["bottomCopper"]:
            no_copper[line_id] = {
                "lineId": line_id, "padCount": len(rows),
                "components": sorted({row["_NAME"] for row in rows if row["_NAME"] != "Via"}),
                "signals": sorted({row["_SIGNAL"] for row in rows if row["_SIGNAL"]}),
            }

    # Supplement omitted component index entries only from consistent FULL_SET data.
    components = list(source_components)
    component_ids = {row["ID"] for row in components}
    component_supplements = []
    component_gaps = sorted({row["_NAME"] for row in pads if row["_NAME"] not in ("", "Via")} - component_ids)
    unresolved_component_gaps = []
    for ref in component_gaps:
        rows = [row for row in pads if row["_NAME"] == ref]
        values = {row["_PARTVALUE"] for row in rows}
        layers = {row["_LAYER"] for row in rows}
        fingerprints = {row["_FINGER"] for row in rows if row["_FINGER"]}
        if len(values) != 1 or not layers:
            unresolved_component_gaps.append(ref)
            continue
        label = next(iter(values))
        if label == "Mounting hole":
            component_type, part_value = "Mounting hole", ""
        else:
            match = re.match(r"^(.+?)\s+(.+)$", label)
            component_type, part_value = (match.group(1), match.group(2)) if match else (label, label)
        fingerprint = ""
        if len(fingerprints) == 1:
            candidate = next(iter(fingerprints))
            refs = split_refs(candidate)
            if refs and all(item in svg_ids for item in refs):
                fingerprint = candidate
        layer = next(iter(layers)) if len(layers) == 1 else "BOTH"
        components.append({
            "LAYER": layer, "ID": ref, "COMPONENT": component_type,
            "PART_VALUE": part_value, "FINGER": fingerprint,
        })
        component_supplements.append({
            "id": ref, "layer": layer, "componentType": component_type,
            "partValue": part_value, "fingerprintAvailable": bool(fingerprint),
            "note": "Supplemented from consistent FULL_SET records; no COMPONENT row exists.",
        })
    components.sort(key=lambda row: row["ID"])

    click_elements = [
        element for element in svg_root.iter()
        if "pads_click" in element.attrib.get("class", "").split() and element.attrib.get("id")
    ]
    click_ids = {element.attrib["id"] for element in click_elements}
    pad_ids = {row["_DOT"] for row in pads}
    unmatched_click_targets = [
        {"id": element.attrib["id"], "tag": element.tag.split("}")[-1],
         "cx": element.attrib.get("cx"), "cy": element.attrib.get("cy"),
         "r": element.attrib.get("r")}
        for element in click_elements if element.attrib["id"] not in pad_ids
    ]
    pad_array_ids = {
        ref for row in source_lines for field in ("PAD_TOP", "PAD_BOT")
        for ref in split_refs(row[field])
    }
    pad_array_omissions = pad_ids - pad_array_ids
    pad_array_orphans = pad_array_ids - pad_ids

    component_fingerprint_mismatches = []
    for component in source_components:
        pad_fingerprints = sorted({
            row["_FINGER"] for row in pads
            if row["_NAME"] == component["ID"] and row["_FINGER"]
        })
        if pad_fingerprints and pad_fingerprints != [component["FINGER"]]:
            component_fingerprint_mismatches.append({
                "component": component["ID"], "componentFingerprint": component["FINGER"],
                "padFingerprints": pad_fingerprints,
            })

    layers = collections.Counter(row["_LAYER"] for row in pads)
    qa = {
        "source": {
            "archive": "A500_REV8A.7z", "archiveSha256": ARCHIVE_SHA256,
            "sql": "A500_REV8A.sql", "sqlSha256": SQL_SHA256,
            "archiveOrigin": "Supplied by project owner; upstream URL/commit not supplied.",
            "revisionMarker": "A500_REV8A", "svgDimensions": {"width": 3080.5, "height": 2170.5},
        },
        "counts": {
            "componentRows": len(source_components), "componentsInApplicationIndex": len(components),
            "componentIndexGapsSupplemented": len(component_supplements),
            "componentIndexGapsNotSupplemented": len(unresolved_component_gaps),
            "padsAndVias": len(pads), "padsTop": layers["TOP"], "padsBottom": layers["BOT"],
            "viaPadRecords": sum(row["_NAME"] == "Via" for row in pads),
            "lineRecords": len(source_lines), "svgRows": len(svg_rows),
            "svgElementsWithIds": len(svg_ids), "svgClickTargets": len(click_ids),
            "unmatchedSvgClickTargets": len(unmatched_click_targets),
            "missingSvgPadIds": len(missing_svg_pads),
            "sharedGeometryConflicts": len(shared_geometry),
            "duplicateGeometryReferences": len(duplicate_geometry),
            "missingGeometryReferences": len(missing_geometry),
            "linesWithoutCopperGeometry": len(no_copper),
            "fullSetPadsNotInPadArrays": len(pad_array_omissions),
            "padArrayReferences": len(pad_array_ids), "orphanPadArrayIds": len(pad_array_orphans),
            "componentFingerprintMismatches": len(component_fingerprint_mismatches),
            "padCorrections": len(pad_corrections),
        },
        "sourceConventions": {
            "ground": "LINE1 has 1,132 FULL_SET records, all labelled GROUND in the source.",
            "padArrays": "PAD_TOP/PAD_BOT are sparse source arrays (33 unique references); FULL_SET is the canonical pad index.",
            "physicalOutline": "No separately identified closed physical board perimeter is present. pcb_board contains the full-canvas frame rectangle; no viewport clip is inferred.",
            "added": "Sixteen pad records of edge connector P1 and one click shape of P9 are not in the source. P1A pins 1, 3, 13, 25, 37, 49, 61, 73 and 85 and P1B pins 2, 4 and 12 (GROUND) and P1B pin 86 (D_5) are on the net of the copper drawn in their fingers. The fingers of P1A pins 9 and 11 and P1B pin 20 are listed on GROUND, but nothing touches them, so they are not connected and their copper is no longer on GROUND. The source has a shape for P1B pins 12, 20 and 86 only; the other shapes are copies of the fingers' solder-mask openings. P9 pin 1's top click shape is a copy of its bottom one, over the same copper. Six vias have click shapes but no record in the source: both sides of one on U9 pin 1's net, and the bottom of five in jumper pads (JP3, JP3B, JP10A pins 1 and 2, and JP11). Each is on the net of the pad or track that its hole is in.",
            "p1b": "The artwork names the 38 pad shapes of edge connector P1B click_TOP_CONNBnn and hides them with an inline style, though they are in the bottom group. They are given the IDs of their pads, click_BOT_CONNBnn, and shown as P1A's are. Each net's own LINE record confirms its shape.",
        },
        "p1bShapesRenamed": p1b_renamed,
        "addedFromArtwork": added_pins,
        "padCorrections": pad_corrections,
        "componentIndexSupplements": component_supplements,
        "componentIndexGapsNotSupplemented": unresolved_component_gaps,
        "missingSvgPadIdsByLine": dict(sorted(missing_svg_pads_by_line.items(), key=lambda item: line_sort(item[0]))),
        "unmatchedSvgClickTargets": unmatched_click_targets,
        "sharedGeometryConflicts": shared_geometry,
        "sharedGeometryConflictsByLine": dict(sorted(shared_by_line.items(), key=lambda item: line_sort(item[0]))),
        "duplicateGeometryReferences": duplicate_geometry,
        "missingGeometryReferences": missing_geometry,
        "noCopperGeometryByLine": dict(sorted(no_copper.items(), key=lambda item: line_sort(item[0]))),
        "padArrayCoverage": {
            "uniqueReferences": len(pad_array_ids), "fullSetPadsNotInArrays": len(pad_array_omissions),
            "orphanReferences": sorted(pad_array_orphans),
        },
        "componentFingerprintMismatches": component_fingerprint_mismatches,
    }

    out = root / "data" / "a500-rev8a"
    out.mkdir(parents=True, exist_ok=True)
    (out / "board.js").write_text(
        "// Amiga 500 Rev 8A SVG artwork; one documented source attribute corrected, board class added and connector pad shapes matched to their pads.\n"
        "const SVG_MARKUP = " + json.dumps(svg, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    write_js(out / "pads.js", "Amiga 500 Rev 8A source pad and via records", "FULL_SET", pads)
    write_js(out / "traces.js", "Amiga 500 Rev 8A source trace geometry records", "LINE_DATA", line_map)
    write_js(out / "components.js", "Amiga 500 Rev 8A component index with documented FULL_SET supplements", "COMPONENTS", components)
    write_js(out / "qa.js", "Amiga 500 Rev 8A source-data diagnostics", "QA_DATA", qa)

    adapter = """// Amiga 500 Rev 8A adapter; A500 source conventions remain board-specific.
(function(){
 const manifest={
  id:'a500-rev8a',name:'Amiga 500',revision:'Rev 8A',
  title:'Amiga PCB Workbench — Amiga 500 Rev 8A',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 500 Rev 8A PCB',versionLabel:'A500 REV 8A',
  // The board's edge, joined up from the source's 14 corner marks (class "marks" in layer_all), for the board
  // colour only. The artwork is not clipped to it: the square mounting pads MT1, MT2, MT4 and MT5 overlap it.
  boardEdge:'M49.5 50 H2930.5 V1378.5 H1795.5 V2091 H49.5 V1852 H163.7 V1762.5 H49.5 V883.5 H163.7 V791 H49.5 Z',
  // The fit view is that edge's bounding box plus 10 units, and 40 below, where MT1 and MT2 stick out 36 (issue #313).
  viewBox:{x:39.5,y:40,width:2901,height:2091},viewBoxRevision:2,
  defaultSide:'TOP',defaultTheme:'green',
  geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],
  selectableGeometryFields:['topCopper','bottomCopper'],
  layerToSide:{TOP:'TOP',BOT:'BOT'},
  svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_all:true,layer_XRT:true,layer_XRB:false,layer_CPT:true,layer_CPB:false,layer_CLT:true,layer_CLB:false}},
   BOT:{button:'back',label:'Bottom',mirrored:true,groups:{layer_top:false,layer_bot:true,layer_all:true,layer_XRT:false,layer_XRB:true,layer_CPT:false,layer_CPB:true,layer_CLT:false,layer_CLB:true}}
  },
  themes:['green','black','white']
 };
 // Pads that the source records on a net other than that of their copper (issue #364). The source records are not changed.
 const corrections=new Map(QA_DATA.padCorrections.map(c=>[c.padId,c]));
 const pads=FULL_SET.map(r=>{
  const fix=corrections.get(r._DOT);
  return {id:r._DOT,traceId:fix?fix.viewerTrace:r._LINE,sourceTraceId:r._LINE,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:fix?fix.net:r._SIGNAL,signalLabel:fix?fix.net:r.SIGNAL_LINE};
 });
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 const traces=LINE_DATA;
 const isGroundLine=id=>id==='LINE1';
 const canonicalTraceId=id=>id;
 const relatedTraceIds=id=>[id];
 const good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'?s:'';
 // P1A pins 9 and 11 and P1B pin 20 (issue #321). The builder lists them, and the other pins it adds, in QA_DATA.addedFromArtwork.
 const isUnconnectedTrace=id=>String(id).startsWith('NULL_PAD:');
 const unconnectedTraceLabel=()=>'No track, via or hole in the artwork';
 const signalName=row=>row&&isGroundLine(row.traceId)?'GROUND':good(row&&row.signalLabel)||good(row&&row.signal)||'Unlabelled source net';
 function traceWarnings(id,relatedIds){
  if(isUnconnectedTrace(id))return ['<li><strong>Not connected (N/C).</strong> No track or via joins this pin, and it has no hole. The source lists its finger on GROUND, but nothing joins the two.</li>'];
  const qa=QA_DATA,out=[];
  for(const c of qa.padCorrections)if(c.viewerTrace===id)out.push('<li><strong>'+c.component+' pin '+c.pin+' is recorded on '+c.sourceSignal+' ('+c.sourceLine+') in the source.</strong> Its copper belongs to '+c.net+', so it is shown on '+c.net+'. Locator2 agrees.</li>');
  const missing=qa.missingSvgPadIdsByLine[id]||[];
  if(missing.length)out.push('<li><strong>'+missing.length+' source pad record(s) have no matching SVG element.</strong> Their source records are retained; no replacement geometry is inferred.</li>');
  const shared=qa.sharedGeometryConflictsByLine[id]||[];
  if(shared.length)out.push('<li><strong>'+shared.length+' geometry ID(s) are shared by multiple source lines.</strong> The source mapping is preserved and the lines are not merged.</li>');
  if(qa.noCopperGeometryByLine[id])out.push('<li><strong>No top- or bottom-copper strokes are recorded for this line.</strong> This source limitation does not establish a physical open circuit.</li>');
  const invalid=qa.missingGeometryReferences.filter(item=>item.lineId===id);
  if(invalid.length)out.push('<li><strong>'+invalid.length+' source geometry reference(s) are absent from the SVG and omitted from generated geometry.</strong> See the A500 QA data.</li>');
  const duplicate=qa.duplicateGeometryReferences.filter(item=>item.lineId===id);
  if(duplicate.length)out.push('<li><strong>Duplicate source geometry references were deduplicated in the generated package.</strong> See the A500 QA data.</li>');
  return out;
 }
 // CN9 is the RGB video port. The source numbers its pins but does not name them; the names,
 // in pin order from 1, are recorded in docs/provenance/RGB_VIDEO_PORT.md.
 const RGB_PINS=['_XCLK','_XCLKEN','RED','GREEN','BLUE','DI','DB','DG','DR','_CSYNC','_HSYNC','_VSYNC','GNDRTN','_ZD','_C1','GND','GND','GND','GND','GND','-12V','+12V','+5V'];
 const sourceName=v=>!!v&&!['null','-','unknown'].includes(v)&&!/^N\\$/.test(v);
 const namedNets=new Set(pads.filter(p=>sourceName(p.signalLabel)||sourceName(p.signal)).map(p=>p.traceId)),rgbNets=new Map();
 for(const p of pads){
  const pin=p.name==='CN9'&&String(p.pinInfo).match(/^((?:pin)?(\\d+))(?!\\d)/),name=pin&&RGB_PINS[pin[2]-1];
  if(!name)continue;
  p.pinInfo=pin[1]+' ('+name+')';
  if(!isGroundLine(p.traceId)&&!namedNets.has(p.traceId))rgbNets.set(p.traceId,name);
 }
 for(const p of pads){const name=rgbNets.get(p.traceId);if(name)p.signal=p.signalLabel=name;}
 const rgbNote=id=>rgbNets.has(id)?['<li><strong>The source does not name this connection.</strong> The name is that of the RGB video port pin it reaches.</li>']:[];
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,isUnconnectedTrace,unconnectedTraceLabel,signalName,traceWarnings:(...args)=>[...rgbNote(args[0]),...traceWarnings(...args)]};
})();
"""
    (out / "adapter.js").write_text(built_in_circuits.add(probe_points.add(port_pins.add(adapter, "a500-rev8a"), "a500-rev8a"), "a500-rev8a"), encoding="utf-8")
    print(json.dumps({"status": "PASS", "board": "a500-rev8a", "counts": qa["counts"]}, indent=2))


if __name__ == "__main__":
    main()
