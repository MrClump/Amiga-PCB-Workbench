#!/usr/bin/env python3
"""Reproducibly build CD32 Rev 4.1 from the pinned upstream SQL archive."""
import argparse,collections,hashlib,json,re,shutil,sys,urllib.request,xml.etree.ElementTree as ET
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import cd32_plane_nets
import connector_contacts
import source_archive
REPO="MrClump/Amiga-PCB-explorer-Custom"
COMMIT="aa538909b728113f8803df55653835b88385f395"
ARCHIVE="db/CD32_REV4_1.7z"
URL="https://raw.githubusercontent.com/"+REPO+"/"+COMMIT+"/"+ARCHIVE
SHA256="9a9c7a5749b45fd29964ca72b2bb1b8cc1acd9e7e169b811f8adffd7f0bc9513"
BLOB="8a64ecdc300b53d9ee02bddd84d9308dfe75998f"
# Locator2 (https://locator2.reamiga.info/, board cd32-rev-4-1) is a second source for the
# inner-layer plane nets, used with its owner's permission. See docs/provenance/cd32-rev4-1.md.
LOCATOR2={"snapshot":"docs/provenance/locator2/cd32-rev-4-1.geometry.json.xz","url":"https://locator2.reamiga.info/api/boards/cd32-rev-4-1/geometry",
"sha256":"f39a182e809c1c6d847d663032c9bd7537a104913b558a139c2de01b35298027","fetched":"2026-12-17","lastModified":"Wed, 16 Dec 2026 20:25:50 GMT",
"permission":"John Hertell, Locator2 site owner, by Facebook direct message on 2026-12-16"}
# Plane nets. Labels are used where they exist; Locator2 membership only where no
# source label identifies the net (owner decision on issue #56). The GROUND label
# does not join Locator2's separate small GND net 234 (owner decision 3 on #56).
PLANES={"PLANE:GND":{"name":"GND","locator2Net":2,"labels":["GROUND"]},
"PLANE:VCC":{"name":"VCC","locator2Net":6,"labels":["VCC"]},
"PLANE:+AV":{"name":"+AV","locator2Net":125,"labels":[]},
"PLANE:AUDIO":{"name":"AUDIO","locator2Net":18,"labels":[]}}
EXPECTED_PLANES={"PLANE:GND":(22,578),"PLANE:VCC":(6,345),"PLANE:+AV":(15,0),"PLANE:AUDIO":(39,0)}
EXPECTED_ATTACHED_COPPER={"PLANE:GND":(2933,3657),"PLANE:VCC":(118,49),"PLANE:+AV":(0,0),"PLANE:AUDIO":(0,0)}
EXPECTED_ORPHAN_COPPER_LEFT={"Locator2 net is not a plane net":654,"no Locator2 copper":120,"touches another net":11}
EXPECTED_STRAY_PAD_LINES={"LINE445":"PLANE:AUDIO"}
EXPECTED_SPLIT_LINES={"LINE165","LINE297","LINE301","LINE445","LINE487","LINE527"}
# Four LINE0 vias have no Locator2 counterpart within the match limit; they stay isolated.
EXPECTED_UNMATCHED_PADS=["click_BOT_9082","click_BOT_9083","click_TOP_3759","click_TOP_3760"]
# Lines that use hidden inner-layer artwork (issue #71).
EXPECTED_INNER_LAYER_LINES=18
COLS={"COMPONENT":["LAYER","ID","COMPONENT","PART_VALUE","FINGER"],"DATA_SVG":["_LINE"],
"FULL_SET":["_DOT","_NAME","_PARTVALUE","_PININFO","_LAYER","_FINGER","_SIGNAL","SIGNAL_LINE","_LINE"],
"LINE":["_LINE","LINETOP","LINEBOT","flash_BOT","flash_TOP","flash_SMT","flash_SMB","CPT","CPB","PAD_TOP","PAD_BOT"]}
GEOM={"topCopper":"LINETOP","bottomCopper":"LINEBOT","bottomFlash":"flash_BOT","topFlash":"flash_TOP",
"topSolderMask":"flash_SMT","bottomSolderMask":"flash_SMB","topPadOverlay":"CPT","bottomPadOverlay":"CPB",
"topPadTargets":"PAD_TOP","bottomPadTargets":"PAD_BOT"}
def unesc(c): return {"n":"\n","r":"\r","t":"\t","0":"\0","b":"\b","Z":"\x1a"}.get(c,c)
def parse(sql,table,cols):
 tick=chr(96); pat=re.compile("INSERT INTO "+tick+re.escape(table)+tick+r" \([^\n]*?\) VALUES\s*",re.M); out=[]
 for m in pat.finditer(sql):
  i=m.end()
  while i<len(sql):
   while i<len(sql) and (sql[i].isspace() or sql[i]==","): i+=1
   if i>=len(sql) or sql[i]==";": break
   if sql[i]!="(": raise ValueError("Malformed INSERT "+table)
   i+=1; vals=[]; chars=[]; quoted=False
   while i<len(sql):
    c=sql[i]
    if quoted:
     if c=="\\":
      i+=1
      if i>=len(sql): raise ValueError("Trailing SQL escape")
      chars.append(unesc(sql[i])); i+=1
     elif c=="'":
      if i+1<len(sql) and sql[i+1]=="'": chars.append("'"); i+=2
      else: quoted=False; i+=1
     else: chars.append(c); i+=1
    elif c=="'": quoted=True; i+=1
    elif c==",": vals.append("".join(chars).strip()); chars=[]; i+=1
    elif c==")": vals.append("".join(chars).strip()); i+=1; break
    else: chars.append(c); i+=1
   if quoted or len(vals)!=len(cols): raise ValueError("Bad row in "+table)
   out.append(dict(zip(cols,vals)))
   while i<len(sql) and sql[i].isspace(): i+=1
   if i<len(sql) and sql[i]==",": i+=1
   elif i<len(sql) and sql[i]==";": break
   elif i<len(sql): raise ValueError("Unexpected SQL tail in "+table)
 return out
