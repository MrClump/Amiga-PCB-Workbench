#!/usr/bin/env python3
"""Core check for the board builders' pinned Python dependency (issue #128).

Fails if:
- requirements-build.txt does not pin exactly one package, py7zr, to an exact version;
- that version is affected by a known advisory that has a fixed release (ADVISORIES);
- an advisory with no fixed release is not recorded as an accepted risk in
  docs/development/BUILD_DEPENDENCIES.md;
- a workflow installs py7zr other than through requirements-build.txt, or a workflow that
  runs a board builder does not install it;
- a builder, workflow or document names a py7zr version other than the pinned one;
- a board builder opens a 7z archive itself instead of through scripts/source_archive.py;
- a board builder uses the network, or reads an archive that is not in docs/provenance (issue #248).

It also runs scripts/source_archive.py against hostile archives built on the fly: extra
files, a symbolic link, a path outside the destination and an oversized entry. That part
needs the pinned py7zr; without it the part is skipped with a notice, except under CI (CI is
set), where a missing or different py7zr fails the check.

No network access: the advisory list below is maintained by hand. Add an advisory when
GitHub publishes one for py7zr, and raise the pin when a fixed release appears.

Usage: python docs/testing/build_dependencies_test.py [repo-root]
"""

import os
import re
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True

# GitHub advisories affecting py7zr. fixed_in is the first fixed release, or None if
# there is none yet (then the advisory must be an accepted risk in BUILD_DEPENDENCIES.md).
ADVISORIES = [
    ("GHSA-q6rc-2cgv-63h7", "arbitrary file write", "1.1.3"),
    ("GHSA-gjrg-mpp7-g774", "decompression bomb", "1.1.3"),
    ("GHSA-h4gh-22qq-72r7", "O(n^2) header parsing", "1.1.3"),
    ("GHSA-mjwp-h3r7-gr32", "path traversal through a symlink race", None),
]

SCANNED_SUFFIXES = {".py", ".js", ".md", ".yml", ".yaml", ".txt", ".html"}
SKIPPED_DIRS = {".git", "node_modules", ".build", ".claude", "data", "__pycache__"}


def version_tuple(text):
    if not re.fullmatch(r"\d+(\.\d+)*", text):
        raise ValueError("not a plain release version: " + repr(text))
    return tuple(int(part) for part in text.split("."))


def is_affected(pinned, fixed_in):
    return fixed_in is None or version_tuple(pinned) < version_tuple(fixed_in)


def read_pin(root):
    lines = [line.split("#", 1)[0].strip()
             for line in (root / "requirements-build.txt").read_text(encoding="utf-8").splitlines()]
    reqs = [line for line in lines if line]
    if len(reqs) != 1:
        raise AssertionError("requirements-build.txt must pin exactly one package, found " + repr(reqs))
    m = re.fullmatch(r"py7zr==(\d+(?:\.\d+)*)", reqs[0])
    if not m:
        raise AssertionError("requirements-build.txt must pin py7zr exactly (py7zr==X.Y.Z), found " + repr(reqs[0]))
    return m.group(1)


def scanned_files(root):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIPPED_DIRS]
        for name in filenames:
            path = Path(dirpath) / name
            if path.suffix in SCANNED_SUFFIXES:
                yield path


