# Online/offline configuration and online-only code

For maintainers and anyone hosting their own copy. It describes what is implemented ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)): the site configuration, the ONLINE/OFFLINE flag and where online-only code lives. The requirements are in the [architecture specification](../architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md). There is no online build yet ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)), and no online-only feature.

## Settings someone hosting their own copy may change

| Setting | Where |
| --- | --- |
| Addresses at which the application is ONLINE | `approvedOnlineOrigins` in [`js/site-config.js`](../../js/site-config.js) |
| The GitHub project link in the Settings menu | [`index.html`](../../index.html) |
| The GitHub Pages custom domain | the [`CNAME`](../../CNAME) file |

### Changing the approved origins

1. Edit the list in `js/site-config.js`. Each entry is an exact origin, `https://host` or `https://host:port`, with no path or trailing slash. `www.example.org` and `example.org` are different origins.
2. Update the two origins named in [`docs/testing/environment_test.js`](../testing/environment_test.js), which checks them. Every other test reads the list from the configuration file.
3. Run `npm run test:core` and `node scripts/test.js --browser-only --only=environment`.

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

`online-only/online-loader.js` checks the flag and then loads the scripts named in its `ONLINE_ONLY_SCRIPTS` list, in order. The list is empty. No page refers to the loader yet: the online build of #149 will add it to its own copy of `index.html`.

The core test `docs/testing/environment_test.js` checks these conventions.

### Adding an online-only script

1. Add `online-only/online-<name>.js`, following the conventions above.
2. Add its path to `ONLINE_ONLY_SCRIPTS` in the loader.
3. Keep related functionality in one file where practical.
4. The browser test replaces the loader's empty list with its own fixture. Once the list has entries, update `docs/testing/environment_browser_test.js` to match.

### Removing online-only code

To remove one feature, delete its script and its entry in the loader's list. To remove all of it, delete the `online-only/` folder. No core file needs to change, and the tests then skip the online-only cases.

## Dependencies

| File | Depends on |
| --- | --- |
| `js/environment.js` | `js/site-config.js` |
| `online-only/online-loader.js` | `window.PCB_ENVIRONMENT` |
