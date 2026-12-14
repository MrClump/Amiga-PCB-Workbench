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

One canonical copy is retained at `docs/provenance/Amiga-600-Rev-2A-master.zip`. The SHA-256 of the uploaded ZIP is recorded in `docs/history/ARCHIVE_INVENTORY.csv`. The two copies in the upload batch were byte-identical; a third identical copy was already present in the workspace.

## Database-backed tracing source

From v0.7 onward, the project changes from inferred geometry connectivity to source database pad-to-line mappings. The v0.10 source manifest and README identify the database input as the supplied `A600_REV2A.7z` / `A600_REV2A.sql` material, with tables including `DATA_SVG`, `FULL_SET` and `LINE`.

Important distinction: the `Amiga-600-Rev-2A-master.zip` retained here is the Gerber/Excellon source set; it is **not** the later SQL database archive. The SQL source archive itself was not part of the 31 uploaded ZIP files in this history-reconstruction exercise. The processed application data is present in the version snapshots and current `data/a600-rev2a/` package.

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
