#!/usr/bin/env python3
"""Self-tests for scripts/check_connectivity.py (issue #83), on a small synthetic board package.

The package has an ordinary net (LINE2), a source catch-all line (LINE9: five vias, no LINE row),
a pad-target list that names a pad of another line (LINE3 lists LINE2's pad), and one VCC label
spread across five lines. Node runs the synthetic adapter, as it does for the real boards.
"""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import check_connectivity as cc  # noqa: E402

BOARD = "test-board-r1"
VIAS = [f"click_TOP_v{i}" for i in range(1, 6)]
VCC = [f"click_TOP_c{i}" for i in range(1, 6)]


def adapter(integrity: dict | None = None, allowances: dict | None = None, isolate_catch_all=False) -> str:
    head = ""
    if integrity is not None:
        head += "const PAD_LINE_INTEGRITY = " + json.dumps(integrity) + ";\n"
    if allowances is not None:
        head += "const CONNECTIVITY_ALLOWANCES = " + json.dumps(allowances) + ";\n"
    trace = "r._LINE==='LINE9'?'NULL_PAD:'+r._DOT:r._LINE" if isolate_catch_all else "r._LINE"
    return head + """(function(){
 const manifest={id:'test-board-r1',geometryFields:['topCopper','topPadTargets'],svg:{rootId:'root',outlineId:'outline'},sides:{TOP:{groups:{side:true}}}};
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:""" + trace + """,sourceTraceId:r._LINE,name:r._NAME,pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r.SIGNAL_LINE}));
 const traces=Object.assign({},LINE_DATA);
 for(const p of pads)if(!traces[p.traceId])traces[p.traceId]={topCopper:[],topPadTargets:[]};
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components:[],pads,traces,qa:QA_DATA,
  canonicalTraceId:id=>id,relatedTraceIds:id=>[id],isGroundLine:()=>false,
  isUnconnectedTrace:id=>String(id).startsWith('NULL_PAD:'),signalName:r=>r.signal||'',traceWarnings:()=>[]};
})();
"""


class CheckConnectivityTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.folder = self.root / "data" / BOARD
        self.folder.mkdir(parents=True)
        ids = ["click_TOP_a", "click_TOP_b", *VIAS, *VCC]
        svg = ('<svg xmlns="http://www.w3.org/2000/svg" id="root"><g id="outline"/><g id="side">'
               + "".join(f'<circle class="pads_click" id="{i}" cx="{n}" cy="1" r="1"/>' for n, i in enumerate(ids))
               + "".join(f'<path id="t{n}" d="M0 0"/>' for n in range(8)) + "</g></svg>")
        row = lambda dot, line, name="R1", signal="": {"_DOT": dot, "_NAME": name, "_PARTVALUE": "", "_PININFO": "1",
                                                       "_LAYER": "TOP", "_SIGNAL": signal, "SIGNAL_LINE": "", "_LINE": line}
        full_set = ([row("click_TOP_a", "LINE2"), row("click_TOP_b", "LINE2")]
                    + [row(v, "LINE9", "Via") for v in VIAS]
                    + [row(c, f"LINE{10 + n}", "C1", "VCC") for n, c in enumerate(VCC)])
        line_data = {"LINE2": {"topCopper": ["t0"], "topPadTargets": ["click_TOP_a", "click_TOP_b"]},
                     "LINE3": {"topCopper": ["t1"], "topPadTargets": ["click_TOP_a"]}}
        for n, c in enumerate(VCC):
            line_data[f"LINE{10 + n}"] = {"topCopper": [f"t{2 + n}"], "topPadTargets": [c]}
        files = {"board.js": "const SVG_MARKUP = " + json.dumps(svg) + ";\n",
                 "pads.js": "const FULL_SET = " + json.dumps(full_set) + ";\n",
                 "traces.js": "const LINE_DATA = " + json.dumps(line_data) + ";\n",
                 "components.js": "const COMPONENTS = [];\n", "qa.js": "const QA_DATA = {};\n"}
        for name, text in files.items():
            (self.folder / name).write_text(text, encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def run_check(self, text: str) -> dict:
        (self.folder / "adapter.js").write_text(text, encoding="utf-8")
        return cc.check_board(BOARD, {}, self.root)

    def fails(self, result) -> list[tuple[str, str]]:
        return sorted((f["check"], f["key"]) for f in cc.failures(result))

    def test_undeclared_catch_all_and_mismatch_fail(self):
        result = self.run_check(adapter())
        self.assertEqual(self.fails(result), [("catchAll", "LINE9"), ("padLine", "LINE3:click_TOP_a")])
        self.assertIsNone(result["locator2"])
        self.assertIn("Source-only mode", cc.board_report(result))

    def test_declared_findings_pass_and_list_probes(self):
        result = self.run_check(adapter(
            {"aliases": {}, "nullCopperLines": ["LINE9"]},
            {"padLineMismatches": {"LINE3:click_TOP_a": "LINE3's list is the source error."}},
            isolate_catch_all=True))
        self.assertEqual(self.fails(result), [])
        statuses = {(f["check"], f["key"]): f["status"] for f in result["findings"]}
        self.assertEqual(statuses[("catchAll", "LINE9")], "declared")
        self.assertEqual(statuses[("padLine", "LINE3:click_TOP_a")], "declared")
        catch_all = [p for p in result["probes"] if p["finding"] == "catchAll"]
        self.assertTrue(catch_all)
        # Before, the catch-all line is one net of five vias; after, each via is its own endpoint.
        self.assertTrue(all(p["expectedBefore"] == 5 and p["expectedAfter"] == 1 for p in catch_all))

    def test_label_fragmentation_reports_without_failing(self):
        result = self.run_check(adapter(
            {"aliases": {}, "nullCopperLines": ["LINE9"]},
            {"padLineMismatches": {"LINE3:click_TOP_a": "reason"}}, isolate_catch_all=True))
        frag = [f for f in result["findings"] if f["check"] == "labelFragmentation"]
        self.assertEqual([(f["key"], f["status"]) for f in frag], [("label:VCC", "report")])
        self.assertEqual(frag[0]["detail"]["beforePieces"], 5)
        self.assertFalse([p for p in result["probes"] if p["finding"] == "labelFragmentation"])

    def test_allowance_that_matches_nothing_fails(self):
        result = self.run_check(adapter(
            {"aliases": {}, "nullCopperLines": ["LINE9"]},
            {"padLineMismatches": {"LINE3:click_TOP_a": "reason", "LINE4:click_TOP_b": "stale"},
             "fragmentation": {"label:GND": "stale"}}, isolate_catch_all=True))
        self.assertEqual(self.fails(result), [("fragmentation", "label:GND"), ("padLine", "LINE4:click_TOP_b")])

    def test_malformed_allowances_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "unknown CONNECTIVITY_ALLOWANCES kinds"):
            self.run_check(adapter(allowances={"catchAll": {}}))
        with self.assertRaisesRegex(ValueError, "must map finding keys to reasons"):
            self.run_check(adapter(allowances={"padLineMismatches": {"LINE3:click_TOP_a": ""}}))


if __name__ == "__main__":
    unittest.main()
