#!/usr/bin/env python3
"""Build the Amiga 600 Rev 2A package from the owner-supplied, checksum-pinned SQL source.

Writes board.js, pads.js, traces.js, components.js and qa.js. adapter.js is hand-written and
is never touched. The output is the package first published in v0.12 (issue #98), with 26 more
entries in the component index (issue #193). --check compares instead of writing.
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
import source_archive  # noqa: E402  (guarded source-archive extraction, issue #128)

# Recorded in source_manifest.json of the v0.7 snapshot (git tag v0.7), the first build made
# from this archive.
ARCHIVE_SHA256 = "0d6042703842819fc22dae49202818332d43e759e25978d8934f94fe865cf3f0"
SQL_SHA256 = "a529b04def60af2c143473ebc8166b7877f4f48939a3481fedde6f8aa5d612b9"
SQL_NAME = "A600_REV2A.sql"
GEOMETRY_FIELDS = ["LINETOP", "LINEBOT", "flash_BOT", "flash_TOP", "flash_SMT", "flash_SMB",
                   "CPT", "CPB", "PAD_TOP", "PAD_BOT"]
TABLES = {
    "COMPONENT": ["LAYER", "ID", "COMPONENT", "PART_VALUE", "FINGER"],
    "DATA_SVG": ["_LINE"],
    "FULL_SET": ["_DOT", "_NAME", "_PARTVALUE", "_PININFO", "_LAYER", "_FINGER", "_SIGNAL",
                 "SIGNAL_LINE", "_LINE"],
    "LINE": ["_LINE"] + GEOMETRY_FIELDS,
}
EXPECTED_ROWS = {"COMPONENT": 582, "DATA_SVG": 43805, "FULL_SET": 5844, "LINE": 660}

# Reviewed exceptions. E588C and the first four supplements date from v0.10 (AUDIT_CORRECTIONS.csv
# in tag v0.10).
E588C_WRONG_FINGER = "9ab7720ef1cf859e83447e41722a2406"  # E582C's outline
E588C_DOTS = ["click_BOT_12196", "click_BOT_12199"]
# Components in FULL_SET with no COMPONENT row, in the order the QA report lists them. Type and
# value are recorded by hand; the source writes ohms as U+2126, not the Greek letter U+03A9.
# U7 and X2 have two different _PARTVALUEs each in FULL_SET.
SUPPLEMENTS = [
    # id, layer, type, value, FULL_SET _PARTVALUEs it was read from
    ("U7", "TOP", "IC  ", "8520", {"IC 8520", "IC null"}),
    ("X2", "BOTH", "MODULATOR", "", {"MODULATOR", "PIN"}),
    ("R951F", "BOT", "Resistor  ", "4.7k\u2126", {"Resistor 4.7k\u2126"}),
    ("E524R", "TOP", "Resistor  ", "47\u2126", {"Resistor 47\u2126"}),
    # Added by issue #193. As in the source's own rows, a one-word part is both type and value; a
    # mounting hole has no value, as in the A500 Rev 8A index.
    ("P9A", "TOP", "CONN", "CONN", {"CONN"}),
    ("P9B", "BOT", "CONN", "CONN", {"CONN"}),
    *(("MT" + str(n), "BOTH" if n == 5 else "TOP", "Mounting hole", "", {"Mounting hole"})
      for n in range(1, 8)),
    *(("V" + str(n), "BOTH", "PIN", "PIN", {"PIN"}) for n in range(1, 18)),
]
# The owner's review against ACE, added in v0.12. Not derivable from the archive.
ACE_REVIEWED_LINES = ["LINE10", "LINE9"]
ACE_NOTE = ("Checked by the user against ACE: no connecting trace is shown. "
            "Excluded from live source-data warnings.")
SHARED_NOTE = "Unresolved source-database mapping conflict; do not alter automatically."

BOARD_COMMENT = "Amiga 600 Rev 2A board data. Classic script; intentionally no ES modules."
PADS_COMMENT = ("Amiga 600 Rev 2A pad/via and net records. E588C pad fingerprints corrected to its "
                "COMPONENT fingerprint.")
COMPONENTS_COMMENT = ("Amiga 600 Rev 2A component index. " + str(len(SUPPLEMENTS))
                      + " missing component rows were supplemented "
                      "from FULL_SET; INDEX_NOTE explains source limitations.")
QA_COMMENT = "Non-destructive source-database diagnostics for the Amiga 600 Rev 2A dataset."


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


SQL_ESCAPES = {"n": "\n", "r": "\r", "t": "\t", "0": "\0", "b": "\b", "Z": "\x1a"}


def parse_table(sql, table, columns):
    """Return the rows of every INSERT into table. Quoted values are kept exactly.

    The other builders strip each value. This one must not: 559 COMPONENT.COMPONENT values end
    in spaces ("Capacitor  ") and the published package keeps them. Every column is NOT NULL
    text, so an unquoted value is an error rather than a guess.
    """
    header = re.compile(r"^INSERT INTO `" + re.escape(table) + r"` \(([^)\n]*)\) VALUES\s*", re.M)
    string = re.compile(r"'((?:[^'\\]|\\.|'')*)'", re.S)
    rows = []
    for match in header.finditer(sql):
        require(re.findall(r"`([^`]+)`", match.group(1)) == columns, "Unexpected columns in " + table)
        i = match.end()
        while True:
            require(sql[i] == "(", "Malformed INSERT for " + table)
            i += 1
            values = []
            while True:
                value = string.match(sql, i)
                require(value, "Unquoted or malformed value in " + table)
                values.append(re.sub(r"\\(.)|''", lambda m: "'" if m.group(1) is None
                                     else SQL_ESCAPES.get(m.group(1), m.group(1)),
                                     value.group(1), flags=re.S))
                i = value.end()
                if sql[i] == ")":
                    break
                require(sql[i] == ",", "Malformed row in " + table)
                i = re.compile(r"\s*").match(sql, i + 1).end()
            require(len(values) == len(columns), "Wrong column count in " + table)
            rows.append(dict(zip(columns, values)))
            i += 1
            if sql[i] == ";":
                break
            require(sql[i] == ",", "Unexpected data after a row in " + table)
            i = re.compile(r"\s*").match(sql, i + 1).end()
    return rows


def split_refs(value):
    return [part.strip() for part in value.split(",") if part.strip()]


def extract_svg(rows):
    """Join the DATA_SVG rows; the XML declaration and DOCTYPE rows before <svg> are dropped."""
    raw = "\n".join(row["_LINE"] for row in rows)
    start, end = raw.find("<svg"), raw.rfind("</svg>")
    require(0 <= start < end, "Complete SVG root not found in DATA_SVG")
    return raw[start:end + len("</svg>")]


def correct_pads(rows, component_rows):
    """Sort by pad ID and give the two E588C pads their own component's fingerprint."""
    finger = {row["ID"]: row["FINGER"] for row in component_rows}["E588C"]
    pads = [dict(row) for row in sorted(rows, key=lambda row: row["_DOT"])]
    changed = [pad for pad in pads if pad["_NAME"] == "E588C"]
    require([pad["_DOT"] for pad in changed] == E588C_DOTS
            and {pad["_FINGER"] for pad in changed} == {E588C_WRONG_FINGER}
            and finger != E588C_WRONG_FINGER, "The documented E588C fingerprint error has changed")
    for pad in changed:
        pad["_FINGER"] = finger
    return pads, finger


