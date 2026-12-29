// ONLINE-ONLY. Loads the other online-only scripts, and only when the environment is ONLINE.
// Depends on: window.PCB_ENVIRONMENT (js/environment.js). Nothing in the core depends on this file.
(function () {
  'use strict';
  if (window.PCB_ENVIRONMENT !== 'ONLINE') return;
  // Online-only scripts, in load order, relative to the site's top level. A board's own page is not there (#268).
  const root = document.body.dataset.appRoot || '';
  const ONLINE_ONLY_SCRIPTS = ['online-only/online-landing.js', 'online-only/online-development-notice.js', 'online-only/online-public-site.js', 'online-only/online-feedback.js', 'online-only/online-update-notice.js', 'online-only/online-snow.js'];
  for (const path of ONLINE_ONLY_SCRIPTS) {
    const script = document.createElement('script');
    script.src = root + path;
    script.async = false;
    script.onerror = () => console.warn('Online-only script did not load: ' + path);
    document.body.appendChild(script);
  }
})();
