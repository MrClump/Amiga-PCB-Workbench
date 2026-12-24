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


def svg_pad_positions(svg_root, finger_prefixes=()):
    """Centre of every pads_click target, in SVG units.

    finger_prefixes: ID prefixes of connector fingers that are pad records but are drawn with the plain
    class "pads" (A1200 Rev 2B trapdoor connector, issue #28). Off unless a board asks for it.
    """
    pos = {}
    for e in svg_root.iter():
        a = e.attrib
        ident = a.get("id", "")
        if not ident.startswith("click_") or "pads_click" not in a.get("class", "").split() \
                and not (finger_prefixes and ident.startswith(tuple(finger_prefixes))):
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
    label list means the membership comes from the Locator2 snapshot. A plane
    with labels may also set "fillUnlabelledFromLocator2": a line none of whose
    pads has a meaningful source label then joins when Locator2 puts every one of
    its matched pads on the plane's net (A1200 VCC, issue #81).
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

    # A split line may still join a plane when Locator2's split looks like copper it could not follow
    # through the inner layers: some component pad of the line is on the plane's net, and each pad that
    # is not sits on a Locator2 net with the same name whose every pad belongs to this same line.
    line_of_dot = {r["_DOT"]: effective[r["_DOT"]] for r in pads}
    pads_by_net = collections.defaultdict(list)
    for r in pads:
        if r["_DOT"] in loc_nets:
            pads_by_net[loc_nets[r["_DOT"]]].append(r["_DOT"])
    def stray_pads(lid, net):
        rows = [r for r in by_line[lid] if r["_DOT"] in loc_nets]
        if not any(loc_nets[r["_DOT"]] == net and r["_NAME"] != "Via" for r in rows):
            return None
        stray = [r for r in rows if loc_nets[r["_DOT"]] != net]
        if any(_norm(name(loc_nets[r["_DOT"]])) != _norm(name(net))
               or any(line_of_dot.get(d) != lid for d in pads_by_net[loc_nets[r["_DOT"]]]) for r in stray):
            return None
        return [{"padId": r["_DOT"], "component": r["_NAME"], "pin": r["_PININFO"],
                 "locator2Net": name(loc_nets[r["_DOT"]]) + " (" + str(loc_nets[r["_DOT"]]) + ")"}
                for r in sorted(stray, key=lambda r: r["_DOT"])]

    # Step 2: plane membership.
    plane_of_line, plane_of_pad, conflicts, strays, filled = {}, {}, [], {}, set()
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
                        conflicts.append({"plane": pid, "padId": dot, "reason": "label " + r["_SIGNAL"] + " but Locator2 net " + name(loc_nets.get(dot)) + " (" + str(loc_nets.get(dot)) + ")"})
                    continue
                if lid in plane_of_line or any(c.get("line") == lid and c["plane"] == pid for c in conflicts):
                    continue
                if labels_by_line[lid] - labels:
                    conflicts.append({"plane": pid, "line": lid, "reason": "mixed source labels: " + " / ".join(sorted(labels_by_line[lid]))})
                elif nets_by_line[lid] != {net} and stray_pads(lid, net):
                    plane_of_line[lid] = pid; strays[lid] = stray_pads(lid, net)
                elif nets_by_line[lid] != {net}:
                    conflicts.append({"plane": pid, "line": lid, "reason": "Locator2 nets: " + ", ".join(name(n) + " (" + str(n) + ")" for n in sorted(nets_by_line[lid]))})
                else:
                    plane_of_line[lid] = pid
            if spec.get("fillUnlabelledFromLocator2"):
                for lid, ns in nets_by_line.items():
                    if lid not in plane_of_line and not labels_by_line[lid] and ns == {net}:
                        plane_of_line[lid] = pid; filled.add(lid)
        else:
            for lid, ns in nets_by_line.items():
                if lid in plane_of_line:
                    continue
                if ns == {net}:
                    plane_of_line[lid] = pid
                elif net in ns and stray_pads(lid, net):
                    plane_of_line[lid] = pid; strays[lid] = stray_pads(lid, net)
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
                          "lines": lines, "endpoints": endpoints,
                          "unlabelledLinesFromLocator2": [l for l in lines if l in filled],
                          "strayPads": {l: strays[l] for l in lines if l in strays}}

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


def _island_rings(d):
    rings, cur = [], []
    for cmd, args in re.findall(r"([MLZ])([^MLZ]*)", d):
        nums = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", args)]
        if cmd == "M":
            if cur:
                rings.append(cur)
            cur = list(zip(nums[0::2], nums[1::2]))
        elif cmd == "L":
            cur += list(zip(nums[0::2], nums[1::2]))
        elif cur:
            rings.append(cur); cur = []
    if cur:
        rings.append(cur)
    return rings


def _inside(x, y, rings):
    hit = False
    for r in rings:
        for i in range(len(r)):
            (x1, y1), (x2, y2) = r[i], r[(i + 1) % len(r)]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                hit = not hit
    return hit