def supplement_components(component_rows, pads):
    """Add the reviewed components that FULL_SET has and COMPONENT lacks."""
    known = {row["ID"] for row in component_rows}
    missing = {pad["_NAME"] for pad in pads} - known - {"Via"}
    require(missing == {entry[0] for entry in SUPPLEMENTS},
            "Component index gaps have changed: " + repr(sorted(missing)))
    components, supplements = [dict(row) for row in component_rows], []
    for ref, layer, kind, value, part_values in SUPPLEMENTS:
        rows = [pad for pad in pads if pad["_NAME"] == ref]
        layers = {pad["_LAYER"] for pad in rows}
        fingers = {pad["_FINGER"] for pad in rows}
        require({pad["_PARTVALUE"] for pad in rows} == part_values
                and layers == ({"TOP", "BOT"} if layer == "BOTH" else {layer})
                and len(fingers) == 1, "Reviewed supplement no longer matches FULL_SET: " + ref)
        finger = next(iter(fingers))
        note = "Added from FULL_SET pad data; "
        if layer == "BOTH":
            note += "appears on TOP and BOT pad layers; "
        note += ("source pad rows provide this fingerprint." if finger
                 else "no body fingerprint supplied.")
        # Key order differs from the source rows; the published file has it this way round.
        components.append({"ID": ref, "LAYER": layer, "COMPONENT": kind, "PART_VALUE": value,
                           "FINGER": finger, "INDEX_NOTE": note})
        supplements.append({"id": ref, "layer": layer, "fingerprintAvailable": bool(finger), "note": note})
    components.sort(key=lambda row: row["ID"])
    return components, supplements


