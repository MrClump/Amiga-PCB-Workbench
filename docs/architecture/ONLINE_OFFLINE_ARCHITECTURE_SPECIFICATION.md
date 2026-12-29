# Amiga PCB Workbench – Online and Offline Architecture Specification

**Status:** Implemented; final acceptance is [#152](https://github.com/MrClump/Amiga-PCB-Workbench/issues/152) (see [section 11](#11-implementation-status))

**Purpose:** Define the requirements for producing and operating the hosted online application and downloadable offline application, together with their associated websites, hosting, deployment, DNS and analytics arrangements.

**Relationship to the application requirements:** The [application requirements](../AI_DEVELOPMENT_GUIDE.md#application-requirements) in the AI development guide apply to every part of this document, in both the online and offline environments. This document adds to them and does not override them. If the two conflict, stop and ask the owner. The order of implementation is set out in the [implementation roadmap](../development/ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md).

In this document, "module" means a script file. Online-only code follows the same classic-script rule as the rest of the application; it does not use ES modules.

## 1. Shared application codebase

- Maintain one shared application codebase in a single GitHub repository.
- Both the hosted website and offline application must be generated from this shared codebase.
- Core application functionality must behave consistently in both environments.
- The online and offline distributions may contain different files, but must be generated from the same underlying source code.
- Browsers keep storage separately for each address. The public website, the development website and each offline copy therefore keep separate preferences and saved board views. This is expected behaviour, not a defect.

## 2. Feature classification and implementation scope

Feature classification and GitHub issue labelling are governed by [Enhancement labels](../AI_DEVELOPMENT_GUIDE.md#enhancement-labels) in the AI development guide.

The labels have the following technical implications:

- `enhancement (offline)` – the enhancement must be implemented in the shared application so that it is available in both the hosted website and downloadable offline application.
- `enhancement (online)` – the enhancement must be implemented as online-only functionality and must be excluded from the downloadable offline application.

Additional requirements:

- Offline enhancements must comply with the requirements of both distributions.
- Online-only enhancements must comply with the online/offline environment detection and execution requirements defined in this specification.
- Existing functionality must retain its established classification unless a change is explicitly agreed.
- Classification must be reflected in implementation, testing and release arrangements.
- There must be no silent changes to the agreed scope.

## 3. Separation of online-only code

Online-only functionality must be maintained separately from the core application.

- All online-only functionality must be contained in dedicated files or modules rather than embedded within the main application code.
- Related online-only functionality should be grouped together into as few dedicated files or modules as is reasonably practical.
- Avoid unnecessary fragmentation into numerous small files, particularly files that contain only a trivial or single-line piece of functionality.
- The online website distribution must include the required online-only files.
- The offline application distribution must exclude online-only files entirely.
- The downloadable offline application ZIP must not contain any online-only files, modules or functionality.
- The core application must not depend on online-only files being present.
- The shared GitHub repository remains the single source of truth. Separate online and offline source codebases must not be maintained.
- Online and offline distributions are separate build outputs generated from the same source code.

### 3.1 Building the offline distribution

- The offline distribution is the existing release ZIP. `scripts/build_release_zip.js` builds it from the list of required files in `package-contents.txt` (issue #48), and the core check `docs/testing/package_contents_test.js` checks that list.
- That list includes `assets/`, `css/`, `js/` and `data/` whole. Online-only files must therefore live in a folder the list does not include, never inside those four folders.
- The package-contents check must be extended to fail if any online-only file would be included in the offline ZIP.

### 3.2 Building the online distribution

- There is one `index.html` in the repository, and it is edited directly. It contains one clearly marked, empty slot for online-only scripts, for example `<!-- online-only scripts: added by the online build -->`.
- The repository's `index.html` is the offline application: opened from disk, it contains no online code and makes no reference to online-only files.
- A separate online build script, alongside `scripts/build_release_zip.js`, copies the application files and the online-only folder into the online output and fills the slot in its copy of `index.html`. The slot is filled with the online loader, which checks the environment flag (section 4) and only then loads the other online-only scripts. The build never changes the repository's `index.html`.
- The online build publishes `online-only/landing.html` as the website's home page, and a copy of `index.html` for each board at `board/<id>/` ([#268](https://github.com/MrClump/Amiga-PCB-Workbench/issues/268)). The offline application has neither and opens straight into the viewer.
- The online output is generated afresh on every build and is never edited by hand, so it cannot drift from the source.
- The public website and the development website use the same online build. The build can also write the online output to a local folder for development.
- An automated check must confirm that the slot exists in `index.html`, that the offline output leaves it empty, and that the online output fills it.
- The exact folder name, file naming conventions and build script details remain design decisions for the implementation.

## 4. Online/offline environment detection and execution control

A centralised mechanism must determine whether the application is running in an approved online environment or offline.

**Approved online origins:**

- `https://amigapcbworkbench.app`
- `https://dev.amigapcbworkbench.app`

Requirements:

- A centralised environment check must take place during application startup, before any online-only functionality can execute or initialise.
- The environment must be identified using a single central application flag, named `ONLINE` or `OFFLINE`.
- The approved online origins must be defined together in one clearly identifiable, documented location in the source code, separate from the environment-detection logic where practical.
- The list of approved origins must be straightforward for a maintainer or someone hosting their own copy of the open-source application to find and change.
- Origin values must not be duplicated or hard-coded across individual features or modules; the central environment-detection mechanism must use the single authoritative list.
- Configuration values that maintainers or people hosting their own copy may need to change must be centralised in clearly identifiable locations wherever practical, rather than duplicated or scattered throughout the codebase.
- The application must be classified as ONLINE only when its exact origin matches one of the two approved addresses above.
- All other origins must be classified as OFFLINE, including:
  - `file://`
  - `localhost`
  - Unknown domains.
  - Any other unapproved origin.
- The same location also names which approved origin is the development website, so that online-only code can show the development notice there and nowhere else ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)). This does not affect the flag.
- The environment must be recalculated at every application startup.
- The application must not rely on a previously stored environment value.
- There must be one authoritative environment flag. Individual features must not implement their own independent environment detection.
- Online-only code must never execute, initialise or be invoked when the environment is OFFLINE.
- Online-only modules must not be loaded unless the environment has been identified as ONLINE.
- If the environment cannot be determined with certainty, the application must default to OFFLINE.
- The offline application must not access the internet to determine its operating mode.
- Core application functionality must not depend on online-only code.

### 4.1 Forcing the online state for testing

`localhost` and `file://` are always OFFLINE, so online-only code cannot run in local development or in the automated tests without help. A test-only way of forcing the ONLINE state is therefore required.

- The preferred approach needs no override in the application at all: the browser tests serve the built online output as if it came from an approved origin, for example by routing requests in Playwright.
- If an override in application code proves necessary, it must be impossible to activate on either website or in the offline application, for example from a URL parameter, stored data or the browser console. It must not rely on a stored environment value, and it needs the owner's approval before it is implemented.
- Tests must cover both the forced ONLINE state and confirmation that the same mechanism cannot turn ONLINE on outside the tests.

## 5. Identification and removal of online-only code

Online-only functionality must be easy to identify and remove without affecting the core application.

- All online-only files and modules must be clearly identified.
- Consistent naming conventions and comments must be used to identify online-only functionality.
- Comments must explain the purpose of online-only modules and their dependencies.
- Online-only functionality must be removable without breaking core application functionality.
- Removing online-only code must not require modifications to the core PCB inspection functionality.
- Dependencies between online-only and shared functionality must be minimised and documented.
- Shared code required by the offline application must not be incorrectly classified as online-only.
- These conventions must be applied consistently throughout the codebase.
- Project documentation must explain how to configure and build the application for self-hosting, including how to update the approved online origins and produce the online and offline distributions.
- The documentation must describe the general requirements for hosting the online distribution as a static website, without requiring self-hosters to use the project's own hosting providers.

The intention is to allow someone maintaining an offline copy of the application to remove website-specific functionality without having to modify the underlying PCB application, and to allow others to host their own online copy without having to reverse-engineer the configuration.

## 6. Online and offline testing

Both distributions must be tested as part of development and release validation.

Testing must confirm:

- The hosted application operates correctly at both approved online origins.
- The offline application operates correctly without internet access.
- Core functionality behaves consistently in both environments.
- Online-only functionality is available in the hosted application.
- Online-only files are absent from the offline distribution.
- The offline application does not attempt to load or reference online-only files.
- The generated offline ZIP is inspected to confirm that it contains all required offline application files and no online-only files, modules or functionality.
- The offline application makes no external network requests during normal operation. Analytics is added by the public website's host (section 9), is never part of the offline distribution and must not affect core application operation.
- The repository's `index.html` keeps its online-only slot empty, the offline output leaves it empty, and the online output fills it (section 3.2).
- The central environment flag is set correctly at startup.
- Unapproved origins are treated as offline.
- Online-only functionality cannot execute when the environment is offline.
- Browser compatibility is maintained in both environments.

## 7. Website structure

Two separate website environments will be maintained.

### 7.1 Public website

**Address:** `https://amigapcbworkbench.app`  
**Hosting:** Cloudflare Pages

The public website represents the latest official release.

Requirements:

- Always serve the latest successfully published official release.
- Deployment must be triggered automatically when a new GitHub Release is published.
- Deployment must use the exact files associated with the release tag, not the current contents of `main`.
- Only successfully completed releases may be deployed.
- A failed deployment must leave the existing public deployment intact.
- Provide a download link to the corresponding GitHub release.
- Provide access to relevant release information and GitHub documentation.
- Support rollback to a previously published release.
- Provide aggregate visitor statistics without tracking individual visitors, using the analytics the host adds (section 9).

**Decided 22 December 2026 ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)):** the Settings menu has two links, one to the ZIP asset attached to the GitHub Release and one to the GitHub Release page. Both are for the version being served.

