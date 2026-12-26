#!/usr/bin/env python3
"""Connectivity integrity checks for every registered board (issue #83).

The #56, #81 and #82 investigations found three kinds of problem in imported
AmigaPCB board data that the package validator did not catch: pads assigned to
a null line while a copper line lists them, power and ground nets broken into
many LINE fragments because the source has no inner-layer planes, and a
catch-all line that groups unrelated vias into one net. This script looks for
them, and for source lines that mix nets, in each board package, and writes one
Markdown report per board plus a summary to docs/audits/connectivity/.

Each check runs twice:

- **before:** the source passed straight through (every pad on its FULL_SET
  _LINE, every LINE its own net), as scripts/connectivity_before_view.js does;
- **after:** the board's own adapter, evaluated in Node as the browser loads it,
  with its aliases, plane groups and isolated endpoints.

A board with a committed Locator2 snapshot (the boards in
scripts/audit_locator2.py) is also compared with it. A board without one is
checked in source-only mode, and the report says so.

What fails (owner's decision on issue #83, 18 December 2026):

- a catch-all line that the adapter does not declare in
  PAD_LINE_INTEGRITY.nullCopperLines;
- a pad/LINE assignment mismatch that the adapter does not declare in
  CONNECTIVITY_ALLOWANCES.padLineMismatches.

Fragmentation, null-line label groups, an empty ground line and lines that mix
nets are reported, not failed. A finding whose before and after differ lists
probe pads for the manual A/B confirmation (scripts/connectivity_ab_report.js).

It changes no board data, makes no network request and reads the Locator2
snapshots only through scripts/audit_locator2.py, which checks their SHA-256.
A finding is evidence about the source data, not proof of physical continuity
or of a fault.

Usage, from the repository root (Python 3.10+, Node 22+):

    python3 scripts/check_connectivity.py             # write the reports
    python3 scripts/check_connectivity.py --check     # fail if a report is stale
    python3 scripts/check_connectivity.py --board ID  # one board (write mode)
    python3 scripts/check_connectivity.py --probes ID # print a board's probe pads as JSON

Exit status 1 means an undeclared failing finding (or, with --check, a stale
report).
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "docs" / "testing"))
import audit_locator2 as locator2  # noqa: E402  (snapshot list, hash-checked loading)
import cd32_plane_nets as matcher  # noqa: E402  (shared Locator2 pad matcher)
from validate_board_packages import (  # noqa: E402
    PAD_TARGET_FIELDS, assignment, pad_line_findings, registry_ids)

REPORT_DIR = ROOT / "docs" / "audits" / "connectivity"
BEFORE_VIEW = ROOT / "scripts" / "connectivity_before_view.js"

# Thresholds. Owner's decision on issue #83: one power or ground net in 5 or more pieces is a finding.
FRAGMENT_PIECES = 5
CATCH_ALL_MIN_RECORDS = 5
NULL_LABEL_MIN_PADS = 5
PROBES_PER_FINDING = 4

# Labels that name a power or ground net: GND, GROUND, VCC, VDD, VSS, VEE, or a leading + or - (+12V, -5V, +AV, +VID).
POWER_LABEL = re.compile(r"^(A?GND|D?GND|GROUND|VCC|VDD|VSS|VEE|[+-][A-Z0-9_.]+)$", re.I)

ALLOWANCE_KINDS = ("padLineMismatches", "fragmentation", "mixedLines")

NODE_LOADER = r"""
const fs = require('fs'), vm = require('vm'), path = require('path');
const [dir, shimFile, mode] = process.argv.slice(-3);
const files = ['board.js', 'pads.js', 'traces.js', 'components.js', 'qa.js', 'adapter.js'];
let code = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
if (mode === 'before') code += '\n;\n' + fs.readFileSync(shimFile, 'utf8');
code += `
;(() => {
  const B = window.PCB_BOARD;
  const unconnected = typeof B.isUnconnectedTrace === 'function' ? B.isUnconnectedTrace : () => false;
  const padIds = new Set(B.pads.map(p => p.id));
  const fields = B.manifest.geometryFields || [];
  const traceIds = new Set(B.pads.map(p => p.traceId).filter(Boolean));
  const related = {}, isolated = {}, canonical = {}, targets = {};
  for (const t of traceIds) {
    canonical[t] = B.canonicalTraceId(t);
    related[t] = B.relatedTraceIds(t);
    isolated[t] = unconnected(canonical[t]) === true;
    for (const r of related[t]) if (!(r in targets)) {
      const row = B.traces[r] || {};
      targets[r] = [...new Set(fields.flatMap(f => (row[f] || []).filter(id => padIds.has(id))))];
    }
  }
  return JSON.stringify({
    svg: ${mode === 'before' ? 'null' : 'B.svg'},
    fullSet: FULL_SET,
    lineIds: Object.keys(LINE_DATA),
    pads: B.pads.map(p => ({id: p.id, traceId: p.traceId || '', label: B.signalName(p)})),
    canonical, related, isolated, targets,
  });
})()`;
const ctx = {window: {}};
vm.createContext(ctx);
process.stdout.write(vm.runInContext(code, ctx, {filename: dir}));
"""


def load_view(board_id: str, mode: str, root: Path = ROOT) -> dict:
    out = subprocess.run(["node", "-e", NODE_LOADER, str(root / "data" / board_id), str(BEFORE_VIEW), mode],
                         capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(out.stdout)


def read_adapter_const(adapter: str, name: str) -> dict:
    line = next((x for x in adapter.splitlines() if x.startswith(f"const {name} = ")), None)
    if line is None:
        return {}
    value = json.loads(line.split("=", 1)[1].strip().rstrip(";"))
    if not isinstance(value, dict):
        raise ValueError(f"{name} must be an object")
    return value


def read_allowances(board_id: str, adapter: str) -> dict[str, dict[str, str]]:
    """CONNECTIVITY_ALLOWANCES: {kind: {finding key: reason}}, generated by the board's builder."""
    value = read_adapter_const(adapter, "CONNECTIVITY_ALLOWANCES")
    unknown = sorted(set(value) - set(ALLOWANCE_KINDS))
    if unknown:
        raise ValueError(f"{board_id}: unknown CONNECTIVITY_ALLOWANCES kinds: {', '.join(unknown)}")
    for kind, entries in value.items():
        if not isinstance(entries, dict) or not all(isinstance(k, str) and isinstance(v, str) and v.strip()
                                                   for k, v in entries.items()):
            raise ValueError(f"{board_id}: CONNECTIVITY_ALLOWANCES.{kind} must map finding keys to reasons")
    return {kind: value.get(kind, {}) for kind in ALLOWANCE_KINDS}