def derive_qa(pads, lines, supplements, source_component_count, component_count, e588c_finger):
    """Build QA_DATA. Uses only the package's own records, so tests can run it without the archive."""
    by_line, vias = collections.defaultdict(list), collections.defaultdict(list)
    for pad in pads:
        by_line[pad["_LINE"]].append(pad)
        if pad["_NAME"] == "Via":
            vias[pad["_PARTVALUE"]].append(pad)

    unpaired = []
    for ident in sorted(vias):
        layers = {pad["_LAYER"] for pad in vias[ident]}
        if len(layers) == 1:
            unpaired.append({
                "id": ident, "presentLayers": sorted(layers),
                "missingLayers": sorted({"TOP", "BOT"} - layers),
                "lineIds": sorted({pad["_LINE"] for pad in vias[ident]}),
                "signalLabels": [list(pair) for pair in sorted(
                    {(pad["_SIGNAL"], pad["SIGNAL_LINE"]) for pad in vias[ident]})],
            })
    unpaired_by_line = collections.defaultdict(list)
    for via in unpaired:
        for line_id in via["lineIds"]:
            unpaired_by_line[line_id].append(via)

    single = {}
    for line_id in sorted(by_line):
        rows = by_line[line_id]
        if (len(rows) == 1 and rows[0]["_NAME"] != "Via"
                and not lines[line_id]["LINETOP"] and not lines[line_id]["LINEBOT"]):
            pad = rows[0]
            single[line_id] = {"lineId": line_id, "dot": pad["_DOT"], "component": pad["_NAME"],
                               "pin": pad["_PININFO"], "layer": pad["_LAYER"],
                               "signal": pad["SIGNAL_LINE"] or pad["_SIGNAL"]}

    # LINE1 and LINE129 are the two halves of GROUND and share 884 strokes by design.
    owners = collections.defaultdict(set)
    for line_id, record in lines.items():
        for field in ("LINETOP", "LINEBOT"):
            for ref in record[field]:
                owners[ref].add(line_id)
    shared = [{"geometryId": ref, "lineIds": sorted(ids), "classification": SHARED_NOTE}
              for ref, ids in sorted(owners.items()) if len(ids) > 1 and ids != {"LINE1", "LINE129"}]
    shared_by_line = collections.defaultdict(list)
    for item in shared:
        for line_id in item["lineIds"]:
            shared_by_line[line_id].append(item)

    # Ground is LINE1 in FULL_SET, but its pad overlay is held on the companion row LINE129.
    ground = [pad for pad in pads if pad["_LINE"] == "LINE1"]
    overlay = set(lines["LINE129"]["PAD_TOP"]) | set(lines["LINE129"]["PAD_BOT"])
    ground_missing = [pad for pad in ground if pad["_DOT"] not in overlay]
    extra_ground = sorted(overlay - {pad["_DOT"] for pad in ground})
    ordinary_missing, orphans_by_line = [], {}
    for line_id in sorted(lines):
        if line_id in ("LINE1", "LINE129"):
            continue
        arrays = set(lines[line_id]["PAD_TOP"]) | set(lines[line_id]["PAD_BOT"])
        ordinary_missing += [pad for pad in by_line[line_id] if pad["_DOT"] not in arrays]
        orphans = sorted(arrays - {pad["_DOT"] for pad in by_line[line_id]})
        if orphans:
            orphans_by_line[line_id] = orphans
    orphans = sorted(ref for refs in orphans_by_line.values() for ref in refs)
    is_p9 = lambda pad: pad["_NAME"].startswith("P9")  # noqa: E731

    return {
        "counts": {
            "componentsInSourceIndex": source_component_count,
            "componentsInApplicationIndex": component_count,
            "padsAndVias": len(pads), "lineRecords": len(lines),
            "unpairedViaIds": len(unpaired), "singlePadNetsWithoutCopperGeometry": len(single),
            "ordinaryPadOmissionsRecovered": len(ordinary_missing),
            "groundPadOmissionsRecovered": len(ground_missing),
            "orphanPadArrayIds": len(orphans), "extraGroundOverlayIds": len(extra_ground),
            "sharedCopperGeometryConflicts": len(shared),
            "e588FingerprintCorrections": len(E588C_DOTS),
            "componentIndexGapsSupplemented": len(supplements),
            "aceReviewedNoRouteEntries": len(ACE_REVIEWED_LINES),
        },
        "unpairedVias": unpaired,
        "unpairedViasByLine": dict(sorted(unpaired_by_line.items())),
        "singlePadNoGeometryByLine": single,
        "sharedGeometryConflictsByLine": dict(sorted(shared_by_line.items())),
        "orphanPadArrayIds": orphans,
        "extraGroundOverlayIds": extra_ground,
        "componentIndexSupplements": supplements,
        "e588FingerprintCorrection": {
            "component": "E588C", "oldFingerprint": [E588C_WRONG_FINGER],
            "newFingerprint": e588c_finger, "correctedDots": E588C_DOTS},
        "sourcePadArrayOmissions": {
            "ordinarySignalPads": len(ordinary_missing),
            "allOrdinaryOmissionsAreP9": all(map(is_p9, ordinary_missing)),
            "groundPadRowsMissingFromLINE129Overlay": len(ground_missing),
            "groundP9ContactsAmongThoseOmissions": sum(map(is_p9, ground_missing))},
        "sharedGeometryConflicts": shared,
        "orphanPadArrayIdsByLine": orphans_by_line,
        "extraGroundOverlayIdsByLine": {"LINE1": extra_ground},
        "aceConfirmedNoRouteByLine": {
            line_id: {key: single[line_id][key] for key in ("lineId", "component", "pin", "dot")}
            | {"note": ACE_NOTE} for line_id in ACE_REVIEWED_LINES},
    }


