# Licences of the code, board data and source files

What each part of this project comes from, on what terms it is shared, and the evidence. The owner's decisions are on [#60](https://github.com/MrClump/Amiga-PCB-Workbench/issues/60). All entries were checked on 24 December 2026, except the ReAmiga 4000CR's, on 27 December 2026. This is not legal advice.

**No new board or outside source is merged until it has a row here.** `docs/testing/licences_test.js` fails if a registered board has none.

## Application

| Part | Licence | Notice |
|---|---|---|
| Program code, including the code in each `adapter.js`, build scripts and tests | GPL-3.0-or-later | `LICENSE`, `licenses/application/` |
| Project documentation | GPL-3.0-or-later | as above |
| Pictures of a board, including those in the README | that board's terms, below | that board's notice |
| The walkthrough's recorded voice, `tour-slides/` | made with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad (model licensed Apache-2.0; its model card, read 2026-12-30, states no terms for the sound it makes) | `licenses/application/NOTICE.txt` |
| Amiga and Commodore names, logos and other marks, including the Boing Ball | none granted | `licenses/application/NOTICE.txt` |

An `adapter.js` can hold board data as well as code. The data in it keeps the board's terms.

### Where the board data is changed

This does not alter which licence applies: CC BY-SA 4.0 covers unmodified copies as well as changed ones, and asks for changes to be stated. For the eight Commodore boards:

| Stage | What changes |
|---|---|
| Source archives | Nothing. They are used unmodified, and the builders check their checksums. |
| Builders, writing `data/<board-id>/` | The format. Broken artwork is repaired, some connector contacts and click targets are drawn, and missing parts are added to the component list. |
| `adapter.js`, when a board loads | Some pads are shown on another net or as not connected, and pieces of ground and power nets are joined. The pad records keep the source's own line. |
| The application, when a board is shown | Some inner-layer artwork is hidden, and the user chooses the colours. |

## Boards

| Board | ID | Sources | Notice |
|---|---|---|---|
| Amiga 500 Rev 8A | `a500-rev8a` | Chris, benur75 | `licenses/commodore-boards/` |
| Amiga 600 Rev 2A | `a600-rev2a` | Chris, benur75 | `licenses/commodore-boards/` |
| Amiga 1200 Rev 1D.1 | `a1200-rev1d1` | Chris, benur75, Locator2 (some ground and power connections) | `licenses/commodore-boards/` |
| Amiga 1200 Rev 2B | `a1200-rev2b` | Chris, benur75, Locator2 (evidence) | `licenses/commodore-boards/` |
| Amiga 2000 Remake Rev 1.7 | `a2000-rev6a` | Floppie209, benur75 | `licenses/a2000-rev6a/` |
| Amiga 2000 EATX Rev 3.1 | `a2000-eatx-r31` | jasonsbeer | `licenses/a2000-eatx-r31/` |
| Amiga 4000D Rev 2 | `a4000d-rev2` | Chris, benur75, aliastra (inner planes), Locator2 (check only) | `licenses/commodore-boards/` |
| Amiga 4000T Rev 4 | `a4000t-rev4` | Chris, benur75, Locator2 (evidence) | `licenses/commodore-boards/` |
| ReAmiga 4000CR | `reamiga-4000cr` | John Hertell and Róbert Tihanyi; Chris, benur75 (pin names and 19 signal names); chip datasheets, amigawiki.org's schematic and nerdone.it (pin names only) | `licenses/reamiga-4000cr/` |
| CD32 Rev 3 | `cd32-rev3` | Chris, benur75, Locator2 (plane nets) | `licenses/commodore-boards/` |
| CD32 Rev 4.1 | `cd32-rev4-1` | Chris, benur75, Locator2 (plane nets) | `licenses/commodore-boards/` |

## Sources

