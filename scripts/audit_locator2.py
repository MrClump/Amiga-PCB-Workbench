#!/usr/bin/env python3
"""Read-only audit of the Workbench board data against Locator2 (issue #99).

Locator2 (https://locator2.reamiga.info/, John Hertell's net viewer) has
connectivity for every copper layer, including the inner ones. This script
compares each board package in data/<board>/ with a committed Locator2
`geometry` snapshot in docs/provenance/locator2/ and writes one Markdown
report per board plus a summary to docs/audits/locator2/.

It is an audit only:

- it makes no network requests and reads only the committed snapshots and
  the generated board packages;
- it changes no board data, adapter, builder or snapshot, and writes only
  the report files;
- a disagreement is evidence for both sources to be checked. It does not
  prove that Locator2 is right or that the board has a fault.

Workbench connectivity is taken from each board's own adapter, evaluated in
Node exactly as the browser loads it, so plane nets, aliases and isolated
endpoints follow the board's documented conventions. Coordinates and pad
matching reuse scripts/cd32_plane_nets.py, which the CD32 builders use; it
is imported, not changed.

Usage, from the repository root (Python 3.10+, Node 22+):

    python3 scripts/audit_locator2.py          # write the reports
    python3 scripts/audit_locator2.py --check  # fail if a report is out of date
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import math
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import cd32_plane_nets as matcher  # noqa: E402  (read-only reuse of the builders' matcher)

SNAPSHOT_DIR = ROOT / "docs/provenance/locator2"
REPORT_DIR = ROOT / "docs/audits/locator2"
TOLERANCE_MM = matcher.MATCH_LIMIT_MM  # 0.35 mm, the builders' pad-match limit

BOARDS = [
    {"id": "a500-rev8a", "title": "Amiga 500 Rev 8A", "slug": "a500-rev-8a",
     "fetched": "18 December 2026", "lastModified": "Wed, 16 Dec 2026 20:20:59 GMT",
     "json": "5ab8119538f718daabcb9837e14038b96e2b47d7837fc7292945cd48e8053250",
     "xz": "ececa91d6d6ffc1ff83272ac7908d4212f148c134875fcaf5dbffd46c34ccc06",
     "fingerPrefixes": ["click_TOP_CONNT", "click_BOT_CONNB"]},
    {"id": "a600-rev2a", "title": "Amiga 600 Rev 2A", "slug": "a600-rev-2a",
     "fetched": "18 December 2026", "lastModified": "Wed, 16 Dec 2026 20:21:27 GMT",
     "json": "2a1d58890b4e8ffa605157b48d9338fabc1baf52d3b1ef89f72138aaf223622a",
     "xz": "a887aae35e146d85163ff0727ce98267a9a5b623baded6d7bfb2cd6a3c97d969"},
    {"id": "a1200-rev1d1", "title": "Amiga 1200 Rev 1D.1", "slug": "a1200-rev-1d1",
     "fetched": "18 December 2026", "lastModified": "Wed, 16 Dec 2026 20:22:19 GMT",
     "json": "f0e4e7079d12d4a8027272b132a8fb63dfc312cd11705070eb2a94101058f596",
     "xz": "2e65e62a42c69bbfccc7b7fba552a1edbb55524d1335f1b4e12e9afcaca4db2a"},
    {"id": "a1200-rev2b", "title": "Amiga 1200 Rev 2B", "slug": "a1200-rev-2b",
     "fetched": "24 December 2026", "lastModified": "not recorded",
     "json": "b41081891ec456dcb5100123948d95872f0816b89b2c0d6c1e9d425998bfe834",
     "xz": "7cbc03d01e9d48ef7d9c75dd36b8c263a48cde6bf3814f2b19f322bd759acccf",
     "fingerPrefixes": ["click_TOP_CONNT", "click_BOT_CONNB"]},
    {"id": "a4000d-rev2", "title": "Amiga 4000D Rev 2", "slug": "a4000d-rev-b",
     "fetched": "24 December 2026", "lastModified": "not recorded",
     "json": "0f400052614ac0912e4a949b05fad3aee7acc166d61c7f050bbe99660e2ef838",
     "xz": "1612c77ff13aa9ff44ddcd12e8e48fc32b9c421b5a898ee5d736be465b4e82c6"},
    {"id": "a4000t-rev4", "title": "Amiga 4000T Rev 4", "slug": "a4000t-rev-4",
     "fetched": "24 December 2026", "lastModified": "Fri, 18 Dec 2026 13:41:06 GMT",
     "json": "39e43d13c7c28671b9087b47620976fe660cb76d92fd006613333ce85980b245",
     "xz": "8a31c9585b7eabadb9a92d774b0c072d0f82fe6f6885758ac80c529450087dd7",
     "innerPads": "the Workbench's inner pads are copied from the outer records"},
    {"id": "cd32-rev3", "title": "CD32 Rev 3", "slug": "cd32-rev-3",
     "fetched": "17 December 2026", "lastModified": "Wed, 16 Dec 2026 20:25:15 GMT",
     "json": "0e8091b296b855a60218400e3f8b26596da4f6cabd6b267cbe313e0b358e60b5",
     "xz": "8e4b73733b8edc8c1c4ebabf6aa5bdf0548b43c2d687a288958d3e8cca3e04bd"},
    {"id": "cd32-rev4-1", "title": "CD32 Rev 4.1", "slug": "cd32-rev-4-1",
     "fetched": "17 December 2026", "lastModified": "Wed, 16 Dec 2026 20:25:50 GMT",
     "json": "f39a182e809c1c6d847d663032c9bd7537a104913b558a139c2de01b35298027",
     "xz": "c6255011a13f2433c159425b688a96512bf6c4628271fe4015744e1c4fb5c92e"},
]
EXCLUDED = [("a2000-rev6a", "Amiga 2000 Remake Rev 1.7",
             "Locator2's `amiga-2000-remake` is Rev 1.8.5, a different revision (issue #99).")]

# Loads a board package the way js/board-loader.js does (same files, same
# order, one shared scope) and returns what the adapter exposes.
NODE_LOADER = r"""
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[process.argv.length - 1];
const files = ['board.js', 'pads.js', 'traces.js', 'components.js', 'qa.js', 'adapter.js'];
const code = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n') + `
;(() => {
  const B = window.PCB_BOARD;
  const unconnected = typeof B.isUnconnectedTrace === 'function' ? B.isUnconnectedTrace : () => false;
  return JSON.stringify({
    svg: B.svg,
    fullSet: FULL_SET,
    components: COMPONENTS,
    pads: B.pads.map(p => ({
      traceId: p.traceId || '',
      canonical: p.traceId ? B.canonicalTraceId(p.traceId) : '',
      isolated: !p.traceId || unconnected(p.traceId),
      label: B.signalName(p),
    })),
  });
})()`;
const ctx = {window: {}};
vm.createContext(ctx);
process.stdout.write(vm.runInContext(code, ctx, {filename: dir}));
"""


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load_snapshot(board: dict) -> dict:
    path = SNAPSHOT_DIR / f"{board['slug']}.geometry.json.xz"
    if not path.is_file():
        raise SystemExit(f"STOP: Locator2 snapshot missing: {path.relative_to(ROOT)}")
    digest = sha256(path.read_bytes())
    if digest != board["xz"]:
        raise SystemExit(f"STOP: {path.relative_to(ROOT)} .xz SHA-256 is {digest}, expected {board['xz']}")
    try:
        return matcher.load_snapshot(path, board["json"])
    except RuntimeError as exc:
        raise SystemExit(f"STOP: {path.relative_to(ROOT)}: {exc}")


def load_package(board_id: str) -> dict:
    # Node writes UTF-8. Decode it as such on every platform: without an explicit encoding,
    # Windows uses its ANSI code page and turns values such as µF into ÂµF.
    out = subprocess.run(["node", "-e", NODE_LOADER, str(ROOT / "data" / board_id)],
                         capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(out.stdout)


def pin_of(pin_info: str) -> str | None:
    m = re.match(r"\s*(\w+)", pin_info or "")  # the same rule as the matcher
    return m.group(1) if m else None


def norm_name(s: str) -> str:
    n = re.sub(r"[^A-Z0-9]", "", (s or "").upper())
    return "GND" if n == "GROUND" else n  # the adapters show ground as GROUND, Locator2 as GND


def norm_value(s: str) -> str:
    return re.sub(r"\s+", "", (s or "").upper().replace("Ω", "").replace("OHM", ""))


class Grid:
    """Nearest-point lookup on a 1 mm grid."""

    def __init__(self, items):
        self.cells = collections.defaultdict(list)
        for x, y, payload in items:
            self.cells[(int(x // 1), int(y // 1))].append((x, y, payload))

    def nearest(self, x, y, reach=2):
        best = None
        cx, cy = int(x // 1), int(y // 1)
        for gx in range(cx - reach, cx + reach + 1):
            for gy in range(cy - reach, cy + reach + 1):
                for px, py, payload in self.cells.get((gx, gy), []):
                    d = math.hypot(px - x, py - y)
                    if best is None or d < best[0]:
                        best = (d, payload)
        return best


def fmt_d(d):
    return "none within 2 mm" if d is None else f"{d:.3f}"


def table(headers, rows):
    if not rows:
        return "None.\n"
    esc = lambda v: str(v).replace("|", "\\|")
    lines = ["| " + " | ".join(headers) + " |", "|" + "---|" * len(headers)]
    lines += ["| " + " | ".join(esc(v) for v in r) + " |" for r in rows]
    return "\n".join(lines) + "\n"


def audit(board: dict) -> tuple[str, dict]:
    snap = load_snapshot(board)
    pkg = load_package(board["id"])
    fs, pads = pkg["fullSet"], pkg["pads"]
    positions = matcher.svg_pad_positions(ET.fromstring(pkg["svg"]), board.get("fingerPrefixes", ()))
    match = matcher.match_pads(fs, positions, snap)
    t = match["transform"]
    to_mm = lambda p: (t["xScale"] * p[0] + t["xOffsetMm"], t["yScale"] * p[1] + t["yOffsetMm"])
    loc = match["nets"]
    names = {int(k): v for k, v in snap.get("names", {}).items()}
    alts = {int(k): v for k, v in snap.get("alts", {}).items()}
    l2name = lambda n: names.get(n, "")
    l2label = lambda n: " / ".join([names[n]] + alts.get(n, [])) if n in names else (" / ".join(alts[n]) if n in alts else "")
    rows_by_dot = {r["_DOT"]: (r, p) for r, p in zip(fs, pads)}
    desc = lambda r: f"{r['_NAME']} {(r['_PININFO'] or '').strip()}".strip() + f" (`{r['_DOT']}`)"

    # --- Coordinate fit: every pin shared by reference designator and pin number.
    l2pins = {(c["n"], str(p)): (x, y) for c in snap["components"] for x, y, p in c.get("pins", [])}
    residuals = []  # (distance, ref, pin, dot)
    for r in fs:
        if r["_NAME"] in ("", "Via") or r["_DOT"] not in positions:
            continue
        key = (r["_NAME"], pin_of(r["_PININFO"]))
        if key in l2pins:
            x, y = to_mm(positions[r["_DOT"]])
            residuals.append((math.hypot(x - l2pins[key][0], y - l2pins[key][1]), key[0], key[1], r["_DOT"]))
    res_sorted = sorted(d for d, *_ in residuals)
    pct = lambda q: res_sorted[min(len(res_sorted) - 1, int(q * len(res_sorted)))]

    # --- Pad matching.
    no_target = [r for r in fs if r["_DOT"] not in positions]
    unmatched = [r for r in fs if r["_DOT"] in positions and r["_DOT"] not in loc]
    side = {"TOP": "top", "BOT": "bottom"}
    l2_items = {"hole": [(h[0], h[1], ("hole", h)) for h in snap["holes"]]}
    for layer in snap["layers"]:
        l2_items[layer["name"]] = [(p[0], p[1], (layer["name"], p)) for p in layer.get("pads", [])]
    l2_grid = {k: Grid(v) for k, v in l2_items.items()}
    unmatched_rows = []
    for r in unmatched:
        x, y = to_mm(positions[r["_DOT"]])
        cands = [g.nearest(x, y) for g in (l2_grid.get(side[r["_LAYER"]]), l2_grid["hole"]) if g]
        cands = [c for c in cands if c]
        d = min(cands, key=lambda c: c[0]) if cands else None
        key = (r["_NAME"], pin_of(r["_PININFO"]))
        pin_d = ("" if r["_NAME"] in ("", "Via") else
                 f"{math.hypot(x - l2pins[key][0], y - l2pins[key][1]):.3f}" if key in l2pins else "no such pin")
        unmatched_rows.append([desc(r), r["_LAYER"], f"{x:.3f}, {y:.3f}", fmt_d(d[0] if d else None),
                               (f"net {d[1][1][-1]} {l2label(d[1][1][-1])}".strip() if d else ""), pin_d])
    wb_mm = {r["_DOT"]: to_mm(positions[r["_DOT"]]) for r in fs if r["_DOT"] in positions}
    wb_grid = {s: Grid([(*wb_mm[r["_DOT"]], r) for r in fs if r["_DOT"] in wb_mm and side[r["_LAYER"]] == s])
               for s in ("top", "bottom")}
    wb_any = Grid([(*wb_mm[r["_DOT"]], r) for r in fs if r["_DOT"] in wb_mm])
    l2_only_holes, l2_only_pads, inner_pads = [], [], 0
    for h in snap["holes"]:
        d = wb_any.nearest(h[0], h[1])
        if d is None or d[0] > TOLERANCE_MM:
            l2_only_holes.append([f"{h[0]:.3f}, {h[1]:.3f}", f"{h[2]:.3f}", h[3], l2label(h[3]),
                                  fmt_d(d[0] if d else None), desc(d[1]) if d else ""])
    for layer in snap["layers"]:
        if layer["name"] not in wb_grid:
            inner_pads += len(layer.get("pads", []))
            continue
        for p in layer.get("pads", []):
            d = wb_grid[layer["name"]].nearest(p[0], p[1])
            if d is None or d[0] > TOLERANCE_MM:
                l2_only_pads.append([layer["name"], f"{p[0]:.3f}, {p[1]:.3f}", f"{p[2]:.3f} × {p[3]:.3f}", p[4],
                                     l2label(p[4]), fmt_d(d[0] if d else None), desc(d[1]) if d else ""])

    # --- Connectivity. Locator2 net 0 means "no net" and is left out.
    wb2l = collections.defaultdict(lambda: collections.defaultdict(list))
    l2wb = collections.defaultdict(lambda: collections.defaultdict(list))
    isolated_on_net = collections.defaultdict(list)
    wb_labels = collections.defaultdict(collections.Counter)
    on_net0 = []
    for r, p in zip(fs, pads):
        n = loc.get(r["_DOT"])
        if n is None:
            continue
        if n == 0:
            on_net0.append(r); continue
        if p["isolated"]:
            isolated_on_net[n].append(r); continue
        wb2l[p["canonical"]][n].append(r)
        l2wb[n][p["canonical"]].append(r)
        wb_labels[p["canonical"]][p["label"]] += 1
    wb_label = lambda c: wb_labels[c].most_common(1)[0][0] if wb_labels[c] else ""
    split_rows, same_name_splits = [], 0
    for c in sorted((c for c, v in wb2l.items() if len(v) > 1), key=lambda c: (-sum(len(x) for x in wb2l[c].values()), c)):
        parts = sorted(wb2l[c].items(), key=lambda kv: (-len(kv[1]), kv[0]))
        nm = {l2name(n) for n, _ in parts}
        same = len(nm) == 1 and "" not in nm
        same_name_splits += same
        minority = "; ".join(f"net {n}: " + ", ".join(desc(r) for r in rs[:6]) + (" …" if len(rs) > 6 else "")
                             for n, rs in parts[1:])
        split_rows.append([f"`{c}`", wb_label(c), sum(len(rs) for _, rs in parts),
                           ", ".join(f"{n} {l2name(n)} ({len(rs)})".replace("  ", " ") for n, rs in parts),
                           "yes" if same else "", minority])
    example = lambda rs: next((r for r in rs if r["_NAME"] not in ("", "Via")), rs[0])  # prefer a component pin
    join_rows = []
    for n in sorted((n for n, v in l2wb.items() if len(v) > 1), key=lambda n: (-len(l2wb[n]), n)):
        parts = sorted(l2wb[n].items(), key=lambda kv: (-len(kv[1]), kv[0]))
        join_rows.append([n, l2label(n), len(parts), sum(len(rs) for _, rs in parts),
                          "; ".join(f"`{c}` {len(rs)}: {desc(example(rs))}" for c, rs in parts)])
    iso_rows = []
    for n in sorted(isolated_on_net):
        others = sum(len(v) for v in l2wb[n].values())
        places = {tuple(round(v, 2) for v in wb_mm[r["_DOT"]]) for r in isolated_on_net[n]}
        if others or len(places) > 1:  # one through-hole via's top and bottom records are a single place
            iso_rows.append([n, l2label(n), len(isolated_on_net[n]), others,
                             ", ".join(desc(r) for r in isolated_on_net[n][:10]) + (" …" if len(isolated_on_net[n]) > 10 else "")])
    net0_rows = [[desc(r), f"`{p['canonical']}`", sum(len(v) for v in wb2l[p["canonical"]].values())]
                 for r, p in (rows_by_dot[r["_DOT"]] for r in on_net0) if not p["isolated"]]

    # --- Components.
    wbc = {c["ID"]: c for c in pkg["components"]}
    lc = {c["n"]: c for c in snap["components"]}
    wb_pins = collections.defaultdict(set)
    for r in fs:
        if r["_NAME"] not in ("", "Via"):
            wb_pins[r["_NAME"]].add(pin_of(r["_PININFO"]))
    common = sorted(wbc.keys() & lc.keys())
    wb_only = [[k, wbc[k].get("COMPONENT", ""), wbc[k].get("PART_VALUE", ""), wbc[k].get("LAYER", ""), len(wb_pins.get(k, ()))]
               for k in sorted(wbc.keys() - lc.keys())]
    l2_only = [[k, lc[k].get("p", ""), lc[k].get("v", ""), lc[k].get("s", ""), len(lc[k].get("pins", []))]
               for k in sorted(lc.keys() - wbc.keys())]
    value_rows, side_rows, both_side, count_rows, no_l2_value = [], [], 0, [], 0
    for k in common:
        w, l = wbc[k], lc[k]
        if not (l.get("v") or "").strip():
            no_l2_value += 1
        elif norm_value(w.get("PART_VALUE", "")) != norm_value(l.get("v", "")):
            value_rows.append([k, w.get("PART_VALUE", ""), l.get("v", ""), w.get("COMPONENT", ""), l.get("p", "")])
        ws = {"TOP": "t", "BOT": "b"}.get(w.get("LAYER"))
        if ws is None:
            both_side += 1
        elif ws != l.get("s"):
            side_rows.append([k, w.get("LAYER"), {"t": "top", "b": "bottom"}.get(l.get("s"), l.get("s"))])
        wn, ln = len(wb_pins.get(k, ())), len({str(p[2]) for p in l.get("pins", [])})
        if wn != ln:
            count_rows.append([k, wn, ln])
    per_comp = collections.defaultdict(list)
    for d, ref, pin, dot in residuals:
        per_comp[ref].append((d, pin))
    pos_rows = []
    for ref in sorted(per_comp):
        bad = [x for x in per_comp[ref] if x[0] > TOLERANCE_MM]
        if bad:
            pos_rows.append([ref, len(bad), len(per_comp[ref]), f"{max(bad)[0]:.3f}",
                             ", ".join(sorted({p for _, p in bad}, key=lambda s: (len(s), s))[:12]) + (" …" if len(bad) > 12 else "")])

    # --- Net names: Locator2 nets with a name, against the Workbench names of their pads.
    agree, differ = 0, []
    for n in sorted(l2wb):
        if n not in names:
            continue
        l2n = {norm_name(x) for x in [names[n]] + alts.get(n, [])}
        labels = collections.Counter()
        for c, rs in l2wb[n].items():
            for r in rs:
                labels[rows_by_dot[r["_DOT"]][1]["label"]] += 1
        top = labels.most_common()
        if any(norm_name(lbl) in l2n for lbl, _ in top):
            agree += 1
        else:
            differ.append([n, l2label(n), "; ".join(f"{lbl} ({cnt})" for lbl, cnt in top[:4]) + (" …" if len(top) > 4 else "")])

    stats = {
        "pads": len(fs), "matched": len(loc), "noTarget": len(no_target), "unmatched": len(unmatched),
        "fitPins": match["fitPins"], "median": match["fitMedianResidualMm"],
        "l2OnlyHoles": len(l2_only_holes), "l2OnlyPads": len(l2_only_pads),
        "splits": len(split_rows), "sameNameSplits": same_name_splits, "joins": len(join_rows),
        "wbOnly": len(wb_only), "l2Only": len(l2_only), "common": len(common),
        "values": len(value_rows), "sides": len(side_rows), "pinCounts": len(count_rows), "pinPos": len(pos_rows),
        "namesAgree": agree, "namesDiffer": len(differ),
    }

    md = []
    w = md.append
    w(f"# Locator2 audit: {board['title']} (`{board['id']}`)\n")
    w("Generated by `scripts/audit_locator2.py` for issue [#99](https://github.com/MrClump/Amiga-PCB-Workbench/issues/99). "
      "Do not edit by hand: re-run the script. See the [summary](README.md) for the method and caveats.\n")
    w("> Every difference below is evidence for both sources to be checked. It does not prove that Locator2 is right, "
      "or that the board has a fault. No board data was changed.\n")
    w("## Sources\n")
    w(f"- **Workbench:** the generated package `data/{board['id']}/`, read through its own adapter.")
    w(f"- **Locator2:** `docs/provenance/locator2/{board['slug']}.geometry.json.xz`, board `{board['slug']}`, fetched "
      f"{board['fetched']} (server `Last-Modified: {board['lastModified']}`). SHA-256 of the JSON `{board['json']}`, "
      f"of the `.xz` file `{board['xz']}`; both verified.\n")
    w("## Coordinate fit\n")
    w(f"x mm = {t['xScale']:.6f} × x SVG {t['xOffsetMm']:+.4f}; y mm = {t['yScale']:.6f} × y SVG {t['yOffsetMm']:+.4f}.\n")
    w(f"- Pins used for the fit (after outlier rejection): {match['fitPins']:,}. Median residual {match['fitMedianResidualMm']:.4f} mm.")
    w(f"- All {len(residuals):,} pins that share a reference designator and pin number: median {pct(0.5):.4f} mm, "
      f"95th percentile {pct(0.95):.4f} mm, maximum {res_sorted[-1]:.3f} mm; {sum(d > TOLERANCE_MM for d in res_sorted):,} "
      f"over the {TOLERANCE_MM} mm tolerance (listed under Components).\n")
    w("## Pad matching\n")
    w(f"Every Workbench pad and via is matched to the nearest Locator2 pad on its side, or hole, within {TOLERANCE_MM} mm.\n")
    w(f"- Workbench pad records: {len(fs):,}; matched: {len(loc):,}.")
    w(f"- Without an SVG click target, so they can't be placed: {len(no_target):,}.")
    w(f"- With a target but no Locator2 pad or hole within {TOLERANCE_MM} mm: {len(unmatched):,}.")
    w(f"- Locator2 holes with no Workbench pad within {TOLERANCE_MM} mm: {len(l2_only_holes):,}.")
    w(f"- Locator2 top and bottom copper pads with no Workbench pad on that side: {len(l2_only_pads):,}.")
    w(f"- Locator2 inner-layer pads (not compared; {board.get('innerPads', 'the Workbench has no inner layers')}): {inner_pads:,}.\n")
    w("### Workbench pads without an SVG target\n")
    w((", ".join(desc(r) for r in no_target) + "\n") if no_target else "None.\n")
    w(f"### Workbench pads with no Locator2 pad or hole within {TOLERANCE_MM} mm\n")
    w("*Locator2 pin* is the distance to the Locator2 component pin with the same reference designator and pin number. "
      "A small distance there, with no pad nearby, means Locator2 places the pin but has no copper pad for it.\n")
    w(table(["Pad", "Side", "Position (mm)", "Nearest Locator2 pad or hole (mm)", "Its net", "Locator2 pin (mm)"], unmatched_rows))
    w(f"### Locator2 holes with no Workbench pad within {TOLERANCE_MM} mm\n")
    w(table(["Position (mm)", "Diameter (mm)", "Net", "Name", "Nearest Workbench (mm)", "Nearest Workbench pad"], l2_only_holes))
    w("### Locator2 copper pads with no Workbench pad on that side\n")
    w(table(["Layer", "Position (mm)", "Size (mm)", "Net", "Name", "Nearest Workbench (mm)", "Nearest Workbench pad"], l2_only_pads))
    w("## Connectivity\n")
    w("A Workbench net is the adapter's canonical net (a source LINE, an alias or a plane net). Endpoints the adapter "
      "isolates (for example CD32 `LINE0`) are counted separately. Locator2 net 0 (no net) is left out. Pad counts are "
      "pad records: a through-hole pad or via usually has one on each side.\n")
    w(f"- Workbench nets with matched pads: {len(wb2l):,}; Locator2 nets with matched pads: {len(l2wb):,}.")
    w(f"- Workbench nets whose pads Locator2 puts on more than one net (Workbench joins, Locator2 splits): {len(split_rows):,}, "
      f"of which {same_name_splits:,} only across Locator2 nets of one name.")
    w(f"- Locator2 nets whose pads the Workbench spreads over more than one net (Workbench splits, Locator2 joins): {len(join_rows):,}, "
      f"{sum(r[2] - 1 for r in join_rows):,} extra pieces in all.")
    w(f"- Isolated Workbench endpoints on a Locator2 net with other pads: {len(iso_rows):,} nets.")
    w(f"- Workbench pads on a net that match a Locator2 pad or hole with no net: {len(net0_rows):,}.\n")
    w("### Workbench joins, Locator2 splits\n")
    w("Locator2 nets are given as `number name (pads)`, the largest first. *Same name* marks splits across Locator2 nets that share "
      "one name; these may be Locator2 copper islands joined by something it doesn't model.\n")
    w(table(["Workbench net", "Workbench name", "Pads", "Locator2 nets", "Same name", "Pads off the largest Locator2 net"], split_rows))
    w("### Workbench splits, Locator2 joins\n")
    w("Workbench nets are given as `net pads: example pad`, the largest first.\n")
    w(table(["Locator2 net", "Name", "Workbench nets", "Pads", "Workbench nets and an example pad"], join_rows))
    w("### Isolated Workbench endpoints on Locator2 nets\n")
    w(table(["Locator2 net", "Name", "Isolated endpoints", "Other matched pads", "Endpoints"], iso_rows))
    w("### Workbench pads that match a Locator2 pad or hole with no net\n")
    w(table(["Pad", "Workbench net", "Its matched pads"], net0_rows))
    w("## Components\n")
    w(f"- Workbench: {len(wbc):,}; Locator2: {len(lc):,}; in both: {len(common):,}.")
    w(f"- Only in the Workbench: {len(wb_only):,}. Only in Locator2: {len(l2_only):,}.")
    w(f"- Of those in both: Locator2 gives no value {no_l2_value:,}; value differs {len(value_rows):,}; side differs {len(side_rows):,} "
      f"({both_side:,} Workbench components are listed as `BOTH` and not compared); pin count differs {len(count_rows):,}; "
      f"pins more than {TOLERANCE_MM} mm from Locator2's {len(pos_rows):,}.\n")
    w("Values are compared ignoring case, spaces and Ω, where Locator2 gives one. Pin counts are the distinct pin numbers in each source.\n")
    w("### Only in the Workbench\n")
    w(table(["Reference", "Type", "Value", "Side", "Pins"], wb_only))
    w("### Only in Locator2\n")
    w(table(["Reference", "Package", "Value", "Side", "Pins"], l2_only))
    w("### Value differs\n")
    w(table(["Reference", "Workbench value", "Locator2 value", "Workbench type", "Locator2 package"], value_rows))
    w("### Side differs\n")
    w(table(["Reference", "Workbench", "Locator2"], side_rows))
    w("### Pin count differs\n")
    w(table(["Reference", "Workbench pins", "Locator2 pins"], count_rows))
    w(f"### Pins more than {TOLERANCE_MM} mm from Locator2's pin\n")
    w(table(["Reference", "Pins over", "Pins compared", "Largest (mm)", "Pin numbers"], pos_rows))
    w("## Net names\n")
    w("For each named Locator2 net, the names the Workbench shows for its matched pads (the adapter's `signalName`) are "
      "compared with Locator2's name and alternative names, ignoring case and punctuation, and treating GROUND as GND.\n")
    w(f"- Agree: {agree:,}. Differ: {len(differ):,}.\n")
    w(table(["Locator2 net", "Locator2 name", "Workbench names (pads)"], differ))
    return "\n".join(md).rstrip() + "\n", stats


def summary(results) -> str:
    md = ["# Locator2 audit of the board data\n",
          "Generated by `scripts/audit_locator2.py` for issue [#99](https://github.com/MrClump/Amiga-PCB-Workbench/issues/99). "
          "Do not edit by hand: re-run the script.\n",
          "[Locator2](https://locator2.reamiga.info/) is John Hertell's net viewer. Its connectivity covers every copper layer, "
          "including the inner ones. The Workbench's AmigaPCB-derived sources capture the outer two and only a little inner copper (issue #71). Locator2's data is "
          "itself derived (its download notes say files may have been converted, redrawn or patched), so it is a second "
          "source, not a reference. Its data is used with John Hertell's permission (16 December 2026).\n",
          "> This is an audit only. Every difference is evidence for both sources to be checked; it does not prove that "
          "Locator2 is right or that a board has a fault. Fixes, if any, are separate issues for the owner to decide.\n",
          "## Results\n",
          "| Board | Pads matched | No SVG target | Unmatched | Locator2-only holes | WB joins, L2 splits (same name) | WB splits, L2 joins "
          "| Components only WB / only L2 | Value / side / pin-count / pin-position differences | Names agree / differ | Report |",
          "|---|---|---|---|---|---|---|---|---|---|---|"]
    for b, s in results:
        md.append(f"| {b['title']} | {s['matched']:,} / {s['pads']:,} | {s['noTarget']} | {s['unmatched']} | {s['l2OnlyHoles']} "
                  f"| {s['splits']} ({s['sameNameSplits']}) | {s['joins']} | {s['wbOnly']} / {s['l2Only']} "
                  f"| {s['values']} / {s['sides']} / {s['pinCounts']} / {s['pinPos']} | {s['namesAgree']} / {s['namesDiffer']} "
                  f"| [{b['id']}]({b['id']}.md) |")
    for bid, title, why in EXCLUDED:
        md.append(f"| {title} | excluded | | | | | | | | | {why} |")
    md += ["",
           "## Method\n",
           "- **Data read:** each board package in `data/<board>/`, evaluated in Node through its own adapter as the browser loads it, "
           "and the committed Locator2 `geometry` snapshots in [`docs/provenance/locator2/`](../../provenance/locator2/README.md). "
           "Each snapshot's SHA-256 is checked; the script stops if one is missing or differs. It makes no network requests.",
           "- **Coordinate fit and pad matching:** `svg_pad_positions` and `match_pads` from `scripts/cd32_plane_nets.py`, the matcher the CD32 "
           "builders use: a per-axis linear transform fitted on component pins that share a reference designator and pin number, "
           f"then each pad matched to the nearest Locator2 pad on its side or hole within {TOLERANCE_MM} mm.",
           "- **Connectivity:** the adapter's canonical net for each pad (source LINE, alias or plane net) against the Locator2 net of "
           "its matched pad. Endpoints the adapter isolates, and Locator2 net 0, are reported separately.",
           f"- **Components:** reference designators, values, side, the number of distinct pin numbers, and pin positions "
           f"(tolerance {TOLERANCE_MM} mm, the same as pad matching).",
           "- **Net names:** Locator2 net names and alternative names against the names the Workbench shows for the same pads.",
           "",
           "## Running it\n",
           "From the repository root, with Python 3.10 or later and Node 22 or later:\n",
           "```sh\npython3 scripts/audit_locator2.py          # write the reports\n"
           "python3 scripts/audit_locator2.py --check  # fail if a report is out of date\n```\n",
           "The script is not part of `npm run test:core` or `npm run test:browser`."]
    return "\n".join(md).rstrip() + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="compare with the committed reports instead of writing them")
    args = ap.parse_args()
    outputs, results = {}, []
    for board in BOARDS:
        text, stats = audit(board)
        outputs[REPORT_DIR / f"{board['id']}.md"] = text
        results.append((board, stats))
        print(f"{board['id']}: {stats['matched']}/{stats['pads']} pads matched, "
              f"{stats['splits']} WB joins/L2 splits, {stats['joins']} WB splits/L2 joins", file=sys.stderr)
    outputs[REPORT_DIR / "README.md"] = summary(results)
    if args.check:
        stale = [p for p, text in outputs.items() if not p.is_file() or p.read_text(encoding="utf-8") != text]
        for p in stale:
            print(f"out of date: {p.relative_to(ROOT)}", file=sys.stderr)
        return 1 if stale else 0
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    for p, text in outputs.items():
        p.write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
