# Temporary: Locator2 snapshots for the board-data audit

**This folder is temporary. Delete it when the audit in [#99](https://github.com/MrClump/Amiga-PCB-Workbench/issues/99) is complete.** Any snapshot the finished audit keeps moves to `docs/provenance/locator2/` with a proper provenance record.

These files are here so the audit can run without network access to Locator2, for example in a cloud session. Nothing in the application, the builders or the tests reads them.

## Source

- **Site:** [Locator2](https://locator2.reamiga.info/), John Hertell's net viewer. Server software: [ChuckyGang/Locator2](https://github.com/ChuckyGang/Locator2).
- **Permission:** given by John Hertell on 16 December 2026 for use of Locator2's data in this project (see `docs/provenance/cd32-rev3.md`).
- **Endpoint:** `https://locator2.reamiga.info/api/boards/<slug>/geometry`, fetched 18 December 2026.
- Each file is the server's JSON response, xz-compressed and otherwise unmodified.

| File | Workbench board | Server `Last-Modified` | JSON bytes | SHA-256 of JSON | SHA-256 of `.xz` |
|---|---|---|---|---|---|
| `a500-rev-8a.geometry.json.xz` | `a500-rev8a` | Wed, 16 Dec 2026 20:20:59 GMT | 8,698,834 | `5ab8119538f718daabcb9837e14038b96e2b47d7837fc7292945cd48e8053250` | `ececa91d6d6ffc1ff83272ac7908d4212f148c134875fcaf5dbffd46c34ccc06` |
| `a600-rev-2a.geometry.json.xz` | `a600-rev2a` | Wed, 16 Dec 2026 20:21:27 GMT | 11,330,873 | `2a1d58890b4e8ffa605157b48d9338fabc1baf52d3b1ef89f72138aaf223622a` | `a887aae35e146d85163ff0727ce98267a9a5b623baded6d7bfb2cd6a3c97d969` |
| `a1200-rev-1d1.geometry.json.xz` | `a1200-rev1d1` | Wed, 16 Dec 2026 20:22:19 GMT | 14,576,914 | `f0e4e7079d12d4a8027272b132a8fb63dfc312cd11705070eb2a94101058f596` | `2e65e62a42c69bbfccc7b7fba552a1edbb55524d1335f1b4e12e9afcaca4db2a` |
| `amiga-2000-remake.geometry.json.xz` | none: Locator2 has Rev 1.8.5, the Workbench has Rev 1.7 (see below) | Tue, 15 Dec 2026 22:48:08 GMT | 15,577,735 | `24b8222510350c46ca84af7b133de65e8a7f3a9897d42cda3bb9837f689143b5` | `446674eb42b9d51b428ce477221277ff9d736e60826d48c26808a5045ba52e09` |

The CD32 Rev 3 and Rev 4.1 snapshots are already committed in `docs/provenance/locator2/` and are not repeated here.

## A2000 revision

**Settled on 18 December 2026: Locator2's `amiga-2000-remake` is the remake's Rev 1.8.5, not the Workbench's Rev 1.7.** The evidence:

- **Upstream README:** [Floppie209/Amiga2000-remake](https://github.com/Floppie209/Amiga2000-remake), which Locator2 links to, says John Hertell made a locator for version 1.8.5 of the board.
- **Download bundle:** the source files in Locator2's bundle (`/api/boards/amiga-2000-remake/download`, fetched 18 December 2026, not committed) are named `Amiga2000rev6.2.incl.mods.rev-1.8.5_*`.
- **The data agrees with the upstream change history:**
  - Rev 1.7.5 changed the battery to a coin cell and added diode D803. Locator2 has `BT800` "3V Battery" and `D803` 1N4148. The Workbench has `BT800` "battery", no D803, and jumper `J102`, which Locator2 lacks. None of the Workbench's BT800 and J102 pad positions has a Locator2 hole, and none of Locator2's BT800 and D803 hole positions has a Workbench target.
  - Rev 1.8.5 added SMD LEDs with resistors. Locator2 has `D301`, `D402` and `D403` (SMD LEDs) and `R402`/`R403`. The Workbench has none of them.
  - Rev 1.8 and Rev 1.8.5 widened the +5V, +12V and −12V traces. That changes copper but not holes.
- **Holes:** after a pad-to-hole fit (0.133334 mm per SVG unit, median residual 0.011 mm), 5,120 of the Workbench's 5,128 top-side pad and via targets land within 0.25 mm of a Locator2 hole, 5,116 within 0.05 mm. Of Locator2's 5,136 holes, 17 have no Workbench target: 10 mounting holes, BT800 and D803 (3), and 4 vias. So the two revisions share almost all of their drilling but are not the same board.

Following #99, the A2000 is left out of the comparison. Comparing the two revisions with these differences accounted for would be a separate owner decision. This snapshot stays here only as evidence and is deleted with the folder.

## Reading a snapshot

```python
import json, lzma
data = json.loads(lzma.open("tmp/locator2-audit/a500-rev-8a.geometry.json.xz").read())
```

Units are millimetres. The top-level keys are `unit`, `bbox`, `silk`, `protected`, `nets`, `layers` (each with `islands` of `{n: net, b: bbox, d: SVG path}`, `pads` of `[x, y, w, h, net]` and `pp`), `holes`, `outline`, `names` (net number to name), `alts`, `parts`, `components` (`n`, `v`, `p`, `s`, `b`, `pins` of `[x, y, pin]`, `o`) and `renamed`.
