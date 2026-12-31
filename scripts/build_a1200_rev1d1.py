#!/usr/bin/env python3
"""Build the offline A1200 Rev 1D.1 package from the committed copy of the pinned upstream SQL archive."""
import collections
import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import cd32_plane_nets as matcher  # noqa: E402  (shared Locator2 pad matcher, read-only reuse)
import connector_contacts  # noqa: E402  (silver edge-connector contacts, issue #217)
import port_pins  # noqa: E402  (names of the port pins, issue #300)
import built_in_circuits  # noqa: E402  (the saved circuits every copy has, issue #371)
import probe_points  # noqa: E402  (where to hold a probe, issue #283)
import source_archive  # noqa: E402  (guarded source-archive extraction, issue #128)

COMMIT = "99438780fec17db029e924e88ed57f86008120b5"
SHA256 = "bbac721e1597e82c474d46e9015d8555652b1689aad79bb22f1278eefd7b4139"
BLOB_SHA = "0084a783d517babcbc7249a17870b8e9fd250a97"
COLS = {
 "COMPONENT":["LAYER","ID","COMPONENT","PART_VALUE","FINGER"],
 "DATA_SVG":["_LINE"],
 "FULL_SET":["_DOT","_NAME","_PARTVALUE","_PININFO","_LAYER","_FINGER","_SIGNAL","SIGNAL_LINE","_LINE"],
 "LINE":["_LINE","LINETOP","LINEBOT","flash_BOT","flash_TOP","flash_SMT","flash_SMB","CPT","CPB","PAD_TOP","PAD_BOT"]
}
GEOM = {
 "topCopper":"LINETOP","bottomCopper":"LINEBOT","bottomFlash":"flash_BOT","topFlash":"flash_TOP",
 "topSolderMask":"flash_SMT","bottomSolderMask":"flash_SMB","topPadOverlay":"CPT",
 "bottomPadOverlay":"CPB","topPadTargets":"PAD_TOP","bottomPadTargets":"PAD_BOT"
}
# Source catch-all lines and their expected record counts (issue #82).
CATCH_ALL_LINES = {"LINE1345":107}
NULL_PAD = "NULL_PAD:"
# Connectivity-check allowances (issue #83), read by scripts/check_connectivity.py. Each key is a finding
# that check would otherwise fail or report, with the reason it is accepted.
CONNECTIVITY_ALLOWANCES = {"padLineMismatches":{
 "LINE166:click_TOP_4880":"TP1 pin 10 (top). FULL_SET puts it on LINE1 (GROUND), but LINE166's pad-target list also names it. "
  "LINE166 has no FULL_SET records, and Locator2 places the pad on its GND net, so LINE166's list is the source error. "
  "The pad stays on LINE1.",
 "LINE166:click_BOT_11905":"TP1 pin 10 (bottom). Same source error as the top pad: LINE166's pad-target list names a "
  "LINE1 (GROUND) pad that Locator2 places on GND. The pad stays on LINE1."}}
# Catch-all vias that the committed Locator2 snapshot places on its ground net join LINE1 (issue #82).
# The snapshot is used with its owner's permission; see docs/provenance/locator2/README.md.
LOCATOR2_SNAPSHOT = "docs/provenance/locator2/a1200-rev-1d1.geometry.json.xz"
LOCATOR2_JSON_SHA256 = "f0e4e7079d12d4a8027272b132a8fb63dfc312cd11705070eb2a94101058f596"
GROUND_LINE = "LINE1"
EXPECTED_GROUND_VIAS = 19
# Lines that use hidden inner-layer artwork (issue #71).
EXPECTED_INNER_LAYER_LINES = 28
# Issue #81: the A1200 is a four-layer board. VCC and +12V reach many of their pads only through
# inner-layer copper, which the AmigaPCB source does not contain, so each net is split into LINE
# fragments. Plane groups join them for selection and highlighting (owner decisions on issue #81):
# - main VCC from the source label VCC, checked against Locator2, plus unlabelled lines that Locator2
#   puts wholly on VCC;
# - the FB401A/B output side from Locator2, because it carries the same VCC label but is a separate
#   net behind the ferrites (it is resolved first, so the VCC label cannot claim its lines);
# - +12V from the source label +12V, checked against Locator2.
PLANES = {
 "PLANE:VCC_FB401":{"name":"VCC (after FB401)","locator2Net":27,"labels":[]},
 "PLANE:VCC":{"name":"VCC","locator2Net":5,"labels":["VCC"],"fillUnlabelledFromLocator2":True},
 "PLANE:+12V":{"name":"+12V","locator2Net":6,"labels":["+12V"]},
}
# Expected (member lines, of which joined from Locator2 without a label, catch-all vias joined).
EXPECTED_PLANES = {"PLANE:VCC_FB401":(3,0,0),"PLANE:VCC":(172,1,6),"PLANE:+12V":(4,0,0)}
# VCC-labelled lines that Locator2 puts on other small nets also named VCC; they stay out.
EXPECTED_PLANE_CONFLICT_LINES = ["LINE127","LINE510"]

def unescape(ch):
    return {"n":"\n","r":"\r","t":"\t","0":"\0","b":"\b","Z":"\x1a"}.get(ch,ch)

def parse(sql, table, columns):
    tick = chr(96)
    pattern = re.compile("INSERT INTO " + tick + re.escape(table) + tick + r" \([^\n]*?\) VALUES\s*", re.M)
    output = []
    for match in pattern.finditer(sql):
        i = match.end()
        while i < len(sql):
            while i < len(sql) and (sql[i].isspace() or sql[i] == ","):
                i += 1
            if i >= len(sql) or sql[i] == ";":
                break
            if sql[i] != "(":
                raise ValueError("Malformed INSERT for " + table)
            i += 1
            values, chars, quoted = [], [], False
            while i < len(sql):
                c = sql[i]
                if quoted:
                    if c == "\\":
                        i += 1
                        if i >= len(sql): raise ValueError("Trailing SQL escape")
                        chars.append(unescape(sql[i])); i += 1
                    elif c == "'":
                        if i+1 < len(sql) and sql[i+1] == "'":
                            chars.append("'"); i += 2
                        else:
                            quoted = False; i += 1
                    else:
                        chars.append(c); i += 1
                elif c == "'":
                    quoted = True; i += 1
                elif c == ",":
                    values.append("".join(chars).strip()); chars=[]; i += 1
                elif c == ")":
                    values.append("".join(chars).strip()); i += 1; break
                else:
                    chars.append(c); i += 1
            if quoted or len(values) != len(columns):
                raise ValueError("Unexpected row format in " + table)
            output.append(dict(zip(columns, values)))
            while i < len(sql) and sql[i].isspace(): i += 1
            if i < len(sql) and sql[i] == ",": i += 1
            elif i < len(sql) and sql[i] == ";": break
            elif i < len(sql): raise ValueError("Unexpected data after row in " + table)
    return output

def csv(text):
    return [v.strip() for v in text.split(",") if v.strip()]

def js(path, comment, name, value):
    path.write_text("// " + comment + "\nconst " + name + " = " +
        json.dumps(value, ensure_ascii=False, separators=(",",":")) + ";\n", encoding="utf-8")

def line_sort(value):
    m = re.fullmatch(r"LINE(\d+)", value)
    return (0,int(m.group(1))) if m else (1,value)

