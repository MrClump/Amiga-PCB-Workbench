#!/usr/bin/env python3
"""The circuits that every copy of the app has in its saved circuits menu, under "Built in" (issues #371 and #373).

The one copy, for every board. Each builder calls add() on the adapter it writes, which puts the board's circuits in a
block of its own. The Amiga 600's adapter is written by hand, so its block is put there by --write.

Where each one comes from is in docs/provenance/RESET_CIRCUITS.md (_RESET) and BUILT_IN_CIRCUITS.md (the others). The owner chose the names.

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
# The other circuits (issue #373), traced in the same way. A pad to which the source gives no pin number is written
# as its part and net, "C441 NET973".
OTHERS = {
    "a500-rev8a": {
        "Clocks": ["X1 3", "U33 13", "U33 12", "U2 34", "U1 15", "U4 35", "U4 34", "U4 36", "U3 29"],
        "RED": ["HY1 7", "CN9 3"],
        "GREEN": ["HY1 12", "CN9 4"],
        "BLUE": ["HY1 17", "CN9 5"],
        "_HSYNC": ["U2 81", "CN9 11"],
        "_VSYNC": ["U2 79", "CN9 12"],
        "_CSYNC": ["U2 80", "U41 12", "RP403 10", "CN9 10"],
        "Keyboard": ["CN13 1", "U7 40", "CN13 2", "U7 39", "CN13 3"],
        "Audio left": ["U3 31", "U14 13", "U14 14", "C322 1", "U14 3", "U14 1", "R324 1", "E302 1", "CN4 1", "U7 3"],
        "Audio right": ["U3 30", "U14 9", "U14 8", "C332 1", "U14 5", "U14 7", "R334 1", "E303 1", "CN3 1", "U7 3"],
    },
    "a600-rev2a": {
        "Clocks": ["X1 3", "U25 13", "U25 12", "U2 34", "U5 22", "U1 15", "U4 38", "U4 37", "U4 39", "U3 32", "U26 2", "U34 1"],
        "RED": ["U12 23", "Q231 1", "Q231 2", "R234A 2", "CN9 3"],
        "GREEN": ["U12 22", "Q232 1", "Q232 2", "R234B 2", "CN9 4"],
        "BLUE": ["U12 21", "Q233 1", "Q233 2", "R234C 2", "CN9 5"],
        "_HSYNC": ["U2 81", "CN9 11"],
        "_VSYNC": ["U2 79", "CN9 12"],
        "_CSYNC": ["U2 80", "U32 5", "CN9 10"],
        "Keyboard": ["U7 44", "U7 43", "U5 63"],
        "Audio left": ["U3 34", "U15 14", "C322 1", "U15 3", "U15 1", "R324 1", "E321R 1", "E321R 2", "CN4 2", "CN3 1", "U7 3"],
        "Audio right": ["U3 33", "U15 8", "C332 1", "U15 5", "U15 7", "R334 1", "E331R 1", "E331R 2", "CN3 2", "CN4 1", "U7 3"],
    },
    "a1200-rev1d1": {
        "Clocks": ["X1 3", "U20 94", "U4 25", "U2 34", "U2 36", "U2 38", "U2 37", "U1 5", "U4 10", "U3 32", "U30 7", "U34 7"],
        "RED": ["U30 26", "R232A 2", "CN9 3"],
        "GREEN": ["U30 25", "R232B 2", "CN9 4"],
        "BLUE": ["U30 27", "R232C 2", "CN9 5"],
        "_HSYNC": ["U2 81", "CN9 11"],
        "_VSYNC": ["U2 79", "CN9 12"],
        "_CSYNC": ["U2 80", "U32 14", "CN9 10"],
        "Keyboard": ["U7 44", "U7 43", "U5 63"],
        "Audio left": ["U3 34", "U15 14", "C322 1", "U15 3", "U15 1", "R324 1", "R324 2", "CN4 2", "U7 3"],
        "Audio right": ["U3 33", "U15 8", "C332 1", "U15 5", "U15 7", "R334 1", "R334 2", "CN3 2", "CN4 1", "U7 3"],
    },
    "a1200-rev2b": {
        "Clocks": ["X1 3", "U20 94", "U4 25", "U2 34", "U2 36", "U2 38", "U2 37", "U1 5", "U4 10", "U3 32", "U20 36", "U30 7"],
        "RED": ["U30 26", "R232A 2", "CN9 3"],
        "GREEN": ["U30 25", "R232B 2", "CN9 4"],
        "BLUE": ["U30 27", "R232C 2", "CN9 5"],
        "_HSYNC": ["U2 81", "CN9 11"],
        "_VSYNC": ["U2 79", "CN9 12"],
        "_CSYNC": ["U2 80", "U32 14", "CN9 10"],
        "Keyboard": ["U7 44", "U7 43", "U5 63"],
        "Audio left": ["U3 34", "U15 14", "C322 1", "U15 3", "U15 1", "R324 1", "R324 2", "CN4 2", "U7 3"],
        "Audio right": ["U3 33", "U15 8", "C332 1", "U15 5", "U15 7", "R334 1", "R334 2", "CN3 2", "CN4 1", "U7 3"],
    },
    "a2000-rev6a": {
        "Clocks": ["X1 3", "U100 15", "U201 34", "U101 40", "U101 39"],
        "RED": ["HY200 11"],
        "GREEN": ["HY200 16"],
        "BLUE": ["HY200 21"],
        "_HSYNC": ["U101 81"],
        "_VSYNC": ["U101 79"],
        "_CSYNC": ["U101 80", "HY200 22"],
        "Keyboard": ["CN300 3", "CN300 2", "U102 5"],
        "Audio left": ["U200 31", "U204 14", "C241 1", "U204 3", "U204 1", "R243 2", "R244 1", "U300 3"],
        "Audio right": ["U200 30", "U204 8", "C231 1", "U204 5", "U204 7", "R233 1", "CN203 4", "U300 3"],
    },
    "a2000-eatx-r31": {
        "Clocks": ["X1 8", "U109 10", "U109 12", "U101 34", "U100 15", "U201 34", "U201 36", "U200 29"],
        "RED": ["HY200 7", "CN202 1"],
        "GREEN": ["HY200 12", "CN202 2"],
        "BLUE": ["HY200 17", "CN202 3"],
        "_HSYNC": ["U101 81", "U207 6", "J9004 2", "EMI206 1", "CN202 13"],
        "_VSYNC": ["U101 79", "U207 3", "EMI207 1", "CN202 14"],
        "_CSYNC": ["U101 80", "HY200 18"],
        "Keyboard": ["CN300 1", "U300 40", "CN300 2", "U300 39", "U102 5"],
        "Audio left": ["U200 31", "U204 14", "C241 2", "U204 3", "U204 1", "R243 2", "CN203 3", "U300 3"],
        "Audio right": ["U200 30", "U204 8", "C231 2", "U204 5", "U204 7", "R233 2", "CN203 4", "U300 3"],
    },
    "a4000d-rev2": {
        "Clocks": ["U154 3", "U150 68", "U450 25", "U460 27", "U211 34", "U211 36", "U150 67", "U150 66", "U150 65", "U150 75"],
        "CPU clock": ["U104 3", "U106 3", "U106 6", "U102 1", "U102 12", "U103 2", "U890 10", "U150 43", "U102 10", "U103 11", "U890 63", "U150 70"],
        "RED": ["U460 39", "CN450 3"],
        "GREEN": ["U460 38", "CN450 4"],
        "BLUE": ["U460 33", "CN450 5"],
        "_HSYNC": ["U211 81", "CN450 11"],
        "_VSYNC": ["U211 79", "CN450 12"],
        "_CSYNC": ["U211 80", "U458 13", "CN452 12", "CN450 10"],
        "Keyboard": ["CN175 5", "U205 8", "U350 44", "CN175 1", "U350 43", "U150 36"],
        "Audio left": ["U400 34", "U402 14", "C441 1", "U402 3", "U402 1", "U403 2", "U403 1", "R443 1", "FB410 1", "CN402 1", "U350 3"],
        "Audio right": ["U400 33", "U402 8", "C431 1", "U402 5", "U402 7", "U403 6", "U403 7", "R433 1", "FB411 1", "CN403 1", "U350 3"],
    },
    "a4000t-rev4": {
        "Clocks": ["Y154 3", "U150 68", "U450 25", "U460 7", "U200 34", "U200 36", "U150 67", "U150 66", "U150 65", "U150 75"],
        "CPU clock": ["Y104 3", "U106 3", "U102 1", "J104 1", "U103 2", "U300 10", "U150 43", "U600 41", "J100 1", "U103 11", "U300 63", "U150 70"],
        "RED": ["U460 26"],
        "GREEN": ["U460 25"],
        "BLUE": ["U460 27"],
        "_HSYNC": ["U200 81"],
        "_VSYNC": ["U200 79"],
        "_CSYNC": ["U200 80", "U457 20", "CN450 19"],
        "Keyboard": ["CN510 3", "U520 8", "U550 44", "CN510 2", "U550 43", "U150 36"],
        "Audio left": ["U500 34", "CN450 33", "CN450 27", "U550 3"],
        "Audio right": ["U500 33", "CN450 35", "CN450 29", "U550 3"],
    },
    "reamiga-4000cr": {
        "Clocks": ["U154 3", "U150 68", "U450 25", "U460 7", "U211 34", "U211 36", "U150 67", "U150 66", "U150 65", "U150 75"],
        "CPU clock": ["U104 3", "U106 3", "U106 6", "R102 NET508", "J100 1", "U103 2", "U100 6", "U150 43", "J104 1", "U103 11", "U890 63", "U150 70"],
        "RED": ["U460 26", "CN450 3"],
        "GREEN": ["U460 25", "CN450 4"],
        "BLUE": ["U460 27", "CN450 5"],
        "_HSYNC": ["U211 81", "U861 6", "CN450 11"],
        "_VSYNC": ["U211 79", "U861 3", "CN450 12"],
        "_CSYNC": ["U211 80", "U458 13", "CN452 12", "CN450 10"],
        "Keyboard": ["CN175 NET39", "U205 8", "U350 44", "CN175 NET35", "U350 43", "U150 36"],
        "Audio left": ["U400 34", "U402 14", "C441 NET973", "U402 3", "U402 1", "U403 2", "U403 1", "R443 NET579", "CN452 1", "CN402 NET354", "U350 3"],
        "Audio right": ["U400 33", "U402 8", "C431 NET967", "U402 5", "U402 7", "U403 6", "U403 7", "R433 NET977", "CN452 2", "CN403 NET355", "U350 3"],
    },
    "cd32-rev3": {
        "Clocks": ["X1 3", "U25 9", "U25 8", "U25 6", "U4 25", "U2 34", "U2 36", "U37 2", "U37 1", "U1 5", "U4 10", "U3 32"],
        "RED": ["U30 26", "R232A 2", "U36 8", "U12 2"],
        "GREEN": ["U30 25", "R232B 2", "U36 4", "U12 3"],
        "BLUE": ["U30 27", "R232C 2", "U36 2", "U12 4"],
        "_HSYNC": ["U2 81"],
        "_VSYNC": ["U2 79"],
        "_CSYNC": ["U2 80"],
        "Keyboard": ["CN13 5", "U5 97", "CN13 1", "U5 98"],
        "Audio left": ["U3 34", "U15A 7", "C322 1", "U15B 5", "U15B 7", "R774 2", "U38B 5", "U38B 7", "R324 2", "E321R 1", "CN4 2", "U5 92"],
        "Audio right": ["U3 33", "U15A 1", "C332 1", "U15B 3", "U15B 1", "R784 2", "U38B 3", "U38B 1", "R334 2", "E331R 1", "CN3 2", "U5 92"],
    },
    "cd32-rev4-1": {
        "Clocks": ["X1 3", "U25 9", "U25 8", "U25 6", "U4 25", "U2 34", "U2 36", "U37 2", "U37 1", "U1 5", "U4 10", "U3 32"],
        "RED": ["U30 26", "R232A 2", "U36 8", "U12 2", "U12 23", "R386A 2", "CN9 1"],
        "GREEN": ["U30 25", "R232B 2", "U36 4", "U12 3", "U12 22", "R386B 2", "CN9 4"],
        "BLUE": ["U30 27", "R232C 2", "U36 2", "U12 4", "U12 21", "R386C 2", "CN9 2"],
        "_HSYNC": ["U2 81"],
        "_VSYNC": ["U2 79"],
        "_CSYNC": ["U2 80", "U12 11", "E289R 1", "CN9 7"],
        "Keyboard": ["CN13 5", "U5 97", "CN13 1", "U5 98"],
        "Audio left": ["U3 34", "U15A 7", "C322 1", "U15B 5", "U15B 7", "R774 2", "U38B 5", "U38B 7", "R324 2", "E321R 1", "CN4 2", "U5 92"],
        "Audio right": ["U3 33", "U15A 1", "C332 1", "U15B 3", "U15B 1", "R784 2", "U38B 3", "U38B 1", "R334 2", "E331R 1", "CN3 2", "U5 92"],
    },
}
# In the order of the menu.
CIRCUITS = {board: [{"name": name, "pins": pins} for name, pins in [("_RESET", reset), *OTHERS[board].items()]]
            for board, reset in RESET.items()}

START = " // Built-in circuits, written by scripts/built_in_circuits.py: change them there.\n"
BLOCK = START + r""" {
  const CIRCUITS=__CIRCUITS__;
  const board=window.PCB_BOARD,number=p=>String(p.pinInfo).match(/^\s*(?:pin\s*)?(\d+)(?!\d)/i)?.[1];
  // A pin that goes through the board has a pad on each side: the top one is used. A pad to which the source gives no
  // pin number is found by its part and net.
  const at=new Map();
  for(const layer of ['TOP','BOT'])for(const p of board.pads)if(p.layer===layer){
   const key=p.name+' '+(number(p)??board.canonicalTraceId(p.traceId));if(!at.has(key))at.set(key,p.id);
  }
  board.builtInCircuits=CIRCUITS.map(({name,pins})=>({name,pads:pins.map(pin=>at.get(pin)).filter(Boolean)}));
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