def line_sort(line_id: str):
    m = re.fullmatch(r"LINE(\d+)", line_id or "")
    return (0, int(m.group(1)), "") if m else (1, 0, line_id or "")


def meaningful(label: str) -> bool:
    return bool(label) and label != "null" and not label.startswith("N$")


def source_label(row: dict) -> str:
    for value in (row.get("_SIGNAL"), row.get("SIGNAL_LINE")):
        value = (value or "").strip()
        if meaningful(value):
            return value
    return ""


class View:
    """One connectivity view (before or after) of a board, with highlight counts as Loupe computes them."""

    def __init__(self, data: dict, svg_ids: set[str]):
        self.pads = {p["id"]: p for p in data["pads"]}
        self.canonical, self.related = data["canonical"], data["related"]
        self.isolated, self.targets = data["isolated"], data["targets"]
        self.svg_ids = svg_ids
        self.by_trace = collections.defaultdict(list)
        for p in data["pads"]:
            self.by_trace[p["traceId"]].append(p["id"])

    def net(self, pad_id: str) -> str:
        """The piece a pad belongs to: its canonical net, or the pad itself when it is isolated or has no line."""
        t = self.pads[pad_id]["traceId"]
        if not t or self.isolated.get(t):
            return "pad:" + pad_id
        return self.canonical[t]

    def highlighted(self, pad_id: str) -> int:
        """Pad elements Loupe marks when this pad is selected (js/loupe.js traceLine)."""
        t = self.pads[pad_id]["traceId"]
        if not t:
            return 0
        ids = set()
        for r in self.related[t]:
            ids.update(self.by_trace.get(r, []))
            ids.update(self.targets.get(r, []))
        return len(ids & self.svg_ids)


def pieces(pad_ids, view: View) -> dict[str, list[str]]:
    out = collections.defaultdict(list)
    for d in sorted(pad_ids):
        out[view.net(d)].append(d)
    return out


