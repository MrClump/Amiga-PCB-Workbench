"""Guarded extraction of a board's source SQL dump from its 7z archive (issue #128).

Every board builder extracts exactly one SQL file from a 7z archive whose SHA-256 it has
already checked. This module adds the checks that do not depend on the hash, so a builder
run on an unreviewed branch that changes both an archive and its hash still refuses an
archive that is not shaped like a board source:

- The archive must hold exactly one entry, the expected SQL file: no other files, folders,
  symbolic links or path components. This blocks path traversal and the symlink-race
  attack in GHSA-mjwp-h3r7-gr32, which needs many symlink entries.
- The installed py7zr must be the version pinned in requirements-build.txt, so a builder
  never runs on a version with a known, fixed advisory, and rebuilds stay byte-identical.
- That entry must be a regular file whose declared size is at most MAX_SQL_BYTES, checked
  before anything is written, and the extracted file is checked again afterwards. This
  bounds a decompression bomb (GHSA-gjrg-mpp7-g774) even if the archive's header lies.

The pinned py7zr version is in requirements-build.txt; docs/development/BUILD_DEPENDENCIES.md
records the advisories and the accepted risk.
"""

import re
from pathlib import Path

# The largest current source is the A2000 EATX's KiCad board file at 18,135,044 bytes; the
# largest SQL dump is A500_REV8A.sql at 13,145,786. 32 MiB leaves room for a future board
# while still refusing a decompression bomb.
MAX_SQL_BYTES = 32 * 1024 * 1024

INSTALL_HINT = "Install the pinned build dependency: python -m pip install -r requirements-build.txt"


def pinned_py7zr_version():
    """Return the py7zr version pinned in requirements-build.txt."""
    requirements = Path(__file__).resolve().parents[1] / "requirements-build.txt"
    m = re.search(r"^py7zr==(\S+)\s*$", requirements.read_text(encoding="utf-8"), re.M)
    if not m:
        raise RuntimeError("requirements-build.txt does not pin py7zr")
    return m.group(1)


def extract_sql(archive_path, sql_name, dest_dir, max_bytes=MAX_SQL_BYTES):
    """Extract sql_name from archive_path into dest_dir and return its path.

    Raises RuntimeError unless the archive holds exactly that one regular file, no larger
    than max_bytes.
    """
    try:
        import py7zr
    except ImportError as error:
        raise RuntimeError(INSTALL_HINT + " to extract the source archive.") from error
    pinned = pinned_py7zr_version()
    if py7zr.__version__ != pinned:
        raise RuntimeError(
            "py7zr " + py7zr.__version__ + " is installed, but the builders are pinned to py7zr=="
            + pinned + ". " + INSTALL_HINT + ".")
    if "/" in sql_name or "\\" in sql_name or sql_name in ("", ".", ".."):
        raise ValueError("sql_name must be a plain file name: " + repr(sql_name))
    dest_dir = Path(dest_dir)
    with py7zr.SevenZipFile(archive_path, "r") as archive:
        names = archive.getnames()
        if names != [sql_name]:
            raise RuntimeError("Unexpected archive contents: " + repr(names))
        (entry,) = archive.list()
        if entry.filename != sql_name or entry.is_directory or entry.is_symlink:
            raise RuntimeError("Archive entry is not a regular file: " + repr(entry.filename))
        if entry.uncompressed is None or entry.uncompressed > max_bytes:
            raise RuntimeError(
                "Archive entry " + sql_name + " declares " + str(entry.uncompressed)
                + " bytes, over the " + str(max_bytes) + "-byte limit")
        archive.extract(path=dest_dir, targets=[sql_name])
    sql_path = dest_dir / sql_name
    if sql_path.is_symlink() or not sql_path.is_file():
        raise RuntimeError("Extracted " + sql_name + " is not a regular file")
    size = sql_path.stat().st_size
    if size > max_bytes:
        sql_path.unlink()
        raise RuntimeError(
            "Extracted " + sql_name + " is " + str(size) + " bytes, over the "
            + str(max_bytes) + "-byte limit")
    return sql_path