### 7.2 Development website

**Address:** `https://dev.amigapcbworkbench.app`  
**Hosting:** GitHub Pages

The development website represents the current state of the `main` branch. It is the same online build as the public website, published at a different address and updated from `main` without waiting for a release, so that changes can be tested online during development.

Requirements:

- Reflect the current GitHub `main` branch.
- Deploy automatically following successful updates to `main`.
- Publish the online build output (section 3.2), not the repository as it is.
- Clearly identify the website as a development and testing environment.
- Make clear that features may be incomplete, experimental or subject to change.
- An offline ZIP download is not required.
- No analytics.

**Implementation ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)):** `.github/workflows/deploy-development-site.yml` publishes the online build output on every push to `main`. The development notice is at the top of the Settings menu. Before this, GitHub Pages published the whole `main` branch as it was, with no notice. A pull request labelled `test on dev site` is shown there in place of `main` until it is merged or closed or the label is removed, and the notice names the branch ([#206](https://github.com/MrClump/Amiga-PCB-Workbench/issues/206)).

## 8. Hosting, DNS and deployment

The two websites will use different hosting platforms but will be maintained from the same GitHub repository.

Cloudflare will manage DNS for both domains and direct visitors to the appropriate hosting platform.

### 8.1 Hosting and deployment overview

| Item | Public website | Development website |
|---|---|---|
| Address | amigapcbworkbench.app | dev.amigapcbworkbench.app |
| Hosting | Cloudflare Pages | GitHub Pages |
| DNS provider | Cloudflare | Cloudflare |
| Source | Latest release tag | `main` branch |
| Deployment trigger | GitHub Release published | Successful update to `main` |
| Purpose | Official stable release | Development and testing |
| Offline ZIP download | Yes | No |
| Analytics | Aggregate visitor statistics, added by Cloudflare | None |

The owner carries out every step in the hosting and DNS accounts: creating the Cloudflare Pages project, the DNS records and custom domains, the GitHub Pages settings, the deployment secrets and the analytics setting. An AI developer writes the workflows and gives the owner step-by-step instructions, but does not sign in to these services or change their settings.

### 8.2 Automated deployment

GitHub Actions will coordinate the deployment processes.

- Publishing a new GitHub Release must trigger deployment of the exact corresponding release tag to Cloudflare Pages.
- Successful updates to `main` must trigger deployment to GitHub Pages.
- The two deployment processes must be independent.
- Failure of one deployment must not affect the other.
- The build and deployment process must produce the appropriate online and offline distributions from the shared codebase.
- Deployment must only publish successfully completed build outputs.
- Failed builds or deployments must not replace the existing working website.
- The Cloudflare API token is stored as a GitHub Actions secret, with the narrowest permissions that allow deployment of this one Pages project. Cloudflare's narrowest is Pages Edit for the whole account, so the secret is kept in a GitHub environment that only `main` and `v*` tags can use.
- Each workflow grants its `GITHUB_TOKEN` only the permissions it needs, and third-party actions are pinned to a full commit SHA.

### 8.3 Rollback

The public website must support restoring a previously published release.

- The preferred rollback method is redeployment of the selected GitHub release tag.
- Rollback must not rely solely on Cloudflare's temporary deployment history.
- Published release versions must remain identifiable and available through GitHub Releases.
- Rolling back the public website must not modify the `main` branch or development website.
- Following a rollback, the normal automatic deployment process must continue to work for subsequent releases.
- The rollback process must be straightforward and documented.
- Only releases that include the online build can be deployed or rolled back to. Releases made before it, including v0.17.02 and earlier, cannot. This is an accepted limitation.

### 8.4 Cloudflare Pages file-size limit

Cloudflare Pages has a maximum individual file size of 25 MiB.

- No individual file deployed to Cloudflare Pages may exceed 25 MiB.
- A file-size check must be included in the build or deployment process.
- Deployment must fail before publication if an oversized file is detected.
- The offline release ZIP will be hosted through GitHub Releases and linked from the public website.
- The offline ZIP must not be included in the Cloudflare Pages deployment package. Its size is therefore not subject to the Cloudflare Pages individual-file limit.

### 8.5 Hosting security

The [security requirements](../AI_DEVELOPMENT_GUIDE.md#security) in the AI development guide apply to both websites. In addition:

- Both websites are served over HTTPS only. The `.app` top-level domain is on the browsers' built-in HTTPS-only (HSTS preload) list, so browsers never connect to either site over plain HTTP.
- The application defines a content security policy in a `<meta>` element in `index.html`, because GitHub Pages cannot set response headers. The same policy then applies on both websites and in the offline application.
- The offline application's policy must not allow any external origin. The online build may extend it to allow Cloudflare's analytics script on the public website (section 9).
- The policy must not break the offline application when it is opened from disk; this is tested before release.
- Deployment secrets and workflow permissions follow section 8.2.

### 8.6 Feedback form

An exception to the static, browser-only requirement, for the two websites only, approved by the owner on 29 December 2026 ([#323](https://github.com/MrClump/Amiga-PCB-Workbench/issues/323)):

- The websites may have a form that sends the visitor's feedback to the owner by email, through one Cloudflare Worker at `api.amigapcbworkbench.app`. The form and a privacy statement are in `online-only/online-feedback.js`.
- The offline application has none of its code, and its content security policy is unchanged.
- No database, cookies or browser storage; the Worker logs nothing; no email address is in the repository.
- The Worker, its configuration and its tests are in the repository; see [online/offline configuration](../development/ONLINE_OFFLINE_CONFIGURATION.md#the-feedback-form).

## 9. Visitor analytics

The objective is to establish how many people visit the public website without tracking individual visitors. The development website has no analytics.

Requirements:

- Collect aggregate visitor numbers.
- Avoid cookies, individual visitor profiling and cross-site tracking.
- Avoid collecting unnecessary personally identifiable information.
- Analytics must not require a backend database.
- Analytics must not become a dependency for application functionality.
- Analytics must not compromise offline operation.
**Chosen approach: Cloudflare Web Analytics, added by the host**

- Analytics on the public website is Cloudflare Web Analytics, which Cloudflare Pages adds to the pages itself when the setting is switched on for the project. The owner switches it on in the Cloudflare settings.
- Because Cloudflare adds it as it serves the pages, the analytics code is not in the repository and is not application code. The online-only code rules in sections 3 to 5 therefore do not apply to it, and it can never reach the offline distribution or the development website.
- The content security policy for the public website must allow Cloudflare's analytics script (section 8.5).
- Being cookieless does not automatically mean that a service performs no visitor measurement or tracking. What Cloudflare Web Analytics actually collects must be checked against the requirements above, and the owner must approve the result, before the setting is switched on.
- After it is switched on, testing must confirm that the analytics script appears on the public website only, and not on the development website or in the offline distribution.

## 10. Outstanding decisions

The following items remain to be agreed or confirmed:

1. **Decided 22 December 2026 ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)):** the public website links to both the ZIP asset and the GitHub Release page (section 7.1).
2. **Decided 22 December 2026 (#151):** the owner accepted Cloudflare Web Analytics, knowing that it counts visits rather than people. What it collects is in [online/offline configuration](../development/ONLINE_OFFLINE_CONFIGURATION.md#visitor-analytics).
3. **Decided 26 December 2026 ([#268](https://github.com/MrClump/Amiga-PCB-Workbench/issues/268)):** the statistics may also show which board is opened. Each board has an address of its own, which Cloudflare Web Analytics counts, and the notice says so. Nothing else is added.
4. **Decided 22 December 2026 (#151):** a notice in the public website's Settings menu, and since #268 on its landing page, with the wording in `online-only/online-public-site.js`.
5. The detailed GitHub Actions workflow and deployment configuration for the public website. **Decided 22 December 2026 ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)) for the development website:** publish on every push to `main`, without waiting for the tests on `main`; show the notice in the Settings menu, with the wording in `online-only/online-development-notice.js`; and name the development origin in `js/site-config.js` (sections 4 and 7.2). **Decided 22 December 2026 (#151) for the public website:** upload with Cloudflare's Wrangler, at an exact version with its own lockfile, in a job that runs nothing else.
6. **Decided 22 December 2026 (#151):** rehearse deployment, rollback and a failed deployment with two GitHub pre-releases, before the public address is connected.
7. **Decided 22 December 2026 ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)):** the folder for online-only files is `online-only/`; script names start `online-`, and each script's first comment line starts `ONLINE-ONLY` (section 3.2).
8. **Decided 22 December 2026 (#148):** the browser tests force the ONLINE state by serving the files as if from an approved origin, using Playwright. There is no override in application code (section 4.1).
9. **Decided 22 December 2026 ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)):** the content security policy allows only the application's own files, plus the inline style attributes in the board artwork; its text is in [online/offline configuration](../development/ONLINE_OFFLINE_CONFIGURATION.md#security-policy). `index.html` carries it (section 8.5), as did the five data-quality pages until they became a window in the app ([#164](https://github.com/MrClump/Amiga-PCB-Workbench/issues/164)). **Decided 22 December 2026 (#151):** the online build adds Cloudflare's script and reporting addresses to its own copies of the pages, the same for both websites.

## 11. Implementation status

Everything in this document is implemented and both websites are live. Each requirement is checked, with its evidence and the limits of the testing, in the [acceptance report](../testing/ONLINE_OFFLINE_ACCEPTANCE.md) ([#152](https://github.com/MrClump/Amiga-PCB-Workbench/issues/152)).

Implemented ([#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148)): the central configuration and environment detection (section 4), and the layout and conventions for online-only code, with its loader (sections 3 and 5). Implemented ([#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149)): the slot in `index.html`, the online build and the checks on both distributions (sections 3.1, 3.2 and 8.4), and the content security policy without the analytics allowance (section 8.5). Implemented ([#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)): the development notice, and the workflow that publishes the development website (sections 7.2 and 8.2). Implemented ([#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151)): the workflow that publishes the public website and rolls it back, its links and notice, and the policy's analytics allowance (sections 7.1, 8 and 9). The public website has been live since v0.19.00, published on 22 December 2026; see [online/offline configuration](../development/ONLINE_OFFLINE_CONFIGURATION.md).

Implemented (#268): the landing page and an address for each board. Further changes to these arrangements need the owner's agreement.
