# Can the board data support repair projects?

Audit for issue [#281](https://github.com/MrClump/Amiga-PCB-Workbench/issues/281), Stage 0 of [#26](https://github.com/MrClump/Amiga-PCB-Workbench/issues/26). Carried out on 27 December 2026, on the ten boards in v0.30.00.

**Yes.** Pad IDs are stable enough to keep in a user's records, and on every board most routes between two pads can be identified with certainty. The rules below are **proposed**; the owner has not yet agreed them. No board data or application code was changed.

## Findings

### Pad and copper IDs have never changed

Each board was compared with every version of it in the release tags. No pad ID was removed, renamed or moved, and no copper shape's ID was removed. Four early tags of the Amiga 600 use an older package format and were not compared.

**Net IDs do change.** In v0.17.02, pieces of a power or ground plane were joined, which moved 782 pads of the Amiga 1200 Rev 1D.1, 1,341 of the CD32 Rev 3 and 1,252 of the CD32 Rev 4.1 to a net with another ID.

So a record must be tied to its pads. The net is worked out from the pads each time, and a net ID in a record is only a note of what it was.

### Most routes are certain

Among signal nets, between 96% and 99.6% of pairs of pads have one certain route on nine boards, and 83% on the Amiga 2000 Remake. [RESULTS.md](RESULTS.md) has the figures for each board.

- **Loops** are the main reason on most boards: the copper gives two or more routes, and a continuity test cannot say which one passed it.
- **Gaps** are rare except on the Amiga 2000 Remake. There, 84 signal nets have one. In 80 of them, the source puts two pins of the same part on one net, mostly EMI filters and ferrite beads, and no copper crosses the part.
- **Filled copper areas** matter only on the Amiga 2000 EATX, and no signal net depends on one.
- **Power and ground** are different. Many of their pads are joined only by a plane that the source does not draw, or by large areas with many routes, so a test between two of their pads will turn only the pads green in most cases, on most boards.

### Lighting whole tracks would show too much

On eight of the ten boards, 62% to 75% of the certain routes use only part of a track: the same track carries on to another pad. The app lights whole shapes today. Doing that for a test would turn copper green that was not tested.

So a verified route must be drawn by itself, from the track's own centre line and width, and not by lighting the shapes it is made of.

### Both ways of drawing use the same artwork

The canvas renderer reads the same SVG shapes that the browser draws, so a route worked out from the board data is right for both. This comes from reading `js/canvas-renderer.js`; nothing has been drawn yet.

## Proposed rules

**What a record may refer to**

1. Refer to pads by ID, together with the board ID. Pad names and pin numbers are for people to read, and are not unique on some boards.
2. Work out the net from the pads, using the board's adapter, whenever the record is opened.
3. Never keep copper IDs in a record. The route is worked out again from the current data.

**When a route is certain**

4. The route between two pads is certain when the drawn copper joins them and there is no other route. Then the route turns green, and only the route.
5. If there are two or more routes, a gap, or a filled area on the way, only the pads turn green, and the app says which of these is the reason.
6. When the whole net is recorded as tested, all of its drawn copper turns green. If the net has a gap in its drawn copper, the app says so.

**When data changes**

7. Keep a fingerprint of the net with each record, made from the net's pad IDs and the shapes of its copper. If it differs, the test is marked for retest. The net's own ID is left out, so that a new name alone does not flag anything.

## How routes are worked out

`scripts/copper_paths.js` turns each net into a graph: tracks along their centre lines, pads as points, and plated holes joining the layers. Shapes on a layer are joined where their copper overlaps. A link that is part of a loop is found with a standard method (bridges in a graph), so the answer does not depend on which way the route is followed.

It was checked in two ways:

- `docs/testing/copper_paths_test.js` runs it on small made-up layouts with known answers. It is part of the core tests.
- `scripts/check_copper_paths.js` checks it by a different method. It paints a net on a fine grid, takes away the route, and looks for another way through. Over 200 routes chosen at random on each board, 2,000 in all, it found no missed second route and no route with a break.

## Limits

- The data shows the board as drawn. A real board can differ, and no result here proves that copper is intact.
- A pad on both sides of the board counts as joined through it only where the data has a hole.
- Some inner copper is stored with an outer side and hidden in the app. It is counted, because it is a real route, but a route through it cannot be seen in full.
- Whether every board keeps its IDs if it is built again from its source was not tested. Every released version did.

## Still to do in #281

Once the owner has agreed the rules: the fingerprint, the check that every new board must pass, and the contract in [ARCHITECTURE.md](../../architecture/ARCHITECTURE.md) and [Adding a board](../../development/ADDING_A_BOARD.md).

## Running it

```sh
node scripts/audit_repair_data.js              # writes RESULTS.md; a few seconds
node scripts/audit_repair_data.js --releases   # compares the IDs with every release tag
node scripts/check_copper_paths.js a600-rev2a  # the second check, on one board
```
