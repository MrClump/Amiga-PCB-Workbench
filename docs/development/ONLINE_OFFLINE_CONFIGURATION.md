# Online/offline configuration and online-only code

For maintainers and anyone hosting their own copy. It describes what is implemented ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148), [#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149), [#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150), [#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)): the site configuration, the ONLINE/OFFLINE flag, where online-only code lives, how each version is built, how the two websites are published and the security policy. The requirements are in the [architecture specification](../architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md). The online-only features are the **Report an issue** link, the development notice, the public site's release links and its analytics notice. To put your own copy on the web, start with [Hosting your own copy](#hosting-your-own-copy).

## Hosting your own copy

You need Git, Node 22 or later, and any host that can serve a folder of static files. You do not need Cloudflare, GitHub Pages or this project's workflows. To use the app offline there is nothing to configure: open `index.html` from the release ZIP.

1. **Get the source.** Fork or clone the repository. The release ZIP is not enough: it has no build scripts.
2. **Set your addresses** in `js/site-config.js`, as in [Changing the approved origins](#changing-the-approved-origins). If you skip this, the app still works on your site, but as OFFLINE: without the **Raise GitHub Issue**, **Send feedback** and release links. Also set `publicAddress` in `online-only/search.json` to your main address, or to `null`; left alone, it tells search engines that this project's site is the main copy of yours.
3. **Choose where the GitHub links go.** **Raise GitHub Issue** is made from the GitHub project link in `index.html` and `online-only/landing.html`; **Download offline version** and **Release notes** are made from that link and the version in `js/version.js`. Left alone, they open this project's issues and release. If you point the link at your own repository, publish a release there with the same tag (`vX.Y.Z`) and the ZIP that `scripts/build_release_zip.js` makes, and update `RELEASES` and `NEW_ISSUE` in `docs/testing/distributions_browser_test.js`.
4. **Commit, then build.** The builds use the commit, not your unsaved changes:

   ```sh
   node scripts/build_online.js --out=<new folder>
   ```

5. **Upload the contents of that folder**, and nothing else from the repository.
6. **Check it.** Open the site and choose a board or two. If **Settings** shows **Raise GitHub Issue**, the app recognises your address as ONLINE. A build made while `CHANGELOG.md` has Unreleased entries shows no release links.

To update later, merge the new release into your copy, then build and upload again.

### What the host must do

| Requirement | Why |
| --- | --- |
| Serve the files unchanged, with the usual content types for `.html`, `.js`, `.css`, `.svg` and `.png` | There is nothing to run on the server, and no database |
| Use HTTPS, at exactly an address in `approvedOnlineOrigins` | Any other address, including `www`, is OFFLINE. Redirect the others to the main one |
| Accept files of about 10 MB | The largest board file is that size. The build refuses files over 25 MiB, the Cloudflare Pages limit; other hosts may have a lower one |
| Compress `.js` files, if it can | Not required, but the whole site is about 64 MB uncompressed and each board several megabytes |
| Add no scripts to the pages | The [security policy](#security-policy) blocks scripts from elsewhere, except Cloudflare Web Analytics |
| Show `404.html`, with status 404, for missing addresses | Optional. Many hosts do this by themselves |

The app also works in a subfolder, such as `https://example.org/workbench/`; list only the origin, `https://example.org`. The not-found page expects the top level: in a subfolder, change its two addresses that start with `/`. Browsers keep saved settings by origin, so everything on the same origin can read them.

### This project's workflows in a fork

The two `deploy-` workflows publish to this project's hosts. In a fork, delete or disable them, or adapt them: `deploy-development-site.yml` needs only the repository's Pages source set to **GitHub Actions**, and `deploy-public-site.yml` needs the [one-time setup](#one-time-setup) with your own Cloudflare project name and address. Also delete `CNAME`, or put your own domain in it.

## Settings someone hosting their own copy may change

| Setting | Where |
| --- | --- |
| Addresses at which the application is ONLINE | `approvedOnlineOrigins` in [`js/site-config.js`](../../js/site-config.js) |
| Which of those addresses is the development site, or `null` for none | `developmentOrigin` in the same file |
| Which of those addresses has Cloudflare Web Analytics added by its host, or `null` for none | `webAnalyticsOrigin` in the same file |
| The main address, and the descriptions of the home page and of a board's page, for search engines | [`online-only/search.json`](../../online-only/search.json) |
| The GitHub project link, from which the **Raise GitHub Issue** link and the public site's release links are made | [`index.html`](../../index.html) for the Settings menu, and [`online-only/landing.html`](../../online-only/landing.html) for the landing page |
| The Cloudflare Pages project name and the public address | [`deploy-public-site.yml`](../../.github/workflows/deploy-public-site.yml) |
| The GitHub Pages custom domain | the repository's Pages settings; the [`CNAME`](../../CNAME) file is used only if Pages publishes from a branch |

### Changing the approved origins

1. Edit the list in `js/site-config.js`. Each entry is an exact origin, `https://host` or `https://host:port`, with no path or trailing slash. `www.example.org` and `example.org` are different origins.
2. Set `developmentOrigin` to one of them, or to `null` if you have no development site. Set `webAnalyticsOrigin` to `null` unless your host adds Cloudflare Web Analytics; otherwise your site would say that it does.
3. Update the two origins named in [`docs/testing/environment_test.js`](../testing/environment_test.js), which checks them. Every other test reads the list from the configuration file.
4. Run `npm run test:core` and `node scripts/test.js --browser-only --only=environment`.

## The flag

[`js/environment.js`](../../js/environment.js) sets `window.PCB_ENVIRONMENT` to `ONLINE` or `OFFLINE` at every startup. It is `ONLINE` only when the page's exact `http` or `https` origin is in the list. It is `OFFLINE` for every other address, including `file://` and `localhost`, for a sandboxed frame, and when anything is missing or uncertain. It reads nothing stored, no URL parameter and nothing from the network, and it cannot be changed or deleted once set.

`index.html` loads `js/site-config.js` and then `js/environment.js` before every other script.

Test `window.PCB_ENVIRONMENT === 'ONLINE'`, never `!== 'OFFLINE'`, so that a missing flag means OFFLINE. Do not detect the environment anywhere else.

## Online-only code

Online-only code lives in `online-only/`, outside `assets/`, `css/`, `js/` and `data/`, which the offline ZIP takes whole.

The rules for its scripts:

- Every script's file name starts `online-`.
- Its first line is a comment starting `ONLINE-ONLY`. The header comment says what the script does and what it depends on.
- The whole script is one function that begins with `if (window.PCB_ENVIRONMENT !== 'ONLINE') return;`.
- The core application never refers to it.

`online-only/online-loader.js` checks the flag and then loads the scripts named in its `ONLINE_ONLY_SCRIPTS` list, in order. Only the online build's copy of `index.html` refers to the loader.

The core test `docs/testing/environment_test.js` checks these conventions.

### Adding an online-only script

1. Add `online-only/online-<name>.js`, following the conventions above.
2. Add its path to `ONLINE_ONLY_SCRIPTS` in the loader.
3. Keep related functionality in one file where practical.

The core test fails if the list and the folder disagree.

### The development notice

`online-only/online-development-notice.js` puts a notice at the top of the Settings menu, and of the [landing page](#the-landing-page-and-board-addresses), saying that the site is for testing ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)). It appears only when the flag is ONLINE and the page's origin is `developmentOrigin`. Every website gets the same files, so the script is also on the public website, where it does nothing. If the build was given `--development-source`, as the development site's is, the notice also says which branch and commit the site is [showing](#showing-a-branch) ([#206](https://github.com/MrClump/Amiga-PCB-Workbench/issues/206)).

Such a build also has a link at the foot of the notice, **Not yet released**, with a count, to `unreleased.html`. That page, made from `online-only/unreleased.html` by `scripts/unreleased.js`, lists the first sentence of each entry under **Unreleased** in `CHANGELOG.md`, to help judge whether a release is due. Entries on `main` are listed as merged; entries only on the branch being shown are listed apart. Known issues are left out, and so is anything with no changelog entry. The public website has neither the page nor the link.

The offline ZIP holds the `developmentOrigin` setting, which it does not use, but not the script.

### The websites' links and the analytics notice

`online-only/online-public-site.js` adds to the Settings menu, and to the foot of the [landing page](#the-landing-page-and-board-addresses) ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151), [#183](https://github.com/MrClump/Amiga-PCB-Workbench/issues/183)):

- **Raise GitHub Issue**, at every online address, including `developmentOrigin`. It opens a new, blank issue at the GitHub project's `/issues/new`. That works while the repository allows blank issues; do not set `blank_issues_enabled: false` in an issue template `config.yml`.
- **Download offline version** and **Release notes**, at every online address except `developmentOrigin`. They point to the ZIP and the GitHub Release of the version being served (`js/version.js`), so they are still right after a rollback. A development build has no release, so it shows neither.
- The analytics notice, at `webAnalyticsOrigin` only. The setting controls the notice, not analytics itself. If analytics is ever switched off, set it to `null`.

It also lets the menu scroll, at every online address, when it is taller than the screen.

### The new version message

`online-only/online-update-notice.js` says once, in the middle of the page, that the website has a newer version than the one this browser last used, with **View changelog** and **Dismiss** buttons ([#191](https://github.com/MrClump/Amiga-PCB-Workbench/issues/191)). It is on every online address.

It compares the release in `js/version.js` with the `lastUsedVersion` preference, number by number; `+dev` is ignored, so on the development site it appears only when the release number goes up. The new version is saved before the message is shown, so it cannot come back, and nothing is shown if saving fails. A first visit and a rollback are stored silently. It waits for the application to start, and is styled in the script so that the offline ZIP holds nothing of it.

To see it again on a website, run this in the browser console and reload:

```js
PCBStorage.setPreference('lastUsedVersion', '0.18.00')
```

### The seasonal snow

`online-only/online-snow.js` draws pixel snow in the blank areas round the board, by itself from 20 December to 4 January each year, starting in December 2027. The dates are at the top of the script and go by the visitor's own clock, read when the page loads. It is on every online address.

- `?snow` in the address turns it on at any time. `?snow&snowspeed=10` also makes it settle ten times faster (1 to 100).
- It needs **Accelerated rendering**, and does not appear if the visitor's system asks for reduced motion.
- It is never over the board: it has a canvas of its own, under the layer that receives the pointer, with the board's rectangle cut out. While the whole board is in view, snow settles on its top edge and at the foot of the viewer, until the board is moved.
- It follows the board by wrapping `viewChanged()` of Loupe's renderer from outside. If the snow fails, or Canvas drawing does, the snow is removed and the application carries on.

It stores nothing and requests nothing. The owner chose to leave it out of the README, the changelog and the Settings menu.

### The not-found page

`online-only/404.html` is the page a website shows for an address that does not exist. The online build puts it at the top level as `404.html`. Without it, Cloudflare Pages answers every such address with `index.html` and status 200, so a missing file would look as if it had been found.

### Search engines

The online build tells search engines about the public site ([#182](https://github.com/MrClump/Amiga-PCB-Workbench/issues/182)). Nothing here makes the application contact anything, and the offline ZIP has none of it.

- `online-only/search.json` holds `publicAddress` and `description`. The build puts both in the home page, as the description and the canonical address (the main address of the page), and makes a `sitemap.xml` that lists the home page. Each board's page has [its own](#the-landing-page-and-board-addresses), and is in the sitemap too. With `publicAddress` set to `null` there is no canonical address or sitemap. The build fails if either value is unsuitable.
- `online-only/_headers` goes to the top level of the output. Cloudflare Pages reads it and adds `X-Robots-Tag: noindex` at the project's `pages.dev` addresses only, so that search engines leave that copy out. Never add `X-Robots-Tag` there for the public address: it would take the site out of search results. The file's other rule, for every address, is part of the [security policy](#security-policy). Other hosts ignore the file.
- The development site is built with `--noindex`. Every page then asks to be left out, and there is no canonical address or sitemap, because GitHub Pages cannot send such a header.

There is no `robots.txt`. Cloudflare serves its own at the public address. Do not block the development site or `pages.dev` in one: a search engine that may not read a page never sees its request to be left out.

### The landing page and board addresses

The online build can publish a landing page as the website's home page, and give each board an address of its own, `board/<id>/`, so that visitor statistics and search engines can tell the boards apart ([#268](https://github.com/MrClump/Amiga-PCB-Workbench/issues/268)). It does so when `online-only/landing.html` exists. Without that file, the viewer is at the home address. The offline application has no landing page and opens straight into the viewer.

- **`online-only/landing.html`** is the page. It needs the loader's slot, like `index.html`, and one line where the links to the boards go: `<!-- boards: added by the online build -->`.
- **`assets/boards/<colour>/<id>.jpg`** is the picture of each board in each PCB colour, taken by `node scripts/capture_board_pictures.js`. They belong to the application, which shows them in its board menu ([#293](https://github.com/MrClump/Amiga-PCB-Workbench/issues/293)); the landing page shows the green ones. The build fails if one is missing.
- **`online-only/features/*.jpg`** are the close-ups beside the introduction, each showing a feature in use, taken by `node scripts/capture_feature_pictures.js`. `online-only/online-landing.js` has their order and captions, and changes them every five seconds. They have no controls, by the owner's decision. They stay still for a visitor whose device asks for less movement, and are neither shown nor fetched on a narrow screen.
- **The boards** come from `js/board-registry.js`. The build reads it as text and never runs it, because the development site is built from branches whose code must not run in the workflow. Keep each board on one line, written like the others; anything else stops the build.
- **Each board's page** is a copy of `index.html` with its own title, description, main address and board. Two attributes on its `<body>` say where things are: `data-app-root`, the way to the site's top level, and `data-board-address`, the address of a board, with `{board}` for its ID. The repository's `index.html` has neither.
- **`boardDescription`** in `online-only/search.json` describes a board's page to search engines, with `{board}` for the board's name. Without it, the page has the home page's description.
- **`online-only/online-landing.js`** sends an old `?board=<id>` link to that board's address, keeping any other options, or says that there is no such board. It shows **Continue with** and the last board used, from the `lastBoardId` preference, and on a board's page makes the logo a link to the landing page. IDs from the address and from storage are only compared with the registry's own.
- On a board's page, the page's own board wins over `?board=` and over the last board used, and the board selector goes to the other board's address. That address takes the place of the board in view in the browser's history, so **Back** returns to the page from which the first board was opened: the landing page or, for a visitor who followed a link to a board, the site with that link.
- Every address is relative, so the site still works in a subfolder. The boards are ordinary links, so they can be followed without scripts.

Scripts, `.css`, `.jpg`, `.png` and `.svg` files in `online-only/` are published under their own names. Nothing in the folder reaches the offline ZIP.

### Removing online-only code

To remove one feature, delete its script and its entry in the loader's list. To remove all of it, delete the `online-only/` folder, and `--noindex` from `deploy-development-site.yml` if you use that workflow. No core file needs to change, and the tests then skip the online-only cases.

## Building each version

Both versions are built from a commit (`HEAD` unless `--commit=` names another), never from uncommitted files. Both need only Node and Git.

| Version | Command | Result |
| --- | --- | --- |
| Offline | `node scripts/build_release_zip.js --version=vX.Y.Z --out=<folder>` | The release ZIP: the files listed in [`package-contents.txt`](../../package-contents.txt) |
| Online | `node scripts/build_online.js --out=<new folder>` | A folder with the same files, plus the website's own files, not-found page and `_headers` in `online-only/`, the [landing page](#the-landing-page-and-board-addresses) as `index.html`, the viewer at `board/<id>/` for each board, and `sitemap.xml`. Add `--noindex` for a copy that [search engines](#search-engines) should leave out, and with it `--development-source=<words>` to [say what the copy was made from](#showing-a-branch) |

Of the files in both, only the HTML pages differ: the online build gives each one the [website's security policy](#security-policy) (and, with `--noindex`, the request to be left out), and in `index.html` adds the [search engine tags](#search-engines) and fills a slot. The repository's copy has one empty slot, which the online build replaces with the loader's script tag in its own copy:

```html
<!-- online-only scripts: added by the online build -->
```

Do not fill the slot in the repository. Both builds fail if it is missing, repeated or filled, or if a website-only file would reach the ZIP. The online build also fails if a file is larger than 25 MiB, the Cloudflare Pages limit.

Each build works under a temporary name (containing `.partial-`), checks the result against the commit, and only then gives it its final name. If a build fails, it exits with an error and nothing has the final name. If a build is interrupted, a `.partial-` file or folder may remain; delete it. Neither build overwrites an existing output.

If `online-only/` has been deleted, the online build leaves the slot empty and says so. The output is then the offline application.

To try the online output, serve its folder on `localhost`. The flag is OFFLINE there, so the loader loads nothing; the browser tests cover the approved addresses.

## Publishing the development site

[`.github/workflows/deploy-development-site.yml`](../../.github/workflows/deploy-development-site.yml) runs on every push to `main`. It builds the online output, with `--noindex`, and publishes that folder, and nothing else, to GitHub Pages at `https://dev.amigapcbworkbench.app` ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)). It can also be run by hand on `main`, from the repository's **Actions** page. While a branch is [being tested on the site](#showing-a-branch), it publishes that branch instead of `main`.

- It does not wait for the tests on `main`; a pull request runs them before it is merged.
- If the build or the publishing fails, the site already published stays in place. Read the failed run, then rerun it or push a fix.
- Every run, including a rerun of an old one, looks up what to publish when it starts.
- It uses no secret and does not touch the public website. Only its publishing job can write to Pages, and that job runs no code from the repository.

These settings are the owner's, under **Settings → Pages** in the repository: **Source** is **GitHub Actions**, **Custom domain** is `dev.amigapcbworkbench.app`, and **Enforce HTTPS** is ticked. The DNS record for `dev` in Cloudflare is a CNAME to `mrclump.github.io`, set to **DNS only**.

### Showing a branch

To test a change before it is merged, its pull request has the label **`test on dev site`** ([#206](https://github.com/MrClump/Amiga-PCB-Workbench/issues/206)). Every new pull request is given it when it is opened, unless another open one has it: then the owner chooses which to show ([Git workflow](GIT_WORKFLOW.md#working-rules)). The site shows that branch a few minutes later, and again after each push to it. When the pull request is merged or closed, or the label is removed, the site goes back to `main`. The notice at the top of the Settings menu says which branch and commit the site is showing.

- If several open pull requests have the label, the most recently labelled one is shown. Merging a different pull request does not interrupt the test.
- The branch is shown as it is, not merged with the latest `main`.
- GitHub does not start the first workflow below while the pull request has merge conflicts. Merge `main` into the branch, or run **Publish development site** by hand.
- The label does nothing on a pull request from a fork.
- The site's saved settings are shared by every branch shown there. Say so in the pull request if a branch changes what is stored.
- If a branch cannot be built, the site stays as it was. Removing the label brings back `main`.

How it works:

1. [`development-site-label.yml`](../../.github/workflows/development-site-label.yml) runs when a labelled pull request changes, or when the label is added or removed. It has no permissions, checks nothing out and only finishes.
2. That starts `deploy-development-site.yml`, by `workflow_run`, which always runs `main`'s copy on `main`. It takes nothing from the pull request's run except that it succeeded.
3. [`scripts/choose_development_source.js`](../../scripts/choose_development_source.js) asks GitHub which open pull request to show, or chooses `main`.
4. `main`'s `scripts/build_online.js` packages that commit, with `--development-source` to say what it was made from and `--main=HEAD` to say what counts as merged. It reads the files with Git and runs none of them, so no code from the branch runs in the workflow. A branch that changes the build itself is therefore packaged by `main`'s version of it.

Do not merge the two workflows by using `pull_request_target`. GitHub has blocked it by default in public repositories since 2 December 2026, because it is easily misused.

To go back to publishing the whole branch, set **Source** to **Deploy from a branch**, `main`, `/ (root)`.

## Publishing the public site

[`.github/workflows/deploy-public-site.yml`](../../.github/workflows/deploy-public-site.yml) publishes a release to Cloudflare Pages at `https://amigapcbworkbench.app` ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)). It runs by itself when an official GitHub Release is published, and can be run by hand to [roll back](RELEASE_PROCESS.md#rolling-back-the-public-site).

1. **Check.** `scripts/check_public_release.js` refuses a draft, a pre-release, a release without its ZIP, a tag that does not match `js/version.js`, and a release made before the online build existed (v0.18.00 and earlier).
2. **Build.** The release's own `scripts/build_online.js` builds from its tag, not from `main`, and enforces the 25 MiB file limit.
3. **Publish.** A separate job uploads that folder with [Wrangler](https://developers.cloudflare.com/workers/wrangler/), Cloudflare's command-line tool. It runs no script from the repository or the release.

If any step fails, the site already published stays in place. The workflow does not touch `main` or the development site, which has its own workflow and its own host.

**Wrangler** is the only third-party tool. Its version and those of everything it needs are fixed, with hashes, in `deploy/wrangler/`, which is outside `.github/` because Dependabot refuses to change npm files there. It is not part of the application or the tests. Its install scripts are not run. Dependabot proposes updates; no pull request check performs an upload, so rehearse a deployment after merging one.

### One-time setup

These steps are the owner's. The project name must be exactly `amiga-pcb-workbench`, and its production branch `main`; otherwise uploads become previews and the public address does not change.

1. **Create the Pages project.** In a terminal, in a checkout of the repository, run these three commands. The second opens Cloudflare in the browser to sign in.

   ```sh
   npm ci --ignore-scripts --prefix deploy/wrangler
   node deploy/wrangler/node_modules/wrangler/bin/wrangler.js login
   node deploy/wrangler/node_modules/wrangler/bin/wrangler.js pages project create amiga-pcb-workbench --production-branch=main
   ```

   Then run the second command again with `logout` in place of `login`, so that the sign-in is not left on the computer.
2. **Create the API token.** In Cloudflare, open **Account API tokens → Create Token → Custom Token**. Give it one permission, **Account · Cloudflare Pages · Edit**, for this account only. Copy the token.
3. **Store it in GitHub.** In the repository, open **Settings → Environments → New environment** and name it `public-site`. Under **Deployment branches and tags**, choose **Selected branches and tags** and add the branch `main` and the tag pattern `v*`. Add two environment secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. **Rehearse**, before the address is connected: see below.
5. **Connect the address.** In Cloudflare, open **Workers & Pages → amiga-pcb-workbench → Custom domains → Set up a custom domain** and enter `amigapcbworkbench.app`. Cloudflare creates the DNS record. Leave the `dev` record as it is.
6. **Redirect `www` to the main address** ([#181](https://github.com/MrClump/Amiga-PCB-Workbench/issues/181)). Do not add `www` as a custom domain of the Pages project: the application would be OFFLINE there, and browsers would keep separate saved settings for it. Instead, in Cloudflare, open the domain and:
   1. Under **DNS → Records**, add an `A` record named `www` with the address `192.0.2.1`, set to **Proxied**. The address is a placeholder that is never contacted, because Cloudflare answers with the redirect. Leave the other records as they are.
   2. Under **Rules → Overview**, choose **Create rule → Redirect Rule**, then **Wildcard pattern**. Enter the request URL `http*://www.amigapcbworkbench.app/*`, the target URL `https://amigapcbworkbench.app/${2}` and the status code `301`, tick **Preserve query string**, and choose **Deploy**. If Cloudflare warns that it may not be proxying traffic for **http**, it has misread the start of the pattern as a host name: with the `www` record in place, choose **Ignore and deploy rule anyway**.

   To check it, run `curl -sI "https://www.amigapcbworkbench.app/index.html?a=1"` (`curl.exe` in PowerShell). It should answer `301` with the location `https://amigapcbworkbench.app/index.html?a=1`, and the same for `http://`. Cloudflare Pages then drops the `.html` itself, so a browser ends at `/?a=1`. If `www` cannot be found at first, your network may have remembered that it did not exist; that lasts up to 30 minutes.
7. **Switch on analytics.** In the same project, open **Metrics → Web Analytics → Enable**. It takes effect at the next deployment.

Cloudflare's Pages permission covers every Pages project in the account; it cannot be limited to one. That is why the token is in an environment that only `main` and `v*` tags can use.

### Rehearsing a deployment

The public address was connected on 22 December 2026, so this no longer applies to this project; it is kept for anyone setting up their own site. Until the address is connected, deployments appear only at the project's `pages.dev` address, where the application is OFFLINE, so it shows none of the online-only features. Publish a GitHub **pre-release**, then run the workflow by hand on `main` with its tag and **Allow a pre-release** ticked. Never tick that once the public address is connected: it would put a pre-release on the public site.

## Visitor analytics

The public site uses Cloudflare Web Analytics. Cloudflare adds its script to the pages as it publishes them, so the repository has no analytics code, and neither the development site nor the offline application has analytics. The owner accepted it on 22 December 2026, from this summary of [Cloudflare's documentation](https://developers.cloudflare.com/web-analytics/):

| Requirement | What Cloudflare says |
| --- | --- |
| Aggregate visitor numbers | It counts page views and visits. A visit is a page view that came from another site or a direct link, so it is not a count of different people |
| No cookies or profiling | It uses no cookies or `localStorage`, and does not fingerprint visitors by address, browser or other data |
| No cross-site tracking | It does not track individual visitors across its customers' sites |
| No unnecessary personal data | It records page address (without the query string), referring site, country, browser, operating system, device type and page timings. Like any host, Cloudflare still receives each visitor's IP address in order to answer the request |
| How long | Every record for 7 days, then about a tenth of them; the dashboard shows six months |
| Not needed by the app | The app never refers to it, and works if the script is blocked, as many ad blockers do. Those visits are not counted |

### Connection-failure reports

Separately from Web Analytics, Cloudflare adds `NEL` and `Report-To` headers to the public site's responses. They ask browsers that support it to tell Cloudflare when a connection to the site fails; successful visits are not reported. [Cloudflare says](https://developers.cloudflare.com/network-error-logging/) that a report holds the page address, the referring page and technical details of the failure, that it uses the visitor's IP address briefly to work out their country, area and network and does not log it, and that it stores no personal data. It does not say how long it keeps the details it works out. The owner accepted this on 22 December 2026. To switch it off, use **Network → Network Error Logging** for the domain in Cloudflare; its documentation does not say whether that covers a site hosted on Pages, so check the headers afterwards.

## Security policy

`index.html` carries a content security policy: one line that tells the browser what the page may load. This is the one in the repository and the offline application.

```html
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'">
```

| Part | What it does |
| --- | --- |
| `default-src 'none'` | Blocks everything that is not allowed below, including `fetch` |
| `script-src 'self'` | Runs only the application's own script files |
| `style-src 'self'` | Uses only the application's own style sheets |
| `style-src-attr 'unsafe-inline'` | Allows `style="…"` attributes, which the board artwork needs. It does not allow inline scripts |
| `img-src 'self'` | Shows only the application's own pictures |
| `base-uri 'none'`, `form-action 'none'` | Stops added markup from redirecting the application's file addresses or sending a form anywhere |

It does not affect links that the user clicks.

The online build makes additions in its own copies of the pages, for Cloudflare Web Analytics ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)) and for the [feedback form](#the-feedback-form) ([#323](https://github.com/MrClump/Amiga-PCB-Workbench/issues/323)):

| Part | What it adds |
| --- | --- |
| `script-src 'self' https://static.cloudflareinsights.com` | Cloudflare's script |
| `connect-src 'self' https://cloudflareinsights.com https://api.amigapcbworkbench.app` | Where the script may send its counts (Cloudflare uses its own address or the site's, depending on how it adds the script), and where the feedback form sends |

The public site also sends `Content-Security-Policy: frame-ancestors 'none'` with every page, from `online-only/_headers` ([#280](https://github.com/MrClump/Amiga-PCB-Workbench/issues/280)). It stops any other website from showing the site inside its own page, where it could trick a visitor into pressing the buttons that import or delete saved data. Browsers ignore `frame-ancestors` in a `<meta>` policy, so it has to be a header, and they apply both policies together. The development site does not have it, because GitHub Pages cannot send one, and neither does a copy on a host that ignores the file. After a release that changes the file, check the header on the live site.

Both websites get the same policy in their pages, so the development site's allows the script too, but nothing adds it there.

The owner approved these texts, and any change to one needs the owner's approval. A change to the policy in the pages must be made in all six pages, in `online-only/404.html`, in `scripts/build_a1200_rev1d1.py`, which generates the A1200 page, in `scripts/online_build.js`, and in `docs/testing/distributions_test.js`, which checks them.

## The feedback form

The website has a form that sends feedback to the owner by email ([#323](https://github.com/MrClump/Amiga-PCB-Workbench/issues/323)). It is the one part of the project that runs on a server, an exception the owner approved for the website only; the offline application has neither the form nor any of this.

- **[`online-only/online-feedback.js`](../../online-only/online-feedback.js)**, with `feedback.css` beside it, adds **Send feedback** and **Privacy** after **Raise GitHub Issue**, in the Settings menu and at the foot of the landing page, at every online address. Each opens a window over the page. The form has a type, a message, an optional email address and a board, which starts as the one open; the app version goes with it. Nothing is sent until **Send** is pressed, nothing is kept in the browser's storage, and if sending fails the message stays in the form. **Privacy** is the statement of what the websites receive and keep. Its words are in the script: change them, and their date, whenever what the websites send or keep changes.
- **[`workers/feedback/`](../../workers/feedback/)** holds the small Cloudflare Worker that receives a message and emails it to one fixed recipient, with its configuration. It is in neither distribution. It accepts `POST /feedback` from the two websites only, checks and limits every field, lets one visitor send one message a minute (approximately, and counted separately in each Cloudflare location), and stores and logs nothing. The sender and recipient are secrets set where it runs; no address is in the repository. Deploying it is the owner's step, and no workflow does it. The core test `docs/testing/feedback_worker_test.js` runs it with stand-ins for Cloudflare's services, so it does not show that an email arrives.

Someone hosting their own copy needs none of this: delete `workers/`, `online-only/online-feedback.js`, `online-only/feedback.css` and the script's line in `online-loader.js`. To use it, change the origins in `feedback.mjs` to match `js/site-config.js`; the address in `online-feedback.js`, in `wrangler.jsonc` and in the online policy in `scripts/online_build.js`; and the privacy statement, which describes this project's own websites.

## Dependencies

| File | Depends on |
| --- | --- |
| `js/environment.js` | `js/site-config.js` |
| `online-only/online-loader.js` | `window.PCB_ENVIRONMENT` |
| `online-only/online-development-notice.js` | `window.PCB_ENVIRONMENT`, `developmentOrigin` in `js/site-config.js`, the `#settingsMenu` element in `index.html` or `#landingNotices` in `online-only/landing.html` |
| `online-only/online-landing.js` | `window.PCB_ENVIRONMENT`, `window.PCB_BOARD_REGISTRY` in `js/board-registry.js`, `window.PCBStorage` in `js/storage.js`, the `#landing`, `#landingNotices` and `#continueBoard` elements and board links of the landing page, and `#appLogo` and the `data-app-root` of a board's page |
| `online-only/online-public-site.js` | `window.PCB_ENVIRONMENT`, `developmentOrigin` and `webAnalyticsOrigin` in `js/site-config.js`, `window.APP_VERSION` in `js/version.js`, the `#settingsMenu` element in `index.html` or `#siteLinks` and `#siteNotes` in `online-only/landing.html`, and the GitHub project link in each |
| `online-only/online-feedback.js` | `window.PCB_ENVIRONMENT`, `window.APP_VERSION` in `js/version.js`, `window.PCB_BOARD_REGISTRY` in `js/board-registry.js`, `online-only/feedback.css`, the `#settingsMenu` and `#settingsToggle` elements in `index.html` or `#siteLinks` in `online-only/landing.html`, and the link that `online-public-site.js` adds |
| `online-only/online-update-notice.js` | `window.PCB_ENVIRONMENT`, `window.APP_VERSION` in `js/version.js`, `window.PCBStorage` in `js/storage.js`, the `.app-header`, `#status` and `#openChangelog` elements in `index.html`, `#pcbSvg` once the app has started |
| `online-only/online-snow.js` | `window.PCB_ENVIRONMENT`, the `#status` and `#svgHost` elements in `index.html`, and from `js/loupe.js` `renderer` with its `viewChanged()`, `svg`, `vb`, `side`, `viewScale()`, `readBoardViewBox()` and `BENCHMARK` |
