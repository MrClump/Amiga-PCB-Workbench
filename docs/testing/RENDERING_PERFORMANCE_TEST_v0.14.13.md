# SVG rendering performance test — v0.14.13 (experimental)

## Purpose

Evaluate low-risk changes to the existing SVG rendering pipeline without changing the application's appearance when the viewport is stationary. This is an isolated test branch based on the v0.14.12 release. It has not been merged into the main development project.

## Changes under test

### 1. Coalesce continuous viewport updates

Wheel zoom, mouse/touch drag-pan and two-finger pinch now schedule SVG `viewBox` writes through `requestAnimationFrame`. Multiple input events received before the next animation frame update the working viewBox state, but only one DOM attribute write is scheduled for that frame.

Discrete actions remain immediate: Fit board, toolbar zoom, pad centring and connected-pad navigation continue to use the immediate update path. An immediate update cancels any queued frame so a stale queued write cannot overwrite it.

### 2. Simplify effects only while moving

During wheel zoom, drag-pan or pinch movement, the SVG receives a temporary `viewport-moving` class. While that class is present, CSS suppresses:

- Drop-shadow filters on selected and hovered nets.
- Drop-shadow filters on opposite-side GND ghost geometry.
- The origin pad/trace pulse animation and its associated filter.

The existing trace/pad colours, fills, strokes, line widths, opacities and geometry are not changed by these rules. The class is removed 140 ms after the last movement event, restoring the existing static effects.

No geometry is hidden or rasterised. No change was made to net selection, connected-pad indexing, pad/trace data, or the SVG artwork.

## Regression testing

### Randomised interaction rounds

A deterministic seed (`0xA6002026`) was used for 2,000 rounds against the experimental branch and separately against the v0.14.12 baseline.

| Check | Experimental branch | v0.14.12 baseline |
|---|---:|---:|
| Random pad selections | 1,464 | 1,464 |
| Random copper-track selections | 536 | 536 |
| Selection clear cycles | 2,000 | 2,000 |
| Connected-pad centring checks | 274 | 274 |
| Distinct pad IDs sampled | 1,301 | 1,301 |
| Distinct copper object IDs sampled | 527 | 527 |

All checks passed on both versions. Selection state, originating-element indication, clear-button state and preservation of zoom during connected-pad centring were checked during the rounds.

### Exhaustive trace-record sweep

The experimental branch was additionally tested against all 660 trace records. Each net was selected, every geometry reference expected from its related trace records was checked for the selected class, and the selection was cleared again.

- Trace records exercised: **660 / 660**.
- Geometry references checked during the sweep: **40,951** (counting repeated references across nets).
- Large GND and companion/alias cases were explicitly included.

The board artwork was parsed as XML and independently checked against the connectivity data:

- SVG elements: **43,791**.
- SVG elements with IDs: **43,790**.
- Unique trace-geometry IDs referenced by trace data: **28,003**; all were present in the SVG.
- Pad IDs referenced by pad data: **5,844**; all were present in the SVG.

### Viewport update scheduling

The harness drove event-handler bursts through a controlled animation-frame queue:

| Input burst | v0.14.12 baseline | v0.14.13 test branch |
|---|---:|---:|
| 100 wheel events | 100 immediate writes | 1 scheduled write |
| 80 drag-move events | 80 immediate writes | 1 scheduled write |
| 40 pinch-move events | 40 immediate writes | 1 scheduled write |

Toolbar zoom and Fit board were separately checked to remain immediate. The `viewport-moving` class was checked for activation during movement and removal after the idle timeout.

## Test method and limitations

The interaction regression harness runs the actual application JavaScript and board adapter under Node.js with a lightweight simulated DOM. It checks selection state, class mutations, connected-pad centring, viewBox values and event scheduling. The exhaustive SVG-ID integrity check parses the actual embedded SVG markup.

This environment's Chromium process blocked local navigation, so a real browser rendering run and screenshot comparison could not be completed here. Consequently:

- The tests establish that the intended event coalescing is implemented and that the exercised interaction logic remains consistent with the baseline.
- They do **not** establish a measured FPS improvement or prove that the CSS filter change improves every browser/GPU combination.
- The claim that stationary appearance is unchanged is supported by the narrowly scoped CSS rules (which only apply while `viewport-moving` is present), not by a pixel-difference screenshot test.
- Desktop and Android tablet testing by the user remains necessary before considering adoption.

## Overall result

**Automated interaction tests: PASS.**

**Actual rendering performance: NOT MEASURED.** The package is a test candidate for real-device comparison, not a proven performance release.
