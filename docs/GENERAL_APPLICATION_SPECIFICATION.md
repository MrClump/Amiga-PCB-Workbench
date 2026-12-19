# Amiga PCB Workbench – General Application Specification

**Status:** Draft – proposed architecture and requirements

**Purpose:** Define the general technical principles and project-wide development rules that apply to the entire Amiga PCB Workbench project, irrespective of how the application is distributed or operated.

These requirements apply to all development, features, board integrations, enhancements and future changes.

## 1. Static application architecture and browser execution

- The application must use a static-file architecture and execute entirely within the user's browser.
- HTML, CSS and JavaScript are examples of suitable technologies. Other languages, frameworks or technologies may be used where the resulting application can be delivered and operated using static files.
- The overriding requirement is that the finished application operates entirely from static files, without backend services.
- No server-side application or backend processing in the released application.
- No backend database in the released application.
- The released application must not depend on retrieving application data from external websites or services.
- External websites, services and resources may be used during development where appropriate. However, the released application must contain everything it needs to operate without depending on those external resources.
- All application data required for operation must either be included in the application distribution or stored locally by the browser.
- Hosting must serve static application files without server-side processing.
- Build tools and development dependencies are permitted, provided the distributable application remains compliant with these requirements.

## 2. Browser compatibility

- The application should be browser-agnostic and support commonly used modern browsers.
- Avoid unnecessary browser-specific or vendor-specific dependencies.
- Browser-specific capabilities or vendor-specific functionality must not be introduced without the user's explicit prior approval.
- If a proposed feature or implementation requires browser-specific functionality, this must be explained and approval obtained before implementation.
- Where approved browser-specific capabilities are used, suitable alternatives or graceful fallbacks must be provided where reasonably possible.

## 3. Local browser storage

- All application storage must remain local to the user's browser.
- Browser-based storage mechanisms such as IndexedDB and localStorage may be used as appropriate.
- User preferences, settings and application data must remain on the user's device.
- No remote database or cloud storage.
- Application functionality must not depend on uploading user data externally.
- Storage arrangements must account for browser-specific storage restrictions and limitations.

## 4. Offline compatibility

Maintaining offline compatibility is a fundamental project rule.

- Offline compatibility must not be compromised by future development.
- All proposed features, enhancements, architectural changes and refactoring must take the offline requirements into account.
- Development decisions must preserve the ability to distribute and operate the application without an internet connection.
- Any proposed change that could affect offline compatibility must be identified and discussed before implementation.
- Offline compatibility must be considered throughout development and verified as part of release testing.

## 5. Feature request classification and GitHub issue labels

New enhancement requests submitted through GitHub Issues must be categorised according to their intended application scope.

The following labels will be used:

- `enhancement (offline)` – the enhancement must be included in both the hosted website and the downloadable offline application.
- `enhancement (online)` – the enhancement must be included only in the hosted website and excluded entirely from the downloadable offline application.

Requirements:

- Enhancement issues must be assigned the appropriate label before implementation begins.
- The label establishes the intended scope of the enhancement.
- If the intended scope is unclear, clarification must be requested rather than making assumptions.
- Any proposed change to the agreed scope must be discussed and approved before implementation.
- The classification must be reflected in implementation and testing.
- These rules apply to future enhancement requests and significant modifications to existing functionality.

The technical implications of each classification are defined in the *Amiga PCB Workbench – Online and Offline Architecture Specification*.

## 6. Security

Security must be considered throughout the development and maintenance of the application.

- Security implications must be assessed when designing or modifying application functionality.
- New features, architectural changes and third-party integrations must be reviewed for relevant security risks before implementation.
- User input and locally stored data must be handled safely, including protection against injection and malicious content.
- Third-party libraries, frameworks and other dependencies must be assessed before adoption, including consideration of their security history and ongoing maintenance.
- Known security vulnerabilities affecting the application or its dependencies must be investigated and addressed rather than knowingly carried into releases.
- Security must be considered for both shared application functionality and online-only functionality, including risks arising from public hosting.

## 7. General testing and quality

- Maintain a documented list of supported browsers.
- Browser compatibility testing must be performed through GitHub CI rather than routinely running the full browser test suite during local development. This avoids unnecessary performance overhead on development machines.
- GitHub CI must test application functionality across the supported browsers.
- Local development testing may use a limited browser test configuration appropriate to the task.
- Test rendering, interaction, data loading and local storage.
- Assess browser differences and handle unsupported capabilities appropriately.
- New features must not be considered complete until their compatibility has been assessed through the appropriate testing process.
- Regressions in previously working functionality are defects and must be addressed.
