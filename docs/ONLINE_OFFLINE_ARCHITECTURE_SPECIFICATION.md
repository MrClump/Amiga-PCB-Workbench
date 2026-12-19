# Amiga PCB Workbench – Online and Offline Architecture Specification

**Status:** Draft – proposed architecture and requirements

**Purpose:** Define the requirements for producing and operating the hosted online application and downloadable offline application, together with their associated websites, hosting, deployment, DNS and analytics arrangements.

**Relationship to the General Application Specification:** This document is subordinate to the *Amiga PCB Workbench – General Application Specification*. All requirements in that document also apply to the online and offline application environments. Nothing in this document overrides those general requirements unless explicitly agreed.

## 1. Shared application codebase

- Maintain one shared application codebase in a single GitHub repository.
- Both the hosted website and offline application must be generated from this shared codebase.
- Core application functionality must behave consistently in both environments.
- The online and offline distributions may contain different files, but must be generated from the same underlying source code.

## 2. Feature classification and implementation scope

Feature classification and GitHub issue labelling are governed by the *Amiga PCB Workbench – General Application Specification*.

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
- The offline application must not attempt to load or reference missing online-only files.
- Online-only functionality must only be loaded or executed after successful online environment detection.
- The shared GitHub repository remains the single source of truth. Separate online and offline source codebases must not be maintained.
- Online and offline distributions are separate build outputs generated from the same source code.
- The exact file organisation, naming conventions and build mechanism remain design decisions and are not prescribed at this stage.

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
- The environment must be recalculated at every application startup.
- The application must not rely on a previously stored environment value.
- There must be one authoritative environment flag. Individual features must not implement their own independent environment detection.
- Online-only code must never execute, initialise or be invoked when the environment is OFFLINE.
- If the environment cannot be determined with certainty, the application must default to OFFLINE.
- The offline application must not access the internet to determine its operating mode.
- Core application functionality must not depend on online-only code.
- Dynamic loading of online-only functionality may be used where appropriate, but only after successful environment detection.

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
- The offline application makes no external network requests during normal operation. The separately approved analytics functionality is online-only, is excluded from the offline distribution and must not affect core application operation.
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
- Provide aggregate visitor statistics without tracking individual visitors.

The precise download-link arrangement remains undecided:

1. Link directly to the ZIP asset attached to the GitHub Release.
2. Link to the GitHub Release page, where the ZIP and release information are available.

### 7.2 Development website

**Address:** `https://dev.amigapcbworkbench.app`  
**Hosting:** GitHub Pages

The development website represents the current state of the `main` branch.

Requirements:

- Reflect the current GitHub `main` branch.
- Deploy automatically following successful updates to `main`.
- Clearly identify the website as a development and testing environment.
- Make clear that features may be incomplete, experimental or subject to change.
- An offline ZIP download is not required.
- Do not track individual visitors.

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
| Analytics | Aggregate visitor statistics | Not required |

### 8.2 Automated deployment

GitHub Actions will coordinate the deployment processes.

- Publishing a new GitHub Release must trigger deployment of the exact corresponding release tag to Cloudflare Pages.
- Successful updates to `main` must trigger deployment to GitHub Pages.
- The two deployment processes must be independent.
- Failure of one deployment must not affect the other.
- The build and deployment process must produce the appropriate online and offline distributions from the shared codebase.
- Deployment must only publish successfully completed build outputs.
- Failed builds or deployments must not replace the existing working website.

### 8.3 Rollback

The public website must support restoring a previously published release.

- The preferred rollback method is redeployment of the selected GitHub release tag.
- Rollback must not rely solely on Cloudflare's temporary deployment history.
- Published release versions must remain identifiable and available through GitHub Releases.
- Rolling back the public website must not modify the `main` branch or development website.
- Following a rollback, the normal automatic deployment process must continue to work for subsequent releases.
- The rollback process must be straightforward and documented.

### 8.4 Cloudflare Pages file-size limit

Cloudflare Pages has a maximum individual file size of 25 MiB.

- No individual file deployed to Cloudflare Pages may exceed 25 MiB.
- A file-size check must be included in the build or deployment process.
- Deployment must fail before publication if an oversized file is detected.
- The offline release ZIP will be hosted through GitHub Releases and linked from the public website.
- The offline ZIP must not be included in the Cloudflare Pages deployment package. Its size is therefore not subject to the Cloudflare Pages individual-file limit.

## 9. Visitor analytics

The objective is to establish how many people visit each website without tracking individual visitors.

Requirements:

- Collect aggregate visitor numbers.
- Avoid cookies, individual visitor profiling and cross-site tracking.
- Avoid collecting unnecessary personally identifiable information.
- Analytics must not require a backend database.
- Analytics must not become a dependency for application functionality.
- Analytics must not compromise offline operation.
- Analytics code must comply with the online-only execution restrictions defined in this specification.

**Potential solution: Cloudflare Web Analytics**

Cloudflare Web Analytics is a possible solution because it is described as privacy-oriented and cookieless.

However, being cookieless does not automatically mean that a service performs no visitor measurement or tracking. Its precise data collection and privacy characteristics must be checked against the project's requirements before it is selected or implemented.

No analytics provider or implementation has yet been confirmed.

## 10. Outstanding decisions

The following items remain to be agreed or confirmed:

1. Whether the public website download link should point directly to the ZIP asset or to the GitHub Release page.
2. The final analytics implementation and confirmation that it meets the project's privacy requirements.
3. Whether any additional aggregate statistics are required beyond visitor numbers.
4. The wording of any required privacy notice.
5. The detailed GitHub Actions workflow and deployment configuration.
6. Deployment failure and rollback testing arrangements.
7. The precise file organisation and build mechanism for separating online-only functionality.
8. Implementation and testing of the central online/offline environment flag.
9. The supported-browser list and browser compatibility testing arrangements.

## 11. Implementation status

This document defines proposed architecture and requirements only.

It does not indicate that hosting, DNS, deployment automation, analytics or any other infrastructure has already been configured or implemented.

Implementation of these arrangements remains subject to agreement and authorisation.
