#!/usr/bin/env python3
"""Names the pins of the parallel, serial, external floppy, mouse/joystick and CD32 AUX ports (issue #300).

The one copy of the pinouts, for every board. Each builder calls add() on the adapter it writes, which puts
the board's names in a block at the end. The Amiga 600's adapter is written by hand, so its block is put there
by --write. Sources and evidence: docs/provenance/PORT_PINS.md.

    python scripts/port_pins.py --check    fail if a committed adapter's block is out of date
    python scripts/port_pins.py --write    bring the block in every committed adapter up to date
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GND, NC = "GND", "NC"

# Names in pin order from 1. A leading _ marks an active-low signal.
PARALLEL = ["_STROBE", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "_ACK", "BUSY", "POUT", "SEL", "+5V", NC, "_RESET"] + [GND] * 9
SERIAL = ["SHIELD", "TXD", "RXD", "RTS", "CTS", "DSR", GND, "CD", "+12V", "-12V", "AUDO"] + [NC] * 6 + ["AUDI", NC, "DTR", NC, "RI", NC, NC, NC]
JOYSTICK = ["_FORWARD", "_BACK", "_LEFT", "_RIGHT", "POTX", "_FIRE", "+5V", GND, "POTY"]
AUX = ["_KBDATA", "_TXD", GND, "+5V", "KBCLOCK", "_RXD"]


def floppy(pin9, pin20, pin21):
    """The external floppy port. Its three drive select pins differ between the boards."""
    return ["_RDY", "_DKRD"] + [GND] * 5 + ["_MTRXD", pin9, "_DRES", "_CHNG", "+5V", "_SIDE", "_WPRO", "_TK0", "_DKWE", "_DKWD",
                                           "_STEP", "DIR", pin20, pin21, "_INDEX", "+12V"]


FLOPPY = floppy("_SEL2", "_SEL3", "_SEL1")          # A500, A600, A1200: the internal drive is the only other one
FLOPPY_BIG_BOX = floppy("_SEL3", NC, "_SEL2")       # A2000, A4000: a second internal drive takes a select


def header(size, *ports):
    """A header that carries ports: each is its names and, in port pin order, the header pin of each."""
    names = [None] * size
    for port, pins in ports:
        for name, pin in zip(port, pins, strict=True):
            if pin is None:
                continue
            if names[pin - 1]:
                raise ValueError(f"header pin {pin} is used twice")
            names[pin - 1] = name
    return names


# The A4000T's two 40-pin headers: a DB9 on pins 1 to 9, and a DB25 on the rest.
DB9_ON_HEADER = [1, 3, 5, 7, 9, 2, 4, 6, 8]
A4000T_PARALLEL = header(40, (JOYSTICK, DB9_ON_HEADER), (PARALLEL, [*range(40, 15, -2), *range(39, 16, -2)]))
A4000T_SERIAL = header(40, (JOYSTICK, DB9_ON_HEADER), (SERIAL, [*range(15, 40, 2), *range(16, 39, 2)]))
# The EATX's 20-pin floppy header. Its pins 5, 7 and 20 are ground; port pin 20 has no header pin.
EATX_FLOPPY = header(20, (FLOPPY_BIG_BOX, [1, 3, 5, 7, 20, None, None, 12, 13, 15, 17, 19, 2, 4, 6, 8, 9, 10, 11, None, 14, 16, 18]))

A500_STYLE = {"CN7": PARALLEL, "CN6": SERIAL, "CN5": FLOPPY, "CN1": JOYSTICK, "CN2": JOYSTICK}
A4000_STYLE = {"CN350": PARALLEL, "CN300": SERIAL, "CN352": FLOPPY_BIG_BOX, "CN975": JOYSTICK, "CN976": JOYSTICK}
PORTS = {
    "a500-rev8a": A500_STYLE,
    "a600-rev2a": A500_STYLE,
    "a1200-rev1d1": A500_STYLE,
    "a1200-rev2b": A500_STYLE,
    "a2000-rev6a": {"CN301": PARALLEL, "CN305": SERIAL, "CN302": FLOPPY_BIG_BOX, "CN201": JOYSTICK, "CN200": JOYSTICK},
    "a2000-eatx-r31": {"CN305": PARALLEL + SERIAL, "CN304": EATX_FLOPPY, "CN200": JOYSTICK * 2},     # two stacked connectors
    "a4000d-rev2": A4000_STYLE,
    "reamiga-4000cr": A4000_STYLE,
    "a4000t-rev4": {"CN550": A4000T_PARALLEL, "CN560": A4000T_SERIAL},
    "cd32-rev3": {"CN13": AUX, "CN2": JOYSTICK},        # the source has only the mounting pads of CN1
    "cd32-rev4-1": {"CN13": AUX, "CN1": JOYSTICK, "CN2": JOYSTICK},
}

SWAPPED = "The labels DKWDB and DKWEB look swapped in the source: the chips that the pins reach agree with the standard pinout."
FORWARD = "The pin leads to the forward input, which agrees with the standard pinout."
# Pins whose source label disagrees with the pinout: connector, pin, the source's label, and what is known.
DIFFER = {
    "a2000-rev6a": [
        ["CN301", 10, "_BUSRST", "Which is right is not known."],
        ["CN302", 16, "DKWDB", SWAPPED],
        ["CN302", 17, "DKWEB", SWAPPED],
    ],
    "a4000t-rev4": [["CN550", 1, "LEFT_0", FORWARD], ["CN560", 1, "RIGHT_1", FORWARD]],
}

START = " // Port pin names, written by scripts/port_pins.py: change them there. Sources: docs/provenance/PORT_PINS.md.\n"
END = "})();\n"
BLOCK = START + r""" {
  const PORT_PINS=__PORTS__;
  const LABELS_DIFFER=__DIFFER__;
  const board=window.PCB_BOARD,{canonicalTraceId:net,isGroundLine:ground,traceWarnings:warnings}=board;
  // A blank or generated name says nothing about the signal, so the connection takes the name of its port pin.
  const named=v=>!!v&&!['null','-',',','unknown'].includes(v)&&!/^(N\$|Net-\(|unconnected-\()/.test(v);
  const namedNets=new Set(board.pads.filter(p=>named(p.signalLabel)||named(p.signal)).map(p=>net(p.traceId))),portNets=new Map(),notes=new Map();
  for(const p of board.pads){
   const pin=PORT_PINS[p.name]&&String(p.pinInfo).match(/^((?:pin)?(\d+))(?!\d)/),name=pin&&PORT_PINS[p.name][pin[2]-1];
   if(!name)continue;
   p.pinInfo=pin[1]+' ('+name+')';
   const id=net(p.traceId),differs=LABELS_DIFFER.find(d=>d[0]===p.name&&d[1]===+pin[2]);
   if(differs)notes.set(id,'<li><strong>The source names this connection '+differs[2]+', but '+p.name+' pin '+pin[2]+' is '+name+' in the standard pinout.</strong> '+differs[3]+'</li>');
   if(name==='NC'||namedNets.has(id)||ground(id)||board.isUnconnectedTrace?.(id))continue;
   portNets.set(id,name);
   notes.set(id,'<li><strong>The source does not name this connection.</strong> The name is that of the port pin it reaches, '+p.name+' pin '+pin[2]+'.</li>');
  }
  for(const p of board.pads){const name=portNets.get(net(p.traceId));if(name)p.signal=p.signalLabel=name;}
  board.traceWarnings=(...args)=>{const note=notes.get(net(args[0]));return note?[note,...warnings(...args)]:warnings(...args);};
 }
"""


def add(adapter, board):
    """Return the adapter's text with the board's port pin names at its end, in place of any already there."""
    text = adapter.rstrip("\n") + "\n"
    if not text.endswith(END):
        raise ValueError(board + ": the adapter does not end as expected")
    body = text[:-len(END)].split(START)[0]
    compact = dict(ensure_ascii=False, separators=(",", ":"))
    ports = "{\n" + ",\n".join("   " + json.dumps(name) + ":" + json.dumps(pins, **compact) for name, pins in PORTS[board].items()) + "\n  }"
    return body + BLOCK.replace("__PORTS__", ports).replace("__DIFFER__", json.dumps(DIFFER.get(board, []), **compact)) + END


def main():
    if sys.argv[1:] not in (["--check"], ["--write"]):
        raise SystemExit(__doc__)
    stale = []
    for board in PORTS:
        path = ROOT / "data" / board / "adapter.js"
        old = path.read_text(encoding="utf-8")
        new = add(old, board)
        if new == old:
            continue
        stale.append(board)
        if sys.argv[1] == "--write":
            path.write_text(new, encoding="utf-8", newline="\n")
    if sys.argv[1] == "--check" and stale:
        raise SystemExit("Port pin names are out of date: " + ", ".join(stale) + ". Run python scripts/port_pins.py --write")
    print("PASS port pin names in " + str(len(PORTS)) + " adapters" if not stale else "Updated " + ", ".join(stale))


if __name__ == "__main__":
    main()
