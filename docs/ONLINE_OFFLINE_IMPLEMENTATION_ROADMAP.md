# Amiga PCB Workbench – Online and Offline Implementation Roadmap

**Status:** Proposed implementation plan – not yet authorised or implemented

**Purpose:** Set out a recommended running order for implementing the online and offline architecture. This document is intended to be used as the basis for creating a parent GitHub issue and smaller, gated sub-issues.

**Relationship to the specifications:** This roadmap is subordinate to the *General Application Specification* and the *Online and Offline Architecture Specification*. Those documents define the requirements; this roadmap proposes an order for implementing and verifying them. It does not change, replace or add to those requirements. If a conflict or ambiguity is found, resolve it against the specifications before implementation.

## 1. Delivery approach

The work should be managed through one parent GitHub issue, with individual sub-issues for the work packages below.

- The parent issue tracks the overall implementation and links all sub-issues.
- Each sub-issue should have a clearly defined scope, dependencies and acceptance criteria.
- A sub-issue should not be closed until its acceptance criteria have been checked and the outcome recorded.
- Work should not pass a stated gate while a prerequisite remains incomplete or unverified.
- Tasks may run in parallel only where their dependencies allow it.
- Any change to the agreed requirements or scope must be discussed and approved before implementation.
- The specifications remain the authoritative source of requirements. The issues should describe the implementation tasks and the evidence needed to demonstrate completion.

## 2. Recommended running order

### Stage 0 – Review and confirm implementation prerequisites

**Purpose:** Resolve any outstanding decisions that would otherwise cause rework or require assumptions during implementation.

**Work:**
- Review the outstanding decisions in the Online and Offline Architecture Specification.
- Confirm the intended public website download-link arrangement.
- Confirm the analytics provider and verify its data collection and privacy characteristics before selecting or implementing it.
- Agree any required privacy notice wording.
- Confirm the supported-browser list and the intended CI browser-testing arrangement.
- Review the proposed build, deployment and rollback approach sufficiently to identify any unresolved design choices.

**Gate to proceed:**
- Decisions needed for the first implementation stages are recorded.
- Any decision that can safely remain open is explicitly identified, with the stage at which it must be resolved.
- No implementation assumption is treated as an agreed requirement.

### Stage 1 – Centralised configuration and environment detection

**Purpose:** Establish the authoritative configuration and safe online/offline identification mechanism before online-only functionality is separated or introduced.

**Work:**
- Identify and centralise the approved online origins and other maintainer-adjustable configuration.
- Implement the single authoritative ONLINE/OFFLINE flag.
- Ensure the environment is recalculated at startup.
- Ensure only the two approved origins are classified as ONLINE and all other origins default to OFFLINE.
- Ensure the check occurs before online-only functionality can execute or initialise.
- Add automated tests for approved origins, unapproved origins, local file operation and uncertain environment detection.

**Gate to proceed:**
- Environment detection passes its tests.
- The flag is authoritative and is not independently reimplemented by individual features.
- No online-only functionality can execute before the environment check has completed.

### Stage 2 – Separate online-only functionality from the core application

**Purpose:** Make online-only functionality removable and ensure the core application has no dependency on it.

**Work:**
- Review existing and planned functionality and identify what is online-only.
- Establish a clear, consistent convention for identifying online-only files and modules.
- Move or organise online-only functionality into dedicated files or modules, grouping related functionality sensibly.
- Remove dependencies from core application code on online-only modules.
- Ensure online-only modules are only loaded in the approved ONLINE environment.
- Check that removing online-only files does not require changes to core PCB inspection functionality.

**Gate to proceed:**
- Online-only functionality is clearly identifiable and isolated.
- Core functionality does not depend on online-only files.
- Loading and execution restrictions are verified in both environments.
- The agreed separation conventions are documented.

### Stage 3 – Build the online and offline distributions

**Purpose:** Produce separate distribution outputs from the shared codebase.

**Work:**
- Implement the build or packaging process for the hosted online application and downloadable offline application.
- Include required online-only files in the online output.
- Exclude online-only files, modules and functionality entirely from the offline output.
- Ensure the offline output contains all files needed to operate without internet access.
- Add automated checks for required files, excluded files and the Cloudflare Pages 25 MiB individual-file limit where applicable.
- Ensure a failed build or validation does not produce an output that can be mistaken for a valid release.

**Gate to proceed:**
- Both distribution outputs can be generated reproducibly from the shared source.
- The offline package contains all required offline files and no online-only files or functionality.
- Build and package validation passes, including the applicable file-size check.

### Stage 4 – Verify offline operation and shared core behaviour

**Purpose:** Prove that the offline distribution operates independently and that core functionality remains consistent.

**Work:**
- Test the offline application with internet access unavailable.
- Verify that normal offline operation makes no external network requests.
- Verify that the application does not attempt to load or reference online-only files.
- Test core rendering, interaction, data loading and local storage.
- Compare core behaviour between online and offline environments.
- Run the relevant supported-browser tests through GitHub CI.

