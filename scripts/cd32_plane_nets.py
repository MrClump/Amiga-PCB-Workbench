"""CD32 plane-net resolution shared by the CD32 board builders (issue #56).

The CD32 boards have four copper layers, but the AmigaPCB source captured only
the top and bottom layers. Pads that connect only through an inner plane are
assigned to the null line LINE0, and the power nets are split into LINE
fragments that are joined on the real board only by the planes.

This module never rewrites a source record. It works out, from evidence:

1. unique-target pads: LINE0 pads listed in exactly one copper-bearing LINE's
   pad-target arrays follow that LINE for navigation;
2. plane groups: virtual PLANE:* nets whose members are LINE fragments and
   unresolved LINE0 endpoints. Membership comes either from a source signal
   label, checked pad by pad against a Locator2 snapshot, or, where no label
   exists, from the Locator2 snapshot itself.

A LINE whose pads carry conflicting labels, or whose pads Locator2 puts on
more than one net, never joins a plane. Conflicts are returned for QA.
"""
import collections, hashlib, json, lzma, math, re
from pathlib import Path

NULL_LINE = "LINE0"
MATCH_LIMIT_MM = 0.35


def load_snapshot(path, sha256):
    """Read a committed .json.xz Locator2 snapshot and check the raw JSON hash."""
    raw = lzma.decompress(Path(path).read_bytes())
    digest = hashlib.sha256(raw).hexdigest()
    if digest != sha256:
        raise RuntimeError("Locator2 snapshot checksum mismatch: " + digest)
    return json.loads(raw)


def svg_pad_positions(svg_root):
    """Centre of every pads_click target, in SVG units."""
    pos = {}
    for e in svg_root.iter():
        a = e.attrib
        if "pads_click" not in a.get("class", "").split() or not a.get("id", "").startswith("click_"):
            continue
        if e.tag.endswith("circle"):
            pos[a["id"]] = (float(a["cx"]), float(a["cy"]))
        elif e.tag.endswith("rect"):
            pos[a["id"]] = (float(a["x"]) + float(a["width"]) / 2, float(a["y"]) + float(a["height"]) / 2)
    return pos


def _fit(us, vs):
    n = len(us); mu = sum(us) / n; mv = sum(vs) / n
    sxx = sum((u - mu) ** 2 for u in us)
    a = sum((u - mu) * (v - mv) for u, v in zip(us, vs)) / sxx
    return a, mv - a * mu


