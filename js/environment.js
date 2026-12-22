// The single ONLINE/OFFLINE flag, window.PCB_ENVIRONMENT, worked out afresh at every startup from
// the page's exact origin and js/site-config.js. Nothing stored, no URL parameter and no network
// request is consulted, and anything uncertain is OFFLINE.
// Consumers must test  window.PCB_ENVIRONMENT === 'ONLINE'  so that a missing flag means OFFLINE.
(function () {
  'use strict';
  function detectEnvironment(win) {
    try {
      const origin = win.location.origin;
      // A sandboxed frame has an opaque origin although its address looks approved.
      if (typeof origin !== 'string' || win.origin !== origin) return 'OFFLINE';
      if (!/^https?:\/\/[^/]+$/.test(origin)) return 'OFFLINE';
      const approved = win.PCB_SITE_CONFIG.approvedOnlineOrigins;
      return Array.isArray(approved) && approved.includes(origin) ? 'ONLINE' : 'OFFLINE';
    } catch (error) {
      return 'OFFLINE';
    }
  }
  Object.defineProperty(window, 'PCB_ENVIRONMENT', {
    value: detectEnvironment(window), writable: false, configurable: false, enumerable: true
  });
})();
