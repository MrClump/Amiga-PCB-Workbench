#!/usr/bin/env python3
"""Self-tests for repository documentation consistency checks."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from check_documentation import REQUIRED_FILES, check_boards, check_links, check_testing_guide


class DocumentationCheckerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        for filename in REQUIRED_FILES:
            path = self.root / filename
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("# fixture\n", encoding="utf-8")
        (self.root / "js").mkdir(exist_ok=True)
        (self.root / "js/board-registry.js").write_text(
            "window.PCB_BOARD_REGISTRY = [{ id: 'fixture-board-r1', label: 'Fixture' }];\n",
            encoding="utf-8"
        )
        package = self.root / "data/fixture-board-r1"
        package.mkdir(parents=True)
        for filename in ("board.js", "pads.js", "traces.js", "components.js", "qa.js", "adapter.js"):
            (package / filename).write_text("// fixture\n", encoding="utf-8")
        testing = self.root / "docs/testing"
        (testing / "smoke_test.js").write_text("// fixture\n", encoding="utf-8")
        (testing / "TESTING_GUIDE.md").write_text(
            "Run " + chr(96) + "node docs/testing/smoke_test.js" + chr(96) + ".\n",
            encoding="utf-8"
        )

    def tearDown(self):
        self.temp.cleanup()

    def test_valid_links_and_package_pass(self):
        fence = chr(96) * 3
        (self.root / "README.md").write_text(
            "[Project context](PROJECT_CONTEXT.md)\n"
            + fence + "md\n[not checked](missing-inside-code.md)\n" + fence + "\n",
            encoding="utf-8"
        )
        self.assertEqual(check_links(self.root), [])
        self.assertEqual(check_boards(self.root), [])
        self.assertEqual(check_testing_guide(self.root), [])

    def test_broken_local_link_is_reported(self):
        (self.root / "README.md").write_text("[Broken](missing.md)\n", encoding="utf-8")
        self.assertTrue(any("missing local link target" in item for item in check_links(self.root)))

    def test_github_links_to_own_files_are_checked(self):
        base = "https://github.com/MrClump/Amiga-PCB-Workbench"
        raw = "https://raw.githubusercontent.com/MrClump/Amiga-PCB-Workbench/main"
        (self.root / "README.md").write_text(
            f"[ok]({base}/blob/main/STATUS.md#part) [folder]({base}/tree/main/docs/testing) ![ok]({raw}/STATUS.md)\n"
            f"[issue]({base}/issues/1) [tag]({base}/blob/v1/gone.md) [other](https://github.com/o/r/blob/main/gone.md)\n",
            encoding="utf-8"
        )
        self.assertEqual(check_links(self.root), [])
        (self.root / "README.md").write_text(
            f"[gone]({base}/blob/main/gone.md) ![gone]({raw}/gone.png)\n", encoding="utf-8"
        )
        failures = check_links(self.root)
        self.assertEqual(len(failures), 2)
        self.assertTrue(all("GitHub link to a missing repository file" in item for item in failures))

    def test_missing_registered_package_file_is_reported(self):
        (self.root / "data/fixture-board-r1/qa.js").unlink()
        self.assertTrue(any("missing registered package file qa.js" in item for item in check_boards(self.root)))

    def test_missing_testing_command_target_is_reported(self):
        (self.root / "docs/testing/TESTING_GUIDE.md").write_text(
            "Run " + chr(96) + "node docs/testing/not-present.js" + chr(96) + ".\n",
            encoding="utf-8"
        )
        self.assertTrue(any("not-present.js" in item for item in check_testing_guide(self.root)))


if __name__ == "__main__":
    unittest.main(verbosity=2)
