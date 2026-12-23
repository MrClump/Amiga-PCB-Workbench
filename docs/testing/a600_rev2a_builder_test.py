#!/usr/bin/env python3
"""Core check for the A600 Rev 2A builder (issues #98 and #193).

Always: components.js and qa.js are re-derived from the committed package and must match it,
every reference with a pad must be in the component index, and the SQL parser must keep spaces, quotes and escapes exactly.
With the pinned py7zr: the whole package is rebuilt from docs/provenance/A600_REV2A.7z and must
match the committed files. Without py7zr that part is skipped with a notice, except under CI.

Usage: python docs/testing/a600_rev2a_builder_test.py [repo-root]
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True


def load(root, name):
    text = (root / "data" / "a600-rev2a" / name).read_text(encoding="utf-8")
    return json.loads(re.fullmatch(r"//[^\n]*\nconst \w+ = (.*);\n", text, re.S).group(1))


def main():
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    sys.path.insert(0, str(root / "scripts"))
    import build_a600_rev2a as builder

    sql = "INSERT INTO `T` (`A`, `B`) VALUES\n('Capacitor  ', 'a\\\"b'),\n('it''s', '(1), x;');\n"
    assert builder.parse_table(sql, "T", ["A", "B"]) == [
        {"A": "Capacitor  ", "B": 'a"b'}, {"A": "it's", "B": "(1), x;"}], "SQL parser changed a value"

    pads, lines, components = (load(root, name) for name in ("pads.js", "traces.js", "components.js"))
    assert len(components) == 612, "Unexpected component-index count: " + str(len(components))
    gaps = {pad["_NAME"] for pad in pads} - {row["ID"] for row in components}
    assert gaps == {"Via"}, "References with pads but no component-index entry: " + repr(sorted(gaps))
    source = [row for row in components if "INDEX_NOTE" not in row]
    rebuilt, supplements = builder.supplement_components(source, pads)
    assert rebuilt == components, "components.js supplements do not match the builder"
    finger = next(row["FINGER"] for row in components if row["ID"] == "E588C")
    qa = builder.derive_qa(pads, lines, supplements, len(source), len(rebuilt), finger)
    committed = load(root, "qa.js")
    assert list(qa) == list(committed), "qa.js sections differ"
    for section in qa:
        assert qa[section] == committed[section], "qa.js section differs: " + section
    print("A600 QA data and component supplements re-derived from the committed package.", flush=True)

    try:
        import py7zr
    except ImportError:
        if os.environ.get("CI"):
            print("py7zr is not installed; CI must install requirements-build.txt")
            return 1
        print("py7zr not installed: rebuild from the archive skipped (pip install -r requirements-build.txt)")
        return 0
    pinned = builder.source_archive.pinned_py7zr_version()
    if py7zr.__version__ != pinned and not os.environ.get("CI"):
        print("py7zr " + py7zr.__version__ + " is installed, not the pinned " + pinned
              + ": rebuild from the archive skipped (pip install -r requirements-build.txt)")
        return 0
    return subprocess.run([sys.executable, str(root / "scripts" / "build_a600_rev2a.py"), "--check"]).returncode


if __name__ == "__main__":
    sys.exit(main())
