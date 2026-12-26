// Application version shown in the Settings menu. Classic script; intentionally no ES modules.
// release: the latest published release, as in its CHANGELOG.md heading (without the "v").
// development: true while CHANGELOG.md's "Unreleased" section has entries, so a build of main or
// a branch reads "v<release>+dev". The release pull request sets it to false; the first change
// after a release sets it back to true. docs/testing/app_version_test.js enforces both.
(function () {
  const APP_VERSION = { release: '0.30.00', development: false };

  function versionLabel(version) {
    return 'v' + version.release + (version.development ? '+dev' : '');
  }

  function versionTitle(version) {
    return version.development
      ? 'Development build: includes changes made after v' + version.release
      : 'Amiga PCB Workbench v' + version.release;
  }

  function renderAppVersion(doc) {
    const element = doc && doc.getElementById('appVersion');
    if (!element) return;
    element.textContent = versionLabel(APP_VERSION);
    element.title = versionTitle(APP_VERSION);
    element.classList.toggle('development', APP_VERSION.development);
  }

  window.APP_VERSION = Object.freeze(Object.assign({}, APP_VERSION, {
    label: versionLabel(APP_VERSION),
    title: versionTitle(APP_VERSION)
  }));
  if (typeof document !== 'undefined') renderAppVersion(document);
})();