def script(comment, variable, value):
    return ("// " + comment + "\nconst " + variable + " = "
            + json.dumps(value, ensure_ascii=False, separators=(",", ":")) + ";\n")


def build_package(tables):
    """Return {file name: text} for the five generated files."""
    for name, count in EXPECTED_ROWS.items():
        require(len(tables[name]) == count,
                name + " has " + str(len(tables[name])) + " rows, expected " + str(count))
    for name, key in (("COMPONENT", "ID"), ("FULL_SET", "_DOT"), ("LINE", "_LINE")):
        require(len({row[key] for row in tables[name]}) == len(tables[name]), "Duplicate " + key + " in " + name)

    svg = extract_svg(tables["DATA_SVG"])
    svg_root = ET.fromstring(svg)
    require(svg_root.attrib.get("pcbrev") == "A600_REV2A", "Unexpected SVG revision marker")
    require((svg_root.attrib.get("xx"), svg_root.attrib.get("yy")) == ("2721.6", "1686"),
            "Unexpected SVG dimensions")
    svg_ids = {element.attrib["id"] for element in svg_root.iter() if "id" in element.attrib}

    # Plain string order (LINE1, LINE10, LINE100, ...), as published.
    lines = {row["_LINE"]: {field: split_refs(row[field]) for field in GEOMETRY_FIELDS}
             for row in sorted(tables["LINE"], key=lambda row: row["_LINE"])}
    pads, e588c_finger = correct_pads(tables["FULL_SET"], tables["COMPONENT"])
    require(all(pad["_LINE"] in lines for pad in pads), "A pad refers to a missing LINE row")
    require(all(pad["_DOT"] in svg_ids for pad in pads), "A pad has no SVG element")
    require(all(ref in svg_ids for record in lines.values() for refs in record.values() for ref in refs),
            "A geometry reference has no SVG element")
    components, supplements = supplement_components(tables["COMPONENT"], pads)
    qa = derive_qa(pads, lines, supplements, len(tables["COMPONENT"]), len(components), e588c_finger)
    return {
        "board.js": script(BOARD_COMMENT, "SVG_MARKUP", svg),
        "pads.js": script(PADS_COMMENT, "FULL_SET", pads),
        "traces.js": script(BOARD_COMMENT, "LINE_DATA", lines),
        "components.js": script(COMPONENTS_COMMENT, "COMPONENTS", components),
        "qa.js": script(QA_COMMENT, "QA_DATA", qa),
    }


