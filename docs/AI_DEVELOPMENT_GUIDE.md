# AI development guide — Amiga PCB Workbench

Use this guide for working rules and for the application requirements that every change must meet. [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) is the concise project handover and entry point. Load detailed references progressively using the task map below; do not read every document for every task.

## Before changing anything

1. Check the current branch, live GitHub `main`, and the issue and pull request being worked on; list all open ones only when the task needs it, for example a release. Do not rely on old chat summaries or remembered branch state.
2. Read `PROJECT_CONTEXT.md`.
3. Identify the affected code and tests, then consult only the relevant references in the task map.
4. Confirm the requested behaviour and scope. Ask if a requirement is ambiguous; do not invent missing facts.

## Task-based reading map

- **Viewer/UI/interaction:** inspect the relevant part of `js/loupe.js`, its CSS and focused regression tests. Read `ARCHITECTURE.md` when changing Loupe's behaviour or the adapter contract.
- **Board artwork/connectivity/new board:** inspect that board's adapter and package; read its provenance, source/build scripts and data-validation tests. Preserve original source archives.
- **Board builders, source archives or their Python dependency (py7zr):** read [`BUILD_DEPENDENCIES.md`](development/BUILD_DEPENDENCIES.md). The version is pinned only in `requirements-build.txt`, and builders extract through `scripts/source_archive.py`.
- **A1200 P1/CN15:** read `docs/provenance/A1200_REV1D1_SOURCE.md` and the relevant P1/CN15 tests before changing connector behaviour. CN15 is PCMCIA; P1 is the trapdoor expansion connector.
- **Storage/persistence:** inspect `js/storage.js` and read `STORAGE_ARCHITECTURE.md`.
- **Tests/CI:** read `docs/testing/TESTING_GUIDE.md`, follow its "Local testing" section for what to run, and inspect the specific test/workflow being changed. Read historical reports only when investigating the behaviour they cover.
- **Git/release operations:** read `GIT_WORKFLOW.md` and inspect live branch, PR, tag and check state.
- **New feature or enhancement:** check its label and the offline impact first; see [Enhancement labels](#enhancement-labels) and [Offline compatibility](#offline-compatibility) below.
- **Research and a plan for later work:** read [Planning work on an issue for later](#planning-work-on-an-issue-for-later) below.
- **New dependency, third-party code, or anything that handles input or saved data:** read [Security](#security) below before designing the change.
- **Online and offline versions, hosting or deployment:** read [`ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md`](architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md) and [`ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md`](development/ONLINE_OFFLINE_IMPLEMENTATION_ROADMAP.md). Both are implemented; how it works now is in [online/offline configuration](development/ONLINE_OFFLINE_CONFIGURATION.md), and the roadmap is kept as a record.

## Application requirements

These requirements apply to every change: features, board integrations, fixes, refactoring and tooling. They sit alongside the rest of this guide and the other handover documents. If a task, or another document, conflicts with them, stop and ask the owner rather than choosing one.

### Static, browser-only application

- The application runs entirely in the user's browser from static files. There is no server-side application, backend processing or backend database, and hosting serves the files without processing them.
- One exception, for the website only, approved by the owner on 29 December 2026 ([#323](https://github.com/MrClump/Amiga-PCB-Workbench/issues/323)): the feedback form sends what the visitor types to a small [Worker](development/ONLINE_OFFLINE_CONFIGURATION.md#the-feedback-form), which emails it to the owner. It has no database, nothing else in the application depends on it, and the offline application has none of it. It does not permit any other server-side function.
- The released application contains everything it needs. It does not retrieve application data from external websites or services. External resources may be used during development, but the release must not depend on them.
- All application data is either included in the distribution or stored locally by the browser.
- Build tools and development dependencies are allowed, provided the distributed application still meets these requirements.

### Opening from disk

- The offline application must work when `index.html` is opened directly from disk (a `file://` address), with no local server and no network connection.
- Today this is met by two design choices, described in [ARCHITECTURE.md](architecture/ARCHITECTURE.md):
  - **Classic scripts.** Every script is loaded with a plain `<script src>` tag, in order, and scripts share data through globals such as `window.PCB_BOARD`. Board data is stored as `.js` files rather than `.json`. ES modules, `fetch` of local files and service workers are blocked or unreliable from disk.
  - **SVG artwork.** Each pad and trace is a separate SVG element, which is what makes selection, hover and highlighting work. The artwork is normally drawn on a canvas, and by the browser as live SVG when that is turned off or fails ([#189](https://github.com/MrClump/Amiga-PCB-Workbench/issues/189)).
- Changing either needs the owner's prior approval. A proposal to change them must show how the offline application still works when opened from disk.

### Offline compatibility

- Offline operation is a standing rule. No feature, enhancement, architectural change or refactoring may compromise it.
- Consider the offline requirements when designing every change. Identify any change that could affect offline operation and discuss it with the owner before implementing it.
- Offline operation is verified as part of release testing.

### Browser compatibility

- Support commonly used modern browsers without unnecessary browser-specific or vendor-specific dependencies.
- Do not introduce browser-specific capabilities without the owner's prior approval. Explain why the capability is needed before implementing it.
- Where an approved browser-specific capability is used, provide an alternative or graceful fallback where reasonably possible.

### Browser storage

- All storage stays in the user's browser, using mechanisms such as IndexedDB and localStorage. User preferences, settings and data stay on the user's device. There is no remote database or cloud storage, and no function depends on uploading user data. The website's feedback form, above, sends only what the visitor chooses to send.
- Browsers keep storage separately for each address. Each offline copy and each website keeps its own preferences and saved views; this is expected, not a defect.
- Storage behaviour on `file://` addresses varies between browsers. Read [STORAGE_ARCHITECTURE.md](architecture/STORAGE_ARCHITECTURE.md) before changing persistence.

### Enhancement labels

Every enhancement issue carries one of two labels, which set its scope:

- `enhancement (offline)`: the enhancement goes into both the hosted website and the downloadable offline application.
- `enhancement (online)`: the enhancement goes into the hosted website only and is left out of the downloadable offline application entirely.

For every enhancement:

- Check the label before starting work. If it is missing or the scope is unclear, ask the owner; do not assume a scope or label the issue yourself.
- The label sets the scope for implementation and testing. Any change to the agreed scope needs the owner's approval first.
- The labels apply to new enhancement requests and to significant changes to existing functionality.
- The technical rules for online-only code are in the [online and offline architecture specification](architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md). The online build is published to both websites: to the development site on every merge to `main`, and to the public site with each release. A pull request with the label `test on dev site` is [shown on the development site](development/ONLINE_OFFLINE_CONFIGURATION.md#showing-a-branch) before it is merged.

### Security

- Assess the security implications of every change when designing it, and record the assessment in the pull request. Review new features, architectural changes and third-party integrations for security risks before implementing them.
- Handle user input and locally stored data safely, including protection against injection and malicious content. Treat any text the application did not write itself, such as search input, saved data or imported data, as untrusted, and never insert it into the page as HTML.
- Assess third-party libraries, frameworks and other dependencies before adopting them, including their security history and ongoing maintenance, and raise them with the owner before adoption.
- Investigate and fix known security vulnerabilities in the application or its dependencies; never knowingly carry one into a release.
- Security covers both shared functionality and online-only functionality, including the risks of public hosting.

### Testing and quality

- Test rendering, interaction, data loading and local storage. Assess browser differences and handle unsupported capabilities appropriately.
- GitHub CI runs the core suite on every pull request, and the browser suite (Chromium and Firefox today) on every one that changes more than documentation. A pull request uses [fewer boards, and fewer of the tests with **Accelerated rendering** off](testing/TESTING_GUIDE.md#what-a-pull-request-runs), than `main`, where everything always runs. Locally, run only the one or two checks that cover the change; see [Local testing](testing/TESTING_GUIDE.md#local-testing).
- A feature is not complete until its browser compatibility has been assessed through CI.
- Report exactly what ran, passed, failed and was not run, and distinguish simulated-DOM tests, real-browser tests and manual testing (see [Test context and reporting](#test-context-and-reporting)).
- Manual desktop and tablet acceptance is performed and recorded by the owner. Never mark it as complete yourself.
- A regression in previously working functionality is a defect and must be fixed.

## Test context and reporting

- Do not load an entire test file by default. First inspect its headings, relevant functions or a narrow line range; expand to the full file only when the task requires its overall structure or dependencies.
- Keep successful test output concise: report the command, pass/fail result and useful summary counts. Do not reproduce routine logs or every successful assertion.
- Preserve detailed diagnostics for failures. When a test fails, inspect and report the relevant error, assertion, stack trace and diagnostic context rather than suppressing it.
- Treat historical test reports and archived results as reference material, not routine development context. Open them only when investigating the specific behaviour, regression or historical decision they document.
- Do not reduce test coverage, iteration counts or regression checks merely to save context or shorten output. Run the relevant tests and distinguish simulated-DOM, real-browser and manual device results.

## Development rules

The development rules are in [`CLAUDE.md`](../CLAUDE.md), which every session loads; they are not repeated here. Read the three sections below only when the task reaches that step: the plan when the owner asks for one to be documented for later, the spreadsheet once a visible change is ready to test, the work record once the work on the issue is complete.

## Planning work on an issue for later

When the owner asks for research and a project plan to be documented on an issue ahead of a future implementation, the plan must include a prompt that the owner can paste into a new chat to resume the work. The new session will have no memory of the one that wrote the plan.

Put the prompt under its own **Prompt to resume this work** heading, in a fenced `text` block so that it can be copied in one go. It must work when pasted unchanged, with no placeholders left to fill in, and must:

- name the issue by number and title, and say where on it the research and plan are (the description, or a link to the comment);
- tell the session to read `CLAUDE.md` and the documents it lists, then the issue and all its comments, and name any other documents or files the work needs;
- name the branch to continue on, or say to create one from current `main`;
- tell the session to check the plan against the current code and `main`, and report anything that has changed since the plan was written;
- state the decisions the owner has already made, the questions still open, and any files the owner must supply;
- say that, after its initial reading and before anything else, the session must stop, suggest which model and effort level to use for the rest of the work, with a short reason, and wait for the owner's reply, so that the owner can change them;
- give the first step, and say to wait for the owner's approval before changing anything.

Keep the detail in the plan and point the prompt at it, rather than repeating it. If the plan is split across several issues, give each issue that can be started separately its own prompt. If the plan changes later, update the prompt with it. Also give the owner the prompt, or a link to it, in chat.

## Manual test spreadsheet for the owner

Any change the owner can see in the app needs a manual test spreadsheet: application behaviour, board connectivity, artwork or packages, and new boards. The owner completes the spreadsheet to record the results. Issue [#56](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56#issuecomment-7816487989) has an example.

- **Form:** make it a Claude Sheet (a private Claude artifact), as for #56. If the session can't create one, make an `.xlsx` workbook instead and give it to the owner; don't commit it to the repository.
- **Result columns:** for each version compared, give the owner a result column with a Pass / Fail / Not tested dropdown (for the comparison version, only in the rows that need it; see "Who fills in what" below), and give the assistant an Automated column with a Pass / Fail / Not automatable dropdown. Add a "Your check" column (Needed / Not needed) and a Notes column, and show pass/fail counts for the owner's columns and the automated ones separately.
- **Column order:** use the same columns, names and order in every spreadsheet, and in the table on the issue (which leaves out Your result and Notes):

  | # | Your check | Check | What to do | Expected: B | Your result: B | Expected: A | Your result: A | Notes | Automated: B | Automated: A |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

  B is the new version and A is the comparison version, always in that order; put their real names in the headings, such as `Expected: new version` and `Expected: v0.19.00`. The owner tests almost only the new version, so it is on the left, where it can be used on a small screen. Spreadsheets made before 26 December 2026 have the two the other way round. The assistant's columns come last. If a check needs Locator2, its columns go just before Notes. Don't add, rename or move other columns.
- **Tabs:** Checks first, with the table starting in row 1, then Setup and counts. Both are the same in every spreadsheet.
- **Timing:** make the spreadsheet while preparing the change. Post a comment on the issue that links to it and repeats its setup and checks as a table, once the branch is ready for the owner to test. Update both if the change moves on.

The spreadsheet contains:

- **Setup:** how to open the new version (the development site, with the pull request labelled `test on dev site`, or the branch's working copy) and the comparison version. The comparison version is normally the latest published release, from its release ZIP or from `git archive` of its tag. Say how to find each pad: by search, on which side, and that the Bottom view is mirrored.
- **A table of checks.** Each row says exactly what to select or do, by component, pin, side and SVG pad ID. It gives the expected result in the latest release and in the new version. The columns go in the fixed order above.
- **A second source, only where it helps.** Add a Locator2 column (with its net number) only for checks about which pads belong to a net, where Locator2 has the board and can settle the answer, as for the #56 plane nets. Leave it out of other checks, and out of the spreadsheet altogether when no check needs it.
- **Coverage.** Include:
  - the reported case;
  - representative examples of each kind of change, including edge cases and anything deliberately left unchanged;
  - controls that must be identical to the release, such as an ordinary signal and another board;
  - the data-quality report and panel warnings, if they changed;
  - responsiveness, if large nets changed.
- **Reading the results:** what the counts mean, the known gaps, and a note that a pass checks navigation and highlighting, not physical continuity.

Make the spreadsheet specific enough to follow without reading the pull request. Take every expected value from the built package or the second source, not from memory. A pass in the release column means the bug was reproduced.

The spreadsheet must be right first time: a wrong or unclear check slows the owner's testing and risks letting a defect through to a release. Before posting it:

- **Run every check as written.** Follow each step exactly as the spreadsheet words it (the same clicks, pasted lines and reloads, in the same order), in a real browser, on both the comparison version and the new version. Take the expected results, including the exact wording of status-line text and console messages, from what actually happened. Do this with a script that walks the steps, committed under `docs/testing/` (for example `docs/testing/issue_130_manual_sheet_walk.js`) so the results can be re-run and checked.
- **Walk it in headless Chromium only.** The owner tests in Firefox and would spot a Firefox problem quickly, and CI runs the browser suite in Chromium and Firefox on every pull request that changes the app, so the scripted walk needs no Firefox run. Walk scripts may keep a `--browsers=` option, but default to Chromium. Word each check for what the owner will see in Firefox; where error or console text differs between browsers, say so rather than quoting only Chromium's wording.
- **Write steps that need no decoding.** Put any console line to paste in the row itself, say when to press F5, and say where on screen to look. Don't send the owner to another table or to "repeat check N".
- **Make each expected result decide pass or fail.** Say what decides the result, and leave out details that depend on the order the checks were run in or on earlier steps the owner may have done differently. Mention a detail that stays the same when the owner might expect it to change.
- **Say what was verified.** State in the spreadsheet's setup how the expected results were checked, and anything that was not run.

**Who fills in what.** Where a check can be proven by that script in a headless browser, the assistant fills in the Automated columns from the script's own pass/fail result, never by judgement. The spreadsheet's setup names the script, the browser engines and versions, the date, and a control showing the script tells the versions apart: for example, the comparison version run in the new version's slot fails the checks for the fix. The owner's columns belong to the owner alone. Never write in them, and never mark a check as passed in them.

Mark "Your check" as Needed only for what a headless browser cannot prove: how the app looks, the owner's own browser with its settings and extensions, touch and tablet use, and anything that needs judgement. A check that the script proves is Not needed, even for the reported case. If the script proves every check, mark none Needed and say there is nothing for the owner to test. Mark every other row Not needed. It stays in the spreadsheet to read, or to repeat if a result looks wrong.

**Don't ask the owner to test known behaviour of the comparison version.** That includes the reported bug, behaviour the change replaces, behaviour that stays the same, and a new feature not being there. The script runs every check on the comparison version and fills in its Automated column, which is enough. By default no row asks the owner for a comparison-version result. The only exception is a check of smoothness or appearance that cannot be judged on the new version alone; say in the row why the comparison is needed. In every other row, leave the owner's comparison-version cell empty, grey and without a dropdown, leave it out of any count of results still to fill in, and say in the setup which checks need both versions.

When the owner has finished the Needed checks, copy both the automated and the owner's results onto the issue and summarise them in the work record, saying which were automated.

For a new board, the board issue's manual acceptance table still applies (see [Adding a board](development/ADDING_A_BOARD.md)). A change with nothing visible in the app, such as documentation, tests or CI, needs no spreadsheet; say so in the pull request.

## Recording completed work on the issue

When the work for an issue is complete (normally once the pull request is ready and any manual acceptance has been recorded), post a comment on the issue that tells the story of the work. It is for people reading the issue and for a future AI contributor investigating a regression, who will start without this session's context. Keep it factual and limited to what was actually done and verified. Aim for about 10–15 lines: a reader should understand the cause and the fix without opening the pull request, but link to the pull request, commits, files and test output instead of quoting detail from them.

Lead with two main sections, in this order:

1. **Root cause:** a full description of what was actually wrong and why it produced the reported symptom, naming the functions, files or data involved. Include how the problem was reproduced or confirmed and on which boards (noting any boards that were not affected, and why), and how the cause was tracked down.
2. **Resolution:** a detailed description of what changed and where, and why that change addresses the root cause rather than only the symptom. Include the options considered and why they were rejected, decisions the owner made, and any follow-up changes made after review or manual testing.

Then cover:

- **Tests:** what ran and the results, distinguishing simulated-DOM, real-browser and manual checks, and what was not run. Include the owner's results from the manual test spreadsheet.
- **If it regresses:** where to look first, and any easy mistakes.
- **Found along the way:** related or newly raised issues, linked.

Do not close the issue: that remains the owner's decision. Issue [#44](https://github.com/MrClump/Amiga-PCB-Workbench/issues/44) has an example work record.
