# Online and offline versions: acceptance report

For the owner, to decide whether [#152](https://github.com/MrClump/Amiga-PCB-Workbench/issues/152) and its parent [#153](https://github.com/MrClump/Amiga-PCB-Workbench/issues/153) can be closed. It checks the implementation against the [architecture specification](../architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md) and the [application requirements](../AI_DEVELOPMENT_GUIDE.md#application-requirements). Checked on 22 December 2026, with v0.19.00 on the public site and `main` at `fd7df52` on the development site.

## Result

Every requirement is implemented. No application defect was found. One test defect was found and fixed. Four things were not tested; the owner accepted them as exceptions on 22 December 2026.

### Not tested: accepted exceptions

| # | What | What is known instead |
| --- | --- | --- |
| 1 | A deployment that fails during the upload to Cloudflare | A release refused before the upload left the site unchanged ([run](https://github.com/MrClump/Amiga-PCB-Workbench/actions/runs/51140232860)) |
| 2 | A rollback at the public address | Rolling back and forward again worked at the project's `pages.dev` address, before the public address was connected, with the same workflow |
| 3 | What Cloudflare's analytics script does when it runs: which address it reports to, and that it sets no cookies | The network used for testing blocks it. The owner confirmed that a visit is counted. The rest relies on Cloudflare's documentation |
| 4 | Safari, in automated tests | CI covers Chromium and Firefox. The owner passed the phone or tablet check; the device and browser were not noted |

### Found and fixed

The `distributions` browser test failed if `developmentOrigin` or `webAnalyticsOrigin` was `null`, which the self-hosting instructions allow. It now takes its addresses from `js/site-config.js`. For this project's two addresses it runs the same cases as before. The application was not affected.

### Still open

- Whether any statistics are wanted beyond visitor numbers (specification, section 10, item 3). Nothing depends on it.
- Three later requests recorded on #152: redirecting `www`, registering with search engines, and a "raise an issue" link. They are not in the specification.

## Requirements

**Evidence** is one of: a test, named by its file or ID; a **live** check of the websites; a **trial** in a temporary copy; a **run** of a workflow; **settings** read from GitHub; or the **owner**.

### Architecture specification

| Section | Requirement | Result | Evidence |
| --- | --- | --- | --- |
| 1 | One codebase makes both versions | Met | `distributions_test.js` builds both from one commit, twice, with identical results |
| 1 | Core behaviour is the same in both | Met | `distributions`: the same steps give the same results |
| 2 | Enhancement labels set the scope | Met | #148 and #149 are labelled offline; #150 and #151 online |
| 3 | Online-only code is separate, in few files; the core does not need it | Met | Three scripts and one page in `online-only/`. Trial: with the folder deleted, both builds and the `environment` and `distributions` tests pass |
| 3, 3.1 | The offline ZIP has no online-only file, and a check enforces it | Met | The v0.19.00 ZIP has 72 files, none online-only, and matches the published checksum; `distributions_test.js` and `package_contents_test.js` |
| 3.2 | One empty slot in `index.html`, filled only by the online build | Met | `distributions_test.js` |
| 4 | One flag, set at every startup before online-only code, from one list of exact origins; anything else or uncertain is OFFLINE | Met | `environment_test.js`, `environment`: both approved origins, other domains, `localhost`, disk, URL parameters, stored values, a sandboxed frame and a broken configuration |
| 4.1 | ONLINE is forced only by the tests | Met | Playwright serves the files; the application has no override |
| 5 | Online-only code is marked, documented and removable | Met | `environment_test.js`; the trial above |
| 5 | Self-hosting is documented, for any static host | Met | [Hosting your own copy](../development/ONLINE_OFFLINE_CONFIGURATION.md#hosting-your-own-copy); see the trial below |
| 6 | Both versions are tested, and the offline app makes no network request | Met | `distributions`, with the network off: six boards and five reports, no request |
| 7.1 | The public site serves the exact latest release, published automatically | Met | [Run](https://github.com/MrClump/Amiga-PCB-Workbench/actions/runs/51156546021) started by the release. Live: 76 of 76 files match a build from the tag, with Cloudflare's analytics script set aside |
| 7.1 | It links to the release's ZIP and notes | Met | Live: `issue_151_manual_sheet_walk.js`, checks 1, 3 and 4 |
| 7.2 | The development site serves the online build of `main`, with a notice and no analytics | Met | Live: 76 of 76 files match a build of `main`; analytics on no page. Notice: `distributions` |
| 8.2 | The two deployments are independent, and publish only completed builds | Met | Separate workflows, hosts and triggers |
| 8.2 | A failure leaves the site in place | Met, except 1 above | Run, as above |
| 8.2 | Narrow secrets and permissions; pinned actions | Met | Settings: only `main` and `v*` tags can use the Cloudflare secrets; tokens are read-only by default. `public_release_test.js` |
| 8.3 | Rollback by release tag, documented, without changing `main` or the development site | Met, except 2 above | Rehearsal on [#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151); [release process](../development/RELEASE_PROCESS.md#rolling-back-the-public-site) |
| 8.4 | No file over 25 MiB, checked before publishing | Met | The largest is 10.4 MB; `distributions_test.js` |
| 8.5 | HTTPS only | Met | Live: plain `http` redirects to `https` on both sites |
| 8.5 | A security policy on every page; the offline one allows no other address | Met | `distributions_test.js`; `distributions` confirms that it blocks |
| 9 | Aggregate visitor numbers on the public site only, not needed by the app | Met, except 3 above | Live: the script is on the public site's 7 pages only, and the app works with it blocked. Owner: a visit is counted |

### Application requirements

| Requirement | Result | Evidence |
| --- | --- | --- |
| Static, browser-only | Met | Both hosts serve files only. The trial used a plain file server |
| Opens from disk, with classic scripts and SVG artwork | Met | `distributions`; a search found no ES module, `fetch` or service worker in the application's scripts |
| Offline compatibility | Met | `distributions`; owner's checks 1 and 2 on #151 |
| Browser compatibility | Met, except 4 above | CI in Chromium and Firefox |
| Browser storage stays on the device | Met | `distributions` saves and restores a view in both versions; the storage tests in the core and browser suites |
| Enhancement labels | Met | As above |
| Security | Met | An assessment in each pull request; the policy and permissions above |
| Testing and quality | Met | Below |

## Tests

| What | Where | Result |
| --- | --- | --- |
| Core suite | Local | Pass |
| `environment` and `distributions` | Local, Chromium | Pass |
| Full browser suite, Chromium and Firefox | CI | Pass on `main` at `fd7df52`; the result for this change is on its pull request |
| Live public site against the extracted v0.19.00 ZIP (`issue_151_manual_sheet_walk.js`) | Local, Chromium 161 | 20 results: 14 passed, 6 not automatable, none failed |
| Every file on both live sites against its build | Local script, not kept | 76 of 76 on each |
| Manual acceptance | Owner, on #151 | Pass |

### Self-hosting trial

The instructions were followed in temporary copies of the repository:

- **Other addresses, with no development site or analytics; and a development site only.** The builds and the `distributions` test pass, after the fix above. The first of these also passes `environment`. `environment_test.js` asks for its own list to be updated, as the instructions say.
- **An ordinary static file server** (Python's), at the top level and in a subfolder: ONLINE, the release links appear, boards load and change, and there are no errors or outside requests. At an address not in the list: OFFLINE, with no links.

Not tried: a real third-party host, or running the workflows in a fork.
