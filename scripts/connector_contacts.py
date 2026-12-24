"""Silver contacts for edge-connector fingers that the source draws as bare copper (issue #217).

The AmigaPCB source gives the A1200 Rev 1D.1 trapdoor connector and the two CD32 expansion connectors copper
fingers but no solder-mask openings, so the fingers looked like covered track. The owner asked for them to look
like contacts. Each contact here is generated from its finger's own copper path, for appearance only. It adds no
copper and no connection, and the pointer passes through it to the finger, which hover and selection use.
"""
import re
import xml.etree.ElementTree as ET

SIDES = (("TOP", "layer_top", "flash_SMT_", "topSolderMask"), ("BOT", "layer_bot", "flash_SMB_", "bottomSolderMask"))
FINGER_WIDTH = 7
NOTE = ("The source has no solder-mask opening over the %s's fingers. Their silver contacts are generated from each "
        "finger's own copper path, for appearance only.")


def add_contacts(svg, lines, connector, start, end, first, rows, name, vertical=False, pitch=10):
    """Add one contact over each finger on both sides. Returns the new SVG text and the record for QA_DATA.

    start, end: where every finger starts and ends along its length. first: the centre of row 0 across the
    fingers. rows: the rows that must have a finger on both sides. name(side, row): the contact's ID ending.
    Contacts are added to `lines` beside their finger's copper, so that they light up with it.
    """
    root = ET.fromstring(svg)
    known = {e.attrib["id"] for e in root.iter() if "id" in e.attrib}
    owner = {i: line for line, rec in lines.items() for f in ("topCopper", "bottomCopper") for i in rec[f]}
    report = {"note": NOTE % connector, "countByLayer": {}, "withoutLine": []}
    for side, group_id, mask, field in SIDES:
        group = next(e for e in root.iter() if e.attrib.get("id") == group_id)
        fingers = {}
        for e in group:
            at = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?(?:e-?\d+)?", e.attrib.get("d", ""))]
            if e.attrib.get("class") != "draw" or len(at) != 4 or abs(float(e.attrib.get("stroke-width", "0")) - FINGER_WIDTH) > .001:
                continue
            x1, y1, x2, y2 = at
            along, across = ((y1, y2), (x1, x2)) if vertical else ((x1, x2), (y1, y2))
            row = (across[0] - first) / pitch
            if abs(along[0] - start) < .05 and abs(along[1] - end) < .05 and abs(across[0] - across[1]) < .05 and abs(row - round(row)) < .01:
                fingers[round(row)] = e.attrib["id"]
        if sorted(fingers) != sorted(rows):
            raise RuntimeError("Unexpected fingers on the " + connector + ", " + side + ": " + repr(sorted(fingers)))
        shapes = []
        for row, finger in sorted(fingers.items()):
            ident = "contact_" + side + "_" + name(side, row)
            if ident in known:
                raise RuntimeError("Contact ID already used: " + ident)
            low, length, edge = min(start, end), abs(end - start), first + pitch * row - FINGER_WIDTH / 2
            box = (edge, low, FINGER_WIDTH, length) if vertical else (low, edge, length, FINGER_WIDTH)
            shapes.append('<rect x="%s" y="%s" width="%s" height="%s" class="pads" style="pointer-events:none" id="%s"></rect>'
                          % (*("%g" % round(v, 2) for v in box), ident))
            if finger in owner:
                lines[owner[finger]][field].append(ident)
            else:
                report["withoutLine"].append(ident)
        report["countByLayer"][side] = len(shapes)
        # After the layer's last solder-mask shape: above the copper, below the printing.
        last = list(re.finditer(r'<(?:rect|circle|path)\b[^>]*\bid="' + mask + r'\d+"[^>]*>(?:</\w+>)?', svg))[-1]
        svg = svg[:last.end()] + "\n" + "\n".join(shapes) + svg[last.end():]
    ET.fromstring(svg)
    return svg, report