def check_repository(root):
    errors = []
    pinned = read_pin(root)

    for ghsa, summary, fixed_in in ADVISORIES:
        if fixed_in is not None and is_affected(pinned, fixed_in):
            errors.append("py7zr==" + pinned + " is affected by " + ghsa + " (" + summary
                          + "), fixed in " + fixed_in)
    record = (root / "docs" / "development" / "BUILD_DEPENDENCIES.md").read_text(encoding="utf-8")
    for ghsa, summary, fixed_in in ADVISORIES:
        if fixed_in is None and ghsa not in record:
            errors.append(ghsa + " has no fixed release and is not recorded as an accepted risk"
                          " in docs/development/BUILD_DEPENDENCIES.md")
        if ghsa not in record:
            errors.append(ghsa + " is not listed in docs/development/BUILD_DEPENDENCIES.md")

    for workflow in sorted((root / ".github" / "workflows").glob("*.y*ml")):
        text = workflow.read_text(encoding="utf-8")
        rel = workflow.relative_to(root).as_posix()
        if re.search(r"pip install[^\n]*\bpy7zr\b", text):
            errors.append(rel + " installs py7zr directly; install requirements-build.txt instead")
        if re.search(r"scripts/build_\w+\.py", text) and "pip install -r requirements-build.txt" not in text:
            errors.append(rel + " runs a board builder without installing requirements-build.txt")

    for path in scanned_files(root):
        text = path.read_text(encoding="utf-8", errors="replace")
        rel = path.relative_to(root).as_posix()
        for m in re.finditer(r"py7zr==(\d+(?:\.\d+)*)", text):
            if m.group(1) != pinned:
                errors.append(rel + " names py7zr==" + m.group(1) + "; the pin is py7zr==" + pinned)

    for builder in sorted((root / "scripts").glob("build_*.py")):
        text = builder.read_text(encoding="utf-8")
        rel = builder.relative_to(root).as_posix()
        if re.search(r"^\s*(import py7zr|from py7zr)", text, re.M) or "SevenZipFile" in text:
            errors.append(rel + " opens a 7z archive itself; use source_archive.extract_sql")
        if ".7z" in text and "source_archive.extract_sql(" not in text:
            errors.append(rel + " handles a .7z archive but does not call source_archive.extract_sql")
        if re.search(r"^\s*(?:import|from)\b[^\n#]*\b(?:urllib\.request|http\.client|requests|socket)\b", text, re.M):
            errors.append(rel + " uses the network; commit the source archive to docs/provenance instead")
        for name in sorted(set(re.findall(r"\b\w+\.7z\b", text))):
            if not (root / "docs" / "provenance" / name).is_file():
                errors.append(rel + " names " + name + ", which is not in docs/provenance")
    return pinned, errors


def self_tests():
    assert is_affected("0.22.0", "1.1.3")
    assert is_affected("1.1.2", "1.1.3")
    assert not is_affected("1.1.3", "1.1.3")
    assert not is_affected("1.1.4", "1.1.3")
    assert not is_affected("1.10.0", "1.9.9")
    assert is_affected("9.9.9", None)
    try:
        version_tuple("1.1.4rc1")
    except ValueError:
        pass
    else:
        raise AssertionError("pre-release versions must be rejected")


def write_renamed_archive(py7zr, path, payload, placeholder, name):
    """Write a one-file archive whose entry is called name, which py7zr refuses to write.

    The entry is written as placeholder (same length) with a plain, unencoded header; the
    UTF-16 name in the header is then replaced and the header CRCs recomputed.
    """
    import struct
    import zlib
    assert len(placeholder) == len(name)
    with py7zr.SevenZipFile(path, "w") as z:
        z.encoded_header_mode = False
        z.writestr(payload, placeholder)
    data = bytearray(path.read_bytes())
    offset, size = struct.unpack_from("<QQ", data, 12)
    start = 32 + offset
    header = bytes(data[start:start + size])
    old, new = placeholder.encode("utf-16-le"), name.encode("utf-16-le")
    if header.count(old) != 1:
        raise AssertionError("placeholder name not found once in the archive header")
    header = header.replace(old, new)
    data[start:start + size] = header
    struct.pack_into("<I", data, 28, zlib.crc32(header))
    struct.pack_into("<I", data, 8, zlib.crc32(bytes(data[12:32])))
    path.write_bytes(bytes(data))


