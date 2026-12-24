# Locator2 snapshots

Unmodified, xz-compressed copies of [Locator2](https://locator2.reamiga.info/)'s `geometry` responses, used as a second source for the board data. Locator2 is John Hertell's net viewer; its server software is [ChuckyGang/Locator2](https://github.com/ChuckyGang/Locator2). Its connectivity covers every copper layer, including the inner ones.

- **Permission:** given by John Hertell on 16 December 2026 for use of Locator2's data in this project (see [CD32 Rev 3 provenance](../cd32-rev3.md)). It is not a published licence for others; see [the licence table](../LICENCES.md).
- **Endpoint:** `https://locator2.reamiga.info/api/boards/<slug>/geometry`. Each file is the server's JSON response, xz-compressed and otherwise unmodified.
- **Derived data:** Locator2's download notes say its files "may have been converted from other formats, redrawn or patched to make the nets come out right". Treat it as a second source, not a reference.
- **Network:** nothing here is fetched at build or run time. The application never reads these files.

| File | Workbench board | Fetched | Server `Last-Modified` | SHA-256 of JSON | SHA-256 of `.xz` | Read by |
|---|---|---|---|---|---|---|
| `a500-rev-8a.geometry.json.xz` | `a500-rev8a` | 18 December 2026 | Wed, 16 Dec 2026 20:20:59 GMT | `5ab8119538f718daabcb9837e14038b96e2b47d7837fc7292945cd48e8053250` | `ececa91d6d6ffc1ff83272ac7908d4212f148c134875fcaf5dbffd46c34ccc06` | audit |
| `a600-rev-2a.geometry.json.xz` | `a600-rev2a` | 18 December 2026 | Wed, 16 Dec 2026 20:21:27 GMT | `2a1d58890b4e8ffa605157b48d9338fabc1baf52d3b1ef89f72138aaf223622a` | `a887aae35e146d85163ff0727ce98267a9a5b623baded6d7bfb2cd6a3c97d969` | audit |
| `a1200-rev-1d1.geometry.json.xz` | `a1200-rev1d1` | 18 December 2026 | Wed, 16 Dec 2026 20:22:19 GMT | `f0e4e7079d12d4a8027272b132a8fb63dfc312cd11705070eb2a94101058f596` | `2e65e62a42c69bbfccc7b7fba552a1edbb55524d1335f1b4e12e9afcaca4db2a` | builder and audit |
| `a1200-rev-2b.geometry.json.xz` | `a1200-rev2b` | 24 December 2026, by the owner | not recorded | `b41081891ec456dcb5100123948d95872f0816b89b2c0d6c1e9d425998bfe834` | `7cbc03d01e9d48ef7d9c75dd36b8c263a48cde6bf3814f2b19f322bd759acccf` | builder and audit |
| `a4000d-rev-b.geometry.json.xz` | `a4000d-rev2` | 24 December 2026, by the owner | not recorded | `0f400052614ac0912e4a949b05fad3aee7acc166d61c7f050bbe99660e2ef838` | `1612c77ff13aa9ff44ddcd12e8e48fc32b9c421b5a898ee5d736be465b4e82c6` | builder and audit |
| `a4000t-rev-4.geometry.json.xz` | `a4000t-rev4` | 24 December 2026 | Fri, 18 Dec 2026 13:41:06 GMT | `39e43d13c7c28671b9087b47620976fe660cb76d92fd006613333ce85980b245` | `8a31c9585b7eabadb9a92d774b0c072d0f82fe6f6885758ac80c529450087dd7` | builder and audit |
| `cd32-rev-3.geometry.json.xz` | `cd32-rev3` | 17 December 2026 | Wed, 16 Dec 2026 20:25:15 GMT | `0e8091b296b855a60218400e3f8b26596da4f6cabd6b267cbe313e0b358e60b5` | `8e4b73733b8edc8c1c4ebabf6aa5bdf0548b43c2d687a288958d3e8cca3e04bd` | builder and audit |
| `cd32-rev-4-1.geometry.json.xz` | `cd32-rev4-1` | 17 December 2026 | Wed, 16 Dec 2026 20:25:50 GMT | `f39a182e809c1c6d847d663032c9bd7537a104913b558a139c2de01b35298027` | `c6255011a13f2433c159425b688a96512bf6c4628271fe4015744e1c4fb5c92e` | builder and audit |

- **CD32 snapshots:** `scripts/build_cd32_rev3.py` and `scripts/build_cd32_rev4_1.py` read them to build the plane nets. Their use is documented in the [CD32 Rev 3](../cd32-rev3.md) and [CD32 Rev 4.1](../cd32-rev4-1.md) provenance notes.
- **A1200 snapshot:** `scripts/build_a1200_rev1d1.py` also reads it, to place the 19 `LINE1345` catch-all vias that Locator2 puts on GND on the GROUND net (issue [#82](https://github.com/MrClump/Amiga-PCB-Workbench/issues/82)). Its use is documented in the [A1200 provenance](../A1200_REV1D1_SOURCE.md).
- **A1200 Rev 2B snapshot:** `scripts/build_a1200_rev2b.py` reads it to check the VCC net and every other net, and lists the expected differences. Its use is documented in the [A1200 Rev 2B provenance](../A1200_REV2B_SOURCE.md) (issue [#28](https://github.com/MrClump/Amiga-PCB-Workbench/issues/28)).
- **A4000D snapshot:** `scripts/build_a4000d_rev2.py` compares every net with it and lists the expected differences, but takes no net from it, because its ground plane was changed to follow our source. Its use is documented in the [A4000D Rev 2 provenance](../A4000D_REV2_SOURCE.md) (issue [#31](https://github.com/MrClump/Amiga-PCB-Workbench/issues/31)).
- **A4000T snapshot:** `scripts/build_a4000t_rev4.py` compares every net with it and lists the expected differences. It also shows unlisted ground copper on GROUND only where this snapshot has ground too. Its use is documented in the [A4000T Rev 4 provenance](../A4000T_REV4_SOURCE.md) (issue [#27](https://github.com/MrClump/Amiga-PCB-Workbench/issues/27)).
- **A500, A600 and A1200 snapshots:** `scripts/audit_locator2.py` reads them, for the [Locator2 audit](../../audits/locator2/README.md) (issue [#99](https://github.com/MrClump/Amiga-PCB-Workbench/issues/99)). They were first committed in `tmp/locator2-audit/` (PR #100) and moved here unmodified.
- **Every reader checks the hashes:** the builders check the JSON hash, and the audit script checks both.

## Not kept: the Amiga 2000 Remake

Locator2's `amiga-2000-remake` is the remake's Rev 1.8.5. The Workbench's `a2000-rev6a` is Rev 1.7, so the board is left out of the audit. Its snapshot was in `tmp/locator2-audit/` only as evidence for that decision. It was deleted with that folder and remains in the Git history (merge commit `f4baecc`, PR #100). The evidence is recorded on issue [#99](https://github.com/MrClump/Amiga-PCB-Workbench/issues/99).

## Reading a snapshot

```python
import json, lzma
data = json.loads(lzma.open("docs/provenance/locator2/a500-rev-8a.geometry.json.xz").read())
```

Units are millimetres. The top-level keys are:

- `unit`, `bbox`, `silk`, `protected` and `nets`;
- `layers`: each layer has `islands` of `{n: net, b: bbox, d: SVG path}`, `pads` of `[x, y, w, h, net]`, and `pp`;
- `holes`: `[x, y, diameter, net]`, where net 0 means no net;
- `outline`;
- `names`: net number to name, with alternative names in `alts`;
- `parts`;
- `components`: `n`, `v`, `p`, `s`, `b`, `pins` of `[x, y, pin]`, and `o`;
- `renamed`.
