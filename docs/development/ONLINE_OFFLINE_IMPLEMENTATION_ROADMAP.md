# Amiga PCB Workbench – Online and Offline Implementation Roadmap

**Status:** All stages carried out; kept as a record. The results are in the [acceptance report](../testing/ONLINE_OFFLINE_ACCEPTANCE.md). The owner closes [#152](https://github.com/MrClump/Amiga-PCB-Workbench/issues/152) and the parent, [#153](https://github.com/MrClump/Amiga-PCB-Workbench/issues/153)

**Purpose:** Direct an AI developer working on the Amiga PCB Workbench through the implementation of the online and offline architecture in a controlled, staged sequence. Use this roadmap to prepare and execute a parent GitHub issue and its smaller, gated sub-issues when explicitly instructed to do so.

**Relationship to the specifications:** In this roadmap, "the specifications" means the [application requirements](../AI_DEVELOPMENT_GUIDE.md#application-requirements) in the AI development guide and the [Online and Offline Architecture Specification](../architecture/ONLINE_OFFLINE_ARCHITECTURE_SPECIFICATION.md). Those documents define what the application must do. This roadmap directs the AI developer on the order in which to investigate, implement and verify those requirements. It does not change, replace or add to them.

**Relationship to the project's working rules:** The project's working rules apply to every stage and sub-issue of this work. This roadmap adds to them; it does not replace them. See [Working rules for every sub-issue](#working-rules-for-every-sub-issue).

The AI developer must read and follow both specifications before starting work. If this roadmap conflicts with either specification, the specifications take precedence. If a requirement is ambiguous, contradictory or appears impractical, stop the affected work and ask the user for a decision. Do not silently resolve the issue by making an assumption or changing the requirements.

## 1. Instructions to the AI developer

The AI developer is responsible for carrying out the work in a controlled manner and providing verifiable evidence of completion.

The AI developer must:

- Inspect the current repository, application structure, existing workflows, tests and documentation before proposing or making implementation changes.
- Establish how the current application works rather than assuming that the repository matches an earlier description or plan.
- Use the two specifications as the authoritative requirements.
- Use this roadmap to determine the intended implementation sequence and dependencies.
- Break the work into the parent GitHub issue and sub-issues described below when the user explicitly authorises issue creation.
- Keep each sub-issue focused, independently verifiable and limited to its agreed scope.
- Include specific acceptance criteria and relevant test requirements in each sub-issue.
- Complete and verify prerequisite work before proceeding through a dependent stage.
- Record implementation decisions, test results and relevant evidence in the appropriate GitHub issue or pull request.
- Run appropriate tests and inspect the actual generated outputs. Do not claim a feature, test, deployment or acceptance criterion is complete without evidence.
- Report failures, limitations and unresolved work accurately. Do not mark incomplete work as complete merely to advance the sequence.
- Preserve existing working functionality and investigate regressions introduced by changes.
- Obtain the user's approval before changing a specification, expanding agreed scope, adopting a material new dependency or making a decision reserved for the user.
- Avoid unnecessary refactoring or unrelated changes.

The AI developer must not:

- Treat the roadmap as permission to start implementation or create GitHub issues. Obtain the user's explicit instruction first.
- Infer that infrastructure, DNS, hosting, workflows or services are already configured, or that they are not. Check. For example, GitHub Pages already publishes `main` at `dev.amigapcbworkbench.app` (see Stage 5).
- Invent test results or rely solely on source-code inspection where runtime or deployment verification is required.
- Proceed past a gate while its acceptance criteria remain unmet, unless the user explicitly approves a documented exception.
- Close any issue, including the parent issue. When an issue's conditions are met, report that with the evidence; the owner closes it.
- Sign in to, or change settings in, the hosting, DNS or analytics accounts. Those steps are the owner's (see Stages 5 to 7).

### Working rules for every sub-issue

The project's working rules apply to this work exactly as to any other. In particular:

- Read the documents listed in `CLAUDE.md` and `AI_CONTEXT.md`, and inspect live `main`, open pull requests and issues before each sub-issue.
- Work on a named branch from current `main` for each sub-issue, and open a pull request using the template. Write "Addresses #N" in pull requests, never "Fixes #N". Never merge without the owner's explicit approval.
- Update `CHANGELOG.md` for application changes, and update any documentation the change makes inaccurate.
- Run `npm run test:core` and the browser tests the change affects, in Chromium, locally; leave the full browser matrix to CI. Report exactly what ran, passed, failed and was not run.
- For any change the owner can see in the app or on a website, make the manual test spreadsheet described in the [AI development guide](../AI_DEVELOPMENT_GUIDE.md#manual-test-spreadsheet-for-the-owner). Fill in only its Automated columns; never the owner's.
- When a sub-issue's work is complete, post a work record on it, as described in the [AI development guide](../AI_DEVELOPMENT_GUIDE.md#recording-completed-work-on-the-issue).
- Any change to the release steps goes through [`RELEASE_PROCESS.md`](RELEASE_PROCESS.md), which must be updated in the same pull request.
- For long stages, keep a progress log as described in [`CLAUDE_CODE.md`](CLAUDE_CODE.md), so a new session can resume.

## 2. Issue management

When authorised by the user, create one parent GitHub issue:

**Implement the online and offline application architecture**

The parent issue is [#153](https://github.com/MrClump/Amiga-PCB-Workbench/issues/153). The stages below are combined into five sub-issues, to reduce the fixed cost of each one. Each stage's gate still applies as a checkpoint inside its sub-issue. Stage 0 is handled on the parent issue.

| Sub-issue | Stages |
| --- | --- |
| [#148](https://github.com/MrClump/Amiga-PCB-Workbench/issues/148) A: environment detection and online-only code layout | 1 and 2 |
| [#149](https://github.com/MrClump/Amiga-PCB-Workbench/issues/149) B: build both distributions and verify offline operation | 3 and 4 |
| [#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150) C: convert the development site | 5 |
| [#151](https://github.com/MrClump/Amiga-PCB-Workbench/issues/151) D: public site on Cloudflare Pages, rollback and analytics | 6 and 7 |
| [#152](https://github.com/MrClump/Amiga-PCB-Workbench/issues/152) E: end-to-end acceptance and self-hosting documentation | 8 |

The parent issue must summarise the overall objective, link the specifications and roadmap, list the sub-issues in the intended order, identify dependencies and state the overall completion criteria.

Each sub-issue must include:
- A clearly bounded objective and scope.
- Relevant requirements from the specifications.
- Prerequisites and dependencies.
- Concrete implementation tasks.
- Testable acceptance criteria.
- The evidence required before the owner closes the issue.

Do not duplicate the full specifications into the issues. Reference the relevant requirements and translate them into implementation tasks and verifiable acceptance criteria.

## 3. Implementation sequence and gates

### Stage 0 – Review and confirm implementation prerequisites

**Objective:** Understand the current repository and identify decisions that must be resolved before implementation.

**AI developer tasks:**
- Read both specifications and this roadmap in full.
- Inspect the current repository, application entry points, source organisation, data assets, existing tests, GitHub Actions workflows and deployment configuration.
- Establish the current state of the application and identify existing functionality that would be affected by the proposed architecture.
- Review the outstanding decisions in the Online and Offline Architecture Specification.
- Identify which decisions are required immediately and which can remain open until a later stage.
- Present unresolved user decisions, with the available options and their practical implications, and ask the user to decide. These are listed in section 10 of the architecture specification, and include the public website download-link arrangement, confirmation of Cloudflare Web Analytics' privacy characteristics and any privacy notice wording.
- Record the current state that the work starts from, including the existing GitHub Pages site (Stage 5) and the existing release ZIP build (`package-contents.txt` and `scripts/build_release_zip.js`, which Stage 3 extends).
- Identify technical questions that can be answered by repository inspection or testing; investigate those rather than asking the user to resolve matters that can be established technically.

**Gate – Do not begin affected implementation until:**
- The current repository state and relevant existing architecture have been inspected.
- Decisions required for the next stage are recorded.
- Any decision that can safely remain open is assigned to the stage where it must be resolved.
- No unapproved assumption has been converted into a requirement.

### Stage 1 – Centralised configuration and environment detection

**Objective:** Establish the authoritative configuration and safe online/offline identification mechanism before separating or introducing online-only functionality.

**AI developer tasks:**
- Determine the appropriate location and structure for centralised configuration, based on the existing codebase.
- Centralise the approved online origins and other maintainer-adjustable configuration.
- Implement the single authoritative ONLINE/OFFLINE flag.
- Ensure the environment is recalculated at every application startup.
- Ensure only the two approved origins are classified as ONLINE and all other origins default to OFFLINE.
- Ensure the environment check completes before any online-only functionality can execute or initialise.
- Ensure online-only modules cannot be loaded unless the environment is ONLINE.
- Add automated tests for both approved origins, unapproved origins, local file operation and uncertain environment detection.
- Establish the test-only way of forcing the ONLINE state (architecture specification, section 4.1). Prefer serving the page as if from an approved origin in the browser tests; an override in application code needs the owner's approval first.
- Document the location and purpose of the central configuration so maintainers and self-hosters can find it.

**Gate – Do not proceed until:**
- Environment detection passes the relevant automated tests.
- There is one authoritative environment flag and one authoritative list of approved origins.
- No online-only functionality can execute or initialise before the environment check has completed.
- Uncertain or unapproved environments are treated as OFFLINE.

### Stage 2 – Separate online-only functionality from the core application

**Objective:** Isolate online-only functionality so it can be excluded from the offline distribution and removed without affecting core PCB inspection.

**AI developer tasks:**
- Inspect existing and planned functionality and classify it according to the specifications.
- Identify any existing code that mixes online-only behaviour with shared core functionality.
- Establish clear and consistent conventions for identifying online-only files and modules.
- Move or organise online-only functionality into dedicated files or modules, grouping related functionality sensibly and avoiding needless fragmentation.
- Remove dependencies from core application code on online-only modules.
- Ensure online-only modules are only loaded and executed in the approved ONLINE environment.
- Verify that removing online-only files does not require changes to core PCB inspection functionality.
- Document the conventions and any remaining dependencies.

**Gate – Do not proceed until:**
- Online-only functionality is clearly identifiable and isolated.
- Core functionality does not depend on online-only files being present.
- Loading and execution restrictions are verified in both environments.
- The agreed separation conventions and dependencies are documented.

### Stage 3 – Build the online and offline distributions

**Objective:** Generate separate, valid distribution outputs from the shared codebase.

**AI developer tasks:**
- Design and implement the build or packaging process using the existing project conventions where practical. The offline distribution is the existing release ZIP, built by `scripts/build_release_zip.js` from `package-contents.txt`; extend it rather than replacing it (architecture specification, section 3.1).
- Add the marked online-only slot to `index.html`, and an online build script that fills the slot in its copy only (architecture specification, section 3.2). The repository's `index.html` must keep working as the offline application.
- Extend `docs/testing/package_contents_test.js` so that it fails if any online-only file would be included in the offline ZIP.
- Generate the hosted online application and downloadable offline application from the shared source.
- Include required online-only files in the online output.
- Exclude online-only files, modules and functionality entirely from the offline output.
- Ensure the offline output contains every file required to operate without internet access.
- Add automated checks for required files and excluded files.
- Add a check that no individual file in the Cloudflare Pages deployment output exceeds 25 MiB.
- Ensure failed builds or validation do not produce an output that can be mistaken for a valid release.
- Document how each distribution is generated.

**Gate – Do not proceed until:**
- Both distribution outputs can be generated reproducibly from the shared source.
- The offline package contains all required offline files and no online-only files, modules or functionality.
- Build and package validation passes, including the applicable Cloudflare file-size check.
- The generated outputs have been inspected, not merely assumed correct from the build configuration.

### Stage 4 – Verify offline operation and shared core behaviour

**Objective:** Demonstrate that the offline distribution operates independently and that core functionality remains consistent.

**AI developer tasks:**
- Test the generated offline application with internet access unavailable.
- Verify that normal offline operation makes no external network requests.
- Verify that the offline application does not attempt to load or reference online-only files.
- Test core rendering, interaction, data loading and local storage.
- Compare core behaviour between online and offline environments.
- Run the browser tests through GitHub CI, in accordance with the testing requirements in the [AI development guide](../AI_DEVELOPMENT_GUIDE.md#testing-and-quality).
- Investigate and fix regressions caused by the architecture changes.
- Record test commands, results and any limitations in the relevant issue.

**Gate – Do not proceed until:**
- Offline operation and core functionality pass the agreed tests.
- No prohibited external dependency or online-only file reference is found.
- Relevant browser compatibility tests pass.
- Defects and regressions are resolved, or a specific exception has been discussed and approved by the user.

### Stage 5 – Development website deployment

**Objective:** Publish the current development state of the application at the development address.

**Starting point (before [#150](https://github.com/MrClump/Amiga-PCB-Workbench/issues/150)):** GitHub Pages already publishes the `main` branch as it is, from the repository root, at `dev.amigapcbworkbench.app` (the `CNAME` file). This stage converts that site; it does not create a new one.

**AI developer tasks:**
- Write a GitHub Actions workflow that runs the online build on each successful update to `main` and publishes its output to GitHub Pages.
- Ensure the development website uses the same online build as the public website (architecture specification, section 7.2), and no longer serves the repository's other files.
- Clearly identify the site as development/testing and display the required warning about incomplete or experimental features.
- Give the owner step-by-step instructions for the settings only they can change: switching the GitHub Pages source from the branch to GitHub Actions, and checking the Cloudflare DNS record for `dev.amigapcbworkbench.app`. Verify the result once the owner has made them.
- Ensure failure of this deployment does not affect the public website.
- Verify that the development site's approved origin is recognised as ONLINE.
- Verify that the development site has no analytics.

**Gate – Do not proceed until:**
- The development website deploys successfully from `main`.
- The site is correctly identified as a development environment.
- The application operates correctly at the approved development origin.
- The public website deployment remains independent.

### Stage 6 – Public release deployment

**Objective:** Publish the latest successfully released version at the public website address.

**AI developer tasks:**
- Write a GitHub Actions workflow that deploys the online build to Cloudflare Pages for `amigapcbworkbench.app` when a GitHub Release is published.
- Give the owner step-by-step instructions for the steps only they can carry out: creating the Cloudflare Pages project, the custom domain and DNS records, and a narrowly scoped Cloudflare API token stored as a GitHub Actions secret (architecture specification, section 8.2). Verify the result once the owner has completed them.
- Ensure deployment uses the exact release tag, not the current `main` branch.
- Implement the download and release-information link arrangement agreed by the user.
- Enforce the Cloudflare Pages 25 MiB individual-file limit in the deployment output.
- Update [`RELEASE_PROCESS.md`](RELEASE_PROCESS.md) for the new deployment and rollback steps.
- Record that releases made before the online build existed cannot be deployed or rolled back to (architecture specification, section 8.3).
- Ensure unsuccessful builds or deployments leave the existing public deployment intact.
- Implement and document rollback by redeploying a selected GitHub release tag.
- Verify that rollback does not change `main` or the development website.
- Verify that public deployment failure does not affect the development deployment.

**Gate – Do not proceed until:**
- A release can be deployed from its exact tag.
- A failed build or deployment does not replace the working public site.
- The public site serves the intended release and links to the correct release download/information.
- Rollback has been tested and documented.
- Public and development deployment processes are independent.

### Stage 7 – Visitor analytics

**Objective:** Add the agreed aggregate visitor measurement to the public website without compromising privacy or offline operation.

The chosen approach is Cloudflare Web Analytics, added to the public website's pages by Cloudflare Pages itself (architecture specification, section 9). There is no analytics code to write in the repository.

**AI developer tasks:**
- Research what Cloudflare Web Analytics actually collects, from Cloudflare's own documentation, and report it to the owner against the privacy requirements. Do not assume that a cookieless service necessarily meets those requirements. The owner decides whether it is acceptable.
- Ensure the public website's content security policy allows Cloudflare's analytics script (architecture specification, section 8.5).
- Give the owner instructions for switching the analytics setting on in the Cloudflare Pages project.
- Once the owner has switched it on, verify that the analytics script appears on the public website only, and not on the development website or in the offline distribution.
- Verify that the application works normally if the analytics script is blocked or fails to load.
- Document the analytics behaviour and any relevant privacy implications.

**Gate – Do not proceed until:**
- The implementation has been checked against the agreed privacy requirements.
- Analytics operates only in the approved scope.
- Offline distribution and core application operation are unaffected.
- Any required privacy notice has been agreed and implemented.

### Stage 8 – End-to-end acceptance and documentation

**Objective:** Verify the complete implementation against both specifications and ensure it can be maintained and self-hosted.

**AI developer tasks:**
- Review every requirement in both specifications against the implementation.
- Run the complete online and offline test suite.
- Verify both approved online origins and representative unapproved/offline origins.
- Verify the public release and development deployment paths.
- Verify offline ZIP contents and operation without internet access.
- Verify browser compatibility through GitHub CI.
- Verify deployment failure handling and rollback.
- Complete self-hosting documentation, including central configuration, approved origins, build outputs and static hosting requirements.
- Record test evidence, outstanding limitations and any approved exceptions.
- Provide the user with a concise final report identifying what was implemented, what was tested, the results, and any remaining work.

**Final acceptance gate – Report the parent issue as ready for the owner to close only when:**
- Every requirement in both specifications has been checked against the implementation.
- All sub-issues are complete, or any exception has been explicitly approved by the user and documented.
- Required tests and deployment checks have passed.
- No unresolved defect or failed acceptance test is silently treated as complete.
- The final implementation and verification report has been provided.

## 4. Dependencies and permitted parallel work

The default implementation sequence is:

1. Review the repository and confirm implementation prerequisites.
2. Implement centralised configuration and environment detection.
3. Separate online-only functionality from the core application.
4. Build and validate online and offline distribution outputs.
5. Verify offline operation and shared core behaviour.
6. Deploy the development website.
7. Deploy the public release website.
8. Implement approved visitor analytics.
9. Complete end-to-end acceptance and documentation.

The AI developer must check actual dependencies before starting each stage. Do not treat the sequence as a reason to delay work that is genuinely independent, but do not start dependent work prematurely.

Deployment preparation and documentation planning may begin earlier. Development and public deployment work may be prepared in parallel once the distribution outputs are stable and their separate requirements can be met. Each deployment must still pass its own acceptance gate.

Analytics is deliberately placed after the public deployment foundation and the provider/privacy decision. It must not delay or become a dependency for core application delivery.

## 5. Change control and reporting

Throughout implementation, the AI developer must:

- Keep implementation aligned with the current committed versions of the two specifications and this roadmap.
- Re-check the relevant documents if they change during the work.
- Raise discrepancies between the repository's actual behaviour and the specifications before making consequential changes.
- Explain the impact of proposed technical choices where they affect maintainability, offline operation, security, browser compatibility or deployment.
- Ask the user when a decision is a product, scope, privacy or architectural choice that cannot be settled from the specifications and repository evidence.
- Update issue status only to reflect verified progress.
- Report blockers promptly and state exactly what is needed to resolve them.
- Keep changes within the scope of the active sub-issue unless the user approves otherwise.

## 6. Scope and status

This roadmap is a set of proposed instructions for an AI developer. It does not itself authorise implementation or GitHub issue creation, and it does not record progress; section 11 of the architecture specification does.

The two specifications remain authoritative. If implementation reveals that a requirement is ambiguous, contradictory or impractical, the AI developer must pause the affected work and obtain the user's agreement before changing the specification or proceeding on an assumption.