def main():
    root = Path(__file__).resolve().parents[1]
    work = root / ".build" / "a1200-rev1d1"
    work.mkdir(parents=True, exist_ok=True)
    archive_path = root / "docs" / "provenance" / "A1200_REV1D1.7z"
    actual = hashlib.sha256(archive_path.read_bytes()).hexdigest()
    if actual != SHA256: raise RuntimeError("Pinned source SHA-256 mismatch: " + actual)
    sql_bytes = source_archive.extract_sql(archive_path, "A1200_REV1D1.sql", work).read_bytes()
    sql = sql_bytes.decode("utf-8")
    tables = {name:parse(sql,name,cols) for name,cols in COLS.items()}
    components_src, pads, lines = tables["COMPONENT"], tables["FULL_SET"], tables["LINE"]
    svg_rows = tables["DATA_SVG"]
    svg_raw = "\n".join(row["_LINE"] for row in svg_rows)
    start, end = svg_raw.find("<svg"), svg_raw.rfind("</svg>")
    if start < 0 or end < start: raise RuntimeError("Complete SVG not found in DATA_SVG")
    svg = svg_raw[start:end+6]
    root_svg = ET.fromstring(svg)
    if root_svg.attrib.get("pcbrev") != "A1200_REV1D1": raise RuntimeError("Unexpected board revision in SVG")
    svg_ids = {e.attrib["id"] for e in root_svg.iter() if "id" in e.attrib}

    components = list(components_src)
    component_ids = {c["ID"] for c in components}
    supplements = []
    for ref in ("E256R","E351R","TP9"):
        rows = [p for p in pads if p["_NAME"] == ref]
        if not rows or ref in component_ids: continue
        labels = {p["_PARTVALUE"] for p in rows if p["_PARTVALUE"]}
        if len(labels) != 1: raise RuntimeError("Ambiguous component reference: " + ref)
        label = next(iter(labels))
        match = re.match(r"^(Resistor|Capacitor|IC|PIN)\s*(.*)$", label)
        typ, val = (match.group(1),match.group(2).strip() or label) if match else (label,label)
        layers = {p["_LAYER"] for p in rows}
        fingers = {p["_FINGER"] for p in rows if p["_FINGER"]}
        item = {"LAYER":next(iter(layers)) if len(layers)==1 else "BOTH",
                "ID":ref,"COMPONENT":typ,"PART_VALUE":val,
                "FINGER":next(iter(fingers)) if len(fingers)==1 else ""}
        components.append(item); component_ids.add(ref)
        supplements.append({"id":ref,"layer":item["LAYER"],"componentType":typ,"partValue":val,
                            "fingerprintAvailable":bool(item["FINGER"]),
                            "note":"Supplemented from FULL_SET; no COMPONENT table row exists."})
    components.sort(key=lambda c:c["ID"])

    line_data = {}
    for line in lines:
        ident=line["_LINE"]
        if ident in line_data: raise RuntimeError("Duplicate LINE record: " + ident)
        line_data[ident]={canonical:csv(line[source]) for canonical,source in GEOM.items()}
    pads_by_line=collections.defaultdict(list)
    for pad in pads: pads_by_line[pad["_LINE"]].append(pad)
    missing_lines=sorted(set(pads_by_line)-set(line_data),key=line_sort)
    for ident in missing_lines: line_data[ident]={field:[] for field in GEOM}

    # Issue #82: source catch-all lines. The LINE row is present but empty, and its records are
    # vias that belong to many different nets, so each record becomes its own isolated endpoint.
    # Locator2 evidence: which catch-all vias sit on the ground net that holds LINE1.
    snapshot=matcher.load_snapshot(root/LOCATOR2_SNAPSHOT,LOCATOR2_JSON_SHA256)
    match=matcher.match_pads(pads,matcher.svg_pad_positions(root_svg),snapshot)
    loc_nets=match["nets"]
    ground_counts=collections.Counter(loc_nets[p["_DOT"]] for p in pads_by_line[GROUND_LINE] if loc_nets.get(p["_DOT"]))
    ground_net,ground_matched=ground_counts.most_common(1)[0]
    ground_name=snapshot.get("names",{}).get(str(ground_net),"")
    if ground_name!="GND" or ground_matched*2<=sum(ground_counts.values()):
        raise RuntimeError("Locator2 ground net for " + GROUND_LINE + " is not a clear GND majority")

    plane_of_net={spec["locator2Net"]:pid for pid,spec in PLANES.items()}
    catch_all,ground_vias,catch_all_joins={},{},{}
    for ident,expected in CATCH_ALL_LINES.items():
        rows=pads_by_line.get(ident,[])
        if ident in missing_lines or any(line_data[ident].values()):
            raise RuntimeError("Catch-all " + ident + " no longer has an empty LINE row")
        if len(rows)!=expected or not all(p["_NAME"]=="Via" for p in rows):
            raise RuntimeError("Catch-all " + ident + " no longer has exactly " + str(expected) + " via records")
        joined=[p for p in rows if loc_nets.get(p["_DOT"])==ground_net]
        if len(joined)!=EXPECTED_GROUND_VIAS:
            raise RuntimeError("Expected " + str(EXPECTED_GROUND_VIAS) + " " + ident + " vias on Locator2 GND, found " + str(len(joined)))
        # Issue #81: vias that Locator2 places on a plane net's Locator2 net join that plane group.
        on_plane=[p for p in rows if loc_nets.get(p["_DOT"]) in plane_of_net]
        for p in rows:
            if p in joined: ground_vias[p["_DOT"]]=catch_all_joins[p["_DOT"]]=GROUND_LINE
            elif p in on_plane: catch_all_joins[p["_DOT"]]=plane_of_net[loc_nets[p["_DOT"]]]
            else: line_data[NULL_PAD+p["_DOT"]]={field:[] for field in GEOM}
        labels=collections.Counter(p["_SIGNAL"] or "(blank)" for p in rows)
        catch_all[ident]={"lineId":ident,"recordCount":len(rows),"viaCount":len(rows),"emptyLineRow":True,
            "sourceSignalLabelCounts":dict(sorted(labels.items())),
            "isolatedPadIds":[p["_DOT"] for p in rows if p not in joined and p not in on_plane],"viewerTracePrefix":NULL_PAD,
            "joinedToGround":[{"padId":p["_DOT"],"layer":p["_LAYER"],"viewerTrace":GROUND_LINE,
                "locator2Net":ground_net,"locator2NetName":ground_name} for p in joined],
            "joinedToPlaneNets":[{"padId":p["_DOT"],"layer":p["_LAYER"],"viewerTrace":plane_of_net[loc_nets[p["_DOT"]]],
                "locator2Net":loc_nets[p["_DOT"]],"locator2NetName":snapshot.get("names",{}).get(str(loc_nets[p["_DOT"]]),"")} for p in on_plane],
            "note":"The LINE row has no geometry and its via records belong to many different nets. Vias that the Locator2 snapshot places on its GND net join "+GROUND_LINE+" (GROUND), and vias it places on a plane net (issue #81) join that plane group; every other record is shown as an isolated endpoint, and no other connection is inferred."}
    locator2_evidence={"snapshot":LOCATOR2_SNAPSHOT,"jsonSha256":LOCATOR2_JSON_SHA256,
        "fitPins":match["fitPins"],"fitMedianResidualMm":round(match["fitMedianResidualMm"],4),
        "matchedPads":match["matchedPads"],"maxMatchDistanceMm":round(match["maxMatchDistanceMm"],4),
        "matchLimitMm":matcher.MATCH_LIMIT_MM,"groundNet":ground_net,"groundNetName":ground_name,
        "groundLinePadsOnGroundNet":ground_matched,"groundLinePadsMatched":sum(ground_counts.values())}

    # Issue #81: plane groups. Source records are not rewritten; the groups only join LINE fragments.
    conn=matcher.resolve(pads,line_data,loc_nets,snapshot.get("names",{}),PLANES,None)
    plane_endpoints=collections.defaultdict(list)
    for dot,trace in catch_all_joins.items():
        if trace in PLANES: plane_endpoints[trace].append(dot)
    got={k:(len(v["lines"]),len(v["unlabelledLinesFromLocator2"]),len(plane_endpoints[k])) for k,v in conn["planes"].items()}
    if got!=EXPECTED_PLANES: raise RuntimeError("Unexpected plane membership "+repr(got))
    if conn["padTraceIds"] or any(v["endpoints"] or v["strayPads"] for v in conn["planes"].values()):
        raise RuntimeError("Unexpected plane endpoints or Locator2-split lines in a plane")
    if sorted(c.get("line","") for c in conn["conflicts"])!=EXPECTED_PLANE_CONFLICT_LINES:
        raise RuntimeError("Unexpected plane conflicts "+repr(conn["conflicts"]))
    plane_of_line={l:k for k,v in conn["planes"].items() for l in v["lines"]}
    def viewer_trace(p):
        dot=p["_DOT"]
        if dot in catch_all_joins: return catch_all_joins[dot]
        return NULL_PAD+dot if p["_LINE"] in CATCH_ALL_LINES else p["_LINE"]
    plane_qa={}
    for pid,spec in PLANES.items():
        on_net=[p for p in pads if loc_nets.get(p["_DOT"])==spec["locator2Net"]]
        pieces={plane_of_line.get(viewer_trace(p),viewer_trace(p)) for p in on_net}
        outside=[{"padId":p["_DOT"],"component":p["_NAME"],"pin":p["_PININFO"],"line":p["_LINE"],"viewerTrace":viewer_trace(p)}
                 for p in on_net if plane_of_line.get(viewer_trace(p),viewer_trace(p))!=pid]
        if pieces!={pid} or outside: raise RuntimeError(pid+" Locator2 net is still split: "+repr(sorted(pieces)))
        v=conn["planes"][pid]
        plane_qa[pid]={"name":spec["name"],"evidence":v["evidence"],"labels":v["labels"],"locator2Net":spec["locator2Net"],
            "locator2NetName":snapshot.get("names",{}).get(str(spec["locator2Net"]),""),
            "lineCount":len(v["lines"]),"padRecords":sum(1 for p in pads if plane_of_line.get(viewer_trace(p))==pid or viewer_trace(p)==pid),
            "locator2PadsMatched":len(on_net),"lines":v["lines"],"unlabelledLinesFromLocator2":v["unlabelledLinesFromLocator2"],
            "catchAllVias":sorted(plane_endpoints[pid]),"locator2PadsOutsideGroup":outside}
    ferrites={(p["_NAME"],p["_PININFO"].split(" ")[0]):p["_LINE"] for p in pads if p["_NAME"] in ("FB401A","FB401B")}
    if ferrites!={("FB401A","1"):"LINE891",("FB401A","2"):"LINE558",("FB401B","1"):"LINE1119",("FB401B","2"):"LINE558"} or \
       plane_of_line.get("LINE891")!="PLANE:VCC" or plane_of_line.get("LINE1119")!="PLANE:VCC" or plane_of_line.get("LINE558")!="PLANE:VCC_FB401":
        raise RuntimeError("Unexpected FB401 ferrite topology "+repr(ferrites))
    plane_nets={"note":"The A1200 is a four-layer board, but the AmigaPCB source contains only the top and bottom copper. VCC and +12V reach many pads only through inner-layer copper, so the source splits each into many LINE fragments. These groups join the fragments for selection and highlighting only; the inner-layer copper is not drawn, and a group does not establish physical continuity.",
        "planes":plane_qa,
        "labelConflicts":[{"plane":c["plane"],"line":c.get("line",c.get("padId","")),"reason":c["reason"],
            "pads":[{"padId":p["_DOT"],"component":p["_NAME"],"pin":p["_PININFO"],"signal":p["_SIGNAL"]} for p in pads_by_line.get(c.get("line",""),[])]} for c in conn["conflicts"]],
        "ferriteSplit":"FB401A and FB401B separate the two Locator2 nets named VCC. Their input pins (pin 1) are on the main VCC group (LINE891 and LINE1119); their output pins (pin 2) are on LINE558, in PLANE:VCC_FB401. Every pin of both ferrites carries the source label VCC, so the label cannot tell the two nets apart, and Locator2 membership decides the FB401 output side. For repair work they are different nets, because a ferrite can fail open."}

    pad_refs, pad_owners = set(), {}
    for line in lines:
        for field in ("PAD_TOP","PAD_BOT"):
            for ident in csv(line[field]):
                pad_refs.add(ident); pad_owners[ident]=line["_LINE"]
    full_ids={p["_DOT"] for p in pads}
    omitted=full_ids-pad_refs
    orphan=pad_refs-full_ids
    orphan_by_line=collections.defaultdict(list)
    for ident in orphan: orphan_by_line[pad_owners[ident]].append(ident)
    missing_svg=[p for p in pads if p["_DOT"] not in svg_ids]
    missing_svg_by_line=collections.defaultdict(list)
    for p in missing_svg: missing_svg_by_line[p["_LINE"]].append(p["_DOT"])

    no_copper, single, multi = {}, {}, {}
    for ident, rows in pads_by_line.items():
        geom=line_data[ident]
        if not geom["topCopper"] and not geom["bottomCopper"]:
            item={"lineId":ident,"padCount":len(rows),
                  "components":sorted({p["_NAME"] for p in rows}),
                  "pins":[p["_NAME"]+" "+p["_PININFO"] for p in rows if p["_NAME"]!="Via"][:12],
                  "missingLineRecord":ident in missing_lines}
            no_copper[ident]=item
            (single if len(rows)==1 else multi)[ident]=item

    geometry_owners=collections.defaultdict(set)
    duplicate_geom=[]
    for line in lines:
        for source in GEOM.values():
            refs=csv(line[source])
            for ident in set(refs): geometry_owners[ident].add(line["_LINE"])
            if len(refs)!=len(set(refs)): duplicate_geom.append({"lineId":line["_LINE"],"field":source})
    shared=[{"geometryId":ident,"lineIds":sorted(ids)} for ident,ids in geometry_owners.items() if len(ids)>1]
    invalid=[]
    for ident,record in line_data.items():
        for field,refs in record.items():
            if field in ("topPadTargets","bottomPadTargets"): continue
            invalid.extend((ident,field,r) for r in refs if r not in svg_ids)
    if invalid: raise RuntimeError("LINE refers to " + str(len(invalid)) + " unknown SVG elements")

    gap_ids=sorted({p["_NAME"] for p in pads if p["_NAME"] not in ("Via","")} - component_ids)
    omitted_layer=collections.Counter(p["_LAYER"] for p in pads if p["_DOT"] in omitted)
    ground=[p for p in pads if p["_LINE"]=="LINE1"]
    ground_labels=dict(collections.Counter(p["_SIGNAL"] for p in ground))
    counts_layer=collections.Counter(p["_LAYER"] for p in pads)
    counts={
      "svgRows":len(svg_rows),"svgElementsWithIds":len(svg_ids),
      "componentsInSourceIndex":len(components_src),"componentsInApplicationIndex":len(components),
      "componentIndexGapsSupplemented":len(supplements),
      "componentIndexGapsNotSupplemented":len(set(gap_ids)-{x["id"] for x in supplements}),
      "padsAndVias":len(pads),"padsTop":counts_layer.get("TOP",0),"padsBottom":counts_layer.get("BOT",0),
      "viaPadRecords":sum(p["_NAME"]=="Via" for p in pads),"groundLinePadRecords":len(ground),
      "lineRecords":len(lines),"missingLineRecords":len(missing_lines),
      "padsOnMissingLineRecords":sum(len(pads_by_line[x]) for x in missing_lines),
      "linesWithoutCopperGeometry":len(no_copper),"singlePadNetsWithoutCopperGeometry":len(single),
      "multiPadNetsWithoutCopperGeometry":len(multi),"fullSetPadsNotInPadArrays":len(omitted),
      "orphanPadArrayIds":len(orphan),"missingSvgPadIds":len(missing_svg),
      "sharedCopperGeometryConflicts":len(shared),"duplicateGeometryIdsWithinLineFields":len(duplicate_geom),
      "catchAllLines":len(catch_all),"catchAllIsolatedEndpoints":sum(len(x["isolatedPadIds"]) for x in catch_all.values()),
      "catchAllViasJoinedToGround":len(ground_vias),
      "catchAllViasJoinedToPlaneNets":sum(len(v) for v in plane_endpoints.values()),
      "planeNets":len(PLANES),"planeNetLines":len(plane_of_line)
    }
    qa={
      "source":{"repository":"MrClump/Amiga-PCB-explorer-Custom","commit":COMMIT,
        "archivePath":"db/A1200_REV1D1.7z","archiveSha256":SHA256,"archiveGitBlobSha":BLOB_SHA,
        "groundConvention":"Upstream README defines LINE1 as GROUND, including video/audio grounds."},
      "counts":counts,
      "ground":{"lineId":"LINE1","sourceSignalLabelCounts":ground_labels,
        "note":"LINE1 is normalised to GROUND despite per-pad VIDEO labels."},
      "componentIndexSupplements":supplements,"componentIndexGapsNotSupplemented":gap_ids,
      "missingLineRecordsByLine":{i:[{"padId":p["_DOT"],"component":p["_NAME"],"pin":p["_PININFO"],"layer":p["_LAYER"],"signal":p["_SIGNAL"]} for p in pads_by_line[i]] for i in missing_lines},
      "noCopperGeometryByLine":dict(sorted(no_copper.items(),key=lambda x:line_sort(x[0]))),
      "singlePadNoCopperGeometryByLine":dict(sorted(single.items(),key=lambda x:line_sort(x[0]))),
      "multiPadNoCopperGeometryByLine":dict(sorted(multi.items(),key=lambda x:line_sort(x[0]))),
      "fullSetPadsNotInPadArraysCountByLayer":{k:omitted_layer.get(k,0) for k in ("TOP","BOT")},
      "orphanPadArrayIdsByLine":dict(sorted(orphan_by_line.items(),key=lambda x:line_sort(x[0]))),
      "missingSvgPadIdsByLine":dict(sorted(missing_svg_by_line.items(),key=lambda x:line_sort(x[0]))),
      "sharedCopperGeometryConflicts":shared,"duplicateGeometryIdsWithinLineFields":duplicate_geom,
      "catchAllLines":catch_all,"locator2Evidence":locator2_evidence,"planeNets":plane_nets,
      "innerLayerArtwork":matcher.inner_layer_artwork(root_svg,line_data,EXPECTED_INNER_LAYER_LINES)
    }

    # Issue #217: the trapdoor connector's contacts, named by pin number. The key slot takes rows 50 and 51.
    svg, qa["generatedContacts"] = connector_contacts.add_contacts(svg, line_data, "trapdoor connector", 1984, 2054, 762.4,
        [row for row in range(77) if row not in (50,51)],
        lambda side,row: str((150 if side=="TOP" else 149) - 2*(row if row<50 else row-2)))

    out=root/"data"/"a1200-rev1d1"; out.mkdir(parents=True,exist_ok=True)
    (out/"board.js").write_text("// A1200 Rev 1D.1 SVG artwork.\nconst SVG_MARKUP = "+json.dumps(svg,ensure_ascii=False)+";\n",encoding="utf-8")
    js(out/"pads.js","A1200 Rev 1D.1 pad and net records","FULL_SET",pads)
    js(out/"traces.js","A1200 Rev 1D.1 copper geometry records","LINE_DATA",line_data)
    js(out/"components.js","A1200 Rev 1D.1 component index","COMPONENTS",components)
    js(out/"qa.js","A1200 Rev 1D.1 data quality diagnostics","QA_DATA",qa)

    adapter = """// A1200 Rev 1D.1 adapter; source conventions stay in this board package.
const PAD_LINE_INTEGRITY = """+json.dumps({"aliases":{},"nullCopperLines":sorted(CATCH_ALL_LINES,key=line_sort)},separators=(",",":"))+""";
const CONNECTIVITY_ALLOWANCES = """+json.dumps(CONNECTIVITY_ALLOWANCES,separators=(",",":"),ensure_ascii=False)+""";
(function(){
 const manifest={
  id:'a1200-rev1d1',name:'Amiga 1200',revision:'Rev 1D.1',
  title:'Amiga PCB Workbench — Amiga 1200 Rev 1D.1',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 1200 Rev 1D.1 PCB',versionLabel:'A1200 REV 1D.1',
  // Mask artwork to the PCB perimeter with a 50-unit allowance around the edge.
  // The fit view is the outline's bounding box plus 10 units (issue #313).
  viewBox:{x:40,y:98.8,width:3073,height:1460},viewBoxRevision:5,viewportClip:{d:'M50 108.8 H3103 V904.4 H2550 V697.2 H1984 V753 H2054 V1261.2 H1984 V1273 H2054 V1531.4 H1984 V1548.8 H50 Z',margin:50},defaultSide:'TOP',defaultTheme:'green',
  geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],
  selectableGeometryFields:['topCopper','bottomCopper'],
  // P1 is absent from FULL_SET / COMPONENT; its edge fingers are copper paths.
  hoverablePadGeometry:{x1:1984,x2:2054,yFirst:762.4,yLast:1522.4,pitch:10,tolerance:0.05},
  layerToSide:{TOP:'TOP',BOT:'BOT'},
  svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_CLT:true,layer_CLB:false,layer_CPT:true,layer_CPB:false,layer_all:true}},
   BOT:{button:'back',label:'Bottom',mirrored:true,groups:{layer_top:false,layer_bot:true,layer_CLT:false,layer_CLB:true,layer_CPT:false,layer_CPB:true,layer_all:true}}
  },
  themes:['green','black','white'],dataQualityReport:{script:'js/data-quality/data-quality-a1200-rev1d1.js',title:'A1200 Rev 1D.1 — Data Quality Report',subtitle:'Source database coverage and import diagnostics'}
 };
 // Issue #82: a source catch-all line (empty LINE row, vias from many nets) is not a net.
 // Its vias that the Locator2 snapshot places on GND join LINE1, and (issue #81) those it places on
 // a plane net join that plane group (generated by the builder); every other record is an isolated
 // endpoint. The source line is kept as sourceTraceId.
 const NULL_PAD='"""+NULL_PAD+"""',catchAll=new Set(PAD_LINE_INTEGRITY.nullCopperLines);
 const CATCH_ALL_JOINS="""+json.dumps(catch_all_joins,separators=(",",":"))+""";
 // Issue #81: inner-layer plane groups (VCC, VCC after FB401, +12V), generated by the builder from
 // the source labels and the Locator2 snapshot. Members keep their own LINE geometry.
 const PLANES="""+json.dumps({k:{"name":v["name"],"evidence":v["evidence"],"labels":v["labels"],"lines":v["lines"],"unlabelledLinesFromLocator2":v["unlabelledLinesFromLocator2"]} for k,v in plane_qa.items()},separators=(",",":"))+""";
 const LABEL_CONFLICTS="""+json.dumps({c["line"]:PLANES[c["plane"]]["name"] for c in plane_nets["labelConflicts"]},separators=(",",":"))+""";
 const PLANE_OF_LINE=new Map();
 for(const [plane,p] of Object.entries(PLANES))for(const line of p.lines)PLANE_OF_LINE.set(line,plane);
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:CATCH_ALL_JOINS[r._DOT]||(catchAll.has(r._LINE)?NULL_PAD+r._DOT:r._LINE),sourceTraceId:r._LINE,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r.SIGNAL_LINE}));
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 // Plane groups are virtual traces with no geometry of their own; their LINE fragments supply it.
 const traces=Object.assign({},LINE_DATA),noGeometry=Object.fromEntries(Object.keys(LINE_DATA.LINE1).map(f=>[f,[]]));
 for(const plane of Object.keys(PLANES))if(!traces[plane])traces[plane]=noGeometry;
 const joinedVias=pads.filter(p=>CATCH_ALL_JOINS[p.id]);
 const isolatedPads=new Map(pads.filter(p=>p.traceId.startsWith(NULL_PAD)).map(p=>[p.traceId,p]));
 const isUnconnectedTrace=id=>isolatedPads.has(String(id));
 const unconnectedTraceLabel=id=>(isolatedPads.get(String(id))?.sourceTraceId||'Source catch-all')+' · isolated endpoint (source catch-all)';
 const GROUND_LINE_ID='LINE1',isGroundLine=id=>id===GROUND_LINE_ID;
 const canonicalTraceId=id=>PLANE_OF_LINE.get(id)||id;
 const relatedTraceIds=id=>{const c=canonicalTraceId(id);return PLANES[c]?[c,...PLANES[c].lines]:[c];};
 const good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'?s:'';
 const signalName=row=>{if(row&&isGroundLine(row.traceId))return 'GROUND';const plane=PLANES[canonicalTraceId(row&&row.traceId)];return plane?plane.name:good(row&&row.signalLabel)||good(row&&row.signal)||'Unlabelled net';};
 // Source-derived text is escaped before it joins the warning HTML (issue #129).
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function planeWarning(c){
  const plane=PLANES[c],vias=joinedVias.filter(p=>p.traceId===c),filled=plane.unlabelledLinesFromLocator2;
  const evidence=plane.evidence==='labels'?'the source signal label '+plane.labels.map(esc).join(', ')+', checked pad by pad against a Locator2 netlist snapshot':'a Locator2 netlist snapshot, because the source label VCC is shared with the main VCC net on the other side of ferrites FB401A/B';
  return '<li><strong>Plane net assembled from '+plane.lines.length+' source LINE fragments'+(vias.length?' and '+vias.length+' vias from the source catch-all '+esc(vias[0].sourceTraceId):'')+'.</strong> The A1200 inner copper layers are not in the AmigaPCB source, so these fragments are joined using '+evidence+'. '+(filled.length?filled.map(esc).join(', ')+' has no source label and joins because Locator2 places all its pads on this net. ':'')+(vias.length?'The catch-all vias join because Locator2 places them on this net. ':'')+(c==='PLANE:VCC_FB401'?'This is the output side of ferrites FB401A/B, kept separate from the main VCC net. ':'')+'The inner-layer copper itself is not drawn. This grouping is for navigation and does not establish physical continuity.</li>';
 }
 function traceWarnings(id){
  const c=canonicalTraceId(id);
  if(PLANES[c]){
   const members=relatedTraceIds(c),count=map=>members.reduce((n,line)=>n+(map[line]||[]).length,0);
   const orphan=count(QA_DATA.orphanPadArrayIdsByLine),absent=count(QA_DATA.missingSvgPadIdsByLine);
   return [planeWarning(c)].concat(orphan?['<li><strong>'+orphan+' pad overlay target(s) on this net have no matching FULL_SET pin record.</strong></li>']:[],absent?['<li><strong>'+absent+' pad record(s) on this net have no SVG click target.</strong></li>']:[]);
  }
  const isolated=isolatedPads.get(String(id));
  if(isolated){
   const source=isolated.sourceTraceId,noTarget=(QA_DATA.missingSvgPadIdsByLine[source]||[]).includes(isolated.id);
   return ['<li><strong>'+esc(source)+' is a source catch-all record, not a net.</strong> Its LINE row has no geometry and its via records belong to many different nets, so this via is shown as an isolated endpoint. No connection is inferred.</li>'].concat(noTarget?['<li><strong>This record has no SVG click target.</strong></li>']:[]);
  }
  const qa=QA_DATA,out=[],missing=qa.missingLineRecordsByLine[id];
  if(LABEL_CONFLICTS[id])out.push('<li><strong>Not joined to the '+esc(LABEL_CONFLICTS[id])+' plane net.</strong> This line carries the source label '+esc(LABEL_CONFLICTS[id])+', but a Locator2 netlist snapshot places its pads on a separate net with the same name, so it is shown on its own.</li>');
  const joined=joinedVias.filter(p=>p.traceId===id&&id===GROUND_LINE_ID);
  if(joined.length)out.push('<li><strong>'+joined.length+' via(s) on this net are recorded in the source under the catch-all '+esc(joined[0].sourceTraceId)+'.</strong> They are joined to GROUND because a Locator2 netlist snapshot places them on its GND net. This is second-source evidence, not proof of physical continuity.</li>');
  if(missing)out.push('<li><strong>No LINE geometry record exists in the source database.</strong> '+missing.length+' pad/via records are retained, but no copper route can be drawn.</li>');
  else if(qa.noCopperGeometryByLine[id])out.push('<li><strong>No top- or bottom-copper strokes are recorded.</strong> This source limitation does not establish a physical open circuit.</li>');
  const orphan=qa.orphanPadArrayIdsByLine[id]||[];
  if(orphan.length)out.push('<li><strong>'+orphan.length+' pad overlay target(s) have no matching FULL_SET pin record.</strong></li>');
  const absent=qa.missingSvgPadIdsByLine[id]||[];
  if(absent.length)out.push('<li><strong>'+absent.length+' pad record(s) have no SVG click target.</strong></li>');
  return out;
 }
 // Issue #71: the app hides inner-layer artwork, so a net that uses it says so. The builder lists the lines.
 const innerLayerNote=id=>relatedTraceIds(id).some(line=>QA_DATA.innerLayerArtwork.lines[line])?['<li>Part of this connection is on an inner layer, which is not shown.</li>']:[];
 // CN9 is the RGB video port. The source numbers its pins but does not name them; the names,
 // in pin order from 1, are recorded in docs/provenance/RGB_VIDEO_PORT.md.
 const RGB_PINS=['_XCLK','_XCLKEN','RED','GREEN','BLUE','DI','DB','DG','DR','_CSYNC','_HSYNC','_VSYNC','GNDRTN','_ZD','_C1','GND','GND','GND','GND','GND','-12V','+12V','+5V'];
 const sourceName=v=>!!v&&!['null','-','unknown'].includes(v)&&!/^N\\$/.test(v);
 const namedNets=new Set(pads.filter(p=>sourceName(p.signalLabel)||sourceName(p.signal)).map(p=>p.traceId)),rgbNets=new Map();
 for(const p of pads){
  const pin=p.name==='CN9'&&String(p.pinInfo).match(/^((?:pin)?(\\d+))(?!\\d)/),name=pin&&RGB_PINS[pin[2]-1];
  if(!name)continue;
  p.pinInfo=pin[1]+' ('+name+')';
  if(!isGroundLine(p.traceId)&&!namedNets.has(p.traceId))rgbNets.set(p.traceId,name);
 }
 for(const p of pads){const name=rgbNets.get(p.traceId);if(name)p.signal=p.signalLabel=name;}
 const rgbNote=id=>rgbNets.has(id)?['<li><strong>The source does not name this connection.</strong> The name is that of the RGB video port pin it reaches.</li>']:[];
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,isUnconnectedTrace,unconnectedTraceLabel,signalName,traceWarnings:id=>[...rgbNote(id),...innerLayerNote(id),...traceWarnings(id)]};
})();
"""
    (out/"adapter.js").write_text(built_in_circuits.add(probe_points.add(port_pins.add(adapter, "a1200-rev1d1"), "a1200-rev1d1"), "a1200-rev1d1"),encoding="utf-8")

    (root/"js"/"data-quality").mkdir(parents=True,exist_ok=True)
    report_js = """// A1200 Rev 1D.1 source-data quality report.
(function(){
const escA=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reportA=document.getElementById('report'),c=QA_DATA.counts;
function tableA(headers,rows){if(!rows.length)return '<p class="note">No entries.</p>';return '<div class="tablewrap"><table><thead><tr>'+headers.map(x=>'<th>'+escA(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';}
function rowA(cells){return '<tr>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';}
const cards=[['Components',c.componentsInApplicationIndex],['Pad / via records',c.padsAndVias],['Source line records',c.lineRecords],['Missing LINE records',c.missingLineRecords],['Lines without copper',c.linesWithoutCopperGeometry],['Pad-array omissions',c.fullSetPadsNotInPadArrays],['Orphan pad-array IDs',c.orphanPadArrayIds],['Missing SVG targets',c.missingSvgPadIds],['Shared geometry conflicts',c.sharedCopperGeometryConflicts]];
const summary='<section class="summary">'+cards.map(x=>'<div class="summary-card"><strong>'+Number(x[1]).toLocaleString()+'</strong><span>'+escA(x[0])+'</span></div>').join('')+'</section>';
const missing=Object.entries(QA_DATA.missingLineRecordsByLine).map(([id,items])=>rowA([escA(id),items.length,escA(items.map(x=>x.component+' '+x.pin).join('; '))]));
const noCopper=Object.values(QA_DATA.noCopperGeometryByLine).map(x=>rowA([escA(x.lineId),x.padCount,escA(x.components.join(', ')),escA(x.pins.join('; ')),x.missingLineRecord?'Missing LINE row':'No copper strokes']));
const orphan=Object.entries(QA_DATA.orphanPadArrayIdsByLine).map(x=>rowA([escA(x[0]),escA(x[1].join(', '))]));
const absent=Object.entries(QA_DATA.missingSvgPadIdsByLine).map(x=>rowA([escA(x[0]),escA(x[1].join(', '))]));
const catchAll=Object.values(QA_DATA.catchAllLines||{}).map(x=>rowA([escA(x.lineId),x.recordCount,escA(Object.entries(x.sourceSignalLabelCounts).map(y=>y[0]+': '+y[1]).join(', ')),escA(x.joinedToGround.length+' joined to GROUND (LINE1) and '+(x.joinedToPlaneNets||[]).length+' to plane nets on Locator2 evidence; '+x.isolatedPadIds.length+' shown as isolated endpoints')]));
const ev=QA_DATA.locator2Evidence,joinedRows=Object.values(QA_DATA.catchAllLines||{}).flatMap(x=>x.joinedToGround.concat(x.joinedToPlaneNets||[]).map(j=>rowA([escA(j.padId),escA(j.layer),escA(x.lineId),escA(j.viewerTrace),escA('net '+j.locator2Net+' '+j.locator2NetName)])));
const pn=QA_DATA.planeNets,planeRows=Object.entries(pn.planes).map(([id,x])=>'<tr id="line-'+escA(id)+'">'+['<strong>'+escA(id)+'</strong>',escA(x.name),x.evidence==='labels'?'Source label '+escA(x.labels.join(', '))+', checked against Locator2 net '+escA(x.locator2Net)+(x.unlabelledLinesFromLocator2.length?'; unlabelled '+escA(x.unlabelledLinesFromLocator2.join(', '))+' from Locator2':''):'Locator2 net '+escA(x.locator2Net)+' ('+escA(x.locator2NetName)+')',x.lineCount,x.catchAllVias.length,x.padRecords,x.locator2PadsOutsideGroup.length?escA(x.locator2PadsOutsideGroup.map(y=>y.component+' '+y.padId).join(', ')):'None'].map(y=>'<td>'+y+'</td>').join('')+'</tr>');
const planes='<section class="section"><h2>Inner-layer plane nets</h2><p>'+escA(pn.note)+'</p>'+tableA(['Plane net','Name','Membership evidence','LINE fragments','Catch-all vias','Pad records','Locator2 pads outside the group'],planeRows)+'<p>'+escA(pn.ferriteSplit)+'</p><h3>Lines refused by the label guard</h3><p class="note">These lines carry a plane label, but Locator2 places their pads on other, separate nets with the same name, so they are not joined.</p>'+tableA(['Plane','Line','Reason','Pads'],pn.labelConflicts.map(x=>rowA([escA(x.plane),escA(x.line),escA(x.reason),escA(x.pads.map(y=>y.component+(y.pin?' '+y.pin:'')+' '+y.padId).join('; '))])))+'<h3>Member lines</h3>'+tableA(['Plane net','Lines'],Object.entries(pn.planes).map(([id,x])=>rowA([escA(id),escA(x.lines.join(', '))])))+'</section>';
const evidence=ev?'<p>Evidence: the committed Locator2 snapshot <code>'+escA(ev.snapshot)+'</code> (JSON SHA-256 '+escA(ev.jsonSha256.slice(0,12))+'…), used with permission from its owner. Pad positions are fitted from '+ev.fitPins.toLocaleString()+' component pins (median residual '+ev.fitMedianResidualMm+' mm); '+ev.matchedPads.toLocaleString()+' pads match within '+ev.matchLimitMm+' mm, the furthest at '+ev.maxMatchDistanceMm+' mm. Locator2 net '+escA(ev.groundNet)+' ('+escA(ev.groundNetName)+') holds '+ev.groundLinePadsOnGroundNet+' of the '+ev.groundLinePadsMatched+' matched LINE1 pads.</p>':'';
const supplements=QA_DATA.componentIndexSupplements.map(x=>rowA([escA(x.id),escA(x.layer),escA(x.componentType),escA(x.partValue),x.fingerprintAvailable?'Yes':'No']));
const ground='<p>LINE1 contains '+c.groundLinePadRecords.toLocaleString()+' endpoint records. The upstream README defines LINE1 as GROUND, including video and audio grounds. Workbench normalises LINE1 to GROUND despite the per-pad signal labels.</p><p>Signal labels: '+Object.entries(QA_DATA.ground.sourceSignalLabelCounts).map(x=>escA(x[0])+': '+x[1]).join(', ')+'</p>';
reportA.innerHTML='<section class="intro">This report records source-data limitations and Workbench handling. Missing line records and copper strokes are not proof of a physical electrical fault. Verify critical connections with suitable test equipment.</section>'+
'<section class="section" id="source-and-licence"><h2>Source and licence</h2><p>The board artwork and most of the connection data are the work of Chris (Scrat), for the original Amiga PCB Explorer at amigapcb.org. They are shared under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, as published by Stefan Skotte (<a href="https://github.com/stefanskotte/amigapcb-data">github.com/stefanskotte/amigapcb-data</a>).</p><p>They reached this project through benur75, who added to them (<a href="https://github.com/benur75/Amiga-PCB-explorer-Custom">github.com/benur75/Amiga-PCB-explorer-Custom</a>). Those additions have no formal licence; the project\\'s ReadMe says “You can use it, improve it, change it.” John Hertell gave permission for Locator2\\'s data (<a href="https://locator2.reamiga.info/">locator2.reamiga.info</a>) to be used in this project; it supplied some of the ground and power connections here.</p><p>The Workbench has changed the data, as this report describes, and shares its changes under CC BY-SA 4.0. The licence text and full notice are in the application\\'s <code>licenses/commodore-boards</code> folder. They do not cover Commodore\\'s original board design.</p></section>'+summary+
'<section class="section"><h2>Ground handling</h2>'+ground+'</section>'+
planes+
'<section class="section"><h2>Hidden inner-layer artwork</h2><p>'+escA(QA_DATA.innerLayerArtwork.note)+'</p>'+tableA(['Line','Hidden tracks'],Object.entries(QA_DATA.innerLayerArtwork.lines).map(([id,n])=>'<tr id="line-'+escA(id)+'"><td>'+escA(id)+'</td><td>'+escA(n)+'</td></tr>'))+'</section>'+
'<section class="section"><h2>Trapdoor connector contacts</h2><p>'+escA(QA_DATA.generatedContacts.note)+'</p></section>'+
'<section class="section"><h2>Source catch-all lines</h2><p class="note">These source lines have an empty LINE row, and their via records belong to many different nets. Workbench does not treat them as nets. Vias that a Locator2 netlist snapshot places on its GND net join GROUND (LINE1), and vias it places on a plane net join that plane net; every other record is shown as an isolated endpoint, and no other connection is inferred. Locator2 is second-source evidence, not proof of physical continuity.</p>'+tableA(['Line','Via records','Source signal labels','Workbench handling'],catchAll)+'<h3>Vias joined to GROUND or a plane net</h3>'+evidence+tableA(['Pad ID','Layer','Source line','Viewer trace','Locator2 net'],joinedRows)+'</section>'+
'<section class="section"><h2>Missing LINE records</h2><p class="note">Empty placeholders preserve endpoints without inventing geometry.</p>'+tableA(['Line','Pad records','Components / pins'],missing)+'</section>'+
'<section class="section"><h2>Connections without copper strokes</h2><p class="note">Source exceptions, not automatic no-connect classifications.</p>'+tableA(['Line','Pads','Components','Pins','Source status'],noCopper)+'</section>'+
'<section class="section"><h2>Pad-array omissions</h2><p>'+c.fullSetPadsNotInPadArrays.toLocaleString()+' FULL_SET records are absent from LINE PAD_TOP/PAD_BOT arrays. Workbench retains them in its endpoint index.</p>'+tableA(['Line','Orphan pad IDs'],orphan)+'</section>'+
'<section class="section"><h2>Pad records without SVG targets</h2>'+tableA(['Line','Pad IDs'],absent)+'</section>'+
'<section class="section"><h2>Supplemental component index entries</h2>'+tableA(['Refdes','Layer','Type','Value','Fingerprint'],supplements)+'</section>'+
'<section class="section"><h2>Other component-index gaps</h2><p>'+QA_DATA.componentIndexGapsNotSupplemented.map(escA).join(', ')+'</p></section>'+
'<section class="section"><h2>Geometry checks</h2><p>'+c.sharedCopperGeometryConflicts+' shared geometry IDs; '+c.duplicateGeometryIdsWithinLineFields+' duplicate geometry references.</p></section>'+
'<section class="section"><h2>Dataset totals</h2><p>'+c.componentsInSourceIndex+' source component entries; '+c.componentsInApplicationIndex+' application entries; '+c.padsAndVias+' pad/via records; '+c.lineRecords+' source line records.</p><p class="note">Generated from data bundled with Workbench. No server connection is used.</p></section>';
})();
"""
    (root/"js"/"data-quality"/"data-quality-a1200-rev1d1.js").write_text(report_js,encoding="utf-8")
    sql_hash=hashlib.sha256(sql_bytes).hexdigest()
    provenance = """# A1200 Rev 1D.1 source data provenance

- Source repository: https://github.com/MrClump/Amiga-PCB-explorer-Custom
- Pinned source commit: """+COMMIT+"""
- Original repository: https://github.com/benur75/Amiga-PCB-explorer-Custom, by benur75; the source repository above is the owner's fork of it
- Licence: see [the licence table](LICENCES.md)
- Database archive: db/A1200_REV1D1.7z
- Git blob SHA-1: """+BLOB_SHA+"""
- Archive SHA-256: """+SHA256+"""
- Extracted SQL SHA-256: """+sql_hash+"""

The import uses the upstream SQL database, not the separate Gerber / .lay6 archive.

## Source tables

- DATA_SVG supplies board artwork.
- FULL_SET supplies pad IDs, component references, pin descriptions, signal labels, layers and trace IDs.
- LINE supplies copper, flash, solder-mask and pad-array geometry IDs.
- COMPONENT supplies the component index and footprint fingerprints.

## Board-specific convention

The upstream ReadMe.txt states that LINE1 always corresponds to GROUNDs, including all ground, video, audio and generic ground points. Workbench therefore normalises LINE1 to GROUND even though many per-pad SIGNAL labels say VIDEO.

The generated QA report records missing line rows, missing SVG click targets, incomplete pad arrays, component-index gaps and source nets without copper strokes. It does not fabricate trace geometry or component fingerprints.

## Source catch-all line LINE1345 (issue #82)

The LINE1345 row has every geometry field empty: no copper, flash, pad overlay or pad-target IDs. FULL_SET assigns 107 records to it, all vias, with blank or `null` signal labels. Matched by position against Locator2, 103 of them fall into 70 different Locator2 nets (GND 19, main VCC 6, and one or two on each of the rest), as the Locator2 audit (issue #99) recorded before this handling was added. LINE1345 is therefore a catch-all bucket, not a net, like the CD32 LINE0 null-copper sentinel. The [Locator2 audit report](../audits/locator2/a1200-rev1d1.md) now lists the isolated LINE1345 vias that sit on a Locator2 net with other pads, under "Isolated Workbench endpoints on Locator2 nets".

Workbench keeps `LINE1345` as each record's `sourceTraceId`, declares it in `PAD_LINE_INTEGRITY.nullCopperLines`, and never treats it as a net:

- **19 vias join GROUND (LINE1).** The builder reads the committed Locator2 snapshot (`docs/provenance/locator2/a1200-rev-1d1.geometry.json.xz`, used with its owner's permission) and matches pads by position with the shared matcher `scripts/cd32_plane_nets.py`. The Locator2 net that holds most of LINE1's pads (927 of 931 matched) is net 2, named GND. The 19 LINE1345 vias that match that net, including via #11869 (`click_BOT_11869`), are assigned to LINE1 for highlighting and navigation. The data-quality page lists them with the evidence, and the GROUND panel notes them. This is second-source evidence, not proof of physical continuity.
- **6 vias join `PLANE:VCC`** (issue #81). Locator2 places them on main VCC, net 5; see Inner-layer plane nets below.
- **The other 82 records stay isolated.** Each has its own trace, `NULL_PAD:<pad id>`, with empty geometry. Two of them, `click_TOP_5405` and `click_TOP_5407`, have no SVG click target. Locator2 places some of them on VIDEO or on nets that one other LINE holds; they are not reattached.

The builder stops if the LINE1345 row gains geometry, if the record count or kind changes, if Locator2's net for LINE1 is not a clear GND majority, or if the number of LINE1345 vias on it is no longer 19, or on main VCC no longer 6.

Three small A1200 lines without copper also have pads that Locator2 places on more than one net: LINE256 (2 pads), LINE282 (2 pads, on two separate Locator2 nets both named VIDEO) and LINE640 (3 records, no LINE row). They are listed in the Locator2 audit report and are not isolated.

## Inner-layer plane nets (issue #81)

The A1200 Rev 1D.1 is a four-layer board. Locator2 shows inner1 as GND and inner2 as mostly VCC, with areas for the FB401 output side of VCC, +12V and -12V. The AmigaPCB source contains the top and bottom copper and only a little of the inner copper (see below), so on `main` before this change the main VCC net was split into 173 Workbench nets, the FB401 output side into 3 and +12V into 4. Ground is not affected, because source `LINE1` already holds it.

**Inner-layer copper in the source (issue #71).** The source's Top and Bottom groups also hold 435 shapes with the class `draw2` (316 paths and 119 circles). They are not surface copper. All 44 of the longer Top paths that belong to a net lie on Locator2's inner2, among them the long -12V (`LINE902`) and +12V (`LINE552`) tracks, and ground copper on the Top side crosses over 90% of the length of those two. The shapes in no net were not matched to a layer. The original viewer drew this class in a darker colour and had an Inner layer option. The app hides it, because it is not on the surface; the source artwork and `LINE_DATA` are unchanged. 28 lines use 68 of the paths; no line lists the circles or the other paths. Each of those 28 has a note in the connection details that part of it is not shown.

The builder joins the fragments into virtual plane groups through the adapter's `canonicalTraceId` / `relatedTraceIds` hooks, as on the CD32 boards. It uses the shared resolver `scripts/cd32_plane_nets.py` and the committed Locator2 snapshot. Source records are not rewritten: every pad keeps its source line, and each member line keeps its own geometry. The owner decided the evidence on issue #81: source labels first, checked against Locator2, with Locator2 used only where a label cannot decide.

| Group | Name | Evidence | Member lines | Catch-all vias |
|---|---|---|---:|---:|
| `PLANE:VCC` | VCC | Source label `VCC`, checked pad by pad against Locator2 net 5. `LINE157`, a single unlabelled via, joins because Locator2 puts it on net 5. | 172 | 6 |
| `PLANE:VCC_FB401` | VCC (after FB401) | Locator2 net 27, because its pads carry the same `VCC` label as the main net | 3 | 0 |
| `PLANE:+12V` | +12V | Source label `+12V`, checked against Locator2 net 6 | 4 | 0 |

- **The two VCC nets are kept apart.** Ferrites FB401A and FB401B separate them. Their input pins (pin 1) are on main VCC, on `LINE891` and `LINE1119`; their output pins (pin 2) are on `LINE558`, in `PLANE:VCC_FB401`. Every pin of both ferrites is labelled `VCC`, so the label alone would merge the two nets. For repair work they are different nets, because a ferrite can fail open. The FB401 group is resolved first, so the VCC label cannot claim its lines.
- **Lines refused by the label guard.** `LINE510` (CN12 pin 1 on both sides and C591 pin 2) and `LINE127` (a single via) are labelled `VCC`, but Locator2 puts them on three other small nets also named VCC (794 and 958; 255), with no inner-layer copper. They stay out of the group and are listed on the data-quality page.
- **Each group matches its Locator2 net exactly.** The builder stops unless every matched Locator2 pad of each net is in its group, and unless the group sizes, the unlabelled lines, the catch-all vias and the refused lines are as listed here.
- VPP and -12V are not grouped. -12V is a single source line. VPP is split into four pieces, but has no inner-layer copper in Locator2; it is tracked with the other split signal nets in issue #101.
- The inner-layer copper is not drawn. The groups are for selection and highlighting, and do not establish physical continuity.

## Connectivity-check allowances (issue #83)

`scripts/check_connectivity.py` fails a pad whose FULL_SET line differs from a LINE whose pad-target list names it, unless the board declares it. The builder declares these in the adapter's `CONNECTIVITY_ALLOWANCES` line; the report is `docs/audits/connectivity/a1200-rev1d1.md`.

| Finding | Reason |
|---|---|
"""+"".join("| `"+k+"` | "+v+" |\n" for k,v in CONNECTIVITY_ALLOWANCES["padLineMismatches"].items())+"""
## Rebuilding

Install the pinned build dependency with python -m pip install -r requirements-build.txt (py7zr==1.1.5), then run python scripts/build_a1200_rev1d1.py. The script reads the archive committed unchanged at docs/provenance/A1200_REV1D1.7z, verifies its SHA-256, extracts the SQL dump and rebuilds the static offline package.

## P1 expansion edge connector

The A1200 P1 150-pin trapdoor expansion connector is not represented by ordinary COMPONENT / FULL_SET pad records in the pinned source database. Its contacts are represented as horizontal copper paths in the SVG and are indexed through the corresponding LINE records.

The verified path signature is X=1984 to X=2054, on a 10-unit Y pitch from 762.4 to 1522.4. The pinned artwork contains 140 matching paths: 67 top-copper and 73 bottom-copper paths, covering 75 distinct contact positions and 128 distinct nets. Two positions have no copper path in either side's source data. The adapter uses this signature only to enable hover preview on P1; ordinary copper paths remain click-only.

The outline that masks the artwork follows the source's own edge lines round the connector (issue #217). The tab starts at y 753, so pins 149 and 150 (y 762.4) are inside it: the source draws two edge lines across the top of the tab, at y 753 and y 769, and only the first clears those two fingers. The key slot, y 1261.2 to 1273, is cut out.

The source has no solder-mask opening over the fingers, either in the database or in the solder-mask Gerber files made from the same artwork (https://github.com/MrClump/Amiga-1200-Rev-1D1, commit d04f7048d23e3543c72e9c2c62d7bb236e52d279). The owner, who has a Rev 1D.1 board, asked for them to look like contacts. The builder therefore adds 150 shapes, `contact_TOP_2` to `contact_TOP_150` and `contact_BOT_1` to `contact_BOT_149`, each generated from its finger's own copper path. They change the appearance only: the pointer passes through them to the copper, and each lights up with its finger's line. Ten fingers have no line in the source, so their contacts do not light up: Top 2, 4, 6, 8, 84, 88, 108 and 110, and Bottom 29 and 49.
"""
    provenance_path=root/"docs"/"provenance"/"A1200_REV1D1_SOURCE.md"
    provenance_path.parent.mkdir(parents=True,exist_ok=True)
    provenance_path.write_text(provenance,encoding="utf-8")
    print(json.dumps(counts,indent=2))
    print("A1200 Rev 1D.1 package generated.")

if __name__ == "__main__":
    main()
