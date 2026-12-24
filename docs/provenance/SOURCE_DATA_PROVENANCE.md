# A600 Rev 2A source-data provenance

## Board revision scope

The supported reference board in the current project is **Amiga 600 Rev 2A**. The project documentation explicitly warns that this must not be treated as the A600 Rev 1.5 artwork. Rev 1.5 data is outside the current project scope.

## Early Gerber/Excellon source

The early v0.2–v0.6 viewer builds use the Gerber and Excellon source archive `Amiga-600-Rev-2A-master.zip`, sourced from the `aliastra/Amiga-600-Rev-2A` repository. Its README says the Gerber files were converted from SVG data at amigapcb.org. The archive contains:

- top and bottom signal copper;
- GND and VCC plane Gerbers;
- top and bottom silkscreen;
- top and bottom soldermask;
- Excellon drill locations.

The ZIP (1,499,629 bytes, SHA-256 `d7df0e53774bbb5f16c44547f7b6af76001b6ee77a086289d82d37c2a225d603`) was kept in this folder until December 2026. It was removed from `main` under [#60](https://github.com/MrClump/Amiga-PCB-Workbench/issues/60), because no builder or check read it and its repository has no licence file. The same files are at [aliastra/Amiga-600-Rev-2A](https://github.com/aliastra/Amiga-600-Rev-2A), and the ZIP is still in the Git history. The three copies in the original uploads were byte-identical.

## Database-backed tracing source

From v0.7 onward, the project changes from inferred geometry connectivity to source database pad-to-line mappings. The v0.10 source manifest and README identify the database input as the supplied `A600_REV2A.7z` / `A600_REV2A.sql` material, with tables including `DATA_SVG`, `FULL_SET` and `LINE`.

Important distinction: `Amiga-600-Rev-2A-master.zip` is the Gerber/Excellon source set; it is **not** the later SQL database archive. The SQL source archive itself was not part of the 31 uploaded ZIP files in this history-reconstruction exercise. The processed application data is present in the version snapshots and current `data/a600-rev2a/` package. The archive was found and added to the repository later, on 2026-12-23 ([#98](https://github.com/MrClump/Amiga-PCB-Workbench/issues/98)).

### Source identity

| Item | Value |
|---|---|
| Archive | `docs/provenance/A600_REV2A.7z`, 926,964 bytes, committed unchanged |
| Archive SHA-256 | `0d6042703842819fc22dae49202818332d43e759e25978d8934f94fe865cf3f0` |
| Git blob SHA-1 | `8869cf7d6fb21bfdd695dfaa34d7436f0673fc9e` |
| Contents | one file, `A600_REV2A.sql`, 7,429,873 bytes |
| SQL SHA-256 | `a529b04def60af2c143473ebc8166b7877f4f48939a3481fedde6f8aa5d612b9` |
| Rows | `COMPONENT` 582, `DATA_SVG` 43,805, `FULL_SET` 5,844, `LINE` 660 |

- **Where this copy came from:** `db/A600_REV2A.7z` in the owner's fork, [MrClump/Amiga-PCB-explorer-Custom](https://github.com/MrClump/Amiga-PCB-explorer-Custom), at commit `99438780fec17db029e924e88ed57f86008120b5`. On 2026-12-23 the same path in the repository it was forked from, [benur75/Amiga-PCB-explorer-Custom](https://github.com/benur75/Amiga-PCB-explorer-Custom), held an identical file.
- **Why it is the right archive:** its SHA-256 and row counts match those recorded in `source_manifest.json` of tag `v0.7`, the first build made from it, and the builder reproduced the package published in v0.19.00 from it byte for byte.
- **Licence:** neither repository has a licence file. The artwork is Chris's, from the original Amiga PCB Explorer, shared under CC BY-SA 4.0. See [the licence table](LICENCES.md).

### How the package is built

`scripts/build_a600_rev2a.py` writes `board.js`, `pads.js`, `traces.js`, `components.js` and `qa.js`. `adapter.js` is hand-written and the builder never touches it. The [testing guide](../testing/TESTING_GUIDE.md#board-package-build) says how to run it. Everything comes straight from the archive except these reviewed exceptions. All but the 26 added index entries date from v0.10 and v0.12:

- **E588C:** the source gives its two pads, `click_BOT_12196` and `click_BOT_12199`, the outline ID of E582C. They get E588C's own, from its `COMPONENT` row.
- **U7, X2, R951F and E524R:** they have pads in `FULL_SET` but no `COMPONENT` row, so their component entries are recorded by hand and checked against their pads. U7 and X2 each have two different part values in the source, so no general rule gives the published entry.
- **P9A, P9B, MT1 to MT7 and V1 to V17:** these 26 also have pads in `FULL_SET` but no `COMPONENT` row. Their entries were added later ([#193](https://github.com/MrClump/Amiga-PCB-Workbench/issues/193)). The type is their part value in `FULL_SET`, and the side is that of their pads: `BOTH` for MT5 and V1 to V17. The source gives no body outline for any of them, so the outline is blank.
- **LINE9 and LINE10:** the owner checked these single-pad nets against ACE, which shows no connecting trace. That review is not in the archive.

The builder stops if the source no longer matches any of these. The component index therefore has 612 entries: 582 from the source and 30 added. Every reference with a pad is in it, except the vias.

## Adapter-specific data handling

The A600 Rev 2A adapter contains source conventions that should not leak into the generic engine. These include:

- canonicalisation of LINE1 and LINE129 as GROUND;
- paired ground geometry handling;
- signal-name/label normalisation;
- interpretation and reporting of A600 source-data warnings.

The source documentation records a shared geometry object associated with both GROUND and `/REGEN`. The application reports this conflict; it does not automatically reassign the geometry.

## Data-quality caveats

Historical audit reports identify one-sided via records, single-pad nets without track strokes, source pad-array omissions/orphans, and the shared GROUND/`/REGEN` geometry conflict. Those are limitations or inconsistencies in the supplied source dataset. They are not proof that the physical board contains an open via, a broken track or a component fault.

For repair work, use the on-screen warning as a prompt to investigate and verify critical physical connections with a meter and revision-appropriate documentation. Do not infer a physical failure from a data warning alone.

## Historical source references

The source archives cite:

- `https://github.com/aliastra/Amiga-600-Rev-2A` for the Gerber/Excellon data;
- `https://retrodreams.eu/en/tips/boards/a600-rev2a` for board/component reference material;
- `https://www.amigawiki.org/dnl/schematics/A600_R2.pdf` for an A600 Rev 2 schematic reference. The v0.6 manifest warns that the schematic title block identifies Rev 2D, so it must not be silently assumed to be identical to the pre-production Rev 2A board.

These URLs are historical references recorded in the supplied archives, not claims that those external sources have been revalidated as of this reconstruction.
