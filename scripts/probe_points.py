#!/usr/bin/env python3
"""Where to put the probes on ground and the 5 V supply in a guided continuity test (issue #283).

The one copy, for every board. Each builder calls add() on the adapter it writes, which puts the board's points in a
block of its own. The Amiga 600's adapter is written by hand, so its block is put there by --write.

The owner chose the ground points, which count as verified from the start, and the 5 V inputs:
https://github.com/MrClump/Amiga-PCB-Workbench/issues/283#issuecomment-8165266810

    python scripts/probe_points.py --check    fail if a committed adapter's block is out of date
    python scripts/probe_points.py --write    bring the block in every committed adapter up to date
"""
import json
import sys

import port_pins


def numbered(prefix, *numbers):
    return [prefix + str(n) for n in numbers]


# ground: mounting holes by name, and vias by the number that the app's search shows. supply: the part and pin where 5 V
# comes in, and the connector it comes from, if the pin is on another part.
A500_STYLE_SUPPLY = ["LF1", 7, "CN8"]
POINTS = {
    "a500-rev8a": {"ground": numbered("MT", 1, 2, 4, 5, 6, 7), "supply": A500_STYLE_SUPPLY},
    "a600-rev2a": {"ground": [*numbered("MT", 5, 6, 7), "#4137"], "supply": A500_STYLE_SUPPLY},
    "a1200-rev1d1": {"ground": [*numbered("MT", 5, 7), "#5753"], "supply": A500_STYLE_SUPPLY},
    "a1200-rev2b": {"ground": numbered("MT", 5, 7), "supply": A500_STYLE_SUPPLY},
    "a2000-eatx-r31": {"ground": numbered("H", *range(1, 8), *range(9, 13)), "supply": ["CN1", 4]},
    "a2000-rev6a": {"ground": ["#0994", "#0169", "#0120"], "supply": ["CN400", 2]},
    "a4000d-rev2": {"ground": numbered("MT", *range(1, 10)), "supply": ["CN160", 6]},
    "a4000t-rev4": {"ground": numbered("MT", *range(1, 17)), "supply": ["CN160", 2]},
    "cd32-rev3": {"ground": [*numbered("MT", 2, 3), "#5183"], "supply": ["SW1", 4, "CN8"]},
    "cd32-rev4-1": {"ground": numbered("MT", 1, 2, 3), "supply": ["SW1", 4, "CN8"]},
    "reamiga-4000cr": {"ground": ["Mounting hole"], "supply": ["CN160", 6]},        # every hole has this name
}
# A second ground, tested from the same points: its net, and the beads that join it to the main ground.
for cd32 in ("cd32-rev3", "cd32-rev4-1"):
    POINTS[cd32]["joined"] = {"net": "PLANE:AUDIO", "through": ["FB301", "FB301A", "FB301B"]}

# The ICs whose names do not start with U, for the test of every pin of an IC (issue #284). The owner chose these on
# 29 December 2026. XU2 on the CD32 is a voltage regulator, so it is not one of them.
ICS = {
    "a1200-rev1d1": ["XU1", "XU2", "XU3", "XU9"],
    "a1200-rev2b": ["XU1", "XU33"],
    "a4000t-rev4": ["P155", "P212", "P213", "P651", "P652", "P701", "P702"],
    "cd32-rev3": ["XU1"],
    "cd32-rev4-1": ["XU1"],
}

START = " // Probe points for continuity tests, written by scripts/probe_points.py: change them there.\n"
BLOCK = START + r""" {
  const PROBE_POINTS=__POINTS__;
  const board=window.PCB_BOARD,outer=board.pads.filter(p=>p.layer==='TOP'||p.layer==='BOT'),net=list=>list.length?board.canonicalTraceId(list[0].traceId):null;
  const ground=outer.filter(p=>PROBE_POINTS.ground.includes(p.name==='Via'?p.value:p.name)),[part,pin,from]=PROBE_POINTS.supply;
  const supply=outer.filter(p=>p.name===part&&Number(String(p.pinInfo).match(/^\s*(?:pin\s*)?(\d+)(?!\d)/i)?.[1])===pin),joined=PROBE_POINTS.joined;
  const ids=list=>list.map(p=>p.id);
  // Points that are verified from the start have verified:true. Any other is a power input that a held pad is proved back to.
  board.probePoints=[{net:net(ground),pads:ids(ground),verified:true},{net:net(supply),pads:ids(supply),from:from||null}];
  if(joined)board.probePoints.push({net:joined.net,pads:ids(ground),verified:true,through:joined.through});
  // Whether a probe is easy to hold on a pad: true for a mounting hole, or a capacitor or resistor with two ends;
  // 'tested' for a via or a bead, which is offered only once it has passed a test; and false for anything else.
  board.easyToHold=({name,value})=>{
   const type=String(value||''),what=type+' '+name;
   if(name==='Via'||/^FB/.test(name)||/^FB\b|bead/i.test(type))return 'tested';
   return !/pack|vari|filter/i.test(what)&&!/^(RP|RN)/.test(name)&&(/capacitor|electrolytic|resistor|mounting ?hole/i.test(what)||/^(C|CE|EC|XC|R)\d/.test(name));
  };
__ICS__ }
"""


def add(adapter, board):
    """Return the adapter's text with the board's probe points before its port pin names, in place of any already there."""
    if adapter.count(port_pins.START) != 1:
        raise ValueError(board + ": the adapter has no port pin names")
    body, ports = adapter.split(port_pins.START)
    points = json.dumps(POINTS[board], ensure_ascii=False, separators=(",", ":"))
    names = ",".join("'" + name + "'" for name in ICS.get(board, []))
    ics = "  // The ICs whose names do not start with U.\n  board.icNames=[" + names + "];\n" if names else ""
    return body.split(START)[0] + BLOCK.replace("__POINTS__", points).replace("__ICS__", ics) + port_pins.START + ports


def main():
    if sys.argv[1:] not in (["--check"], ["--write"]):
        raise SystemExit(__doc__)
    stale = []
    for board in POINTS:
        path = port_pins.ROOT / "data" / board / "adapter.js"
        old = path.read_text(encoding="utf-8")
        new = add(old, board)
        if new == old:
            continue
        stale.append(board)
        if sys.argv[1] == "--write":
            path.write_text(new, encoding="utf-8", newline="\n")
    if sys.argv[1] == "--check" and stale:
        raise SystemExit("Probe points are out of date: " + ", ".join(stale) + ". Run python scripts/probe_points.py --write")
    print("PASS probe points in " + str(len(POINTS)) + " adapters" if not stale else "Updated " + ", ".join(stale))


if __name__ == "__main__":
    main()