def pick_probes(groups: dict[str, list[str]], rows: dict, svg_ids: set[str], limit=PROBES_PER_FINDING) -> list[str]:
    """Deterministic probe pads from different pieces: largest, second, smallest, middle; component pins first."""
    order = sorted(groups.items(), key=lambda kv: (-len(kv[1]), line_sort(kv[0])))
    idx = []
    for i in (0, 1, len(order) - 1, len(order) // 2):
        if 0 <= i < len(order) and i not in idx:
            idx.append(i)
    picks = []
    for i in idx:
        candidates = [d for d in order[i][1] if d in svg_ids]
        candidates.sort(key=lambda d: (rows[d]["_NAME"] == "Via", d))
        if candidates:
            picks.append(candidates[0])
        if len(picks) >= limit:
            break
    return picks


def check_board(board_id: str, l2boards: dict, root: Path = ROOT) -> dict:
    """Run every check on one board package under root/data/<board_id>/."""
    folder = root / "data" / board_id
    adapter = (folder / "adapter.js").read_text(encoding="utf-8")
    after_data = load_view(board_id, "after", root)
    before_data = load_view(board_id, "before", root)
    rows = {r["_DOT"]: r for r in after_data["fullSet"]}
    svg_root = ET.fromstring(after_data["svg"])
    svg_ids = {e.attrib["id"] for e in svg_root.iter() if "id" in e.attrib}
    before, after = View(before_data, svg_ids), View(after_data, svg_ids)
    traces = assignment((folder / "traces.js").read_text(encoding="utf-8"), "LINE_DATA")
    allowances = read_allowances(board_id, adapter)
    integrity = pad_line_findings(board_id, adapter, after_data["fullSet"], traces)
    null_lines = set(integrity["nullCopperLines"])
    title = board_title(board_id, root)

    findings: list[dict] = []
    probes: list[dict] = []

    def add_probes(kind: str, key: str, pad_ids: list[str]):
        for d in pad_ids:
            seen = next((p for p in probes if p["pad"] == d), None)
            if seen:
                seen["alsoFor"].append(f"{kind}: {key}")
                continue
            r = rows[d]
            b, a = before.highlighted(d), after.highlighted(d)
            probes.append({"finding": kind, "key": key, "pad": d, "side": r["_LAYER"], "component": r["_NAME"],
                           "pin": (r["_PININFO"] or "").strip(), "value": r["_PARTVALUE"],
                           "sourceLine": r["_LINE"], "afterNet": after.net(d),
                           "expectedBefore": b, "expectedAfter": a, "alsoFor": []})

    by_line = collections.defaultdict(list)
    for r in after_data["fullSet"]:
        by_line[r["_LINE"]].append(r["_DOT"])

    # 1. Pad assignment vs LINE pad-target lists.
    declared = allowances["padLineMismatches"]
    for m in integrity["mismatches"]:
        key = f"{m['line']}:{m['pad']}"
        r = rows[m["pad"]]
        detail = dict(m, desc=f"{r['_NAME']} {(r['_PININFO'] or '').strip()}".strip())
        findings.append({"check": "padLine", "key": key, "status": "declared" if key in declared else "FAIL",
                         "detail": detail, "reason": declared.get(key, "")})
    stale = sorted(set(declared) - {f"{m['line']}:{m['pad']}" for m in integrity["mismatches"]})
    for key in stale:
        findings.append({"check": "padLine", "key": key, "status": "FAIL", "detail": None,
                         "reason": "declared allowance matches no mismatch; remove it"})
    null_conflicts = integrity["nullConflicts"]
    resolved = sorted({c["pad"] for c in null_conflicts if after.net(c["pad"]) == after.canonical.get(c["line"], c["line"])})
    if null_conflicts:
        add_probes("nullLineConflict", "null-line pads listed by one LINE",
                   pick_probes(pieces(resolved, after), rows, svg_ids))

    # 2. Catch-all lines: no geometry (or no LINE row), at least 5 records, all vias.
    def has_geometry(line_id):
        return any(v for f, v in traces.get(line_id, {}).items() if f not in PAD_TARGET_FIELDS)

    catch_all = []
    for line_id, dots in sorted(by_line.items(), key=lambda kv: line_sort(kv[0])):
        if not line_id or has_geometry(line_id) or len(dots) < CATCH_ALL_MIN_RECORDS:
            continue
        if all(rows[d]["_NAME"] == "Via" for d in dots):
            groups = pieces(dots, after)
            entry = {"line": line_id, "records": len(dots), "noRow": line_id not in traces,
                     "declared": line_id in null_lines,
                     "afterIsolated": sum(1 for k in groups if k.startswith("pad:")),
                     "afterJoined": {k: len(v) for k, v in groups.items() if not k.startswith("pad:")}}
            catch_all.append(entry)
            findings.append({"check": "catchAll", "key": line_id, "status": "declared" if entry["declared"] else "FAIL",
                             "detail": entry, "reason": ""})
            iso = {k: v for k, v in groups.items() if k.startswith("pad:")}
            joined = {k: v for k, v in groups.items() if not k.startswith("pad:")}
            add_probes("catchAll", line_id, pick_probes(iso, rows, svg_ids, 2) + pick_probes(joined, rows, svg_ids, 2))

    # 3. Source-only fragmentation: one power/ground label across 5 or more pieces.
    label_pads = collections.defaultdict(list)
    for r in after_data["fullSet"]:
        label = source_label(r)
        if label and POWER_LABEL.match(label):
            label_pads[label.upper()].append(r["_DOT"])
    label_frag = []
    for label, dots in sorted(label_pads.items()):
        b, a = pieces(dots, before), pieces(dots, after)
        # Before, every pad in a null line is its own piece: the line is not a net.
        b_count = sum(len(v) if k in null_lines else 1 for k, v in b.items())
        if b_count < FRAGMENT_PIECES and len(a) < FRAGMENT_PIECES:
            continue
        lines = sum(1 for k in b if k not in null_lines)
        nulls = sum(len(v) for k, v in b.items() if k in null_lines)
        entry = {"label": label, "pads": len(dots), "beforePieces": b_count, "beforeLines": lines,
                 "beforeNullPads": nulls, "afterPieces": len(a),
                 "afterIsolated": sum(1 for k in a if k.startswith("pad:"))}
        label_frag.append(entry)
        key = f"label:{label}"
        status = "declared" if key in allowances["fragmentation"] else ("changed" if len(a) != b_count else "report")
        findings.append({"check": "labelFragmentation", "key": key, "status": status, "detail": entry,
                         "reason": allowances["fragmentation"].get(key, "")})
        if len(a) != b_count:
            split = {k: v for k, v in b.items() if k not in null_lines}
            split.update({f"{k}:{d}": [d] for k, v in b.items() if k in null_lines for d in v[:1]})
            add_probes("labelFragmentation", label, pick_probes(split, rows, svg_ids))

    # Null-line label groups: many pads with one label recorded in a null line.
    null_groups = []
    for line_id in sorted(null_lines, key=line_sort):
        counts = collections.Counter(source_label(rows[d]) for d in by_line.get(line_id, []))
        for label, n in counts.most_common():
            if label and n >= NULL_LABEL_MIN_PADS:
                dots = [d for d in by_line[line_id] if source_label(rows[d]) == label]
                null_groups.append({"line": line_id, "label": label, "pads": n,
                                    "afterIsolated": sum(1 for d in dots if after.net(d).startswith("pad:")),
                                    "afterNets": len({after.net(d) for d in dots if not after.net(d).startswith("pad:")})})

    # Empty ground line: AmigaPCB's convention is LINE1 = ground; a LINE1 with no pads and no geometry is suspicious.
    empty_line1 = "LINE1" in traces and not by_line.get("LINE1") and not has_geometry("LINE1")

    # 4. Locator2 checks.
    l2 = None
    if board_id in l2boards:
        board = l2boards[board_id]
        snap = locator2.load_snapshot(board)
        match = matcher.match_pads(after_data["fullSet"], matcher.svg_pad_positions(svg_root, board.get("fingerPrefixes", ())), snap)
        nets = match["nets"]
        names = {int(k): v for k, v in snap.get("names", {}).items()}
        by_net = collections.defaultdict(list)
        for d, n in nets.items():
            if n:
                by_net[n].append(d)
        frag = []
        for n, dots in by_net.items():
            b, a = pieces(dots, before), pieces(dots, after)
            b_count = sum(len(v) if k in null_lines else 1 for k, v in b.items())
            if b_count >= FRAGMENT_PIECES or len(a) >= FRAGMENT_PIECES:
                frag.append({"net": n, "name": names.get(n, ""), "pads": len(dots), "beforePieces": b_count,
                             "afterPieces": len(a), "afterIsolated": sum(1 for k in a if k.startswith("pad:"))})
                key = f"locator2:{n}"
                status = ("declared" if key in allowances["fragmentation"]
                          else "changed" if len(a) != b_count else "report")
                findings.append({"check": "locator2Fragmentation", "key": key, "status": status, "detail": frag[-1],
                                 "reason": allowances["fragmentation"].get(key, "")})
                if len(a) != b_count:
                    split = {k: v for k, v in b.items() if k not in null_lines}
                    split.update({f"{k}:{d}": [d] for k, v in b.items() if k in null_lines for d in v[:1]})
                    add_probes("locator2Fragmentation", f"Locator2 net {n} {names.get(n, '')}".strip(),
                               pick_probes(split, rows, svg_ids))
        frag.sort(key=lambda e: (-e["beforePieces"], e["net"]))

        def mixed(view):
            spans = collections.defaultdict(set)
            for d, n in nets.items():
                k = view.net(d)
                if n and not k.startswith("pad:") and k not in null_lines:
                    spans[k].add(n)
            return {k: sorted(v) for k, v in spans.items() if len(v) > 1}

        mixed_before, mixed_after = mixed(before), mixed(after)
        for k, v in sorted(mixed_before.items(), key=lambda kv: line_sort(kv[0])):
            key = f"mixed:{k}"
            findings.append({"check": "mixedLines", "key": key,
                             "status": "declared" if key in allowances["mixedLines"] else "report",
                             "detail": {"line": k, "nets": [f"{n} {names.get(n, '')}".strip() for n in v]},
                             "reason": allowances["mixedLines"].get(key, "")})
        no_geometry_multi = sorted(
            (k for k, v in mixed_before.items() if not has_geometry(k)), key=line_sort)
        l2 = {"slug": board["slug"], "fetched": board["fetched"], "xz": board["xz"],
              "matched": match["matchedPads"], "pads": len(after_data["fullSet"]),
              "fitMedianResidualMm": match["fitMedianResidualMm"], "fragmentation": frag,
              "mixedBefore": {k: [f"{n} {names.get(n, '')}".strip() for n in v] for k, v in mixed_before.items()},
              "mixedAfter": {k: [f"{n} {names.get(n, '')}".strip() for n in v] for k, v in mixed_after.items()},
              "noGeometryMultiNet": no_geometry_multi}

    for kind, entries in allowances.items():
        if kind == "padLineMismatches":
            continue
        present = {f["key"] for f in findings}
        for key in sorted(set(entries) - present):
            findings.append({"check": kind, "key": key, "status": "FAIL", "detail": None,
                             "reason": "declared allowance matches no finding; remove it"})

    return {"board": board_id, "title": title, "integrity": integrity, "nullLines": sorted(null_lines, key=line_sort),
            "catchAll": catch_all, "labelFragmentation": label_frag, "nullLabelGroups": null_groups,
            "emptyLine1": empty_line1, "locator2": l2, "findings": findings, "probes": probes,
            "excluded": next((reason for b, _, reason in locator2.EXCLUDED if b == board_id), None)}


def board_title(board_id: str, root: Path = ROOT) -> str:
    path = root / "js" / "board-registry.js"
    registry = path.read_text(encoding="utf-8") if path.is_file() else ""
    m = re.search(r"id\s*:\s*['\"]" + re.escape(board_id) + r"['\"][^}]*?label\s*:\s*['\"]([^'\"]+)['\"]", registry)
    if m:
        return m.group(1).replace(" — ", " ")
    for b in locator2.BOARDS:
        if b["id"] == board_id:
            return b["title"]
    return board_id


# ---------------------------------------------------------------- reports

def table(headers, rows):
    esc = lambda v: str(v).replace("|", "\\|").replace("\n", " ")
    out = ["| " + " | ".join(headers) + " |", "|" + "---|" * len(headers)]
    out += ["| " + " | ".join(esc(c) for c in row) + " |" for row in rows]
    return "\n".join(out)


def failures(result) -> list[dict]:
    return [f for f in result["findings"] if f["status"] == "FAIL"]


def needs_ab(result) -> bool:
    return bool(result["probes"])


def board_report(r: dict) -> str:
    out = [f"# Connectivity integrity checks: {r['title']}", "",
           f"Generated by `scripts/check_connectivity.py` for issue [#83](https://github.com/MrClump/Amiga-PCB-Workbench/issues/83). "
           "Do not edit by hand: re-run the script.", "",
           "> A finding is evidence about the source data. It does not prove physical continuity or a fault, "
           "and highlighting in the app does not either.", ""]
    l2 = r["locator2"]
    if l2:
        out += [f"**Reference:** Locator2 snapshot `{l2['slug']}` (fetched {l2['fetched']}, .xz SHA-256 `{l2['xz']}`); "
                f"{l2['matched']:,} of {l2['pads']:,} pads matched.", ""]
    else:
        reason = f" {r['excluded']}" if r["excluded"] else ""
        out += [f"**Reference:** none. Source-only mode: no Locator2 snapshot is committed for this board.{reason}", ""]
    fails = failures(r)
    out += ["## Result", "",
            f"**{'FAIL' if fails else 'PASS'}**: {len(fails)} undeclared failing finding(s). "
            + ("Manual A/B confirmation is required for the probe pads below." if needs_ab(r)
               else "No check changes between before and after, so no A/B confirmation is needed."), ""]
    count = lambda check, status=None: sum(1 for f in r["findings"] if f["check"] == check and (status is None or f["status"] == status))
    rows = [
        ["Pad assignment vs LINE pad lists", "fails if undeclared",
         f"{len(r['integrity']['mismatches'])} mismatch(es), {count('padLine', 'declared')} declared; "
         f"{len(r['integrity']['nullConflicts'])} pad(s) in a declared null line listed by a LINE"],
        ["Catch-all lines", "fails if undeclared",
         ", ".join(f"`{c['line']}` ({c['records']} vias, {'declared' if c['declared'] else 'UNDECLARED'})" for c in r["catchAll"]) or "none"],
        ["Fragmentation by source label", "report",
         ", ".join(f"{e['label']} {e['beforePieces']} → {e['afterPieces']}" for e in r["labelFragmentation"]) or "none"],
        ["Null-line label groups", "report",
         ", ".join(f"`{g['line']}` {g['label']} ×{g['pads']}" for g in r["nullLabelGroups"]) or "none"],
        ["Empty ground line (LINE1)", "report", "yes" if r["emptyLine1"] else "no"],
    ]
    if l2:
        rows += [["Fragmentation against Locator2", "report",
                  ", ".join(f"net {e['net']} {e['name']} {e['beforePieces']} → {e['afterPieces']}".replace("  ", " ")
                            for e in l2["fragmentation"]) or "none"],
                 ["Lines that mix Locator2 nets", "report",
                  f"{len(l2['mixedBefore'])} before, {len(l2['mixedAfter'])} after"]]
    else:
        rows += [["Fragmentation against Locator2", "report", "not run: no reference"],
                 ["Lines that mix Locator2 nets", "report", "not run: no reference"]]
    out += [table(["Check", "Policy", "Result (before → after pieces)"], rows), ""]

    out += ["## Pad assignment vs LINE pad lists", "",
            "A pad whose FULL_SET `_LINE` differs from a LINE record whose pad-target list names it, after the adapter's "
            "declared aliases. An undeclared mismatch fails.", ""]
    pl = [f for f in r["findings"] if f["check"] == "padLine"]
    if pl:
        out += [table(["Listing line", "Pad", "FULL_SET line", "Status", "Reason"],
                      [[f"`{f['detail']['line']}` ({f['detail']['field']})" if f["detail"] else f"`{f['key']}`",
                        f"`{f['detail']['pad']}` ({f['detail']['desc']})" if f["detail"] else "",
                        f"`{f['detail']['padLine']}`" if f["detail"] else "", f["status"], f["reason"]] for f in pl]), ""]
    else:
        out += ["None.", ""]
    nc = r["integrity"]["nullConflicts"]
    if nc:
        lines = collections.Counter(c["padLine"] for c in nc)
        out += [f"{len(nc)} pad(s) in the declared null line(s) {', '.join(f'`{k}` ({v})' for k, v in sorted(lines.items()))} "
                "are listed by a copper LINE. This is the #56 pattern; the adapter decides where they go.", ""]

    out += ["## Catch-all lines", "",
            f"A line with no geometry (or no LINE row) and at least {CATCH_ALL_MIN_RECORDS} records, all vias. "
            "It must be declared in `PAD_LINE_INTEGRITY.nullCopperLines`, or it fails.", ""]
    if r["catchAll"]:
        out += [table(["Line", "Records", "LINE row", "Declared", "After: isolated", "After: joined"],
                      [[f"`{c['line']}`", c["records"], "absent" if c["noRow"] else "empty", "yes" if c["declared"] else "**no**",
                        c["afterIsolated"], ", ".join(f"`{k}` {v}" for k, v in sorted(c["afterJoined"].items())) or "none"]
                       for c in r["catchAll"]]), ""]
    else:
        out += ["None.", ""]
    if l2 and l2["noGeometryMultiNet"]:
        out += ["Lines with no geometry whose records Locator2 places on more than one net (below the catch-all size, reported): "
                + ", ".join(f"`{k}` ({', '.join(l2['mixedBefore'][k])})" for k in l2["noGeometryMultiNet"]) + ".", ""]

    out += ["## Plane-net fragmentation", "",
            f"Pieces are the nets a group of pads falls into; a pad in a null line, or an isolated endpoint, is a piece of its own. "
            f"A group in {FRAGMENT_PIECES} or more pieces before or after is reported. \"Changed\" means the adapter joins or splits it.", "",
            "### By source label", ""]
    lf = r["labelFragmentation"]
    if lf:
        out += [table(["Label", "Pads", "Before: lines", "Before: null-line pads", "Before: pieces", "After: pieces",
                       "After: isolated", "Status"],
                      [[e["label"], e["pads"], e["beforeLines"], e["beforeNullPads"], e["beforePieces"], e["afterPieces"],
                        e["afterIsolated"], status_of(r, "labelFragmentation", f"label:{e['label']}")] for e in lf]), ""]
    else:
        out += ["None.", ""]
    if r["nullLabelGroups"]:
        out += ["Null-line label groups (pads with one label recorded in a null line):", "",
                table(["Null line", "Label", "Pads", "After: isolated", "After: nets they join"],
                      [[f"`{g['line']}`", g["label"], g["pads"], g["afterIsolated"], g["afterNets"]] for g in r["nullLabelGroups"]]), ""]
    if r["emptyLine1"]:
        out += ["`LINE1` exists but has no pad records and no geometry. In AmigaPCB sources LINE1 is usually ground, "
                "so the ground net is probably recorded elsewhere (for example in a null line).", ""]
    out += ["### Against Locator2", ""]
    if not l2:
        out += ["Not run: no Locator2 reference for this board.", ""]
    elif l2["fragmentation"]:
        out += [table(["Locator2 net", "Pads", "Before: pieces", "After: pieces", "After: isolated", "Status"],
                      [[f"{e['net']} {e['name']}".strip(), e["pads"], e["beforePieces"], e["afterPieces"], e["afterIsolated"],
                        status_of(r, "locator2Fragmentation", f"locator2:{e['net']}")] for e in l2["fragmentation"]]), ""]
    else:
        out += ["None.", ""]

    out += ["## Lines that mix nets", "",
            "A source line (before) or adapter net (after) whose pads Locator2 places on more than one net, compared by "
            "Locator2 net ID because separate nets can share a name. Reported as source discrepancies; never altered.", ""]
    if not l2:
        out += ["Not run: no Locator2 reference for this board.", ""]
    elif l2["mixedBefore"] or l2["mixedAfter"]:
        keys = sorted(set(l2["mixedBefore"]) | set(l2["mixedAfter"]), key=line_sort)
        out += [table(["Line or net", "Locator2 nets before", "Locator2 nets after"],
                      [[f"`{k}`", ", ".join(l2["mixedBefore"].get(k, [])) or "—", ", ".join(l2["mixedAfter"].get(k, [])) or "—"]
                       for k in keys]), ""]
    else:
        out += ["None.", ""]

    out += ["## Probe pads for manual A/B confirmation", ""]
    if r["probes"]:
        out += ["Select each pad in the before view (source passed straight through) and the after view (this package). "
                "\"Highlighted\" counts pad elements Loupe marks. Run `node scripts/connectivity_ab_report.js "
                f"{r['board']}` for the screenshot report. The Bottom view is mirrored.", "",
                table(["Finding", "Pad", "Side", "Component / pin", "Source line", "After net",
                       "Highlighted before", "Highlighted after"],
                      [[f"{p['finding']}: {p['key']}" + "".join(f"; also {x}" for x in p["alsoFor"]), f"`{p['pad']}`", p["side"], f"{p['component']} {p['pin']}".strip(),
                        f"`{p['sourceLine']}`", f"`{p['afterNet']}`", p["expectedBefore"], p["expectedAfter"]]
                       for p in r["probes"]]), ""]
    else:
        out += ["None: nothing changes between before and after.", ""]
    return "\n".join(out).rstrip() + "\n"


def status_of(r, check, key):
    f = next((f for f in r["findings"] if f["check"] == check and f["key"] == key), None)
    if not f:
        return ""
    return f["status"] + (f" ({f['reason']})" if f["reason"] else "")


def summary(results) -> str:
    out = ["# Connectivity integrity checks", "",
           "Generated by `scripts/check_connectivity.py` for issue [#83](https://github.com/MrClump/Amiga-PCB-Workbench/issues/83). "
           "Do not edit by hand: re-run the script.", "",
           "Each board is checked twice: **before**, with the source passed straight through (every pad on its FULL_SET `_LINE`), "
           "and **after**, through the board's adapter. Boards with a committed Locator2 snapshot are also compared with it; "
           "the others run in source-only mode. See [Adding a board](../../development/ADDING_A_BOARD.md#connectivity-integrity-checks) "
           "for the rules and the A/B confirmation step.", "",
           "> A finding is evidence about the source data, not proof of physical continuity or a fault.", "",
           "## Results", ""]
    rows = []
    for r in results:
        l2 = r["locator2"]
        rows.append([
            r["title"], "FAIL" if failures(r) else "PASS", "Locator2" if l2 else "source only",
            f"{len(r['integrity']['mismatches'])} ({sum(1 for f in r['findings'] if f['check'] == 'padLine' and f['status'] == 'declared')} declared)",
            len(r["integrity"]["nullConflicts"]),
            ", ".join(f"`{c['line']}`" for c in r["catchAll"]) or "none",
            ", ".join(f"{e['label']} {e['beforePieces']}→{e['afterPieces']}" for e in r["labelFragmentation"]) or "none",
            (", ".join(f"{e['name'] or e['net']} {e['beforePieces']}→{e['afterPieces']}" for e in l2["fragmentation"]) or "none") if l2 else "—",
            f"{len(l2['mixedBefore'])} / {len(l2['mixedAfter'])}" if l2 else "—",
            len(r["probes"]),
            f"[{r['board']}]({r['board']}.md)"])
    out += [table(["Board", "Result", "Reference", "Pad/LINE mismatches", "Null-line pads listed by a LINE",
                   "Catch-all lines", "Label fragmentation (pieces)", "Locator2 fragmentation (pieces)",
                   "Mixed lines before / after", "A/B probes", "Report"], rows), "",
            "## Running it", "",
            "From the repository root, with Python 3.10 or later and Node 22 or later:", "",
            "```sh",
            "python3 scripts/check_connectivity.py          # write the reports",
            "python3 scripts/check_connectivity.py --check  # fail if a report is stale or a failing finding is undeclared",
            "node scripts/connectivity_ab_report.js <board-id>  # before/after screenshot report for the probe pads",
            "```", "",
            "`--check` is part of `npm run test:core`."]
    return "\n".join(out).rstrip() + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--check", action="store_true", help="fail if a committed report is out of date")
    parser.add_argument("--board", help="check one board only (write mode)")
    parser.add_argument("--probes", metavar="BOARD", help="print a board's probe pads as JSON and exit")
    args = parser.parse_args()
    l2boards = {b["id"]: b for b in locator2.BOARDS}
    if args.probes:
        result = check_board(args.probes, l2boards)
        print(json.dumps({"board": args.probes, "title": result["title"], "probes": result["probes"]}, indent=1))
        return 0
    ids = registry_ids(ROOT)
    if args.board:
        if args.board not in ids:
            print(f"Unknown board: {args.board}", file=sys.stderr)
            return 2
        ids = [args.board]
    results = [check_board(b, l2boards) for b in ids]
    files = {REPORT_DIR / f"{r['board']}.md": board_report(r) for r in results}
    if not args.board:
        files[REPORT_DIR / "README.md"] = summary(results)
    stale = []
    for path, text in files.items():
        if args.check:
            if not path.is_file() or path.read_text(encoding="utf-8") != text:
                stale.append(path.relative_to(ROOT).as_posix())
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8", newline="\n")
    status = 0
    for r in results:
        fails = failures(r)
        print(f"{r['board']}: {'FAIL' if fails else 'PASS'}; {len(r['findings'])} finding(s), "
              f"{len(fails)} undeclared failing; {len(r['probes'])} A/B probe pad(s); "
              f"{'Locator2' if r['locator2'] else 'source only'}")
        for f in fails:
            print(f"  FAIL {f['check']} {f['key']}: {f['reason'] or json.dumps(f['detail'])}")
            status = 1
    if stale:
        print("Stale connectivity reports (re-run python3 scripts/check_connectivity.py): " + ", ".join(stale))
        status = 1
    return status


if __name__ == "__main__":
    raise SystemExit(main())