def extraction_tests(root):
    """Exercise scripts/source_archive.py against hostile archives. Returns a skip notice or None."""
    try:
        import py7zr
    except ImportError:
        if os.environ.get("CI"):
            raise AssertionError("py7zr is not installed; CI must install requirements-build.txt")
        return "py7zr not installed: hostile-archive extraction tests skipped (pip install -r requirements-build.txt)"
    sys.path.insert(0, str(root / "scripts"))
    import source_archive
    pinned = source_archive.pinned_py7zr_version()
    if py7zr.__version__ != pinned:
        message = ("py7zr " + py7zr.__version__ + " is installed, not the pinned " + pinned
                   + ": hostile-archive extraction tests skipped (pip install -r requirements-build.txt)")
        if os.environ.get("CI"):
            raise AssertionError(message)
        return message

    def expect_refusal(label, archive, dest, name="BOARD.sql", max_bytes=source_archive.MAX_SQL_BYTES):
        try:
            source_archive.extract_sql(archive, name, dest, max_bytes=max_bytes)
        except RuntimeError:
            return
        raise AssertionError("extract_sql accepted " + label)

    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        payload = b"INSERT INTO LINE VALUES ('LINE1');\n" * 64

        good = tmp / "good.7z"
        with py7zr.SevenZipFile(good, "w") as z:
            z.writestr(payload, "BOARD.sql")
        out = tmp / "out-good"
        out.mkdir()
        sql = source_archive.extract_sql(good, "BOARD.sql", out)
        assert sql.read_bytes() == payload, "extracted payload differs"
        assert sorted(p.name for p in out.iterdir()) == ["BOARD.sql"], "extra files written"

        extra = tmp / "extra.7z"
        with py7zr.SevenZipFile(extra, "w") as z:
            z.writestr(payload, "BOARD.sql")
            z.writestr(b"x", "other.txt")
        out = tmp / "out-extra"
        out.mkdir()
        expect_refusal("an archive with an extra file", extra, out)
        assert not any(out.iterdir()), "files written from a refused archive"

        traversal = tmp / "traversal.7z"
        write_renamed_archive(py7zr, traversal, payload, "XXXBOARD.sql", "../BOARD.sql")
        assert py7zr.SevenZipFile(traversal, "r").getnames() == ["../BOARD.sql"], "traversal archive not built"
        out = tmp / "out-traversal"
        out.mkdir()
        expect_refusal("an entry outside the destination", traversal, out)
        assert not (tmp / "BOARD.sql").exists(), "file written outside the destination"

        wrong = tmp / "wrong.7z"
        with py7zr.SevenZipFile(wrong, "w") as z:
            z.writestr(payload, "OTHER.sql")
        out = tmp / "out-wrong"
        out.mkdir()
        expect_refusal("an archive without the expected file", wrong, out)

        out = tmp / "out-big"
        out.mkdir()
        expect_refusal("an entry over the size limit", good, out, max_bytes=len(payload) - 1)
        assert not any(out.iterdir()), "oversized entry written"

        target = tmp / "target.txt"
        target.write_bytes(b"outside")
        link = tmp / "linkdir" / "BOARD.sql"
        link.parent.mkdir()
        try:
            os.symlink(target, link)
        except (OSError, NotImplementedError):
            symlink_note = " (symlink case not run: this system cannot create symbolic links)"
        else:
            symlinked = tmp / "symlink.7z"
            with py7zr.SevenZipFile(symlinked, "w") as z:
                z.write(link, "BOARD.sql")
            out = tmp / "out-symlink"
            out.mkdir()
            expect_refusal("a symbolic-link entry", symlinked, out)
            assert target.read_bytes() == b"outside", "symlink target was modified"
            symlink_note = ""

        for name in ("../BOARD.sql", "sub/BOARD.sql", ""):
            try:
                source_archive.extract_sql(good, name, tmp)
            except (ValueError, RuntimeError):
                continue
            raise AssertionError("extract_sql accepted target name " + repr(name))
    return ("hostile-archive extraction tests passed with py7zr " + py7zr.__version__ + symlink_note)


def main():
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    self_tests()
    pinned, errors = check_repository(root)
    if errors:
        print("Build dependency check failed:")
        for error in errors:
            print("  - " + error)
        return 1
    print("Build dependency check passed: py7zr==" + pinned + " is pinned in requirements-build.txt, "
          "installed through it by every workflow, named consistently, and clear of every advisory "
          "with a fixed release; every builder extracts through scripts/source_archive.py and uses no network.")
    print(extraction_tests(root))
    return 0


if __name__ == "__main__":
    sys.exit(main())
