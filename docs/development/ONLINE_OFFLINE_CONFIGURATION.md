# Online/offline configuration and online-only code

For maintainers and anyone hosting their own copy. It describes what is implemented ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148), [#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149), [#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)): the site configuration, the ONLINE/OFFLINE flag, where online-only code lives, how each version is built, how the development site is published and the security policy. The requirements are in the [architecture specification](../architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md). The only online-only feature is the development notice. Nothing publishes the public website yet.

## Settings someone hosting their own copy may change

| Setting | Where |
| --- | --- |
| Addresses at which the application is ONLINE | `approvedOnlineOrigins` in [`js/site-config.js`](../../js/site-config.js) |
| Which of those addresses is the development site, or `null` for none | `developmentOrigin` in the same file |
| The GitHub project link in the Settings menu | [`index.html`](../../index.html) |
| The GitHub Pages custom domain | the repository's Pages settings; the [`CNAME`](../../CNAME) file is used only if Pages publishes from a branch |

### Changing the approved origins

1. Edit the list in `js/site-config.js`. Each entry is an exact origin, `https://host` or `https://host:port`, with no path or trailing slash. `www.example.org` and `example.org` are different origins.
2. Set `developmentOrigin` to one of them, or to `null` if you have no development site.
3. Update the two origins named in [`docs/testing/environment_test.js`](../testing/environment_test.js), which checks them. Every other test reads the list from the configuration file.
4. Run `npm run test:core` and `node scripts/test.js --browser-only --only=environment`.

## The flag

[`js/environment.js`](../../js/environment.js) sets `window.PCB_ENVIRONMENT` to `ONLINE` or `OFFLINE` at every startup. It is `ONLINE` only when the page's exact `http` or `https` origin is in the list. It is `OFFLINE` for every other address, including `file://` and `localhost`, for a sandboxed frame, and when anything is missing or uncertain. It reads nothing stored, no URL parameter and nothing from the network, and it cannot be changed or deleted once set.

`index.html` loads `js/site-config.js` and then `js/environment.js` before every other script. The data-quality pages do not load them, because they have no online-only features.

Test `window.PCB_ENVIRONMENT === 'ONLINE'`, never `!== 'OFFLINE'`, so that a missing flag means OFFLINE. Do not detect the environment anywhere else.

## Online-only code

Online-only code lives in `online-only/`, outside `assets/`, `css/`, `js/` and `data/`, which the offline ZIP takes whole.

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

`online-only/online-development-notice.js` puts a notice at the top of the Settings menu saying that the site is for testing ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)). It appears only when the flag is ONLINE and the page's origin is `developmentOrigin`. Every website gets the same files, so the script is also on the public website, where it does nothing. The offline ZIP holds the `developmentOrigin` setting, which it does not use, but not the script.

### Removing online-only code

To remove one feature, delete its script and its entry in the loader's list. To remove all of it, delete the `online-only/` folder. No core file needs to change, and the tests then skip the online-only cases.

## Building each version

Both versions are built from a commit (`HEAD` unless `--commit=` names another), never from uncommitted files. Both need only Node and Git.

| Version | Command | Result |
| --- | --- | --- |
| Offline | `node scripts/build_release_zip.js --version=vX.Y.Z --out=<folder>` | The release ZIP: the files listed in [`package-contents.txt`](../../package-contents.txt) |
| Online | `node scripts/build_online.js --out=<new folder>` | A folder with the same files, plus the scripts in `online-only/` |

Only `index.html` differs between them. The repository's copy has one empty slot, which the online build replaces with the loader's script tag in its own copy:

```html
<!-- online-only scripts: added by the online build -->
```

Do not fill the slot in the repository. Both builds fail if it is missing, repeated or filled, or if a website-only file would reach the ZIP. The online build also fails if a file is larger than 25 MiB, the Cloudflare Pages limit.

Each build works under a temporary name (containing `.partial-`), checks the result against the commit, and only then gives it its final name. If a build fails, it exits with an error and nothing has the final name. If a build is interrupted, a `.partial-` file or folder may remain; delete it. Neither build overwrites an existing output.

If `online-only/` has been deleted, the online build leaves the slot empty and says so. The output is then the offline application.

To try the online output, serve its folder on `localhost`. The flag is OFFLINE there, so the loader loads nothing; the browser tests cover the approved addresses.

## Publishing the development site

[`.github/workflows/deploy-development-site.yml`](../../.github/workflows/deploy-development-site.yml) runs on every push to `main`. It builds the online output and publishes that folder, and nothing else, to GitHub Pages at `https://dev.amigapcbworkbench.app` ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)). It can also be run by hand on `main`, from the repository's **Actions** page.

- It does not wait for the tests on `main`; a pull request runs them before it is merged.
- If the build or the publishing fails, the site already published stays in place. Read the failed run, then rerun it or push a fix.
- Rerunning an old run publishes that run's older commit. To publish the latest, start a new run instead.
- It uses no secret and does not touch the public website. Only its publishing job can write to Pages, and that job runs no code from the repository.

These settings are the owner's, under **Settings → Pages** in the repository: **Source** is **GitHub Actions**, **Custom domain** is `dev.amigapcbworkbench.app`, and **Enforce HTTPS** is ticked. The DNS record for `dev` in Cloudflare is a CNAME to `mrclump.github.io`, set to **DNS only**.

To go back to publishing the whole branch, set **Source** to **Deploy from a branch**, `main`, `/ (root)`.

## Security policy

`index.html` and the five data-quality pages carry a content security policy: one line that tells the browser what the page may load. Both versions have the same one.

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

It does not affect links that the user clicks. The owner approved this text, and any change to it needs the owner's approval. A change must be made in all six pages, in `scripts/build_a1200_rev1d1.py`, which generates the A1200 page, and in `docs/testing/distributions_test.js`, which checks them.

## Dependencies

| File | Depends on |
| --- | --- |
| `js/environment.js` | `js/site-config.js` |
| `online-only/online-loader.js` | `window.PCB_ENVIRONMENT` |
| `online-only/online-development-notice.js` | `window.PCB_ENVIRONMENT`, `developmentOrigin` in `js/site-config.js`, the `#settingsMenu` element in `index.html` |
