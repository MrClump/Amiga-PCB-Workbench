# Amiga PCB Workbench — Changelog

## Unreleased

### Changes
- New board: **Amiga 2000 EATX Rev 3.1**, jasonsbeer's open-source EATX motherboard ([#166](https://github.com/MrClump/Amiga-PCB-Workbench/issues/166)). It is the first board with its inner copper layers: the side control steps through Top, Inner 1, Inner 2 and Bottom, and shows the number of the inner layer in view. Ground and power planes are drawn, and clicking one selects its net. The connection details say where a solder jumper is bridged on the board. The board data is licensed under GPL-3.0; its licence is in the new `licenses/` folder. Thanks to the user who suggested the board and supplied the source.
- **Show opposite** can now follow the board: on the Amiga 2000 EATX, Top and Bottom show each other's copper, and the inner layers show both faces ([#166](https://github.com/MrClump/Amiga-PCB-Workbench/issues/166)). The other boards are unchanged.
- The website's Settings menu has a **Report an issue** link, under **GitHub project** ([#183](https://github.com/MrClump/Amiga-PCB-Workbench/issues/183)). It opens a new, blank issue on GitHub in a new tab; GitHub asks anyone who is not signed in to sign in first. It is on both the public and the development website. The development site's menu now scrolls when it is taller than the screen, as the public site's already did. The offline app has neither the link nor its code.
- The website now helps search engines find it ([#182](https://github.com/MrClump/Amiga-PCB-Workbench/issues/182)). Its home page gives a short description and its main address, and the site has a small `sitemap.xml`. The development site and the public site's `pages.dev` copy ask search engines to leave them out. The offline app has none of this.
- The data-quality report, the README and the changelog now open in a window over the app, like the Keyboard shortcuts window, instead of in a separate tab ([#164](https://github.com/MrClump/Amiga-PCB-Workbench/issues/164)). The close cross, Esc or a click outside closes the window, and the board's view and selection stay as they were. **View details in data quality report** still opens the report at the selected net's row. The README and changelog are now shown formatted, with the README's pictures. This is in both the website and the offline app.
- The five separate `data-quality*.html` pages are gone, and with them the "Back to PCB Explorer" link, which used the app's old name ([#164](https://github.com/MrClump/Amiga-PCB-Workbench/issues/164)). Bookmarks to those pages no longer work.
- Dragging and zooming are much smoother, most of all on phones and tablets ([#189](https://github.com/MrClump/Amiga-PCB-Workbench/issues/189)). The app now draws the board as a picture, on a canvas, instead of leaving the browser to paint tens of thousands of separate shapes. On an Android phone in Firefox, dragging the Amiga 1200 went from about 7 to over 100 frames a second. The boards look the same, except that a selected net has one glow round the whole of it instead of one round each track. This is in both the website and the offline app.
- **Settings** has a new **Accelerated rendering** tick box, ticked to begin with ([#189](https://github.com/MrClump/Amiga-PCB-Workbench/issues/189)). Untick it to draw the board the old way, for example if part of a board looks wrong. The page reloads, your place on the board is kept, and the choice is remembered. If the new drawing cannot be used, the app goes back to the old way by itself and says so. While the new drawing settles in, small text at the foot of the menu says which is in use, and why.
- Add `?benchmark` to the end of the app's address to time the drawing on your own device ([#189](https://github.com/MrClump/Amiga-PCB-Workbench/issues/189)). A small panel measures dragging, zooming and selecting on the board in view, and can switch between the old and new drawing to compare them. It does not change your settings, and the results are not sent anywhere. This is in both the website and the offline app.

### Fixes
- The Amiga 500's Settings menu no longer shows a **Data quality report** item ([#164](https://github.com/MrClump/Amiga-PCB-Workbench/issues/164)). The board has no report, and the item opened the Amiga 600's.
- Zooming and dragging now follow the pointer when there are black margins beside the board, for example straight after **Fit** ([#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73)). The point under the mouse pointer, or midway between two fingers, used to slide away as you zoomed, and the board lagged behind a drag. This is on every board, in both the website and the offline app.
- Toolbar controls that do not fit on one row now wrap to the right instead of the left, and stay side by side ([#194](https://github.com/MrClump/Amiga-PCB-Workbench/issues/194)). On many phones held upright, the **Settings** menu opened mostly off the left edge of the screen; its whole width is now on screen. On phones and tablets held upright the icons, colour menu and **Settings** sit together at the right. The toolbar is unchanged where it fits on one row. This is in both the website and the offline app.
- Zooming out now stops when the whole board is in view, as after **Fit** ([#197](https://github.com/MrClump/Amiga-PCB-Workbench/issues/197)). It used to go on until the board was tiny. If the board is off to one side it comes back to the middle as you zoom out. A view saved with a tiny board opens fitted.
- Changing the size of the window no longer changes the zoom ([#197](https://github.com/MrClump/Amiga-PCB-Workbench/issues/197)). When you resize the window or turn a phone or tablet, the board stays the same size on screen, with the same point in the middle. Use **Fit** to fit it to the new size. Going fullscreen, or hiding or resizing the connection details, still makes a fitted board fill the space; if you have zoomed in, your place is kept. Both changes are on every board, in both the website and the offline app.

### Tests
- The Amiga 600 Rev 2A package can now be rebuilt from its original source archive, and `npm run test:core` checks that the result matches the committed files ([#98](https://github.com/MrClump/Amiga-PCB-Workbench/issues/98)). The board's data is unchanged.
- New `limits` browser checks of the zoom-out limit, and of the zoom when the window changes size, on every board ([#197](https://github.com/MrClump/Amiga-PCB-Workbench/issues/197)).
- The browser checks of the boards now run with the new drawing, and CI runs them again with **Accelerated rendering** off ([#189](https://github.com/MrClump/Amiga-PCB-Workbench/issues/189)). A new `rendering` check covers the tick box: its default, saving, keyboard and touch use, browsers with no storage, and **Reset view settings**.
- New `canvas-1` to `canvas-4` browser checks compare canvas drawing with the usual drawing on every board ([#189](https://github.com/MrClump/Amiga-PCB-Workbench/issues/189)): the picture, the pad or track under the pointer, selections, movement, and the return to the usual drawing when canvas drawing fails.
- New `pointer` browser checks that wheel zoom, drag and pinch keep the board under the pointer on every board, starting from the fitted view ([#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73)).
- New checks for the Amiga 2000 EATX ([#166](https://github.com/MrClump/Amiga-PCB-Workbench/issues/166)): a package check, and a browser check of its four views and all 4,715 connector pad records. CI rebuilds its package from the source board file. The all-board side check now accepts boards with inner layers.
- New `reading` browser checks for the report, README and changelog window on every board, and `documents` checks that the README and changelog shown in the app match the files and contain only safe markup ([#164](https://github.com/MrClump/Amiga-PCB-Workbench/issues/164)).
- The `distributions` checks cover the new link ([#183](https://github.com/MrClump/Amiga-PCB-Workbench/issues/183)): its place and address on both websites, its absence on `localhost`, and that every item in each website's menu can be reached on a phone, upright and sideways.
- The `distributions` checks cover the website's description, main address and sitemap, and the development build's request to be left out of search results ([#182](https://github.com/MrClump/Amiga-PCB-Workbench/issues/182)).
- The `ui` checks now cover the wrapped toolbar and the sides of the open **Settings** menu at nine window sizes ([#194](https://github.com/MrClump/Amiga-PCB-Workbench/issues/194)).

## v0.19.00 — Insert Disk 2 (or just visit the website)

Published 2026-12-22.

### Changes
- The app now works out at every startup whether it is online or offline ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)). It is online only at the two approved website addresses, which are listed in the new `js/site-config.js`; opened from disk, on `localhost` or anywhere else it is offline. The new `js/environment.js` sets the one flag, using only the page's address: nothing stored, no URL parameter and no network request. Code for the website only now has its own folder, `online-only/`, which is not in the offline ZIP; it holds no features yet. Nothing visible changes. For anyone hosting their own copy, see [online/offline configuration](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/development/ONLINE_OFFLINE_CONFIGURATION.md).
- The website version can now be built from the same source as the offline ZIP, with `scripts/build_online.js` ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)). It holds the same files plus `online-only/`; only one line of `index.html` differs. The ZIP build now checks its result against the source and leaves no ZIP behind if it fails.
- The development site, `dev.amigapcbworkbench.app`, is now built from `main` as the website version, instead of being a copy of the whole repository ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)). Its Settings menu starts with a notice that the site is for testing and that features may be incomplete, experimental or change without notice. The offline app does not show the notice and does not contain its code; `js/site-config.js` gains one setting that names the development site.
- Each release is now also published as a website, `amigapcbworkbench.app` ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)). This is the first release made for it; the address is connected after the release is published. The website's Settings menu has **Download offline version** and **Release notes** links for the version it is running, and a notice that it counts visits with Cloudflare Web Analytics, without cookies. Both websites also get a proper page for addresses that do not exist. The offline app has none of this, and still contacts nothing.

### Security
- The website version's rule for what a page may load now also allows Cloudflare Web Analytics ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)). The offline app's rule is unchanged and allows only its own files.
- The app and its data-quality pages now tell the browser to load only the app's own files ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)). If malicious content ever got into a page, the browser would refuse to run scripts added to it or to fetch anything from another address. Nothing looks different, links still work, and the app still opens from disk with no network.

### Tests
- New checks for which releases may be published to the public website, and for the safety rules of the workflow that does it ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)). The `distributions` checks cover the public site's links and notice, its not-found page, and the app with analytics allowed and blocked.
- The `environment` and `distributions` checks cover the development notice ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)): it appears at the development address only, never at the public address, on `localhost` or in the offline ZIP.
- New `distributions` checks build both versions and test the results, without a browser and in real browsers ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)).
- New `environment` checks for the online/offline flag ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)), without a browser and in real browsers.
- The wheel-zoom step of the mirrored bottom-side regression (`mirror`) no longer depends on fixed pauses ([#157](https://github.com/MrClump/Amiga-PCB-Workbench/issues/157)). It sent three wheel ticks 60 ms apart and checked the zoom 150 ms later; in Firefox CI one tick sometimes had not taken effect by then. After each tick the step now waits until the board view has received the wheel event and has zoomed by one step. If a tick never reaches the board view, or reaches it without zooming the view, the step fails with a message saying which, so a real problem in Loupe's wheel handling is not hidden. The tolerance is unchanged and the app is unchanged.
- Pull request checks are faster, with the same coverage of the version under test. The browser tests move from `ci.yml` to their own workflow, `browser-tests.yml`, where the issue #140 sheet walk and the CD32 tests in Firefox have jobs of their own; the walk no longer repeats its checks on the published v0.17.02, using a new `--current-only` option. The CD32 build workflows no longer repeat the core suite, nor Rev 4.1 its browser test. A new push cancels the pull request's outdated runs, and pull requests that change only documentation skip the browser tests and board builds.
- Every CI job now stops after 15 minutes. A browser install that hung could otherwise have held a run open until GitHub's six-hour default.

### Known issues
- [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71) Some areas of the A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1 boards render black instead of the board colour. A fix is in review (PR #120) and is not in this release.
- [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73) Wheel zoom, pinch and drag-pan drift when the board view has blank margins, for example right after Fit board.
- [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70) Selecting the ground net or another large net is slow.

## v0.18.00 — Keys, polish and padlocks

Published 2026-12-21.

### Changes
- Search results can be chosen with the keyboard ([#93](https://github.com/MrClump/Amiga-PCB-Workbench/issues/93)). **↓** and **↑** move a highlight through the results while the cursor stays in the search box; the highlighted result scrolls into view in a long list. **Enter** selects the highlighted result exactly as a click does, or the only result when there is one; with several results and none highlighted it does nothing. After a pick, by Enter or by click, the cursor leaves the search box and the search text stays. The search box and results are marked up as a combobox and listbox, so screen readers announce the highlighted result.
- Loupe has keyboard shortcuts ([#124](https://github.com/MrClump/Amiga-PCB-Workbench/issues/124)): **Space** switches side, **F** fits the board, **+** and **−** zoom, **Esc** clears the selection, **/** goes to the search box and **?** shows the shortcuts. Each one presses its toolbar button, so it behaves exactly like a click. They do nothing while the search box, the board menu or the colour menu has the cursor, or with Ctrl, Alt or Cmd held; on a focused button or checkbox Space presses that control, as before, and the other keys still work. Space does not scroll the page. Esc that closes the Settings menu does not also clear the selection. The toolbar tooltips name their keys (for example **Fit board (F)**), the search box placeholder mentions **/**, and **Settings → Keyboard shortcuts** opens a panel listing every key, including the search keys; it closes with Esc, its close button or a click outside and returns focus. The tooltips and the panel come from one list in the new `js/keyboard.js`. Since #140 moved the header links into the Settings menu, the shortcuts panel is a Settings menu item rather than a header icon, and #124's header-icon changes are not needed.
- The application interface is refreshed ([#140](https://github.com/MrClump/Amiga-PCB-Workbench/issues/140)): a compact icon-led toolbar, whole-application fullscreen, Settings menu, and consolidated connection panel. The toolbar-collapse control and duplicate board-version badge are removed; connection-panel collapse and resizing remain. The Top and Bottom buttons are now one side control, which follows the side in view however it changes. The statistics line under the toolbar is removed; a message line appears there only to report a startup error or limited browser storage. The logo fills the toolbar's height and is centred on phone-width windows; between about 960 and 1090 pixels wide it shrinks with the window, never below its earlier size, so the controls stay on one row. The board menu is 20% wider on wide windows, and wider still where the system's font needs it, so long board names such as Amiga 2000 Remake — Rev 1.7 are not cut off. On a short landscape screen, such as a phone held sideways (up to 900 pixels wide and 500 tall), the connection panel sits beside the board instead of under it, so the controls take 104 pixels rather than 209 and the panel no longer runs off the bottom of the screen; there it starts at 320 pixels wide, or 45% of the width if less.
- The app now has a favicon: a pixel-art red and white Boing Ball on blue, shown on the browser tab of the app and of each data-quality page. Browsers that show SVG favicons use `assets/favicon.svg`; others use a 32 × 32 PNG, and iPhone and iPad home-screen shortcuts use a 180 × 180 PNG. All three are local files, so the icon also appears when `index.html` is opened from disk. The SVG is the image attached to the issue, with only a `viewBox` added so that browsers scale it rather than crop it; `scripts/build_favicons.js` draws the PNGs from it. ([#137](https://github.com/MrClump/Amiga-PCB-Workbench/issues/137))

### Fixes
- Zoomed out, every board with a source outline now has the same band of board colour on all four sides, at any window shape ([#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64)). Fit used each board's whole source canvas, which the board does not fill, and Loupe drew all of that canvas in board colour. So the band round the board was uneven: on the Amiga 2000 Remake about 46 units above the board, 100 left, 112 right and 397 below; on the Amiga 600 109 above and 176 right; on the CD32 boards up to 130 above, 151 right and 92 below. Where the window's shape differed from the board's, more of the canvas showed on two sides, which also made the Amiga 1200's band uneven. Two changes fix it. First, the fit view is now the board outline plus 50 units on every side, as the Amiga 1200 already had, or 40 on the Amiga 2000 Remake, whose outline is only 46 units below the top of its source canvas. Second, Loupe draws the board-colour backdrop only inside that fit view; beyond it the viewport is black, as the space round the board already was. Because each fit view is centred on the board, the Bottom view now lines up exactly with the Top view; before, it sat to one side by about 13 units on the Amiga 2000 Remake, 101 on the CD32 boards and 126 on the Amiga 600. A view saved under the old fit is discarded once on the Amiga 2000 Remake, the Amiga 600 and the CD32 boards, so they open fitted. When zoomed in and panned past the fit view, the area beyond it is now black rather than board colour. The artwork, the outline clips and the connectivity are unchanged. The Amiga 500 Rev 8A looks the same as before: its source has no board outline, so its fit view stays its whole source canvas, as cropping it would mean inventing an outline.
- Collapsing the connection panel on a phone or a narrow window now gives the board the whole space ([#142](https://github.com/MrClump/Amiga-PCB-Workbench/issues/142)). Where the panel sits under the board, collapsing it hid the panel but kept its row, so the board stayed the same height above an empty black band. v0.17.02 has this below 700 px wide; the refreshed interface stacks the panel up to 900 px wide, so it would also have affected landscape phones and small tablets. The board now fills the space after collapsing, and after a reload with the panel collapsed. Expanding puts the panel back at its saved height. Wider windows, where the panel sits beside the board, are unchanged.
- Security: text from the bundled board sources is now escaped wherever it is written into the page as HTML. The source-data notes in the connection panel on the Amiga 600, Amiga 1200 and both CD32 boards, and the data-quality pages for the Amiga 1200, both CD32 boards and the Amiga 2000 Remake, inserted some source values, such as plane labels, line IDs, component and pin names and Locator2 net names, without escaping them. None of the shipped data contains markup, so nothing visible changes; the fix stops a future import or rebuilt report carrying markup into the page. The escaping is done in each board's adapter, so the adapter contract and Loupe are unchanged, and the A1200 and CD32 builders generate the escaped adapters. ([#129](https://github.com/MrClump/Amiga-PCB-Workbench/issues/129))
- Security: the app now starts when its saved settings hold a corrupt record. Where IndexedDB is unavailable and settings are kept in localStorage or sessionStorage, a stored preference that was `null` stopped startup with "Unable to initialise local application storage", and the board did not load until the site's data was cleared; a preference that was not valid JSON silently dropped every preference listed after it. Each saved record is now read on its own, and anything that is not a plain object is skipped with a console warning, so the remaining settings still load and a corrupt board view falls back to the default view. Storage keys and the database name are unchanged, so existing saved settings still load. The data-quality page also ignores a malformed link fragment such as `#%E0` instead of throwing a console error. Normal behaviour is unchanged. ([#130](https://github.com/MrClump/Amiga-PCB-Workbench/issues/130))
- The README in the release ZIP shows its pictures again, offline, and the README and changelog have no dead links ([#122](https://github.com/MrClump/Amiga-PCB-Workbench/issues/122)). Since v0.17.02 the ZIP holds only the files the app needs, but both files still pointed to screenshots and documents under `docs/` that it leaves out. The six screenshots and the overview diagram have moved to `assets/readme/`, which is in the ZIP; this adds about 3.3 MB to the download. The README's links to developer documents, which a user of the app does not need, are now in a section marked as online and open on GitHub. The app is unchanged.

### Tests
- The issue #140 manual test sheet walk's Settings check (check 5) now expects the version that `js/version.js` sets, instead of the fixed text `v0.17.02+dev`, so it passes on release builds as well as development builds.
- New checks for the zoomed-out band round the board ([#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64)). A core check, `docs/testing/fit_view_margin_test.js`, loads every board package and checks that the fit view is the outline plus the same margin on all four sides, inside the source frame and centred on the board, and that each board's `viewBoxRevision` is the recorded one; the A500 Rev 8A, which has no source outline, must keep its whole frame. The mirrored bottom-side regression (`mirror`) now checks on every board, both sides, in a landscape and a portrait window, that the board-colour backdrop is clipped to the fit view and that after Fit the band is the same width on all four sides on screen. The CD32 and A2000 Remake package and browser tests check the new fit views. The #130 manual sheet walk's "whole board" check now compares with the board's own fit view, so it gives the right answer on both v0.17.02 and later versions.
- A new script, `docs/testing/issue_64_manual_sheet_walk.js`, walks the #64 manual test sheet's checks in headless Chromium on the v0.17.02 release and the branch, both opened from disk, measuring the band of board colour on screen and sampling painted pixels, and fills the sheet's Automated columns.
- The mirrored bottom-side regression (`docs/testing/bottom_side_mirror_browser_test.js`, ID `mirror`) now checks, on every board and both sides, that nothing inside a hidden side group is drawn and the side in view is; that the A2000 Remake draws all 6,755 top silk elements in the Top view and none in the Bottom view; and that with Show opposite on, a net selected on one side shows drawn ghosts on the other ([#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63)).
- A new script, `docs/testing/issue_63_manual_sheet_walk.js`, walks the #63 manual test sheet's checks in headless Chromium on the v0.17.02 release and the branch, both opened from disk, and fills the sheet's Automated columns.
- The package-contents check now also fails if a packaged Markdown file has a relative link or image to a file the ZIP leaves out, or shows an image from the web, which would not work offline. The documentation check now confirms that absolute links to this repository's `main` branch point to files that exist, without using the network. Both have self-tests. ([#122](https://github.com/MrClump/Amiga-PCB-Workbench/issues/122))
- New checks for keyboard navigation and shortcuts ([#93](https://github.com/MrClump/Amiga-PCB-Workbench/issues/93), [#124](https://github.com/MrClump/Amiga-PCB-Workbench/issues/124)): a core check, `docs/testing/keyboard_shortcuts_test.js`, runs `js/keyboard.js` in Node and checks every key, the focus rule and the search-result rules; a browser regression, `docs/testing/keyboard_browser_test.js` (ID `keyboard`), checks the search keys, every shortcut, the focus rule and the shortcuts panel in a real browser. The two simulated-DOM harnesses that load Loupe now load `js/keyboard.js` too. The issue #140 manual sheet walk, which CI also runs, now expects the Settings menu's new Keyboard shortcuts item, and checks the side control by its accessible name, which its tooltip starts with, since the tooltip now ends with its key.
- Security: `.github/dependabot.yml` now has Dependabot check the GitHub Actions, the npm test tooling (Playwright) and the Python build dependency (py7zr) weekly, and open one grouped pull request per ecosystem when updates exist. Dependabot alerts, Dependabot security updates, secret scanning and push protection are now enabled in the repository settings. The app and the release ZIP are unchanged; `.github/` is not in the ZIP. ([#132](https://github.com/MrClump/Amiga-PCB-Workbench/issues/132))
- Security: the test tooling is now pinned ([#131](https://github.com/MrClump/Amiga-PCB-Workbench/issues/131)). Playwright was installed with `npm install --no-save playwright`, so every CI run took whatever version was newest that day. It is now an exact development dependency (1.66.1) in `package.json`, with a committed `package-lock.json` that records it and `playwright-core` with their download hashes, and CI and local setup install it with `npm ci`. The GitHub Actions in all four workflows are pinned to full commit SHAs, with the release tag in a comment, instead of the movable `v7` tags. Every checkout sets `persist-credentials: false`, so the job token is not left in `.git/config` for later steps. The app and the release ZIP are unchanged; `package.json` and `package-lock.json` are not in the ZIP.
- The issue #140 interface regression (`docs/testing/issue_140_ui_browser_test.js`) now checks that the board area and PCB drawing fill the space when the connection panel is collapsed: at 1440 × 900, at 820 × 1180, after a reload with the panel collapsed, and at 412 × 915. It also checks that expanding on a phone puts the panel back under the board ([#142](https://github.com/MrClump/Amiga-PCB-Workbench/issues/142)). Run against the stylesheet without the fix, it fails at 820 × 1180.
- The issue #140 manual test sheet walk has four new checks (29–32) for collapsing and expanding the panel on a phone (412 × 915), at 900 × 600 and after a reload.
- The issue #140 interface regression also checks a phone held sideways (844 × 390): the panel sits beside the board and on screen, its grip resizes it sideways, and collapsing it lets the board fill the space. The manual test sheet walk has four more checks (33–36) at 844 × 390 and 667 × 375.
- A new core check, `docs/testing/favicon_test.js`, reads the files. It checks that `index.html` and every data-quality page link the three icons in their `<head>` by relative paths that exist, that `assets/favicon.svg` holds only `<svg>` and `<path>` elements with no scripts, event handlers, links or external references and has its `viewBox`, and that the PNGs are 32 × 32 and 180 × 180. ([#137](https://github.com/MrClump/Amiga-PCB-Workbench/issues/137))
- A new core check, `docs/testing/source_text_escaping_test.js`, runs in a simulated DOM. It checks that every connection-panel warning on all six boards is a list item holding only bold text. It injects markup into each source field the adapters and data-quality pages use and checks that it comes out escaped and creates no element. ([#129](https://github.com/MrClump/Amiga-PCB-Workbench/issues/129))
- The board validator now fails a board whose SVG artwork holds active or external content: `<script>`, `<foreignObject>`, `<use>`, `<style>`, `<iframe>`, `<object>` or `<embed>` elements, `on…` event or `href` attributes, or `javascript:` or `url(` references. The six shipped boards pass. Self-tests cover each case. ([#129](https://github.com/MrClump/Amiga-PCB-Workbench/issues/129))
- A new core check, `docs/testing/storage_corrupt_records_test.js`, runs in a simulated DOM. It seeds `null`, non-JSON, array, number and string records before, between and after valid ones in the localStorage and sessionStorage fallbacks, and checks that the valid settings survive, that startup succeeds, and that the data-quality page ignores `#%E0`. The storage browser regression now also loads the real app with corrupt records seeded and opens `data-quality.html#%E0`. ([#130](https://github.com/MrClump/Amiga-PCB-Workbench/issues/130))

### Known issues
- [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71) Some areas of the A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1 boards render black instead of the board colour. A fix is in review (PR #120) and is not in this release.
- [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73) Wheel zoom, pinch and drag-pan drift when the board view has blank margins, for example right after Fit board.
- [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70) Selecting the ground net or another large net is slow.

## v0.17.02 — Planes, pins and plumbing

Published 2026-12-18.

### Changes
- The release ZIP now holds only the files the app needs: `index.html`, `README.md`, `CHANGELOG.md`, the data-quality pages, `assets/`, `css/`, `js/` and `data/`. On `main` that is 59 files, about 61 MB uncompressed, where the v0.17.01 ZIP held all 145 tracked files. Developer and AI handover documents, `docs/` (tests, reports, provenance archives and the Locator2 snapshots), `scripts/`, `.github/`, `package.json` and `source_manifest.json` are left out. The contents are set by a list of required files, `package-contents.txt`, so anything new is left out unless it is added to the list, instead of a list of exclusions that had to grow with every new file. `scripts/build_release_zip.js` builds the ZIP from that list at a given commit and prints its file count, sizes and SHA-256, and the release process uses it. The app itself is unchanged. ([#48](https://github.com/MrClump/Amiga-PCB-Workbench/issues/48))
- The pad tooltip now says more than the component and pin number. For most parts it adds the pin's function, such as **U2 · Pin 38 · CCKQ** on the A600. For capacitors, resistors and diodes it shows the part's value instead, such as **R111 · Pin 2 · 470Ω**, and diodes and electrolytic or tantalum capacitors keep their polarity beside the pin number, such as **D573 · Pin 1 (POS) · 1N4001**. The function or value is shown in the accent colour. Both come from the pad's own source record, so this works on every board without new data. A function that only repeats the pin number is left out, and a part whose source value is only a placeholder, such as `Electrolytic *`, shows its pin function. Filters and ferrite beads keep their pin function. The A2000 Remake's source records no diode polarity, so its diodes show their value only. The rules are in the new `js/pad-label.js`. ([#59](https://github.com/MrClump/Amiga-PCB-Workbench/issues/59))
- The app version is shown to the right of the logo. A release shows its version, such as `v0.17.01`. A build with changes made since the last release shows that release with `+dev`, such as `v0.17.01+dev`, in amber, with a tooltip saying it is a development build. On phone-width windows (700 pixels or less), where the header is already crowded, the version is hidden. The version is kept in the new `js/version.js`, and the release process now updates it. ([#116](https://github.com/MrClump/Amiga-PCB-Workbench/issues/116))
- The Amiga 2000 board is now labelled **Amiga 2000 Remake — Rev 1.7**, which is what it is: Floppie209's re-trace of the Commodore B2000 Rev 6.2 board ([Floppie209/Amiga2000-remake](https://github.com/Floppie209/Amiga2000-remake), CC0-1.0). It was labelled Amiga 2000 — Rev 6A, after the dataset's own marker. The board's silkscreen and a drill-position match with the upstream Rev 1.7 files identify it. Its data-quality report has a new Source and licence section, and the README credits the upstream project. The board ID `a2000-rev6a` is unchanged, so saved settings are kept. Artwork and connectivity are unchanged. ([#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80))
- New read-only audit of the board data against Locator2, John Hertell's net viewer, whose connectivity covers the inner copper layers too. `scripts/audit_locator2.py` compares the A500 Rev 8A, A600 Rev 2A, A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1 packages with committed Locator2 snapshots (coordinate fit, pad matching, connectivity, components and net names) and writes the reports in [`docs/audits/locator2/`](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/audits/locator2/README.md). The A2000 Remake is left out because Locator2 has a different revision. The A500, A600 and A1200 snapshots move from `tmp/locator2-audit/` to `docs/provenance/locator2/`, unmodified, with a provenance record, and the temporary folder is removed. No board data, adapter, builder or application behaviour changes; differences are reported as evidence, not fixed. ([#99](https://github.com/MrClump/Amiga-PCB-Workbench/issues/99))

### Fixes
- A600 Rev 2A: the board label at the top right of the app now reads **A600 REV 2A**, like the other boards. It still carried an old app version, `A600 REV 2A · v0.14.15`, left in the board's adapter. Artwork and connectivity are unchanged. ([#106](https://github.com/MrClump/Amiga-PCB-Workbench/issues/106))
- A1200 Rev 1D.1: VCC and +12V are now selected whole. The board has four copper layers, but the source contains only the outer two, so connections made through the inner layers were missing: selecting C216 pin 1 or U49 pin 2 highlighted only 20 or 9 pads of a VCC net that the source splits into 173 pieces, and +12V was in 4 pieces. They are now joined as plane nets, as on the CD32 boards. VCC and +12V use the source's own labels, checked against the committed Locator2 snapshot. Locator2 decides only where a label cannot: one unlabelled via line (`LINE157`), the six `LINE1345` catch-all vias on VCC, and the output side of ferrites FB401A/B. That side carries the same VCC label but is a separate net, so it gets its own group, "VCC (after FB401)". Two small lines labelled VCC that Locator2 puts on other nets (`LINE510`, CN12 pin 1, and `LINE127`) stay on their own, with a note saying why. The inner-layer copper is not drawn, source records are unchanged, and the data-quality page has a new Inner-layer plane nets section. The Locator2 audit report for the A1200 is regenerated. ([#81](https://github.com/MrClump/Amiga-PCB-Workbench/issues/81))
- A1200 Rev 1D.1: the 107 vias that the source assigns to `LINE1345` are no longer highlighted together as one "Unlabelled net". They belong to about 70 different nets, and the source's `LINE1345` row is empty, so it is a catch-all, not a net. The 19 of them that the committed Locator2 snapshot places on its GND net, such as via #11869, now select GROUND, and the GROUND panel notes them. Each of the other 88 is shown as an isolated endpoint, with a note saying so. The data-quality page lists them under Source catch-all lines, with the Locator2 evidence. Other A1200 connections are unchanged. ([#82](https://github.com/MrClump/Amiga-PCB-Workbench/issues/82))
- CD32 Rev 3: selecting U2 pin 15 or C2B pin 2 now highlights their connection. 170 pads that the source assigns to the null line `LINE0`, but that one copper line lists as its own, now follow that line. The connection panel shows a source-assignment conflict warning for them. ([#56](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56))
- CD32 Rev 3: the ground and power nets are now selected whole. The board's inner copper planes are not in the source, so GND, VCC, +AV, +VID and AUDIO were split into many small pieces; GND, for example, was split into 240. They are now joined as plane nets: VCC and +AV by the source's own labels, and GND, +VID and AUDIO from a committed snapshot of the Locator2 netlist, used with its owner's permission. GND is styled as ground. The inner-layer copper itself is not drawn. Source records are unchanged, and the data-quality page lists the evidence and the source lines that are left as they are. ([#56](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56))
- CD32 Rev 4.1: the same fixes. 38 `LINE0` pads that one copper line lists now follow that line, and GND, VCC, +AV and AUDIO are joined as plane nets; GND, for example, was split into 631 pieces. GND and VCC are joined by the source's own `GROUND` and `VCC` labels, and +AV and AUDIO from a committed Locator2 snapshot. Locator2's small separate GND net (R238 pin 1) stays separate. ([#89](https://github.com/MrClump/Amiga-PCB-Workbench/issues/89))
- CD32 Rev 3 and Rev 4.1: copper that the source draws but lists in no LINE now highlights with its plane net. This is mostly the outer-layer GND copper pour, about 6,000 hatch lines on each board, plus short power tracks such as those from Rev 4.1's U2 pin 15 to C2B pin 2. A path is attached only where Locator2's copper of that net covers it and nothing it touches is on another net; the rest is listed on the data-quality page. Three Rev 4.1 and two Rev 3 expansion-connector fingers become hoverable as a result. ([#89](https://github.com/MrClump/Amiga-PCB-Workbench/issues/89))
- CD32 Rev 3 and Rev 4.1: a source line that Locator2 splits can now join a plane net when its only pads off the plane's net sit on same-named Locator2 nets that hold nothing but pads of that line. Rev 4.1's FB301B pin 2 (`LINE445`) and Rev 3's FB301B pin 2 (`LINE837`) and C305 pin 1 (`LINE185`) now select the whole AUDIO net; the outlying pads (vias, and Rev 3's CN3/CN4 shield pins) are named in the warning and on the data-quality page. ([#89](https://github.com/MrClump/Amiga-PCB-Workbench/issues/89))

### Tests
- A new core check, `docs/testing/package_contents_test.js`, fails if `package-contents.txt` leaves out a file the app loads or links, if an entry matches nothing, if `assets/`, `css/`, `js/` or `data/` holds a file that is not a runtime type (those folders are released whole), or if a `docs/`, `scripts/`, `.github/` or archive file would be released. ([#48](https://github.com/MrClump/Amiga-PCB-Workbench/issues/48))
- A new core check, `docs/testing/pad_label_test.js`, checks the pad tooltip label rules on fixed examples from the board sources, and on every component pad of all six boards: each label starts with the designation and pin number, every capacitor, resistor and diode with a real value shows it, and every polarised part whose pin records a polarity shows it. The rendering and A1200 large-net hover harnesses now check that the tooltip shows that label. ([#59](https://github.com/MrClump/Amiga-PCB-Workbench/issues/59))
- A new core check, `docs/testing/app_version_test.js`, fails if `js/version.js` doesn't name the latest release in `CHANGELOG.md`, or if its development flag doesn't match whether the Unreleased section has entries. It also checks the label, tooltip and placement in a simulated DOM. ([#116](https://github.com/MrClump/Amiga-PCB-Workbench/issues/116))
- The board validator now fails a board whose header label (`versionLabel`) is empty or contains an application version number such as `v0.14.15`, with self-tests for both. ([#106](https://github.com/MrClump/Amiga-PCB-Workbench/issues/106))
- New connectivity integrity checks for every board ([#83](https://github.com/MrClump/Amiga-PCB-Workbench/issues/83)). `scripts/check_connectivity.py` checks each registered board twice: with the source passed straight through, and through its adapter. It looks for pad/LINE assignment mismatches, catch-all lines (the #82 pattern), power and ground nets split into many pieces (the #56 and #81 pattern) and lines that mix nets. It compares them with the committed Locator2 snapshots where a board has one; the A2000 Remake runs source-only. An undeclared catch-all line or pad/LINE mismatch fails `npm run test:core`; the rest are reported in `docs/audits/connectivity/`. All six boards pass, and the results reproduce the figures from the #56, #81 and #82 research. The A1200 builder now declares the one known mismatch, TP1 pin 10, which the source's `LINE166` pad list names although the pad is on `LINE1` (GROUND) and Locator2 agrees. It does so in a new `CONNECTIVITY_ALLOWANCES` adapter line, the package's only change. `scripts/connectivity_ab_report.js` selects each probe pad the check lists in a before view and the current package, and writes a before/after screenshot page with the highlighted-pad counts, for the owner's manual A/B confirmation. `ADDING_A_BOARD.md`, the add-board issue template, the testing guide and `PROJECT_CONTEXT.md` describe the checks, the allowance rules and the A/B step. The app's behaviour is unchanged.
- The A1200 package smoke test checks the #81 plane groups (members, pad counts, names, panel notes, QA, the FB401 split, the lines kept out and the nets left unchanged) and that 6 `LINE1345` vias now join `PLANE:VCC`, leaving 82 isolated. A new real-browser regression, `a1200-planes`, checks in Chromium and Firefox that U49 pin 2 and C216 pin 1 select the same VCC group, that FB401A pin 2, P9A pin 40 and CN12 pin 1 select the right groups, and that an ordinary signal and GROUND are unchanged. The `a1200-line1345` regression's ordinary-net control moves from C216 pin 1, now part of VCC, to U6A pin 14. The shared resolver `scripts/cd32_plane_nets.py` gains an opt-in setting for unlabelled lines; both CD32 packages rebuild unchanged. ([#81](https://github.com/MrClump/Amiga-PCB-Workbench/issues/81))
- `scripts/test.js` runs the browser test scripts concurrently, up to `--jobs=<n>` at a time (default: the smaller of 4 and the CPU count; `--jobs=1` runs them one after another as before). Each script's output is buffered and printed whole, in the usual order, and the PASS/FAIL lines, summary and exit code are unchanged. The runner's default browser is now Chromium only: a plain `npm test` or `npm run test:browser` no longer runs Firefox locally, and `--browsers=chromium,firefox` runs both. CI passes `--browsers=` to each job, so it still runs every browser test in Chromium and Firefox. The testing guide has a new "Local browser testing" rule: locally, run only the affected browser tests in Chromium, in the background, and leave the full matrix to CI, which is unchanged.
- CI workflows use `actions/checkout@v7`, `actions/setup-node@v7` and `actions/setup-python@v7`, which run on Node.js 24, so runs no longer warn that Node.js 20 actions are deprecated. The Node.js version the tests use (22) and the Python version (3.12) are unchanged.
- CI now checks every generated board package instead of publishing it. For the A500 Rev 8A, A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1, as already for the A2000, CI rebuilds the package from its committed source and fails if the result differs from the committed files. The `publish-a500-package` job, which committed a regenerated A500 package to the pull request's own branch, is removed, as are the A1200 and CD32 publish jobs and push triggers for old integration branches, and the A500 integration-branch workflow `build-a500-rev8a.yml`. No workflow can now write to the repository.
- The A1200 package smoke test checks the `LINE1345` handling: exactly the 19 Locator2 GND vias join `LINE1`, each of the other 88 has its own empty `NULL_PAD:` trace and is an isolated endpoint, and the QA entry, Locator2 evidence, warnings and `PAD_LINE_INTEGRITY` declaration are present; the C216 pin 1 (`LINE922`) control is unchanged. A new real-browser regression, `a1200-line1345`, checks in Chromium and Firefox that two isolated `LINE1345` vias each select only themselves and that via #11869 selects GROUND with all 19 joined vias. The A1200 builder now reads the committed Locator2 snapshot and stops if the `LINE1345` row gains geometry, its record count changes or the GND evidence no longer gives 19 vias; its provenance template keeps the P1 section that a rebuild used to drop. The A1200 Locator2 audit report is regenerated for the change, and `npm run test:core` now also syntax-checks the A1200 data-quality script, `js/data-quality-a1200.js`. ([#82](https://github.com/MrClump/Amiga-PCB-Workbench/issues/82))
- The A2000 package smoke test and browser regression check the new Amiga 2000 Remake Rev 1.7 selector label, page title and version label, the README credit to Floppie209/Amiga2000-remake (CC0-1.0) and the data-quality report's Source and licence section. ([#80](https://github.com/MrClump/Amiga-PCB-Workbench/issues/80))
- The board validator reports, for every board, pads that a LINE's pad-target arrays list while the pad's own record names a different line. A board declares its documented conventions in `PAD_LINE_INTEGRITY` at the top of its adapter: the A600 `LINE129`→`LINE1` alias and the CD32 null line `LINE0`. `npm test` prints a one-line summary per board. It reports and does not fail. ([#56](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56))
- The CD32 Rev 3 package smoke test and browser regression cover the plane nets: U2 pin 15 with `LINE299` and C2B pin 2, C6A pin 1 on VCC, C6A pin 2 on GND, and a click on GND copper selecting the whole ground net.
- The CD32 Rev 4.1 package smoke test and browser regression cover the same: the 25 #89 section A pads, U2 pin 15 and C6A pin 1 on VCC, C6A pin 2 and U2 pin 82 on GND, R238 pin 1 kept on `LINE65`, and a click on GND copper selecting the whole ground net.

### Known issues
- [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63) Amiga 2000 Remake Rev 1.7: the bottom-side view shows silkscreen-like artwork.
- [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64) Amiga 2000 Remake Rev 1.7: uneven background margin around the board when zoomed out.
- [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71) Some areas of the A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1 boards render black instead of the board colour. A fix is in review (PR #120) and is not in this release.
- [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73) Wheel zoom, pinch and drag-pan drift when the board view has blank margins, for example right after Fit board.
- [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70) Selecting the ground net or another large net is slow.
- [#122](https://github.com/MrClump/Amiga-PCB-Workbench/issues/122) The `README.md` and `CHANGELOG.md` inside the release ZIP link to images and documents the ZIP no longer contains. Found while verifying the release; it is listed in the release notes, and was added here after publication.

## v0.17.01 — Flipping marvellous

Published 2026-12-16.

### Tests
- Continuous integration is faster. `ci.yml` now runs the browser tests as four parallel jobs, Chromium and Firefox each split into the A2000 Rev 6A test and the other browser tests, alongside a job that builds the packages and runs the core suite. The CD32 Rev 4.1 workflow now runs the core suite and its own browser test, not the complete suite again. Every browser test accepts `--browsers=`, and `scripts/test.js` accepts `--browser-only`, `--browsers=`, `--only=` and `--skip=`. `npm test` still runs everything in both browsers, and `npm run test:browser` now also runs the A500 Rev 8A browser test, which it previously left out. ([#75](https://github.com/MrClump/Amiga-PCB-Workbench/issues/75))
- The A2000 Rev 6A browser regression is faster: about two minutes per browser instead of about six. Every connector pad is still checked in the page, for hit-testing and the app's hover code, and real pointer hovers now cover a sample of each connector and every isolated pad. Hovering every finger with the real pointer remains required for connector fingers matched by board-specific geometry. ([#75](https://github.com/MrClump/Amiga-PCB-Workbench/issues/75))

### Fixes
- The Bottom view now shows the board flipped side to side, as it looks when you turn the physical board over on the bench. Previously the bottom layers were shown as if seen through the board from the top, so the bottom side was back to front and its silkscreen text was mirrored. Switching sides shows the same area of the board from the other side: a selected pad stays where it is on screen (moving only as far as needed to keep the board in view), and with nothing selected the centre of the view stays fixed. Saved views reopen in the same place. Board packages mark the flipped side with a new `mirrored` side option. ([#44](https://github.com/MrClump/Amiga-PCB-Workbench/issues/44))
- Reopening a board, or switching back to it, now shows the PCB side that was saved for it, even when the saved pad selection is on the other side. Previously, restoring the saved pad switched to that pad's side and saved that side over the stored one. This happened when a pad was selected, the view was flipped to the other side, and the board was then switched or reopened. ([#66](https://github.com/MrClump/Amiga-PCB-Workbench/issues/66))

### Known issues
- [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63) A2000 Rev 6A: the bottom-side view shows silkscreen-like artwork.
- [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64) A2000 Rev 6A: uneven background margin around the board when zoomed out.
- [#71](https://github.com/MrClump/Amiga-PCB-Workbench/issues/71) Some areas of the A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1 boards render black instead of the board colour.
- [#73](https://github.com/MrClump/Amiga-PCB-Workbench/issues/73) Wheel zoom, pinch and drag-pan drift when the board view has blank margins, for example right after Fit board.
- [#65](https://github.com/MrClump/Amiga-PCB-Workbench/issues/65) and [#70](https://github.com/MrClump/Amiga-PCB-Workbench/issues/70) Selecting the ground net or another large net is slow.

## v0.17.00 — A2000 Rev 6A - The first big boy!

Published 2026-12-16.

### Amiga 2000 Rev 6A (Issue #29)
- Added the Amiga 2000 Rev 6A as an offline board package, with reproducible generation from the owner-supplied source archive, provenance, a source-data QA report and a data-quality page.
- The source SVG omits its closing `</g></svg>` tags; the builder appends them as a recorded, packaging-only correction.
- The 160 pads with no source LINE are shown as isolated endpoints, not as a shared net. LINE1 is identified as GROUND from the source's GND labels.
- Added an optional adapter hook, `unconnectedTraceLabel`, so an isolated endpoint is no longer always labelled with the CD32 Rev 4.1 `LINE0` wording. CD32 behaviour is unchanged.
- Added an A2000 package smoke test and a Chromium/Firefox regression that hovers every connector pad on both PCB sides.
- The application now bundles six boards.

### Known issues
- [#63](https://github.com/MrClump/Amiga-PCB-Workbench/issues/63) A2000 Rev 6A: the bottom-side view shows silkscreen-like artwork.
- [#64](https://github.com/MrClump/Amiga-PCB-Workbench/issues/64) A2000 Rev 6A: uneven background margin around the board when zoomed out.

### Forthcoming boards
- [#28](https://github.com/MrClump/Amiga-PCB-Workbench/issues/28) Amiga 1200 Rev 2B.
- [#31](https://github.com/MrClump/Amiga-PCB-Workbench/issues/31) Amiga 4000D Rev 2.
- [#27](https://github.com/MrClump/Amiga-PCB-Workbench/issues/27) Amiga 4000T Rev 4.

## v0.16.00 — Five-board Workbench release

Published 2026-12-15.

### Supported-board expansion
- Added the Amiga CD32 Rev 3 as an offline board package, with pinned-source reproducible package generation, board-specific provenance and data-quality reporting.
- Added the Amiga CD32 Rev 4.1 as an offline board package, with source-data audit, reproducible package generation and board-specific QA.
- Added the Amiga 500 Rev 8A as an offline board package, with reproducible package generation from the owner-supplied source archive, provenance and source-data QA.
- The application now bundles five boards: Amiga 500 Rev 8A, Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1.

### Connector hover and data integrity
- Added board-specific upper-right expansion-connector hover for CD32 Rev 3 SVG copper fingers, preserving source LINE/net mapping and keeping ordinary copper-track hover disabled.
- Added full-width connector geometry validation and browser regression coverage for all 80 CD32 Rev 3 fingers on both PCB sides.
- Added CD32 Rev 4.1 expansion-connector mapping for 79 top-side and 80 bottom-side fingers; preserve this source asymmetry and do not infer missing mappings.
- Preserved A500 Rev 8A missing pad targets and shared geometry conflicts as QA findings; do not infer physical outline clipping or connector hover geometry absent from the source.

### Application identity
- Renamed the application from Amiga PCB Prowler OTG to Amiga PCB Workbench.
- Replaced the previous logo assets with the supplied Amiga PCB Workbench pixel-art SVG banner.
- Updated current documentation, project metadata and repository links to the Workbench name.
- Preserved historical release records and the existing browser-storage database/key names for compatibility with saved preferences and board views.

## v0.15.00 — Amiga 1200 Goodness

Published 2026-12-15. This release adds the Amiga 1200 Rev 1D.1 as the second supported offline board and includes the A1200 connector-hover work described below.

### A1200 P1 trapdoor expansion connector hover
- Restore real-time hover highlighting for the A1200 P1 edge fingers, which the source SVG represents as copper paths rather than FULL_SET pad records. Ordinary copper-track hover remains disabled.
- Record and verify the P1 finger geometry in the board adapter and reproducible package builder.

### A1200 Rev 1D.1 and multi-board integration
- Added the Amiga 1200 Rev 1D.1 as a second offline board package, generated from the pinned upstream SQL archive.
- Added a toolbar board selector, last-used-board startup and reload-based board switching. The board-switch implementation remains isolated so dynamic switching can replace reloads later.
- Added per-board viewport / side persistence and shared interface preferences. Each board restores its own last highlighted pad when selected again; a board with no saved selection opens unselected, and selections never leak between boards.
- Added a versioned IndexedDB storage service with limited localStorage, sessionStorage and in-memory fallbacks. Project, project-event, verified-trace and attachment stores are reserved for future diagnostic-project features.
- Added an A1200-specific data-quality report and source provenance record. Known source limitations are retained and surfaced rather than patched with invented geometry.
- Added a shared SVG viewport clip to the board-artwork layers, following each board's physical perimeter with a 50-unit margin. The same boundary applies on top and bottom; the A1200 default view includes a modest margin and invalidates the previous crop revision.
- Switched the application header from the raster WebP logo to the supplied SVG logo, preserving its 2164:727 aspect ratio.
- Multi-board integration is merged into main; manual acceptance and follow-up fixes are tracked separately.

### A1200 PCMCIA connector hover responsiveness
- Show the hovered pad immediately and progressively apply large connected-net highlights in cancellable animation-frame batches.
- Avoid opposite-side ancestry checks when ghosting is disabled and cache side ownership for repeated highlight updates.
- Add regression coverage for the A1200 CN15 PCMCIA connector, including its high-fanout GROUND net.

## v0.14.15 — Board-agnostic engine and interface refinements
- Made toolbar side selection manifest-driven; the shared engine no longer assumes `TOP`/`BOT` side keys or fixed front/back handler assignments.
- Made blank-board clearing use the configured SVG runtime and outline IDs.
- Moved the list of click-selectable trace-geometry fields into the board manifest.
- Replaced hard-coded SVG root and A600 side-layer selectors in shared CSS with engine-assigned semantic classes.
- Made data-quality report links optional, including warning links for boards without a separate report page.
- Added an offline sequential board-package loader; `index.html` now selects a package by board ID instead of listing A600 script paths.
- Kept the existing A600 electrical data, artwork, adapter mapping and QA report unchanged.
- Removed the redundant pin-database explanation from the Selected connection pane.
- Replaced the application-name text in the header with the supplied Amiga PCB Prowler logo. The board identity remains in the board/version pill on the right.
- Shortened the opposite-side checkbox label to “Show opposite”.
- Kept opposite-side ghosting off by default, as originally specified.
- Added a cursor-following tooltip for component pads, showing the component designation and pin number at 75% opacity; it stays hidden for vias and touch input.
- Updated the regression harness to cover tooltip display, pointer movement, edge placement, touch suppression and the 75% opacity setting.
- No PCB artwork, pad records, trace records or connectivity data changed.

## v0.14.14 — SVG rendering performance optimisation
- Adopted the rendering changes evaluated in the v0.14.13 test branch.
- Wheel zoom, drag-pan and pinch-zoom now coalesce SVG viewBox writes through `requestAnimationFrame`.
- During viewport movement, SVG glow filters and the origin pulse are temporarily suppressed; the existing colours, fills, strokes and geometry are retained.
- The original static appearance returns 140 ms after the last movement event.
- No PCB artwork, pad records, trace records or connectivity data changed.
- Retained the v0.14.13 regression harness and test report under `docs/testing/`.

## v0.14.13 — Experimental SVG rendering performance test
- Coalesced wheel zoom, drag-pan and pinch-zoom viewBox writes through `requestAnimationFrame`.
- During active viewport movement only, temporarily suppress SVG glow filters and the origin-pulse animation. Existing selection colours, strokes, fills and geometry are retained.
- Restore the original static rendering 140 ms after the last viewport movement event.
- No board artwork, pad records, trace records or connectivity data changed.
- Retained a deterministic 2,000-round interaction regression harness and an accompanying test report.

## v0.14.12 — Connected-pad navigation after zoom
- Replaced per-row click handlers in the Connected pads list with one delegated handler on the persistent list container.
- This keeps pad navigation active when the list contents are re-rendered, including after zoom-level changes and selection updates.
- Preserves the current zoom, centres the viewport on the chosen pad, and switches board side when required.

## v0.14.11 — Connected-pad list navigation fix
- Fixed connected-pad list clicks being interpreted as a request to clear the current selection when the target pad belongs to the already-highlighted net.
- Connected-pad list navigation now bypasses the same-net toggle behaviour, re-centres the viewport on the chosen pad and preserves the current zoom level.
- Automatic PCB-side switching remains in place.

## v0.14.10 — Connected-pad navigation
- Clicking a pad in the Connected pads list now centres the viewport on that pad without changing the current zoom level.
- Automatically switches to the pad's PCB side when it is on the opposite side.
- Search-result navigation and its existing zoom behaviour remain unchanged.

This is the consolidated release history. Supporting test evidence is retained under `docs/testing/`.

## v0.14.9 — Origin indicator and documentation consolidation
- Added a subtle repeating pulse to the original pad or track that initiated the locked connection highlight. The rest of the selected net remains steady.
- Added README and Changelog links to the application header alongside Data quality report.
- Consolidated project documentation into `README.md` and `CHANGELOG.md`; supporting reports are grouped under `docs/`.

## v0.14.8 — Stale opposite-side highlight fix
- Fixed stale reverse-side ghost styling when replacing a locked selection with a different net.
- Previous selected elements now have net-selected and both opposite-side ghost classes removed before the new selection is drawn.
- No board artwork, net connectivity, or colour/opacity settings changed.

## v0.14.7 — Amber visibility
- Increased muted amber opposite-side GND ghost opacity from 18% to 38% so reverse-side routing is easier to see while preserving visibility of the active board side.
- No connectivity, board artwork, or interaction changes.

## v0.14.6 — Tablet pinch zoom and softer GND ghost colour
- Added two-pointer pinch zoom to the PCB viewport, anchored around the midpoint of the fingers.
- Retained one-pointer touch panning and mouse drag panning.
- Kept wheel zoom and toolbar zoom controls unchanged.
- Changed the GND reverse-side highlight from vivid cyan to muted amber.
- Corrected the runtime board adapter title and version label.
- No board artwork, connectivity records or electrical net data changed.

## v0.14.5 — GND ghost opacity and project rename
- Reduced GND reverse-side ghost opacity to make the visible board side easier to inspect.
- Renamed the application to Amiga PCB Prowler OTG.

## v0.14.4 — GND opposite-side contrast
- Added a contrasting reverse-side treatment for GND highlights to make opposite-side routing visible through large ground-plane highlights.

## v0.14.3 — Opposite-side highlighting default
- Made opposite-side highlighting enabled by default and positioned its checkbox beside the PCB colour selector.

## v0.14.2 — Opposite-side highlighting
- Added translucent display of highlighted geometry on the reverse PCB side, controlled by a toolbar checkbox.

## v0.14.1 — SVG viewport correction
- Corrected viewBox dimension normalisation so fit, zoom and pan use valid board dimensions.

## v0.14.0 — Board-agnostic architecture
- Separated the generic explorer engine from board-specific manifests and datasets to support additional Amiga boards.
- Initial reference dataset: Amiga 600 Rev 2A.

## Earlier releases (v0.13 and v0.12 series)
- Consolidated from the earlier release notes supplied in the project archive. These releases established the current SVG-based explorer, component/pad search, net tracing, connected-pad listing, board-side controls, responsive panels, diagnostics and interface refinements.
- Detailed legacy test and regression reports are retained under `docs/testing/` where available.

## Historical version records
The original ZIP-based development history from v0.2 onward has been reconstructed as Git commits and tags. See [the detailed version history](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/history/VERSION_HISTORY.md) and [reconstruction notes](https://github.com/MrClump/Amiga-PCB-Workbench/blob/main/docs/history/RECONSTRUCTION_NOTES.md). This documentation entry does not represent a new application version.