def match_pads(pads, positions, snapshot):
    """Map every FULL_SET pad to a Locator2 net by position.

    A per-axis linear transform (SVG units -> mm) is fitted from component pins
    that share a reference designator and pin number in both datasets.
    """
    pins = {}
    for c in snapshot["components"]:
        for x, y, p in c.get("pins", []):
            pins[(c["n"], str(p))] = (x, y)
    pairs = []
    for r in pads:
        if r["_NAME"] in ("", "Via") or r["_DOT"] not in positions:
            continue
        m = re.match(r"\s*(\w+)", r["_PININFO"] or "")
        key = (r["_NAME"], m.group(1) if m else None)
        if key in pins:
            pairs.append((positions[r["_DOT"]], pins[key]))
    if len(pairs) < 100:
        raise RuntimeError("Too few component pins to fit the Locator2 transform")
    for _ in range(3):
        ax, bx = _fit([s[0] for s, _ in pairs], [t[0] for _, t in pairs])
        ay, by = _fit([s[1] for s, _ in pairs], [t[1] for _, t in pairs])
        res = [math.hypot(ax * s[0] + bx - t[0], ay * s[1] + by - t[1]) for s, t in pairs]
        median = sorted(res)[len(res) // 2]
        pairs = [p for p, e in zip(pairs, res) if e < max(5 * median, 0.3)]
    side = {"TOP": "top", "BOT": "bottom"}
    grid = collections.defaultdict(list)
    for layer in snapshot["layers"]:
        for p in layer.get("pads", []):
            grid[(layer["name"], int(p[0] // 1), int(p[1] // 1))].append((p[0], p[1], p[4]))
    for h in snapshot["holes"]:
        grid[("hole", int(h[0] // 1), int(h[1] // 1))].append((h[0], h[1], h[3]))

    def nearest(name, x, y):
        best = None
        for gx in range(int(x // 1) - 1, int(x // 1) + 2):
            for gy in range(int(y // 1) - 1, int(y // 1) + 2):
                for px, py, n in grid.get((name, gx, gy), []):
                    d = math.hypot(px - x, py - y)
                    if best is None or d < best[0]:
                        best = (d, n)
        return best

    nets, distances, unmatched = {}, [], []
    for r in pads:
        dot = r["_DOT"]
        if dot not in positions:
            unmatched.append(dot); continue
        x = ax * positions[dot][0] + bx; y = ay * positions[dot][1] + by
        found = [c for c in (nearest(side[r["_LAYER"]], x, y), nearest("hole", x, y)) if c]
        if not found or min(found)[0] > MATCH_LIMIT_MM:
            unmatched.append(dot); continue
        d, n = min(found)
        nets[dot] = n; distances.append(d)
    return {
        "transform": {"xScale": ax, "xOffsetMm": bx, "yScale": ay, "yOffsetMm": by},
        "fitPins": len(pairs), "fitMedianResidualMm": median,
        "matchedPads": len(nets), "unmatchedPads": sorted(unmatched),
        "maxMatchDistanceMm": max(distances) if distances else None,
        "nets": nets,
    }


def _meaningful(label):
    return bool(label) and label != "null" and not label.startswith("N$")


def _norm(label):
    return re.sub(r"\s+", "", label or "")


def resolve(pads, traces, loc_nets, loc_names, planes, ground_plane):
    """Work out pad trace overrides and plane groups.

    planes: {planeId: {"name", "locator2Net", "labels": [...]}} where an empty
    label list means the membership comes from the Locator2 snapshot.
    Returns a dict for the adapter plus QA details.
    """
    def has_copper(lid):
        g = traces.get(lid) or {}
        return bool(g.get("topCopper") or g.get("bottomCopper"))

    targets = collections.defaultdict(set)
    for lid, g in traces.items():
        if lid == NULL_LINE or lid.startswith("NULL_PAD:"):
            continue
        for field in ("topPadTargets", "bottomPadTargets"):
            for dot in g.get(field, []):
                targets[dot].add(lid)

    # Step 1: unique-target rule.
    effective, unique = {}, {}
    for r in pads:
        dot = r["_DOT"]
        if r["_LINE"] != NULL_LINE:
            effective[dot] = r["_LINE"]; continue
        cand = targets.get(dot, set())
        if len(cand) == 1 and has_copper(next(iter(cand))):
            effective[dot] = unique[dot] = next(iter(cand))
        else:
            effective[dot] = None
    by_line = collections.defaultdict(list)
    for r in pads:
        if effective[r["_DOT"]]:
            by_line[effective[r["_DOT"]]].append(r)
    labels_by_line = {lid: {_norm(r["_SIGNAL"]) for r in rows if _meaningful(_norm(r["_SIGNAL"]))} for lid, rows in by_line.items()}
    nets_by_line = {lid: {loc_nets[r["_DOT"]] for r in rows if r["_DOT"] in loc_nets} for lid, rows in by_line.items()}
    name = lambda n: loc_names.get(str(n)) or "net" + str(n)

    # Lines the source groups but Locator2 splits: reported, never altered.
    split_lines = {lid: sorted(name(n) + " (" + str(n) + ")" for n in ns) for lid, ns in nets_by_line.items() if len(ns) > 1}
    # Unique-target pads that Locator2 puts on a different net from the line's own pads.
    unique_disagreements = []
    for dot, lid in sorted(unique.items()):
        own = collections.Counter(loc_nets[r["_DOT"]] for r in by_line[lid] if r["_LINE"] == lid and r["_DOT"] in loc_nets)
        if own and dot in loc_nets and loc_nets[dot] != own.most_common(1)[0][0]:
            r = next(p for p in pads if p["_DOT"] == dot)
            unique_disagreements.append({"padId": dot, "component": r["_NAME"], "pin": r["_PININFO"], "line": lid,
                                         "locator2Net": name(loc_nets[dot]) + " (" + str(loc_nets[dot]) + ")",
                                         "lineLocator2Nets": sorted(name(n) + " (" + str(n) + ")" for n in own)})

    # Step 2: plane membership.
    plane_of_line, plane_of_pad, conflicts = {}, {}, []
    for pid, spec in planes.items():
        net = spec["locator2Net"]; labels = {_norm(x) for x in spec.get("labels", [])}
        if labels:
            for r in pads:
                if _norm(r["_SIGNAL"]) not in labels:
                    continue
                dot, lid = r["_DOT"], effective[r["_DOT"]]
                if lid is None:
                    if loc_nets.get(dot) == net:
                        plane_of_pad[dot] = pid
                    else:
                        conflicts.append({"plane": pid, "padId": dot, "reason": "label " + r["_SIGNAL"] + " but Locator2 net " + name(loc_nets.get(dot))})
                    continue
                if lid in plane_of_line or any(c.get("line") == lid and c["plane"] == pid for c in conflicts):
                    continue
                if labels_by_line[lid] - labels:
                    conflicts.append({"plane": pid, "line": lid, "reason": "mixed source labels: " + " / ".join(sorted(labels_by_line[lid]))})
                elif nets_by_line[lid] != {net}:
                    conflicts.append({"plane": pid, "line": lid, "reason": "Locator2 nets: " + ", ".join(sorted(name(n) for n in nets_by_line[lid]))})
                else:
                    plane_of_line[lid] = pid
        else:
            for lid, ns in nets_by_line.items():
                if ns == {net} and lid not in plane_of_line:
                    plane_of_line[lid] = pid
            for r in pads:
                if effective[r["_DOT"]] is None and loc_nets.get(r["_DOT"]) == net:
                    plane_of_pad[r["_DOT"]] = pid

    pad_trace_ids = {}
    for r in pads:
        dot = r["_DOT"]
        if r["_LINE"] != NULL_LINE:
            continue
        if effective[dot]:
            pad_trace_ids[dot] = effective[dot]
        elif dot in plane_of_pad:
            pad_trace_ids[dot] = plane_of_pad[dot]
    isolated = sorted(r["_DOT"] for r in pads if r["_LINE"] == NULL_LINE and r["_DOT"] not in pad_trace_ids)

    plane_out = {}
    for pid, spec in planes.items():
        lines = sorted((l for l, p in plane_of_line.items() if p == pid), key=lambda v: int(v[4:]))
        endpoints = sorted(d for d, p in plane_of_pad.items() if p == pid)
        plane_out[pid] = {"name": spec["name"], "evidence": "labels" if spec.get("labels") else "locator2",
                          "labels": spec.get("labels", []), "locator2Net": spec["locator2Net"],
                          "lines": lines, "endpoints": endpoints}

    # How many Workbench nets each plane's Locator2 net is still split into.
    canon = lambda t: plane_of_line.get(t, t)
    pieces = {}
    for pid, spec in planes.items():
        ids = set()
        for r in pads:
            if loc_nets.get(r["_DOT"]) == spec["locator2Net"]:
                t = pad_trace_ids.get(r["_DOT"]) or (r["_LINE"] if r["_LINE"] != NULL_LINE else "NULL_PAD:" + r["_DOT"])
                ids.add(canon(t))
        pieces[pid] = len(ids)

    return {
        "padTraceIds": pad_trace_ids,
        "uniqueTargetPads": unique,
        "planes": plane_out,
        "groundPlane": ground_plane,
        "isolatedEndpoints": isolated,
        "conflicts": conflicts,
        "splitLines": dict(sorted(split_lines.items(), key=lambda x: int(x[0][4:]))),
        "uniqueTargetDisagreements": unique_disagreements,
        "piecesPerPlane": pieces,
    }