**Gate to proceed:**
- Offline operation and core functionality pass the agreed tests.
- No prohibited external dependency or online-only file reference is found.
- Any defects or regressions identified by testing are resolved or explicitly assessed before proceeding.

### Stage 5 – Development website deployment

**Purpose:** Publish the current development state of the application at the development address.

**Work:**
- Configure the GitHub Pages deployment for `dev.amigapcbworkbench.app`.
- Deploy from successful updates to the `main` branch.
- Ensure the development website uses the appropriate online distribution.
- Clearly identify the site as development/testing and display the required warning about incomplete or experimental features.
- Configure and verify DNS routing through Cloudflare.
- Confirm that failure of this deployment does not affect the public website.

**Gate to proceed:**
- The development website deploys successfully from `main`.
- The site is correctly identified as a development environment.
- Its approved origin is recognised as ONLINE and the application operates correctly there.
- The public website deployment remains independent.

### Stage 6 – Public release deployment

**Purpose:** Publish the latest successfully released version at the public website address.

**Work:**
- Configure the Cloudflare Pages deployment for `amigapcbworkbench.app`.
- Trigger deployment from a published GitHub Release.
- Ensure the deployment uses the exact release tag, not the current `main` branch.
- Include the agreed link to the corresponding release or ZIP asset.
- Configure and verify DNS routing through Cloudflare.
- Add the deployment file-size validation.
- Ensure unsuccessful builds or deployments leave the existing public deployment intact.
- Implement and document rollback by redeploying a selected GitHub release tag.
- Verify that rollback does not change `main` or the development website.

**Gate to proceed:**
- A release can be deployed from its exact tag.
- Failed deployment does not replace the working public site.
- The public site serves the intended release and links to the correct release download/information.
- Rollback has been tested and documented.
- Public and development deployment processes remain independent.

### Stage 7 – Visitor analytics

**Purpose:** Add the agreed aggregate visitor measurement to the public website without compromising privacy or offline operation.

**Work:**
- Implement only the analytics solution approved during the prerequisite review.
- Confirm the implementation collects the agreed aggregate visitor information and avoids the disallowed tracking practices in the specification.
- Keep analytics isolated as online-only functionality.
- Ensure analytics is not included in the offline distribution.
- Ensure analytics is not a dependency for core application operation.
- Verify that the development website does not acquire analytics functionality unless separately agreed.

**Gate to proceed:**
- The implementation has been checked against the agreed privacy requirements.
- Analytics operates only in the approved scope.
- Offline distribution and core application operation are unaffected.

### Stage 8 – End-to-end acceptance and documentation

**Purpose:** Verify the complete solution against both specifications and ensure the arrangements can be maintained.

**Work:**
- Run the complete online and offline test suite.
- Verify both approved online origins and representative unapproved/offline origins.
- Verify the public release and development deployment paths.
- Verify the offline ZIP contents and operation without internet access.
- Verify browser compatibility through GitHub CI.
- Verify deployment failure handling and rollback.
- Complete the self-hosting documentation, including central configuration, approved origins, build outputs and static hosting requirements.
- Record test evidence and any remaining limitations.

**Final acceptance gate:**
- All requirements in the two specifications have been checked against the implementation.
- All sub-issues are complete or any exception has been explicitly agreed and documented.
- No unresolved defect or failed acceptance test is silently treated as complete.
- The parent issue can then be closed.

## 3. Dependency overview

The intended primary sequence is:

1. Review and confirm prerequisites.
2. Centralised configuration and environment detection.
3. Separation of online-only functionality.
4. Online and offline build outputs.
5. Offline operation and shared-core verification.
6. Development website deployment.
7. Public release deployment.
8. Visitor analytics.
9. End-to-end acceptance and documentation.

Some preparation can overlap. For example, deployment design and documentation planning can begin earlier, and the development and public deployment work may be prepared in parallel once the build outputs are stable. However, neither deployment should be considered complete until its own acceptance criteria have passed.

Analytics is deliberately placed after the public deployment foundation and after the provider/privacy decision. It must not delay or become a dependency for core application delivery.

## 4. Suggested GitHub issue structure

Create one parent issue:

**Implement the online and offline application architecture**

Then create one sub-issue for each of the following work packages:

1. Review and confirm implementation prerequisites.
2. Implement centralised configuration and online/offline environment detection.
3. Separate online-only functionality from the core application.
4. Build and validate online and offline distribution outputs.
5. Verify offline operation and shared core behaviour.
6. Deploy the development website to GitHub Pages.
7. Deploy the public release website to Cloudflare Pages.
8. Implement approved aggregate visitor analytics.
9. Complete end-to-end acceptance and self-hosting documentation.

The parent issue should track the overall sequence, dependencies, gates and final acceptance. Each sub-issue should contain its own detailed tasks and testable acceptance criteria, derived from the specifications.

## 5. Scope and status

This roadmap is a proposed sequence for organising implementation work. It does not authorise implementation, create GitHub issues, or indicate that any of the described work has already been completed.

The two specifications remain authoritative. If implementation reveals that a requirement is ambiguous, contradictory or impractical, pause the affected work and obtain agreement before changing the specification or proceeding on an assumption.
