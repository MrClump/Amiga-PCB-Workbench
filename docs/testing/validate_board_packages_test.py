#!/usr/bin/env python3
"""Self-tests for registered-board SVG and package validation."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from validate_board_packages import validate_board


class BoardPackageValidatorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.folder = self.root / "data" / "test-board-r1"
        self.folder.mkdir(parents=True)
        (self.folder / "board.js").write_text(
            'const SVG_MARKUP = "<svg xmlns=\\"http://www.w3.org/2000/svg\\" id=\\"root\\">'
            '<g id=\\"outline\\"/><g id=\\"side\\"/><circle id=\\"pad1\\"/><path id=\\"trace1\\"/>'
            '</svg>";\n',
            encoding="utf-8"
        )
        (self.folder / "pads.js").write_text(
            'const FULL_SET = [{"_DOT":"pad1","_LINE":"LINE1"}];\n', encoding="utf-8"
        )
        (self.folder / "traces.js").write_text(
            'const LINE_DATA = {"LINE1":{"topCopper":["trace1"],"topPadTargets":["pad1"]}};\n',
            encoding="utf-8"
        )
        (self.folder / "components.js").write_text("const COMPONENTS = [];\n", encoding="utf-8")
        (self.folder / "qa.js").write_text("const QA_DATA = {};\n", encoding="utf-8")
        (self.folder / "adapter.js").write_text(
            "const manifest={svg:{rootId:'root',outlineId:'outline'},"
            "sides:{TOP:{groups:{side:true}}}};\n",
            encoding="utf-8"
        )

    def tearDown(self):
        self.temp.cleanup()

    def test_valid_package_passes(self):
        result = validate_board(self.root, "test-board-r1")
        self.assertEqual(result["status"], "PASS")
        self.assertEqual(result["pads"], 1)
        self.assertEqual(result["padLineIntegrity"]["assignmentMismatches"], 0)
        self.assertEqual(result["padLineIntegrity"]["nullCopperTargetConflicts"], 0)

    def write_adapter(self, integrity: str | None):
        (self.folder / "adapter.js").write_text(
            (f"const PAD_LINE_INTEGRITY = {integrity};\n" if integrity else "")
            + "const manifest={svg:{rootId:'root',outlineId:'outline'},"
            "sides:{TOP:{groups:{side:true}}}};\n",
            encoding="utf-8"
        )

    def test_pad_line_assignment_mismatch_is_reported(self):
        (self.folder / "traces.js").write_text(
            'const LINE_DATA = {"LINE2":{"topCopper":["trace1"],"topPadTargets":["pad1"]}};\n',
            encoding="utf-8"
        )
        integrity = validate_board(self.root, "test-board-r1")["padLineIntegrity"]
        self.assertEqual(integrity["assignmentMismatches"], 1)
        self.assertEqual(integrity["nullCopperTargetConflicts"], 0)
        self.assertEqual(integrity["assignmentMismatchExamples"], ["LINE2.topPadTargets:pad1 (FULL_SET=LINE1)"])

    def test_declared_line_alias_is_normalised(self):
        self.write_adapter('{"aliases":{"LINE2":"LINE1"},"nullCopperLines":[]}')
        (self.folder / "traces.js").write_text(
            'const LINE_DATA = {"LINE2":{"topCopper":["trace1"],"topPadTargets":["pad1"]}};\n',
            encoding="utf-8"
        )
        self.assertEqual(validate_board(self.root, "test-board-r1")["padLineIntegrity"]["assignmentMismatches"], 0)

    def test_null_copper_pad_target_is_reported_separately(self):
        self.write_adapter('{"aliases":{},"nullCopperLines":["LINE0"]}')
        (self.folder / "pads.js").write_text(
            'const FULL_SET = [{"_DOT":"pad1","_LINE":"LINE0"}];\n', encoding="utf-8"
        )
        integrity = validate_board(self.root, "test-board-r1")["padLineIntegrity"]
        self.assertEqual(integrity["assignmentMismatches"], 0)
        self.assertEqual(integrity["nullCopperTargetConflicts"], 1)

    def test_malformed_integrity_declaration_fails(self):
        self.write_adapter('{"aliases":{"LINE2":2},"nullCopperLines":[]}')
        with self.assertRaisesRegex(ValueError, "aliases must map strings"):
            validate_board(self.root, "test-board-r1")

    def test_duplicate_svg_ids_fail(self):
        path = self.folder / "board.js"
        path.write_text(
            'const SVG_MARKUP = "<svg xmlns=\\"http://www.w3.org/2000/svg\\" id=\\"root\\">'
            '<g id=\\"outline\\"/><g id=\\"outline\\"/><g id=\\"side\\"/><circle id=\\"pad1\\"/><path id=\\"trace1\\"/>'
            '</svg>";\n',
            encoding="utf-8"
        )
        with self.assertRaisesRegex(ValueError, "duplicate SVG IDs"):
            validate_board(self.root, "test-board-r1")

    def test_unexplained_geometry_reference_fails(self):
        (self.folder / "traces.js").write_text(
            'const LINE_DATA = {"LINE1":{"topCopper":["missing-trace"],"topPadTargets":["pad1"]}};\n',
            encoding="utf-8"
        )
        with self.assertRaisesRegex(ValueError, "geometry IDs absent from SVG"):
            validate_board(self.root, "test-board-r1")

    def test_qa_documented_pad_target_omission_is_allowed(self):
        (self.folder / "traces.js").write_text(
            'const LINE_DATA = {"LINE1":{"topCopper":["trace1"],"topPadTargets":["orphan1"]}};\n',
            encoding="utf-8"
        )
        (self.folder / "qa.js").write_text(
            'const QA_DATA = {"orphanPadArrayIdsByLine":{"LINE1":["orphan1"]}};\n',
            encoding="utf-8"
        )
        result = validate_board(self.root, "test-board-r1")
        self.assertEqual(result["status"], "PASS")

    def write_version_label(self, label: str):
        (self.folder / "adapter.js").write_text(
            f"const manifest={{versionLabel:'{label}',svg:{{rootId:'root',outlineId:'outline'}},"
            "sides:{TOP:{groups:{side:true}}}};\n",
            encoding="utf-8"
        )

    def test_board_only_version_label_passes(self):
        for label in ("A600 REV 2A", "CD32 REV 4.1", "A2000 REMAKE REV 1.7"):
            self.write_version_label(label)
            self.assertEqual(validate_board(self.root, "test-board-r1")["status"], "PASS")

    def test_version_label_with_app_version_fails(self):
        # Issue #106: the A600 header showed "A600 REV 2A · v0.14.15".
        self.write_version_label("A600 REV 2A · v0.14.15")
        with self.assertRaisesRegex(ValueError, "application version number"):
            validate_board(self.root, "test-board-r1")

    def test_empty_version_label_fails(self):
        self.write_version_label("")
        with self.assertRaisesRegex(ValueError, "versionLabel is empty"):
            validate_board(self.root, "test-board-r1")


if __name__ == "__main__":
    unittest.main(verbosity=2)
