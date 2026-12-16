# A500 Rev. 5 SVG artwork investigation

**Status:** In progress  
**Board:** Commodore Amiga 500, Rev. 5  
**Purpose:** Determine whether the imported SVG contains recoverable copper-plane artwork that is absent from the current net/connectivity model.  
**Working branch:** `fix/issue-56-pad-line-integrity`

## Scope and evidence

This note records the findings available at the current investigation handover. It distinguishes observations about the SVG structure from interpretations about electrical connectivity. The counts below are from the SVG inspection reported during this investigation; the SVG itself has not yet been committed to this repository, so the source file and analysis script still need to be captured or linked to make the measurements independently reproducible.

The investigation is specifically about the A500 Rev. 5 artwork and its missing ground-plane representation. It must not be confused with the separate CD32 Rev. 3 / Rev. 4.1 pad-to-LINE integrity work associated with this branch's GitHub issue.

## Findings to date

### Unreferenced SVG draw elements

The SVG contains **6,815 `draw` elements** that are not referenced by any of the imported `LINE` geometry records.

This is a substantial pool of source artwork that the current net-highlighting model does not associate with a connection. Its presence alone does not establish that the elements are ground planes: unreferenced artwork may include copper strokes, board outlines, decorative geometry, or other content.

### Initial classification

The initial structural classification of those 6,815 elements found:

| Property | Count |
|---|---:|
| Unreferenced `draw` elements with stroke width 4 | 6,554 |
| Unreferenced `draw` elements with stroke width 16 | 25 |
| Unreferenced elements that are filled SVG shapes | 0 |

The longest unreferenced paths inspected visually resemble ordinary routed copper strokes rather than large filled plane polygons.

### Interpretation

The missing ground plane is **not simply represented as a collection of unassigned filled polygons** in this SVG.

The SVG appears to contain rendered copper artwork, but the net associations represented by the imported `LINE` records are incomplete. The 6,815 unreferenced elements therefore cannot safely be promoted wholesale to ground, or automatically highlighted as ground, based on their lack of a LINE reference.

## Next investigation steps

1. Inspect the SVG layer ancestry of the unreferenced `draw` elements. Record the layer names and counts so that artwork can be separated by its source layer rather than inferred from stroke width alone.
2. Compare the spatial positions and extents of the unreferenced artwork with the ground-plane regions visible in the supplied A500 Rev. 5 image/X-ray.
3. Determine whether the unreferenced artwork contains identifiable plane boundaries, thermal/clearance features, or other geometry that could support a defensible reconstruction.
4. Keep board outlines, decorative strokes, routed copper and any candidate plane artwork classified separately.
5. If a candidate ground region is identified, validate it against independent source evidence before assigning a net. Do not infer electrical connectivity solely from visual proximity or absence of a LINE reference.
6. Preserve the source SVG, the exact analysis procedure/script, and any derived classifications as investigation artefacts so another session can reproduce the counts and continue the work.

## Current conclusion

**Do not implement automatic ground highlighting from the 6,815 unreferenced elements at this stage.**

The evidence currently establishes a large set of unassociated SVG strokes, not a recoverable ground-plane dataset. Layer ancestry and spatial comparison with the supplied image are the next discriminating checks.

## Audit trail / handover notes

- The counts and initial path-shape observations above are the results reported at the end of the preceding investigation session.
- No claim is made here that all unreferenced elements are copper, ground, or electrically connected.
- No imported connectivity records have been changed as part of this investigation note.
- The SVG source and reproducible analysis artefacts remain to be added or referenced.
