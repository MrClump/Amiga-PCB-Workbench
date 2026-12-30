# A500 Rev 8A source provenance and audit

## Source identity

- Board selector identity intended by Issue #32: **Amiga 500 — Rev 8A**
- Supplied archive: `A500_REV8A.7z`
- Archive size: 1,608,618 bytes
- Archive SHA-256: `6de6a930f92b98f0bb12fcde189116d6356db7070e03593ea3bae183e2b3b898`
- Archive contents: one file, `A500_REV8A.sql`
- Extracted SQL size: 13,145,786 bytes
- SQL SHA-256: `c65b446884da8703dea4fc1eb207b4ae751ccfcfc1f935f26f96145e3a043fb5`
- Embedded SVG marker: `pcbrev="A500_REV8A"`
- SVG metadata dimensions: `xx="3080.5"`, `yy="2170.5"`
- Archive origin: `db/A500_REV8A.7z` in [benur75/Amiga-PCB-explorer-Custom](https://github.com/benur75/Amiga-PCB-explorer-Custom) at commit `99438780fec17db029e924e88ed57f86008120b5`. Established on 24 December 2026 (#60): the Git blob hashes match. The owner's copy was supplied without this information.
- Author and licence: the artwork is Chris's, from the original Amiga PCB Explorer, shared under CC BY-SA 4.0. The nets differ from Chris's published ones. benur75's additions have no formal licence. See [the licence table](LICENCES.md).

The archive and SQL checksums were independently recomputed from the supplied file. The original archive is preserved unchanged in the repository at `docs/provenance/A500_REV8A.7z` on the integration branch. Its Git blob SHA-1 is `fe10d97fc85999c2e95a2dde7f3494235843123c`, matching the supplied archive identity. The builder's default clean-checkout path therefore resolves to the committed source archive.

The SQL contains four tables: `COMPONENT`, `DATA_SVG`, `FULL_SET` and `LINE`. Artwork is embedded in `DATA_SVG`; the archive does not contain a separate SVG file.

## Dataset counts

| Source data | Count |
|---|---:|
| COMPONENT rows | 341 |
| FULL_SET pad/via rows | 5,875 |
| TOP pad/via rows | 2,951 |
| BOT pad/via rows | 2,924 |
| Via rows (`_NAME = Via`) | 1,718 |
| LINE rows | 491 |
| DATA_SVG rows | 70,709 |
| SVG elements with IDs | 70,675 |
| SVG click targets (`pads_click`) | 5,958 |

All component IDs, FULL_SET pad IDs and LINE IDs are unique. All 5,875 pad records refer to a LINE row. The SVG has no duplicate element IDs.

## Source audit findings

### SVG structure and conversion corrections

- The SVG root identifies itself as `A500_REV8A`. It has no explicit `viewBox` attribute; the dimensions are recorded in the source-specific `xx` and `yy` attributes.
- The SVG contains the shared artwork classes `draw`, `pads`, `pads_click`, `silk` and `hole`, but no `board` class. The package builder must add the `board` semantic class to the existing `pcb_board` frame group. This is a class annotation only; it must not create board-outline geometry.
- The source contains exactly one malformed attribute: `stroke-width="1""` on SVG element `57c81de27993bcab4e37a4f7e8e160ce`. The deterministic build may remove the single surplus quote in generated output. The original SQL/archive must remain unchanged.
- The `pcb_board` group contains a full-canvas `rect` with class `frame`. The source does not provide a separately identified closed physical board-perimeter path or a dedicated board-outline class. Do not treat the full-canvas frame rectangle as the physical PCB perimeter. No `viewportClip` polygon is approved from source inspection alone; board framing and off-perimeter artwork require visual/manual acceptance before a clip is introduced.
- The source does mark the board's corners ([#313](https://github.com/MrClump/Amiga-PCB-Workbench/issues/313)): 59 `path.marks` elements in `layer_all`, which no stylesheet rule draws, repeated as silk L-shapes in `layer_top`. At 14 corners two marks run along the two sides that meet there; two other thin marks form no corner and are not used. Joined up, they make the manifest's `boardEdge`, `M49.5 50 H2930.5 V1378.5 H1795.5 V2091 H49.5 V1852 H163.7 V1762.5 H49.5 V883.5 H163.7 V791 H49.5 Z`, which the owner approved for the board colour and **Fit board** only. Artwork is not clipped to it: mounting pads MT1 and MT2 reach 36 units below it, MT4 and MT5 18 units left of the inset left side, and the P1A connector's pads and fingers a few units past the left edge. The package smoke test checks every corner against the marks.
- The side groups present are `layer_top`, `layer_bot`, `layer_all`, `layer_XRT`, `layer_XRB`, `layer_CPT`, `layer_CPB`, `layer_CLT` and `layer_CLB`.
- All 64 elements of `layer_CPT` (32 `rect.pads` top edge-connector targets such as `click_TOP_CONNT05`, and their 32 `circle.pads_click` targets) carry an inline `style="visibility: visible; pointer-events: visible;"` in the source. Before [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63) this kept them drawn in the Bottom view, exactly over the bottom fingers; the viewer now hides everything inside a hidden side group. The source artwork is unchanged.

### Pads and SVG targets

- 39 FULL_SET pad IDs are absent from the source SVG: 38 records named P1B and one P9 record (`click_TOP_3300`).
- **P1B** ([#321](https://github.com/MrClump/Amiga-PCB-Workbench/issues/321)): FULL_SET calls its pads `click_BOT_CONNBnn`. The source SVG draws their shapes in the bottom group, `layer_CPB`, but names them `click_TOP_CONNBnn` and hides them with an inline `style="visibility: hidden; pointer-events: none;"`. The builder gives the 38 shapes the IDs of their pads and the inline style that P1A's shapes have. It renames a shape only if the pad's own LINE record lists it as bottom pad overlay (CPB): 37 do so by the SVG's name, and pin 22's (`LINE200`) by the pad's name, `click_BOT_CONNB22`. No pad record, net or position is changed. `qa.js` lists the renamed shapes in `p1bShapesRenamed`.
- **P1 pins with no record** ([#321](https://github.com/MrClump/Amiga-PCB-Workbench/issues/321)): the source draws all 86 fingers of the connector but has FULL_SET records for 70. The builder adds a record for each of the other 16, on the net of the copper drawn in the finger. Locator2 agrees on all 16. It has pads for pins 12, 20 and 86; for the other 13 it has no pad either, so `docs/audits/locator2/a500-rev8a.md` lists them as unmatched, but it lists the round end of each finger with its net. The added records are not source data; `qa.js` lists them in `addedFromArtwork`. The build stops if a finger's copper changes, or if the 86 pins are not all present.
  - **On GROUND** (`LINE1`): P1A pins 1, 3, 13, 25, 37, 49, 61, 73 and 85, and P1B pins 2, 4 and 12. Each finger is in the source's list for `LINE1`, and a `LINE1` track ends in it.
  - **P1B pin 86** is on D_5 (`LINE441`). Its finger, end pad, mask opening and click shape are all in the source's lists for `LINE441`, and a `LINE441` track ends in it.
  - **Not connected:** P1A pins 9 and 11, and P1B pin 20. The source lists their fingers on `LINE1`, but no track, via or other copper on that side touches them, and a finger has no hole. Locator2 has each on a net of its own. Their copper is moved from `LINE1` to a net of its own, for example `NULL_PAD:click_BOT_CONNB20`, as for the unconnected fingers of the Amiga 1200 Rev 2B.
  - **Shapes:** the source has hidden P1B shapes for pins 12, 20 and 86, which are shown and renamed as above. It has none for the other 13, so theirs are copies of the fingers' solder-mask openings, which every other finger's shape matches exactly.
- **Vias with no record** ([#321](https://github.com/MrClump/Amiga-PCB-Workbench/issues/321)): six vias have click shapes in the source but no FULL_SET record. The builder adds seven records, numbered as the source numbers its other vias, by the top shape. They are listed in `addedFromArtwork` under `vias`.
  - `#1063`, on both sides, is on `LINE62` (U9 pin 1): both its flashes are listed on that net only, and a `LINE62` track ends in it on the bottom.
  - The bottoms of `#3307` (JP3B pin 1), `#3306` (JP3 pin 1), `#3321` and `#3320` (JP10A pins 2 and 1) and `#3339` (JP11 pin 3) are on the net of the jumper pad on the top, which has the same drilled hole and does have a record.
  - Locator2 has all six as plated holes joining both sides. It keeps JP3 pin 1 apart from its top track, a difference that the audit already listed for the top pad.
  - Every other click shape without a record is the round end of a P1 finger, or one of 14 mounting and tooling holes, on each side.
- A second set of 43 small circles, `click_TOP_CONNB02C` to `click_TOP_CONNB86C`, has no pad records and is among the unmatched click targets below.
- **P9 pin 1, top** (`click_TOP_3300`, VCC): the source has its pad record, copper (`flash_TOP_3300`) and solder-mask opening (`flash_SMT_6808`) but no click target. It is a through-hole pad, and its bottom click target, `click_BOT_9797`, is over the same copper outline. The builder adds a copy of that shape to the top click group. It is also listed in `addedFromArtwork`.
- The source contains 154 `pads_click` elements with no matching FULL_SET row. Seven are the vias above, which have records in the package. Preserve the other 147 as artwork only; do not create pad, net or component records for them.
- The source `PAD_TOP` / `PAD_BOT` arrays contain only 33 unique references. They are not a complete mirror of FULL_SET. FULL_SET remains the source of canonical pad records; preserve the supplied arrays without fabricating coverage.

### Geometry and connectivity

- The LINE table contains 491 rows. LINE1 has 1,132 pad records, all labelled GROUND in the source; the board adapter may identify LINE1 as GROUND. This is an A500-specific source convention.
- 37 pad-bearing LINE records have no top- or bottom-copper strokes. They remain source limitations, not proof of physical opens.
- 77 geometry IDs are referenced by more than one LINE record. Preserve each source mapping and report the conflict. Do not merge the nets or silently reassign the geometry.
- One geometry reference is absent from the source SVG: `LINE200.CPB -> click_BOT_CONNB22`. It is the pad ID of P1B pin 22, so it resolves in the generated package now that P1B's shapes have their pads' IDs.
- One duplicate reference occurs within a source geometry array: `LINE303.flash_SMT`. A generated package may deduplicate this repeated element ID to avoid repeated rendering work, but must record the source duplicate in QA.
- No source component fingerprint mismatches were found for entries already present in COMPONENT.

### Component index gaps

The source COMPONENT index omits 29 names that occur in FULL_SET: MT1, MT2, MT4, MT5, MT6, MT7, P1A, P1B, V1–V20 and Y9. Any application-index supplements must be explicitly derived from consistent FULL_SET names, values and layers. Do not invent fingerprints. Y9 has a malformed source fingerprint value ending in an unmatched `)`; do not use it as an SVG fingerprint unless it is independently shown to resolve to valid SVG IDs.

## Adapter and interaction constraints

- Keep all source-schema handling in `data/a500-rev8a/adapter.js`; do not add A500-specific SQL or SVG-ID assumptions to `js/app.js`.
- Use the canonical geometry field names declared by the manifest and the existing six-script package contract.
- Map `TOP` and `BOT` to the board's actual side groups. P1A and P1B are ordinary pads, so neither needs a `hoverablePadGeometry` signature.
- Preserve shared geometry conflicts and missing pad targets in QA. A warning describes source data, not physical electrical continuity or a board fault.
- Board switching and saved-view isolation are shared application behaviours; verify them with the existing board-switch regression and new A500 coverage.

## Reproducible package generation

The reproducible builder is `scripts/build_a500_rev8a.py`. It accepts the committed archive by default or an already-extracted SQL dump via `--sql`, verifies the recorded SHA-256 hashes, validates the embedded revision marker, applies only the documented SVG attribute repair, `pcb_board` class annotation, P1B shape names, the pins listed in `addedFromArtwork` and the corrections listed in `padCorrections`, and generates the six classic scripts under `data/a500-rev8a/`. The original archive is committed unchanged at `docs/provenance/A500_REV8A.7z`.

The package is registered as `a500-rev8a`. Pull-request CI builds it from the committed archive, fails if the rebuild differs from the committed package, and runs the board-specific smoke test and shared regression suite. The absence of an explicit physical perimeter remains a limitation for manual review; no viewport clip is inferred.