def attach_orphan_copper(svg_root, traces, pads, connectivity, snapshot, transform, planes, contact_limit=1.0):
    """Attach copper paths that no LINE lists to a plane net, where Locator2 confirms it.

    The CD32 sources draw some copper (short power tracks, and the outer-layer
    copper pour as hatch lines) without listing it in any LINE, so it belongs to
    no net. A path joins a plane only if every sampled point of it lies inside
    Locator2 copper of that plane's net on the same layer, and anything it
    touches (a pad, or copper that a LINE owns) is on that same plane. The rest
    is left unassigned and counted. No geometry is created.
    """
    owned = {g for t in traces.values() for f in ("topCopper", "bottomCopper") for g in t.get(f, [])}
    line_of = {g: lid for lid, t in traces.items() for f in ("topCopper", "bottomCopper") for g in t.get(f, [])}
    plane_of_line = {l: pid for pid, v in connectivity["planes"].items() for l in v["lines"]}
    plane_by_net = {spec["locator2Net"]: pid for pid, spec in planes.items()}
    canon = lambda t: plane_of_line.get(t, t)
    eff = {r["_DOT"]: canon(connectivity["padTraceIds"].get(r["_DOT"]) or (r["_LINE"] if r["_LINE"] != NULL_LINE else "NULL_PAD:" + r["_DOT"])) for r in pads}
    tx = lambda x, y: (transform["xScale"] * x + transform["xOffsetMm"], transform["yScale"] * y + transform["yOffsetMm"])

    grids = {}
    for layer in snapshot["layers"]:
        if layer["name"] not in ("top", "bottom"):
            continue
        g = collections.defaultdict(list)
        for isl in layer["islands"]:
            b = isl["b"]; item = (b, _island_rings(isl["d"]), isl["n"])
            for gx in range(int(b[0] // 5), int(b[2] // 5) + 1):
                for gy in range(int(b[1] // 5), int(b[3] // 5) + 1):
                    g[(gx, gy)].append(item)
        grids[layer["name"]] = g

    def nets_at(side, x, y):
        return {n for b, rings, n in grids[side].get((int(x // 5), int(y // 5)), [])
                if b[0] <= x <= b[2] and b[1] <= y <= b[3] and _inside(x, y, rings)}

    positions = svg_pad_positions(svg_root)
    pad_grid = collections.defaultdict(list)
    for dot, (x, y) in positions.items():
        if dot in eff:
            pad_grid[(int(x // 5), int(y // 5))].append((x, y, dot))
    paths, owned_ends = [], collections.defaultdict(set)

    def walk(e, group):
        gid = e.attrib.get("id") if e.tag.endswith("g") else None
        if gid and gid.startswith("layer_"):
            group = gid
        yield e, group
        for c in e:
            yield from walk(c, group)

    for e, group in walk(svg_root, None):
        if group not in ("layer_top", "layer_bot") or not e.tag.endswith("path") or "draw" not in e.attrib.get("class", "").split():
            continue
        nums = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", e.attrib.get("d", ""))]
        pts = list(zip(nums[0::2], nums[1::2]))
        if not pts:
            continue
        pid = e.attrib.get("id")
        if pid in owned:
            for x, y in pts:
                owned_ends[(group, round(x, 1), round(y, 1))].add(canon(line_of[pid]))
        else:
            paths.append((pid, group, pts))

    attached = {pid: {"topCopper": [], "bottomCopper": []} for pid in planes}
    left = collections.Counter(); left_nets = collections.Counter(); contact_conflicts = []
    for pid, group, pts in paths:
        side = "top" if group == "layer_top" else "bottom"
        samples = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(pts, pts[1:])] or pts
        found = [nets_at(side, *tx(x, y)) for x, y in samples]
        nets = set().union(*found)
        if not nets:
            left["no Locator2 copper"] += 1; continue
        if len(nets) > 1 or any(len(f) != 1 for f in found):
            left["Locator2 copper of more than one net, or partly outside copper"] += 1; continue
        net = next(iter(nets))
        plane = plane_by_net.get(net)
        if not plane:
            left["Locator2 net is not a plane net"] += 1
            left_nets[str(net) + " " + (snapshot["names"].get(str(net)) or "(unnamed)")] += 1
            continue
        touched = set()
        for x, y in (pts[0], pts[-1]):
            for gx in range(int(x // 5) - 1, int(x // 5) + 2):
                for gy in range(int(y // 5) - 1, int(y // 5) + 2):
                    touched |= {eff[d] for px, py, d in pad_grid.get((gx, gy), []) if math.hypot(px - x, py - y) < contact_limit}
            touched |= owned_ends.get((group, round(x, 1), round(y, 1)), set())
        if touched - {plane}:
            contact_conflicts.append({"path": pid, "layer": side, "plane": plane, "touches": sorted(touched - {plane})})
            left["touches another net"] += 1; continue
        attached[plane]["topCopper" if side == "top" else "bottomCopper"].append(pid)
    for v in attached.values():
        v["topCopper"].sort(); v["bottomCopper"].sort()
    return {"attached": attached, "orphanPaths": len(paths), "left": dict(sorted(left.items())),
            "leftByLocator2Net": dict(left_nets.most_common()), "contactConflicts": contact_conflicts}


def inner_layer_artwork(svg_root, line_data, expected_lines):
    """Inner-layer artwork, class draw2, that the source stores with an outer side (issue #71).

    The app hides it, so the nets that use it carry a note. The lines come from the source's own LINE
    records; a shape that no LINE lists is counted, never given a net.
    """
    shapes = {e.attrib["id"]: e.tag.rsplit("}", 1)[-1] for e in svg_root.iter()
              if "draw2" in e.attrib.get("class", "").split() and "id" in e.attrib}
    lines = {}
    for line, fields in line_data.items():
        count = len({i for ids in fields.values() for i in ids if i in shapes})
        if count:
            lines[line] = count
    if len(lines) != expected_lines:
        raise RuntimeError("Unexpected lines with inner-layer artwork: %d" % len(lines))
    kinds = list(shapes.values())
    return {"note": "The source stores some inner-layer artwork (class draw2) with the outer sides. It is not on the "
                    "surface, so the app hides it. These lines use it, so part of each is not shown. Their pads, vias "
                    "and surface copper are unaffected.",
            "paths": kinds.count("path"), "circles": kinds.count("circle"),
            "lines": dict(sorted(lines.items(), key=lambda x: int(x[0].removeprefix("LINE"))))}