| Source | Terms | Evidence |
|---|---|---|
| **Chris (Scrat)**, Amiga PCB Explorer (amigapcb.org), published by Stefan Skotte in [stefanskotte/amigapcb-data](https://github.com/stefanskotte/amigapcb-data) | CC BY-SA 4.0 | `LICENSE` and README at `c1e6d800eb0974feca70a45a721eebae184ade7b`. The [comparison on #60](https://github.com/MrClump/Amiga-PCB-Workbench/issues/60#issuecomment-8041711044) shows that our artwork is the same data. |
| **benur75**, [Amiga-PCB-explorer-Custom](https://github.com/benur75/Amiga-PCB-explorer-Custom) | No licence file. The ReadMe says "You can use it, improve it, change it." | ReadMe at `99438780fec17db029e924e88ed57f86008120b5`. All nine archives we use have the same Git blob hashes as the files in its `db/` folder. |
| **Floppie209**, [Amiga2000-remake](https://github.com/Floppie209/Amiga2000-remake) | CC0 1.0 | `LICENSE` at `25b3270bd8dbb06ab34206df5b2986971b86b263` |
| **jasonsbeer**, [Amiga-2000-EATX](https://github.com/jasonsbeer/Amiga-2000-EATX) | GPL-3.0 | Repository at `dfde4574396919e9cc51f5079ef054e4de3b9a07`; [#166](https://github.com/MrClump/Amiga-PCB-Workbench/issues/166) |
| **John Hertell and Róbert Tihanyi**, [ReAmiga 4000CR](https://www.reamiga.info/?page_id=165) | The designers' own terms, not a standard licence. Free to use. AmigaKit may not sell it; other companies must contact them first; selling on a hobby basis is allowed; changed versions must stay open. | `AboutThis.txt` in the download, kept in `licenses/reamiga-4000cr/`; [#287](https://github.com/MrClump/Amiga-PCB-Workbench/issues/287) |
| **John Hertell**, [Locator2](https://locator2.reamiga.info/) | Permission for use in this project. Not a published licence for others. | Private message to the owner, 16 December 2026 |
| **aliastra**, [Amiga-4000D-Rev-B](https://github.com/aliastra/Amiga-4000D-Rev-B) | No licence file | README at `df6ada53efd15d95348455ce8302b40092d0e4f1`: converted from amigapcb.org data |

`MrClump/Amiga-PCB-explorer-Custom` and `MrClump/Amiga-4000D-Rev-B`, which the builders and older notes name, are the owner's forks of the benur75 and aliastra repositories.

## Source files kept in the repository

None of these is in the application ZIP or on the website. They are kept because the builders and checks read them. The GPL does not cover them.

| Files in `docs/provenance/` | Source |
|---|---|
| `A500_REV8A.7z`, `A600_REV2A.7z`, `A1200_REV1D1.7z`, `A1200_REV2B.7z`, `A4000D_REV2.7z`, `A4000T_REV4.7z`, `CD32_REV3.7z`, `CD32_REV4_1.7z` | benur75, holding Chris's data |
| `A2000_REV6A.7z` | benur75, holding Floppie209's design |
| `A2000_EATX_R31.7z`, `A2000_EATX_R31_SILK_TEXT.json` | jasonsbeer |
| `REAMIGA_4000CR.zip` | John Hertell and Róbert Tihanyi |
| `a4000d-rev-b/` | aliastra, holding data from amigapcb.org |
| `locator2/` | John Hertell |

`Amiga-600-Rev-2A-master.zip`, from [aliastra/Amiga-600-Rev-2A](https://github.com/aliastra/Amiga-600-Rev-2A), was removed from `main` under #60, because nothing read it and it has no licence. It remains in the Git history. See [A600 provenance](SOURCE_DATA_PROVENANCE.md#early-gerberexcellon-source).

## Known uncertainties

- **Commodore's original designs.** None of these terms can grant rights in them. The owner accepted this and publishes the statement in the README. It affects every board except the EATX, which is a new design. The ReAmiga 4000CR is based on Commodore's Rev D CR board.
- **The agreement behind the CC BY-SA release has not been seen.** Stefan Skotte's README says he holds it. If the release is withdrawn or disputed, look at decision 1 on #60 again.
- **benur75, aliastra:** neither has been asked. If either objects, look at #60 again.
- **The A4000D plane files have not been compared with the CC BY-SA release**, which also has a Rev B board.
- **The EATX builder and adapter** were written after reading the contributor's AGPL-3.0 converter, so they are not a clean-room version ([#166](https://github.com/MrClump/Amiga-PCB-Workbench/issues/166)).
- **The ReAmiga 4000CR's terms are informal.** Its board data is kept apart from the GPL application, with its own notice, because the GPL does not allow a ban on one seller. The download's `Logic` files are not used or kept here: its text says they came from another project ([#287](https://github.com/MrClump/Amiga-PCB-Workbench/issues/287)).
- **Do not copy anything from [amigapcb/amigapcb-dist](https://github.com/amigapcb/amigapcb-dist)**, Chris's newer version. It is CC BY-NC-SA 4.0, which does not allow commercial use and conflicts with the terms here.
