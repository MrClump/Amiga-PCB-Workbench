#!/usr/bin/env python3
"""Export the silkscreen lettering strokes of the Amiga 2000 EATX Rev 3.1 board (issue #166).

A KiCad board file stores silkscreen text as words, position and size. The letter shapes come
from KiCad's built-in stroke font, so they are not in the file. This script asks KiCad for them
once, and the result is committed as docs/provenance/A2000_EATX_R31_SILK_TEXT.json, so that
scripts/build_a2000_eatx_r31.py and CI need only Python.

Run it only if the source board changes, with the Python that KiCad 10 installs, for example:

    "C:/Program Files/KiCad/10.0/bin/python.exe" scripts/extract_a2000_eatx_silk_text.py 2000ATX.kicad_pcb

Coordinates are whole micrometres in the board's own coordinate system.
"""
import hashlib
import json
import sys
from pathlib import Path

import pcbnew

OUTPUT = Path(__file__).resolve().parents[1] / "docs" / "provenance" / "A2000_EATX_R31_SILK_TEXT.json"
LAYERS = {pcbnew.F_SilkS: "F.SilkS", pcbnew.B_SilkS: "B.SilkS"}


def micrometres(value):
    return int(round(value / 1000))


def texts(board):
    for footprint in board.GetFootprints():
        yield from footprint.GetFields()
        yield from (g for g in footprint.GraphicalItems() if isinstance(g, pcbnew.PCB_TEXT))
    yield from (g for g in board.GetDrawings() if isinstance(g, pcbnew.PCB_TEXT))


def strokes(text):
    """The text's strokes as [x, y, x, y, ...] runs, joining segments that follow on."""
    runs, width = [], None
    compound = text.GetEffectiveTextShape()  # held here: its subshapes are freed with it
    for shape in compound.GetSubshapes():
        if shape.Type() != pcbnew.SH_SEGMENT:
            raise SystemExit("Unexpected text shape type " + str(shape.Type()) + ": not stroke-font lettering")
        start, end = shape.GetStart(), shape.GetEnd()
        a, b = [micrometres(start.x), micrometres(start.y)], [micrometres(end.x), micrometres(end.y)]
        if width not in (None, shape.GetWidth()):
            raise SystemExit("One text uses two stroke widths")
        width = shape.GetWidth()
        if runs and runs[-1][-2:] == a:
            runs[-1].extend(b)
        else:
            runs.append(a + b)
    return runs, micrometres(width) if width is not None else 0


def main():
    source = Path(sys.argv[1])
    records = []
    for text in texts(pcbnew.LoadBoard(str(source))):
        if text.GetLayer() not in LAYERS or not text.IsVisible():
            continue
        runs, width = strokes(text)
        if runs:
            records.append({"uuid": text.m_Uuid.AsString(), "layer": LAYERS[text.GetLayer()],
                            "text": text.GetShownText(True), "width": width, "strokes": runs})
    records.sort(key=lambda r: r["uuid"])
    header = {"source": source.name, "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
              "kicadVersion": pcbnew.Version(), "unit": "micrometre"}
    body = ",\n".join(json.dumps(r, separators=(",", ":"), ensure_ascii=True) for r in records)
    OUTPUT.write_text(json.dumps(header)[:-1] + ', "texts": [\n' + body + "\n]}\n", encoding="utf-8", newline="\n")
    print(len(records), "texts written to", OUTPUT)


if __name__ == "__main__":
    main()