def split(v): return [x.strip() for x in v.split(",") if x.strip()]
def write(path,comment,name,value):
 path.write_text("// "+comment+"\nconst "+name+" = "+json.dumps(value,ensure_ascii=False,separators=(",",":"))+";\n",encoding="utf-8")
def sortline(v):
 m=re.fullmatch(r"LINE(\d+)",v); return (0,int(m.group(1))) if m else (1,v)
def main():
 ap=argparse.ArgumentParser(); ap.add_argument("--sql"); a=ap.parse_args()
 root=Path(__file__).resolve().parents[1]; work=root/".build"/"cd32-rev4-1"; work.mkdir(parents=True,exist_ok=True)
 if a.sql: sql=Path(a.sql).read_text(encoding="utf-8")
 else:
  arc=work/"CD32_REV4_1.7z"; req=urllib.request.Request(URL,headers={"User-Agent":"Amiga-PCB-Workbench-data-builder"})
  with urllib.request.urlopen(req,timeout=60) as r,arc.open("wb") as f: shutil.copyfileobj(r,f)
  if hashlib.sha256(arc.read_bytes()).hexdigest()!=SHA256: raise RuntimeError("Pinned archive checksum mismatch")
  sql=source_archive.extract_sql(arc,"CD32_REV4_1.sql",work).read_text(encoding="utf-8")
 t={n:parse(sql,n,c) for n,c in COLS.items()}
 comps,pads,lines,svgr=t["COMPONENT"],t["FULL_SET"],t["LINE"],t["DATA_SVG"]
 for name,rows,key in [("COMPONENT",comps,"ID"),("FULL_SET",pads,"_DOT"),("LINE",lines,"_LINE")]:
  v=[x[key] for x in rows]
  if len(v)!=len(set(v)): raise RuntimeError("Duplicate "+key+" in "+name)
 raw="\n".join(x["_LINE"] for x in svgr); start=raw.find("<svg")
 if start<0: raise RuntimeError("SVG root absent")
 svg=raw[start:].strip()
 if "</svg>" not in svg: svg+="</svg>"
 sr=ET.fromstring(svg)
 if sr.attrib.get("pcbrev")!="CD32_REV4_1" or sr.attrib.get("xx")!="2350.5" or sr.attrib.get("yy")!="1327.5": raise RuntimeError("Wrong SVG identity/dimensions")
 svglist=[e.attrib["id"] for e in sr.iter() if "id" in e.attrib]; svgids=set(svglist)
 if len(svgids)!=len(svglist): raise RuntimeError("Duplicate SVG IDs")
 # Audit geometry coordinates that extend beyond the source viewBox. Paths in
 # this source use only absolute M/L commands, so bounds are deterministic.
 parent_map={child:parent for parent in sr.iter() for child in parent}
 def source_side(element):
  parent=parent_map.get(element)
  while parent is not None:
   if parent.attrib.get("id")=="layer_top": return "TOP"
   if parent.attrib.get("id")=="layer_bot": return "BOT"
   parent=parent_map.get(parent)
  return "ALL"
 number_pattern=r"[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?"
 out_paths_by_side={"TOP":[],"BOT":[],"ALL":[]}
 for element in sr.iter():
  if not element.tag.endswith("path"): continue
  d=element.attrib.get("d","")
  if set(re.findall(r"[A-Za-z]",d))-{"M","L"}: raise RuntimeError("Unexpected SVG path command in out-of-bounds audit")
  nums=[float(v) for v in re.findall(number_pattern,d)]
  if len(nums)%2: raise RuntimeError("Malformed SVG path coordinate pairs")
  if not nums: continue
  xs,ys=nums[0::2],nums[1::2]
  bounds={"minX":round(min(xs),2),"minY":round(min(ys),2),"maxX":round(max(xs),2),"maxY":round(max(ys),2)}
  if bounds["minX"]<0 or bounds["minY"]<0 or bounds["maxX"]>2350.5 or bounds["maxY"]>1327.5:
   side=source_side(element)
   out_paths_by_side[side].append({"id":element.attrib.get("id"),"class":element.attrib.get("class",""),"bounds":bounds})
 out_circles=[]
 for element in sr.iter():
  if not element.tag.endswith("circle"): continue
  cx=float(element.attrib.get("cx","0")); cy=float(element.attrib.get("cy","0")); radius=float(element.attrib.get("r","0"))
  left,top,right,bottom=cx-radius,cy-radius,cx+radius,cy+radius
  if left<0 or top<0 or right>2350.5 or bottom>1327.5:
   if not (right<=0 or bottom<=0 or left>=2350.5 or top>=1327.5):
    raise RuntimeError("A circle partly overlaps the source viewBox unexpectedly")
   out_circles.append({"id":element.attrib.get("id"),"class":element.attrib.get("class","")})
 out_rectangles=[]
 for element in sr.iter():
  if not element.tag.endswith("rect"): continue
  x=float(element.attrib.get("x","0")); y=float(element.attrib.get("y","0"))
  width=float(element.attrib.get("width","0")); height=float(element.attrib.get("height","0"))
  if x<0 or y<0 or x+width>2350.5 or y+height>1327.5:
   out_rectangles.append(element.attrib.get("id"))
 if (len(out_paths_by_side["TOP"])!=2 or len(out_paths_by_side["BOT"])!=409 or
     out_paths_by_side["ALL"] or any(x["class"]!="silk" for side in ("TOP","BOT") for x in out_paths_by_side[side])):
  raise RuntimeError("Unexpected out-of-bounds SVG path distribution")
 circle_classes=collections.Counter(x["class"] for x in out_circles)
 if len(out_circles)!=27 or circle_classes!=collections.Counter({"board":6,"draw":5,"silk":5,"pads_click":5,"pads":4,"draw2":2}) or out_rectangles:
  raise RuntimeError("Unexpected out-of-bounds SVG circle/rectangle distribution")
 def bounds_union(items):
  return {key:round((min if key in ("minX","minY") else max)(x["bounds"][key] for x in items),2)
          for key in ("minX","minY","maxX","maxY")}
 out_of_bounds_artwork={
  "totalElements":len(out_paths_by_side["TOP"])+len(out_paths_by_side["BOT"])+len(out_circles),
  "paths":{"count":len(out_paths_by_side["TOP"])+len(out_paths_by_side["BOT"]),
   "bySide":{
    "TOP":{"count":len(out_paths_by_side["TOP"]),"bounds":bounds_union(out_paths_by_side["TOP"]),"ids":sorted(x["id"] for x in out_paths_by_side["TOP"])},
    "BOT":{"count":len(out_paths_by_side["BOT"]),"bounds":bounds_union(out_paths_by_side["BOT"]),"ids":sorted(x["id"] for x in out_paths_by_side["BOT"])}
   }},
  "circles":{"count":len(out_circles),"byClass":dict(sorted(circle_classes.items())),"ids":sorted(x["id"] for x in out_circles)},
  "rectangles":{"count":len(out_rectangles),"ids":out_rectangles},
  "handling":"SVG viewBox crops off-frame geometry; the board-edge clip crops off-board portions. The two TOP silk paths extend across the left board edge, so their in-board portions can remain visible."
 }
 groups={e.attrib.get("id") for e in sr.iter() if e.tag.endswith("g")}
 required={"pcb_board","layer_top","layer_bot","layer_all","layer_XRT","layer_XRB","layer_CPT","layer_CPB","layer_CLT","layer_CLB"}
 if not required.issubset(groups): raise RuntimeError("Missing SVG side groups")
 classes={c for e in sr.iter() for c in e.attrib.get("class","").split()}
 if not {"board","draw","draw2","pads","pads_click","silk","hole"}.issubset(classes): raise RuntimeError("Missing SVG classes")
 lm={x["_LINE"]:x for x in lines}
 if len(lm)!=739 or set(lm)!={"LINE"+str(i) for i in range(739)}: raise RuntimeError("LINE records are not contiguous")
 byline=collections.defaultdict(list)
 for p in pads:
  if p["_DOT"] not in svgids: raise RuntimeError("Pad missing SVG target "+p["_DOT"])
  if p["_LAYER"] not in ("TOP","BOT"): raise RuntimeError("Invalid pad layer")
  byline[p["_LINE"]].append(p)
 click_elements=[e for e in sr.iter() if "pads_click" in e.attrib.get("class","").split() and "id" in e.attrib]
 click_ids={e.attrib["id"] for e in click_elements}
 if len(click_ids)!=len(click_elements): raise RuntimeError("Duplicate SVG click-target IDs")
 unmatched_click=[{"id":e.attrib["id"],"cx":e.attrib.get("cx"),"cy":e.attrib.get("cy"),"r":e.attrib.get("r"),"layer":"BOT" if e.attrib["id"].startswith("click_BOT_") else "TOP"} for e in click_elements if e.attrib["id"] not in {p["_DOT"] for p in pads}]
 outside=[x for x in unmatched_click if not (0<=float(x["cx"])<=2350.5 and 0<=float(x["cy"])<=1327.5)]; inside=[x for x in unmatched_click if x not in outside]
 if len(unmatched_click)!=10 or len(outside)!=5 or len(inside)!=5 or sum(float(x["r"])==0 for x in inside)!=4: raise RuntimeError("Unexpected unmatched SVG click-target distribution")
 traces={}; arrays=set(); owners=collections.defaultdict(set); bad=[]
 for lid,row in lm.items():
  traces[lid]={}
  for canon,src in GEOM.items():
   vals=split(row[src]); traces[lid][canon]=vals
   if len(vals)!=len(set(vals)): raise RuntimeError("Duplicate geometry in "+lid+"."+src)
   for v in vals:
    if v not in svgids: bad.append((lid,src,v))
    if canon in ("topPadTargets","bottomPadTargets"): arrays.add(v)
    else: owners[v].add(lid)
 if bad: raise RuntimeError("Unknown geometry SVG refs "+repr(bad[:5]))
 if any(len(v)>1 for v in owners.values()): raise RuntimeError("Shared geometry IDs across lines")
 # The upper-right expansion connector has vertical copper-finger paths rather
 # than FULL_SET click targets. Validate the source geometry and its net mapping.
 svg_by_id={e.attrib.get("id"):e for e in sr.iter() if e.attrib.get("id")}
 def count_fingers(line_ids):
  counts={"topCopper":0,"bottomCopper":0}
  for lid in line_ids:
   for field in counts:
    for ref in traces[lid][field]:
     element=svg_by_id[ref]
     if element.tag.endswith("path") and element.attrib.get("class","")=="draw":
      values=re.findall(r"[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?",element.attrib.get("d",""))
      if len(values)==4:
       x1,y1,x2,y2=map(float,values)
       pitch_index=(x1-1271.46)/10
       if (abs(x1-x2)<=0.05 and abs(y1-148.7)<=0.05 and abs(y2-78.7)<=0.05
           and 1271.46-0.05<=x1<=2151.46+0.05
           and abs(pitch_index-round(pitch_index))<=0.01):
        counts[field]+=1
  return counts
 connector_counts=count_fingers(lm)
 if connector_counts!={"topCopper":79,"bottomCopper":80}:
  raise RuntimeError("Unexpected CD32 expansion connector finger geometry/net mapping: "+repr(connector_counts))
 padids={p["_DOT"] for p in pads}; omitted=padids-arrays; orphan=arrays-padids
 if len(orphan)!=4 or orphan!={"click_BOT_9999","click_TOP_5329","click_TOP_5330","click_TOP_5332"} or len(omitted)!=964 or {p["_LINE"] for p in pads if p["_DOT"] in omitted}!={"LINE0"}: raise RuntimeError("Unexpected pad array coverage")
 line0={p["_DOT"] for p in pads if p["_LINE"]=="LINE0"}
 if len(line0)!=1002 or len(byline["LINE1"])!=0 or any(traces["LINE1"][f] for f in GEOM): raise RuntimeError("Unexpected LINE0/LINE1 source convention")
 if sum(p["_NAME"]=="Via" for p in byline["LINE0"])!=464: raise RuntimeError("Unexpected LINE0 via count")
 labels_expected=collections.Counter({("GROUND",""):608,("VCC",""):353,("",""):41})
 labels_actual=collections.Counter((p["_SIGNAL"],p["SIGNAL_LINE"]) for p in byline["LINE0"])
 if labels_actual!=labels_expected: raise RuntimeError("Unexpected LINE0 source labels: "+repr(labels_actual))
 # Issue #89 (CD32 Rev 4.1 part of #56): resolve LINE0 pads and plane nets from evidence; source rows are not rewritten.
 snapshot=cd32_plane_nets.load_snapshot(root/LOCATOR2["snapshot"],LOCATOR2["sha256"])
 match=cd32_plane_nets.match_pads(pads,cd32_plane_nets.svg_pad_positions(sr),snapshot)
 if match["matchedPads"]!=len(pads)-len(EXPECTED_UNMATCHED_PADS) or match["unmatchedPads"]!=EXPECTED_UNMATCHED_PADS or match["fitMedianResidualMm"]>0.005 or match["maxMatchDistanceMm"]>0.1:
  raise RuntimeError("Locator2 pad match out of tolerance: "+repr({k:v for k,v in match.items() if k!="nets"}))
 if any(p["_LINE"]!="LINE0" or p["_NAME"]!="Via" for p in pads if p["_DOT"] in EXPECTED_UNMATCHED_PADS): raise RuntimeError("Unmatched Locator2 pads are not LINE0 vias")
 conn=cd32_plane_nets.resolve(pads,traces,match["nets"],snapshot["names"],PLANES,"PLANE:GND")
 if len(conn["uniqueTargetPads"])!=38: raise RuntimeError("Unexpected unique LINE0 pad-target count")
 got={k:(len(v["lines"]),len(v["endpoints"])) for k,v in conn["planes"].items()}
 if got!=EXPECTED_PLANES: raise RuntimeError("Unexpected plane membership "+repr(got))
 if set(conn["splitLines"])!=EXPECTED_SPLIT_LINES: raise RuntimeError("Unexpected Locator2 split lines "+repr(sorted(conn["splitLines"])))
 if [c.get("line") for c in conn["conflicts"]]!=["LINE65"]: raise RuntimeError("Unexpected plane conflicts "+repr(conn["conflicts"]))
 if len(conn["isolatedEndpoints"])!=41 or not set(EXPECTED_UNMATCHED_PADS)<=set(conn["isolatedEndpoints"]): raise RuntimeError("Unexpected isolated LINE0 endpoints")
 if conn["uniqueTargetDisagreements"]: raise RuntimeError("Unexpected unique-target disagreements "+repr(conn["uniqueTargetDisagreements"]))
 # A Locator2-split line joins a plane only when the pads off the plane's net sit on same-named Locator2 nets
 # that hold nothing but this line's pads (issue #89 checks 10, 20 and 21); every other split line stays out.
 in_planes={l:k for k,v in conn["planes"].items() for l in v["lines"] if l in conn["splitLines"]}
 if in_planes!=EXPECTED_STRAY_PAD_LINES or any(set(v["strayPads"])!={l for l,k in in_planes.items() if k==pid} for pid,v in conn["planes"].items()):
  raise RuntimeError("Unexpected Locator2-split lines in planes "+repr(in_planes))
 uncovered={}
 for pid,spec in PLANES.items():
  members=set(conn["planes"][pid]["lines"])|{pid}
  rows=[p for p in pads if match["nets"].get(p["_DOT"])==spec["locator2Net"] and (conn["padTraceIds"].get(p["_DOT"]) or p["_LINE"]) not in members]
  uncovered[pid]=[{"padId":p["_DOT"],"component":p["_NAME"],"pin":p["_PININFO"],"line":p["_LINE"],"viewerTrace":conn["padTraceIds"].get(p["_DOT"]) or ("NULL_PAD:"+p["_DOT"] if p["_LINE"]=="LINE0" else p["_LINE"])} for p in rows]
 if {k:len(v) for k,v in uncovered.items()}!={"PLANE:GND":3,"PLANE:VCC":0,"PLANE:+AV":0,"PLANE:AUDIO":0}: raise RuntimeError("Unexpected Locator2 pads outside plane groups "+repr({k:len(v) for k,v in uncovered.items()}))
 # Copper that no LINE lists (short power tracks and the outer-layer pour) joins a plane only where Locator2 confirms it.
 orphan_copper=cd32_plane_nets.attach_orphan_copper(sr,traces,pads,conn,snapshot,match["transform"],PLANES)
 got={k:(len(v["topCopper"]),len(v["bottomCopper"])) for k,v in orphan_copper["attached"].items()}
 if orphan_copper["orphanPaths"]!=7542 or got!=EXPECTED_ATTACHED_COPPER or orphan_copper["left"]!=EXPECTED_ORPHAN_COPPER_LEFT: raise RuntimeError("Unexpected orphan copper attachment "+repr((orphan_copper["orphanPaths"],got,orphan_copper["left"])))
 for dot in conn["isolatedEndpoints"]: traces["NULL_PAD:"+dot]={f:[] for f in GEOM}
 for pid,copper in orphan_copper["attached"].items(): traces[pid]={f:copper.get(f,[]) for f in GEOM}
 # Connector fingers with no source LINE that Locator2 puts on a plane net become hoverable too.
 plane_fingers=count_fingers(PLANES)
 appcomps=list(comps); known={c["ID"] for c in appcomps}; supplements=[]
 gaps=sorted({p["_NAME"] for p in pads if p["_NAME"] not in ("","Via")}-known)
 for ref in gaps:
  rows=[p for p in pads if p["_NAME"]==ref]; vals={p["_PARTVALUE"] for p in rows}; fingers={p["_FINGER"] for p in rows if p["_FINGER"]}; layers={p["_LAYER"] for p in rows}
  if len(vals)!=1 or len(fingers)>1: continue
  label=next(iter(vals)); finger=next(iter(fingers)) if fingers else ""
  if finger and finger not in svgids: continue
  if label=="Mounting hole": typ,val="Mounting hole",""
  else:
   m=re.match(r"^(.+?)\s+(.+)$",label); typ,val=(m.group(1),m.group(2)) if m else (label,label)
  layer=next(iter(layers)) if len(layers)==1 else "BOTH"
  appcomps.append({"LAYER":layer,"ID":ref,"COMPONENT":typ,"PART_VALUE":val,"FINGER":finger})
  supplements.append({"id":ref,"layer":layer,"componentType":typ,"partValue":val,"fingerprint":finger,"fingerprintAvailable":bool(finger)})
 appcomps.sort(key=lambda c:c["ID"]); unresolved=sorted(set(gaps)-{x["id"] for x in supplements})
 mismatches=[]
 for c in comps:
  fp=sorted({p["_FINGER"] for p in pads if p["_NAME"]==c["ID"] and p["_FINGER"]})
  if fp and fp!=[c["FINGER"]]: mismatches.append({"component":c["ID"],"componentFingerprint":c["FINGER"],"padFingerprints":fp})
 no_copper={}
 for lid,rows in byline.items():
  g=traces[lid]
  if not g["topCopper"] and not g["bottomCopper"]:
   no_copper[lid]={"lineId":lid,"padCount":len(rows),"components":sorted({p["_NAME"] for p in rows if p["_NAME"]!="Via"}),"hasOtherGeometry":any(g[f] for f in ("bottomFlash","topFlash","topSolderMask","bottomSolderMask","topPadOverlay","bottomPadOverlay"))}
 layers=collections.Counter(p["_LAYER"] for p in pads)
 labels=collections.Counter((p["_SIGNAL"],p["SIGNAL_LINE"]) for p in byline["LINE0"])
 qa={"source":{"repository":REPO,"commit":COMMIT,"archivePath":ARCHIVE,"archiveSha256":SHA256,"archiveGitBlobSha":BLOB,"sourceRevisionMarker":"CD32_REV4_1","svgRootCloseAdded":True},
 "counts":{"svgRows":len(svgr),"svgElementsWithIds":len(svgids),"componentsInSourceIndex":len(comps),"componentsInApplicationIndex":len(appcomps),"componentIndexGapsSupplemented":len(supplements),"componentIndexGapsNotSupplemented":len(unresolved),"padsAndVias":len(pads),"padsTop":layers["TOP"],"padsBottom":layers["BOT"],"viaPadRecords":sum(p["_NAME"]=="Via" for p in pads),"lineRecords":len(lines),"missingLineRecords":0,"linesWithoutCopperGeometry":len(no_copper),"singlePadLinesWithoutCopper":sum(v["padCount"]==1 for v in no_copper.values()),"multiPadLinesWithoutCopper":sum(v["padCount"]>1 for v in no_copper.values()),"fullSetPadsNotInPadArrays":len(omitted),"orphanPadArrayIds":len(orphan),"missingSvgPadIds":0,"sharedCopperGeometryConflicts":0,"duplicateGeometryFields":0,"componentFingerprintMismatches":len(mismatches),"padsWithBlankFingerprints":sum(not p["_FINGER"] for p in pads),"svgClickTargets":len(click_ids),"svgClickTargetsWithoutFullSetRecord":len(unmatched_click),"outOfBoundsSvgPaths":out_of_bounds_artwork["paths"]["count"],"outOfBoundsSvgCircles":out_of_bounds_artwork["circles"]["count"],"outOfBoundsSvgRectangles":out_of_bounds_artwork["rectangles"]["count"]},
 "sourceConventions":{"line0":"Upstream README defines LINE0 as null copper. This dump assigns 1,002 endpoints (including 464 vias) to LINE0 without geometry. Most of them connect only through an inner copper plane, which the source does not contain. Workbench resolves 961 of them from evidence (see planeNets) and isolates the other 41 individually.","line1":"Upstream README defines LINE1 as ground, but this dump has no LINE1 pads or geometry. Workbench builds its ground net, PLANE:GND, from the source GROUND label, checked against the Locator2 snapshot.","svgClickTargets":"Ten SVG click circles have no FULL_SET record: five lie outside the source viewBox, four in-view circles have zero radius, and one in-view circle has radius 2.975. No pad records or connectivity are invented for them.","outOfBoundsArtwork":"The source has 411 silk paths with coordinates outside the viewBox (2 TOP, 409 BOT) and 27 circles fully outside it (22 flash circles and 5 click targets). Off-frame portions are cropped by the SVG viewBox and board-edge clip; no source geometry is deleted."},
 "line0":{"padRecords":len(byline["LINE0"]),"viaRecords":sum(p["_NAME"]=="Via" for p in byline["LINE0"]),"padArrayOmissions":len([p for p in pads if p["_LINE"]=="LINE0" and p["_DOT"] in omitted]),"sourceSignalLabels":[{"signal":k[0],"signalLine":k[1],"count":v} for k,v in sorted(labels.items())]},
 "line1":{"padRecords":len(byline["LINE1"]),"geometryReferences":sum(len(traces["LINE1"][f]) for f in GEOM)},
 "unmatchedSvgClickTargets":unmatched_click,
 "componentIndexSupplements":supplements,"componentIndexGapsNotSupplemented":unresolved,"componentFingerprintMismatches":mismatches,
 "padsNotInPadArraysByLine":{"LINE0":sorted(omitted)},"noCopperGeometryByLine":dict(sorted(no_copper.items(),key=lambda x:sortline(x[0]))),
 "sharedCopperGeometryConflicts":[],"duplicateGeometryFields":[],"expansionConnectorHoverPaths":{"top":connector_counts["topCopper"]+plane_fingers["topCopper"],"bottom":connector_counts["bottomCopper"]+plane_fingers["bottomCopper"],"fromSourceLines":{"top":connector_counts["topCopper"],"bottom":connector_counts["bottomCopper"]},"attachedToPlaneNets":{"top":plane_fingers["topCopper"],"bottom":plane_fingers["bottomCopper"]}},"outOfBoundsArtwork":out_of_bounds_artwork, "innerLayerArtwork":cd32_plane_nets.inner_layer_artwork(sr,traces,EXPECTED_INNER_LAYER_LINES),
 "planeNets":{"note":"The CD32 inner copper planes are not in the AmigaPCB source. These groups join LINE fragments and LINE0 endpoints for selection and highlighting only; the inner-layer copper is not drawn, and a group does not establish physical continuity.",
  "locator2":{k:LOCATOR2[k] for k in ("url","sha256","fetched","lastModified","permission")}|{"snapshotFile":LOCATOR2["snapshot"],"nets":snapshot["nets"],"fitPins":match["fitPins"],"fitMedianResidualMm":round(match["fitMedianResidualMm"],5),"matchedPads":match["matchedPads"],"maxMatchDistanceMm":round(match["maxMatchDistanceMm"],4),"transform":{k:round(v,6) for k,v in match["transform"].items()}},
  "uniqueTargetPads":len(conn["uniqueTargetPads"]),"planeEndpoints":sum(len(v["endpoints"]) for v in conn["planes"].values()),"isolatedEndpoints":len(conn["isolatedEndpoints"]),
  "planes":{k:{"name":v["name"],"evidence":v["evidence"],"labels":v["labels"],"locator2Net":v["locator2Net"],"lineCount":len(v["lines"]),"endpointCount":len(v["endpoints"]),"attachedCopperPaths":len(orphan_copper["attached"][k]["topCopper"])+len(orphan_copper["attached"][k]["bottomCopper"]),"lines":v["lines"],"endpoints":v["endpoints"],"strayPads":v["strayPads"],"locator2PadsOutsideGroup":uncovered[k]} for k,v in conn["planes"].items()},
  "labelConflicts":conn["conflicts"],"locator2SplitLines":conn["splitLines"],"uniqueTargetDisagreements":conn["uniqueTargetDisagreements"],
  "uniqueTargetPadList":[{"padId":d,"line":l} for d,l in sorted(conn["uniqueTargetPads"].items())],"isolatedEndpointList":conn["isolatedEndpoints"],
  "orphanCopper":{"note":"Copper paths in the source drawing that no LINE lists, mostly the outer-layer copper pour drawn as hatch lines. A path joins a plane only if every sampled point lies inside Locator2 copper of that plane's net on the same layer and nothing it touches is on another net.","paths":orphan_copper["orphanPaths"],"attached":{k:len(v["topCopper"])+len(v["bottomCopper"]) for k,v in orphan_copper["attached"].items()},"left":orphan_copper["left"],"leftByLocator2Net":orphan_copper["leftByLocator2Net"],"contactConflicts":orphan_copper["contactConflicts"]}}}
 # Issue #217: the expansion connector's contacts, named by pin number. The key slot takes rows 49 and 50.
 svg,qa["generatedContacts"]=connector_contacts.add_contacts(svg,traces,"expansion connector",148.7,78.7,1271.46,
  [row for row in range(93) if row not in (49,50)],lambda side,row:str((182 if side=="TOP" else 181)-2*(row if row<49 else row-2)),vertical=True)
 out=root/"data"/"cd32-rev4-1"; out.mkdir(parents=True,exist_ok=True)
 (out/"board.js").write_text("// CD32 Rev 4.1 SVG artwork.\nconst SVG_MARKUP = "+json.dumps(svg,ensure_ascii=False)+";\n",encoding="utf-8")
 write(out/"pads.js","CD32 Rev 4.1 source pad and net records","FULL_SET",pads)
 write(out/"traces.js","CD32 Rev 4.1 copper geometry and the LINE0 endpoints that stay isolated","LINE_DATA",traces)
 write(out/"components.js","CD32 Rev 4.1 component index with FULL_SET-derived supplements","COMPONENTS",appcomps)
 write(out/"qa.js","CD32 Rev 4.1 source-data diagnostics","QA_DATA",qa)
 connectivity={"uniqueTargetPads":dict(sorted(conn["uniqueTargetPads"].items())),
  "planeEndpoints":{d:k for k,v in conn["planes"].items() for d in v["endpoints"]},
  "planes":{k:{"name":v["name"],"evidence":v["evidence"],"labels":v["labels"],"lines":v["lines"],"strayPads":v["strayPads"]} for k,v in conn["planes"].items()},
  "groundPlane":conn["groundPlane"]}
 adapter="""const PAD_LINE_INTEGRITY = {"aliases":{},"nullCopperLines":["LINE0"]};
// CD32 Rev 4.1 adapter; source conventions stay in this board package.
(function(){
 // Generated by scripts/build_cd32_rev4_1.py from the source records and the Locator2 snapshot (issues #56 and #89).
 const CONNECTIVITY=__CONNECTIVITY__;
 const manifest={id:'cd32-rev4-1',name:'CD32',revision:'Rev 4.1',title:'Amiga PCB Workbench — CD32 Rev 4.1',headerTitle:'Amiga PCB Workbench',headerSubtitle:'',boardAriaLabel:'CD32 Rev 4.1 PCB',versionLabel:'CD32 REV 4.1',viewBox:{x:0,y:27.5,width:2250,height:1257.8},viewBoxRevision:2,viewportClip:{d:'M50 77.5 H1190 V196.1 H1263.6 V77.5 H1758.4 V157.5 H1773 V77.5 H2197.8 L2200 196.1 V1235.3 H50 Z',margin:10},defaultSide:'TOP',defaultTheme:'green',geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],selectableGeometryFields:['topCopper','bottomCopper'],hoverablePadGeometry:{orientation:'vertical',xFirst:1271.46,xLast:2151.46,y1:148.7,y2:78.7,pitch:10,tolerance:0.05},layerToSide:{TOP:'TOP',BOT:'BOT'},svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},sides:{TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_all:true,layer_XRT:true,layer_XRB:false,layer_CPT:true,layer_CPB:false,layer_CLT:true,layer_CLB:false}},BOT:{button:'back',label:'Bottom',mirrored:true,groups:{layer_top:false,layer_bot:true,layer_all:true,layer_XRT:false,layer_XRB:true,layer_CPT:false,layer_CPB:true,layer_CLT:false,layer_CLB:true}}},themes:['green','black','white'],dataQualityReport:{script:'js/data-quality/data-quality-cd32-rev4-1.js',title:'CD32 Rev 4.1 — Data Quality Report',subtitle:'Source database coverage and import diagnostics'}};
 const PLANES=CONNECTIVITY.planes,PLANE_OF_LINE=new Map(),MOVED_BY_LINE=new Map();
 for(const [plane,p] of Object.entries(PLANES))for(const line of p.lines)PLANE_OF_LINE.set(line,plane);
 for(const [pad,line] of Object.entries(CONNECTIVITY.uniqueTargetPads)){if(!MOVED_BY_LINE.has(line))MOVED_BY_LINE.set(line,[]);MOVED_BY_LINE.get(line).push(pad);}
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:CONNECTIVITY.uniqueTargetPads[r._DOT]||CONNECTIVITY.planeEndpoints[r._DOT]||(r._LINE==='LINE0'?'NULL_PAD:'+r._DOT:r._LINE),sourceTraceId:r._LINE,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r.SIGNAL_LINE}));
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 // Plane nets are virtual traces with no geometry of their own; their LINE fragments supply it.
 const traces=Object.assign({},LINE_DATA),noGeometry=Object.fromEntries(Object.keys(LINE_DATA.LINE0).map(f=>[f,[]]));
 for(const plane of Object.keys(PLANES))if(!traces[plane])traces[plane]=noGeometry;
 const canonicalTraceId=id=>PLANE_OF_LINE.get(id)||id;
 const relatedTraceIds=id=>{const c=canonicalTraceId(id);return PLANES[c]?[c,...PLANES[c].lines]:[c];};
 const isGroundLine=id=>canonicalTraceId(id)===CONNECTIVITY.groundPlane,isUnconnectedTrace=id=>String(id).startsWith('NULL_PAD:');
 const good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'?s:'';
 const signalName=row=>{const plane=PLANES[canonicalTraceId(row&&row.traceId)];return plane?plane.name:good(row&&row.signalLabel)||good(row&&row.signal)||'Unlabelled source endpoint';};
 // Source-derived text is escaped before it joins the warning HTML (issue #129).
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function traceWarnings(id){
  const out=[],c=canonicalTraceId(id),plane=PLANES[c];
  if(isUnconnectedTrace(id))out.push('<li><strong>LINE0 is the source null-copper sentinel.</strong> This pad is isolated: neither a unique LINE pad-target reference nor plane evidence places it on a net, and other LINE0 records are not treated as connected to it.</li>');
  if(plane){
   const endpoints=Object.values(CONNECTIVITY.planeEndpoints).filter(p=>p===c).length,attached=traces[c].topCopper.length+traces[c].bottomCopper.length;
   const evidence=plane.evidence==='labels'?'the source signal label '+plane.labels.map(esc).join(', ')+', checked pad by pad against a Locator2 netlist snapshot':'a Locator2 netlist snapshot, because no source label identifies this net';
   out.push('<li><strong>Plane net assembled from '+plane.lines.length+' source LINE fragments'+(endpoints?' and '+endpoints+' LINE0 endpoints':'')+'.</strong> The CD32 inner copper planes are not in the AmigaPCB source, so these fragments are joined using '+evidence+'. '+(attached?attached+' copper path(s) that no source LINE lists, such as the copper pour, are attached because Locator2 places them on this net. ':'')+Object.entries(plane.strayPads).map(([line,vias])=>esc(line)+' is included although Locator2 puts '+vias.length+' of its pads ('+[...new Set(vias.map(v=>v.component==='Via'?'vias':esc(v.component)+' pin '+esc(v.pin)))].join(', ')+') on '+[...new Set(vias.map(v=>v.locator2Net))].map(esc).join(', ')+': nets with the same name that hold nothing but pads of this line, most likely copper Locator2 could not follow through the inner layers. ').join('')+'The inner-layer copper itself is not drawn. This grouping is for navigation and does not establish physical continuity.</li>');
  }
  const moved=relatedTraceIds(id).reduce((n,line)=>n+(MOVED_BY_LINE.get(line)||[]).length,0);
  if(moved)out.push('<li><strong>Source assignment conflict.</strong> '+moved+' pad(s) on this net are listed in a LINE pad-target array, but their FULL_SET records assign them to LINE0. The viewer follows the unique LINE pad-target reference for highlighting and navigation only; this does not establish physical continuity.</li>');
  if(!plane&&!isUnconnectedTrace(id)&&QA_DATA.noCopperGeometryByLine[id])out.push('<li><strong>No top- or bottom-copper strokes are recorded in the source for this line.</strong> This source limitation does not establish a physical open circuit.</li>');
  return out;
 }
 // Issue #71: the app hides inner-layer artwork, so a net that uses it says so. The builder lists the lines.
 const innerLayerNote=id=>relatedTraceIds(id).some(line=>QA_DATA.innerLayerArtwork.lines[line])?['<li>Part of this connection is on an inner layer, which is not shown.</li>']:[];
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,isUnconnectedTrace,signalName,traceWarnings:id=>[...innerLayerNote(id),...traceWarnings(id)]};
})();
"""
 (out/"adapter.js").write_text(adapter.replace("__CONNECTIVITY__",json.dumps(connectivity,separators=(",",":"))),encoding="utf-8")
 print(json.dumps({"status":"PASS","counts":qa["counts"],"line0Pads":len(line0),"planeNets":{k:(len(v["lines"]),len(v["endpoints"])) for k,v in conn["planes"].items()},"attachedCopper":{k:len(v["topCopper"])+len(v["bottomCopper"]) for k,v in orphan_copper["attached"].items()},"isolatedEndpoints":len(conn["isolatedEndpoints"]),"supplements":supplements,"fingerprintMismatches":mismatches},indent=2))
if __name__=="__main__": main()
