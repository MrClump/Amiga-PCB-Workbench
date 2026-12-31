#!/usr/bin/env python3
"""The circuits that every copy of the app has in its saved circuits menu, under "Built in" (issue #371).

The one copy, for every board. Each builder calls add() on the adapter it writes, which puts the board's circuits in a
block of its own. The Amiga 600's adapter is written by hand, so its block is put there by --write.

Where each one comes from is in docs/provenance/RESET_CIRCUITS.md. The owner chose the name _RESET.

    python scripts/built_in_circuits.py --check    fail if a committed adapter's block is out of date
    python scripts/built_in_circuits.py --write    bring the block in every committed adapter up to date
"""
import json
import sys

import port_pins
import probe_points

# One part and pin for each net, in order from what makes the reset to the lines that take it to the chips. The app
# shows at most twelve nets at once.
A1200 = ["U49 1", "U13 38", "U5 40", "R116 1", "U5 39", "R117 1", "U32 18"]
A2000 = ["U805 6", "U805 1", "U805 2", "U805 7", "U805 13", "U805 14", "U102 41", "U102 42", "U607 3", "U607 11", "U607 6"]
A4000 = ["U150 56", "U141 1", "U141 2", "U141 4", "U140 11", "U141 6", "U140 6", "U140 8"]
CD32 = ["TP0 1", "U14 2", "U14 1", "U5 159", "U1 22", "U37 8"]
RESET = {
    "a500-rev8a": ["U42 2", "U42 6", "U42 3", "Q711 2", "Q711 3", "U5 5", "U5 41", "U5 42", "U37 11", "U37 8"],
    "a600-rev2a": ["U14 2", "U14 6", "U14 3", "Q511 1", "U5 63", "U5 40", "U5 39", "U32 3"],
    "a1200-rev1d1": [*A1200, "P9B 40", "CN16 1"],   # the source has _RESET in three pieces
    "a1200-rev2b": A1200,
    "a2000-eatx-r31": [*A2000, "U607 8"],            # thirteen nets, so U805 pin 11, inside the comparator, is left out
    "a2000-rev6a": [*A2000[:4], "U805 11", *A2000[4:]],
    "a4000d-rev2": A4000,
    "a4000t-rev4": ["U525 13", *A4000, "U750 6"],
    "cd32-rev3": [*CD32[:2], "C629 2", *CD32[2:]],  # and the net of U14 pin 2 in two
    "cd32-rev4-1": CD32,
    "reamiga-4000cr": A4000,
}
CIRCUITS = {board: [{"name": "_RESET", "pins": pins}] for board, pins in RESET.items()}

START = " // Built-in circuits, written by scripts/built_in_circuits.py: change them there.\n"
BLOCK = START + r""" {
  const CIRCUITS=__CIRCUITS__;
  const board=window.PCB_BOARD,number=p=>String(p.pinInfo).match(/^\s*(?:pin\s*)?(\d+)(?!\d)/i)?.[1];
  // A pin that goes through the board has a pad on each side: the top one is used.
  const pad=pin=>['TOP','BOT'].map(layer=>board.pads.find(p=>p.layer===layer&&p.name+' '+number(p)===pin)).find(Boolean)?.id;
  board.builtInCircuits=CIRCUITS.map(({name,pins})=>({name,pads:pins.map(pad).filter(Boolean)}));
 }
"""


def add(adapter, board):
    """Return the adapter's text with the board's circuits before its probe points, in place of any already there."""
    if adapter.count(probe_points.START) != 1:
        raise ValueError(board + ": the adapter has no probe points")
    body, points = adapter.split(probe_points.START)
    circuits = json.dumps(CIRCUITS[board], ensure_ascii=False, separators=(",", ":"))
    return body.split(START)[0] + BLOCK.replace("__CIRCUITS__", circuits) + probe_points.START + points


def main():
    if sys.argv[1:] not in (["--check"], ["--write"]):
        raise SystemExit(__doc__)
    stale = []
    for board in CIRCUITS:
        path = port_pins.ROOT / "data" / board / "adapter.js"
        old = path.read_text(encoding="utf-8")
        new = add(old, board)
        if new == old:
            continue
        stale.append(board)
        if sys.argv[1] == "--write":
            path.write_text(new, encoding="utf-8", newline="\n")
    if sys.argv[1] == "--check" and stale:
        raise SystemExit("Built-in circuits are out of date: " + ", ".join(stale) + ". Run python scripts/built_in_circuits.py --write")
    print("PASS built-in circuits in " + str(len(CIRCUITS)) + " adapters" if not stale else "Updated " + ", ".join(stale))


if __name__ == "__main__":
    main()
