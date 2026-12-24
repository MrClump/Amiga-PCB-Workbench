// Site configuration: the one place for settings that someone hosting their own copy may change.
// Classic script; it holds values only. js/environment.js reads it.
(function () {
  'use strict';
  window.PCB_SITE_CONFIG = Object.freeze({
    // Exact origins (scheme://host[:port], no path or trailing slash) where the application is ONLINE.
    // Every other address, including file:// and localhost, is OFFLINE.
    approvedOnlineOrigins: Object.freeze([
      'https://amigapcbworkbench.app',
      'https://dev.amigapcbworkbench.app'
    ]),
    // The one of those that is the development site, or null if there is none. It only decides where
    // the website shows its development notice; the offline application does not use it.
    developmentOrigin: 'https://dev.amigapcbworkbench.app',
    // The one of those whose host adds Cloudflare Web Analytics, or null if none does. It only decides
    // where the website says so; it does not turn analytics on, and the offline application does not use it.
    webAnalyticsOrigin: 'https://amigapcbworkbench.app'
  });
})();
