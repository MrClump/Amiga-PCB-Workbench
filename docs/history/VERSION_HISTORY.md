# Reconstructed version history

This document describes the application snapshots available in the supplied release archives and the associated reconstructed Git history. The archive descriptions below are based on the README, CHANGELOG, source manifest and test reports packaged with each build. Where the archive contains no specific change note, the entry is deliberately limited.

The latest published numbered release is **v0.18.00**, which refreshes the interface and adds keyboard shortcuts; v0.17.00 added the Amiga 2000 Rev 6A. The current `main` branch is being prepared as **v0.19.00**; it is not yet published. The main application line uses SVG rendering. The two WebGL proof-of-concept builds are preserved separately and are not part of the adopted line.

## Main development line

| Version / tag | Snapshot type | Recorded change or milestone |
|---|---|---|
| `v0.2` | Embedded prototype | Initial self-contained HTML viewer with eight Gerber layers and Excellon drill data embedded. Layer visibility, front/back presets, fit, zoom and pan. No component search or connected-net tracing. Rev 2A only. |
| `v0.3` | Renderer correction | Parsed RS-274X Gerber and Excellon geometry, including physical aperture widths, flashes, regions and drill diameters. |
| `v0.4` | Geometric tracing | Added selection and highlighting of connected outer-layer copper regions. Through-hole joins were inferred geometrically from drill-centre coverage on both outer layers. Internal GND/VCC planes remained visual-only for tracing. Added PCB colour choices. |
| `v0.5` | Tracing fix | Corrected a highlight visibility condition; strengthened selected-net contrast; added hit targets at mapped plated-hole centres. Connectivity was still geometric rather than schematic/net-name based. |
| `v0.6` | Reference index | Added a starter component/pin/signal reference index and fixed the surrounding viewer canvas to black. The reference index was not yet linked to physical pad coordinates or geometric nets. |
| `v0.7` | Database tracing | Replaced inferred geometric connectivity with the supplied Rev 2A database's pad-to-line mapping. Added component/pin identity, PCB net IDs, connected-pad lists and combined search. The archive reports 5,844 pad/via records and 660 line records. |
| `v0.8` | Click handling fix | Fixed SVG root pointer capture retargeting clicks away from pad/track elements. Drag-to-pan was separated using window-level pointer tracking and a movement threshold. |
| `v0.8-modular-test` | Packaging/refactor test | Split the single-file application into `index.html`, CSS, classic JS and board-data files. The accompanying report describes this as packaging/refactoring only, with no WebGL and no intended behaviour or data change. |
| `v0.9` | Hidden-side hit-test fix | Prevented hidden-side SVG hit targets from intercepting visible-side pad clicks using `pointer-events:none` on hidden-side groups. Packaged 100 random screen-coordinate pad-click checks and two overlap probes. |
| `v0.10` | Data audit corrections | Unified LINE1/LINE129 as GROUND; restored omitted P9 and ground endpoint highlights from FULL_SET; corrected two E588C fingerprints; supplemented four component-index entries; added non-destructive warnings for source-data anomalies. The shared GROUND/`/REGEN` geometry assignment was deliberately left unresolved and flagged. |
| `v0.11` | Data-quality report separation | Removed global QA panels from the main UI, moved detailed diagnostics to a standalone report and displayed concise warnings only for affected selections. The report remains board-specific. |
| `v0.12` | Scrollable panels | Added independent scrolling for sidebar, selected-connection details, connected pads, search results and report tables. LINE9 and LINE10 were excluded from generic no-route warnings following the user's ACE review; the cases remain documented. |
| `v0.13` | UI development build | Moved combined component/pin/signal/net search into the toolbar. Added a collapsible/resizable right information panel. v0.12 remained the stated stable fallback in the development notes. |
| `v0.13.1` | Hover refinement | Removed automatic hover feedback from copper trace artwork; retained hover feedback on clickable pads. |
| `v0.13.2` | Pad-triggered net preview | Hovering a clickable pad temporarily highlighted the complete associated net; moving off the pad removed the preview and restored any locked selection. Direct hover over copper traces remained disabled. |
| `v0.13.3` | Selection toggle | Clicking any object or pad already belonging to the locked net cleared the selection. Clicking a different net or blank board retained the existing selection semantics. |
| `v0.13.4` | Palette and contrast | Consolidated the palette naming around Green/Black/White and changed locked/temporary highlight colours to blue/purple on the white board palette for contrast. |
| `v0.13.5` | Side-panel control | Changed the collapsed right-panel tab arrow to indicate that the panel can be reopened. |
| `v0.13.6` | Top-toolbar collapse | Added a collapsible top controls toolbar with an expand/collapse arrow and increased board workspace height while collapsed. |
| `v0.13.7` | Toolbar control position | Moved the toolbar collapse control to the centre of the fixed header; the toolbar disappears completely when collapsed. |
| `v0.13.8` | Tabs and dynamic search | Restyled the centred toolbar toggle as a tab matching the side panel. Search results became dynamically sized to available viewport height and no longer had a fixed 80-result cap. |
| `v0.13.9` | Toolbar tab refinement | Changed the toolbar tab corner orientation. The archive describes this as a styling-only refinement. |
| `v0.13.10` | CSS triangle control | Replaced the toolbar font arrow glyph with a fixed-size, centred CSS triangle to avoid vertical shifting between states. |
| `v0.13.11` | Shared triangle controls | Reused the CSS triangle for the right-panel control, rotated for the panel's horizontal collapse direction. |
| `v0.14.0` | Board-agnostic architecture | Introduced the `PCB_BOARD` contract, A600 adapter and board manifest. A600 source-schema interpretation, ground aliasing and QA warning logic moved into the A600 adapter. Board dimensions, side groups, geometry fields, SVG runtime ID and pad prefix became manifest data. |
| `v0.14.1` | SVG viewport fix | Normalised manifest `width`/`height` viewBox dimensions into the engine's `w`/`h` representation. Fit, zoom and pan use the normalised dimensions. The normal SVG branch is the adopted path; WebGL work is separate. |
| `v0.14.2` | Opposite-side geometry | Added optional translucent ghosting of selected-net and temporary pad-preview geometry on the opposite PCB side. Ghost geometry is non-interactive; shared groups are not ghosted. Initially off by default. |
| `v0.14.3` | Ghosting default | Enabled opposite-side highlighting by default and placed its checkbox beside the PCB colour selector. |
| `v0.14.4` | GND ghost contrast | Added a contrasting treatment for opposite-side GND highlighting so the large ground-plane selection remained distinguishable. |
| `v0.14.5` | Opacity and rename | Reduced opposite-side GND ghost opacity and renamed the application to **Amiga PCB Prowler OTG**. |
| `v0.14.6` | Tablet gestures and colour | Added two-pointer pinch zoom anchored at the finger midpoint while retaining one-finger touch pan and mouse controls. Changed the GND reverse-side treatment from vivid cyan to muted amber and corrected the runtime adapter title/version. |
| `v0.14.7` | Amber visibility | Increased the muted amber reverse-side GND ghost opacity from 18% to 38%. The fixed package is used for the Git snapshot because its wrapper directory name is corrected; the source files match the earlier package after normalising the wrapper path. |
| `v0.14.8` | Stale ghost fix | Cleared previous selection and opposite-side ghost classes before applying a new selection, preventing stale reverse-side geometry from remaining visible. |
| `v0.14.9` | Origin indicator and docs | Added a subtle pulse to the originating pad/trace for a locked selection. Added README/CHANGELOG/report links in the UI and consolidated documentation. |
| `v0.14.10` | Connected-pad navigation | Clicking a connected pad in the right-hand list centres the viewport on that pad without changing zoom and switches PCB side when necessary. |
| `v0.14.11` | Same-net navigation fix | Connected-pad navigation bypasses the normal same-net toggle-off behaviour so clicking a connected pad does not clear the active selection. |
| `v0.14.12` | Navigation after zoom | Replaced per-row connected-pad click handlers with a delegated handler on the persistent list container, keeping navigation available after list re-rendering, including after zoom changes. |
| `v0.14.13` | Rendering experiment | Separate test branch. Batches viewport updates with `requestAnimationFrame`; temporarily suppresses glow filters and the origin pulse while moving, restoring the normal appearance after 140 ms idle. Includes a 2,000-round simulated-DOM interaction regression report. |
| `v0.14.14` | Adopted rendering optimisation | Adopted the v0.14.13 rendering changes into the main application. |
| `v0.14.15` | Board-agnostic engine and interface refinements | Published release covering the manifest-driven side controls, sequential board-package loader, removal of remaining A600-specific engine/CSS coupling, optional data-quality links, logo and interface refinements, and pad tooltip regression coverage. The release notes confirm that A600 artwork and connectivity data were unchanged. |
| `v0.15.00` | Amiga 1200 Goodness | Published release adding the Amiga 1200 Rev 1D.1 as the second supported offline board, including board-specific source provenance, multi-board selection and per-board view persistence, versioned browser storage, A1200 P1 connector hover and CN15 large-net hover responsiveness. |
| `v0.16.00` | Five-board Workbench release | Published 2026-12-15. Adds CD32 Rev 3, CD32 Rev 4.1 and A500 Rev 8A alongside A600 Rev 2A and A1200 Rev 1D.1; rebrands the application as Amiga PCB Workbench; includes board-specific connector hover, source provenance, reproducible package builders and data-quality validation. |
| `v0.17.00` | A2000 Rev 6A - The first big boy! | Published 2026-12-16. Adds the Amiga 2000 Rev 6A as the sixth bundled board, with provenance, a reproducible builder, data-quality report and connector-hover regression. Known issues #63 and #64. |
| `v0.17.01` | Flipping marvellous | Published 2026-12-16. Fix release. The Bottom view shows the board flipped side to side, as it looks turned over on the bench (#44); reopening a board shows its saved side (#66). Known issues #63, #64, #65, #70, #71 and #73. |
| `v0.17.02` | Planes, pins and plumbing | Published 2026-12-18. Ground and power nets on the A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1 are selected whole as plane nets (#56, #81, #89), and the A1200 `LINE1345` catch-all is no longer one net (#82). The pad tooltip shows the pin function or part value (#59); the app version is shown beside the logo (#116); the A2000 is relabelled Amiga 2000 Remake Rev 1.7 (#80); the A600 label is fixed (#106); the release ZIP holds only the files the app needs (#48). Known issues #63, #64, #65, #70, #71, #73 and #122. |
| `v0.18.00` | Keys, polish and padlocks | Published 2026-12-21. A refreshed interface: compact icon toolbar, Settings menu, whole-application fullscreen and one side control (#140, #142); keyboard shortcuts and keyboard choice of search results (#93, #124); a favicon (#137). The A2000 Remake no longer shows its hidden side's silkscreen (#63), every board has an even zoomed-out margin (#64), and the packaged README works offline (#122). Security: board source text escaped (#129), corrupt saved settings no longer stop startup (#130), SVG artwork validated for active content, CI dependencies pinned (#131) and Dependabot configured (#132). Known issues #65, #70, #71 and #73. |
| `v0.19.00` (in preparation) | Insert Disk 2 (or just visit the website) | The first release with a website version, built from the same source as the offline ZIP (#149) and published to `amigapcbworkbench.app` (#151); the app detects whether it is online or offline (#148), and `main` is published to a development site (#150). Security: every page has a content security policy (#149). README screenshots retaken (#162). Known issues #65, #70, #71 and #73. Not published yet. |

## Experimental WebGL branch

The two snapshots below were placed on `experiment/webgl-poc`, branched from the v0.14.0 board-agnostic SVG baseline. That branch no longer exists, so their code and reports are no longer in the repository; their source archives are listed in [`ARCHIVE_INVENTORY.csv`](ARCHIVE_INVENTORY.csv) (see [the reconstruction notes](RECONSTRUCTION_NOTES.md)). They were **not** in the mainline and must not be treated as the current renderer.

- `webgl-poc/v0.14.0`: optional WebGL 1 textured-artwork proof of concept. The SVG DOM remained as the interaction/hit-test and vector-highlight layer; an SVG fallback was retained if WebGL was unavailable or failed.
- `webgl-poc/v0.14.1`: corrected the blank WebGL board under `file://` when browser policy restricted CSSOM access to local linked stylesheets. The POC copied artwork styles into its texture snapshot rather than scraping stylesheet CSSOM.

No WebGL renderer was adopted into the main application.

## Notes on status and testing

- v0.8 modular, v0.13 series, v0.14.0 and several later incremental builds were explicitly described in their archives as development/test builds. Tags record available snapshots, not an assertion that every one was a fully promoted public release.
- Testing claims must be read with their accompanying report and limitations. Several historical browser tests used in-memory Chromium pages because the test environment blocked direct `file://` navigation. Do not describe those as native local-file launch tests.
- The v0.14.13 regression harness uses a lightweight simulated DOM. It validates application interaction logic and update scheduling, not actual GPU rendering or frame rate.
- The latest published numbered release is defined by the `v0.18.00` tag. The v0.19.00 entry above describes a release in preparation until its tag and GitHub Release are published. Current development behaviour is defined by `main`; it must not be confused with the contents of an earlier release archive.