def first_difference(built, committed):
    at = next((i for i, (a, b) in enumerate(zip(built, committed)) if a != b), min(len(built), len(committed)))
    window = slice(max(0, at - 60), at + 60)
    return ("lengths " + str(len(built)) + " / " + str(len(committed)) + ", first difference at character "
            + str(at) + "\n    built:     " + repr(built[window]) + "\n    committed: " + repr(committed[window]))


def load_tables(archive, sql_path):
    with tempfile.TemporaryDirectory() as work:
        if sql_path is None:
            require(Path(archive).is_file(), "Source archive missing: " + str(archive))
            require(sha256(archive) == ARCHIVE_SHA256, "Source archive SHA-256 mismatch: " + sha256(archive))
            sql_path = source_archive.extract_sql(archive, SQL_NAME, work)
        require(sha256(sql_path) == SQL_SHA256, "SQL SHA-256 mismatch: " + sha256(sql_path))
        sql = Path(sql_path).read_bytes().decode("utf-8")
    return {name: parse_table(sql, name, columns) for name, columns in TABLES.items()}


def main():
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", default=root / "docs/provenance/A600_REV2A.7z")
    parser.add_argument("--sql", help="use an already-extracted SQL dump")
    parser.add_argument("--check", action="store_true",
                        help="write nothing; fail if the committed package differs from the build")
    args = parser.parse_args()
    package = build_package(load_tables(args.archive, args.sql))
    out = root / "data" / "a600-rev2a"
    different = []
    for name, text in package.items():
        path = out / name
        if args.check:
            # CRLF is accepted so that a Windows checkout with core.autocrlf passes.
            committed = path.read_bytes().decode("utf-8").replace("\r\n", "\n")
            if committed != text:
                different.append("  " + name + ": " + first_difference(text, committed))
        else:
            path.write_bytes(text.encode("utf-8"))
    if different:
        print("The committed A600 package differs from the build:\n" + "\n".join(different))
        return 1
    print("A600 Rev 2A package " + ("matches the committed files" if args.check else "written") + ": "
          + ", ".join(package))
    return 0


if __name__ == "__main__":
    sys.exit(main())
