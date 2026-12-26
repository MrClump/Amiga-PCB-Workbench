// ONLINE-ONLY. Says in the Settings menu, and on the landing page, that this is the development site, on that site only (#150), and
// which branch and commit it shows (#206).
// Depends on: window.PCB_ENVIRONMENT (js/environment.js), developmentOrigin in js/site-config.js, the
// #settingsMenu element in index.html or #landingNotices in landing.html (#268), and the development-source tag that the build adds to it, if any.
// Nothing in the core depends on this file.
(function () {
  'use strict';
  if (window.PCB_ENVIRONMENT !== 'ONLINE') return;
  // The flag above decides ONLINE or OFFLINE. This only tells one approved address from another.
  if (window.location.origin !== window.PCB_SITE_CONFIG.developmentOrigin) return;
  const menu = document.getElementById('settingsMenu');
  const place = menu || document.getElementById('landingNotices');
  if (!place) return;
  const notice = document.createElement('div');
  notice.id = 'developmentNotice';
  notice.setAttribute('role', 'note');
  const heading = document.createElement('strong');
  heading.textContent = 'Development site, for testing.';
  notice.append(heading, ' Features may be incomplete, experimental or change without notice.');
  // Styled here, not in css/explorer.css, so that the offline ZIP holds nothing of this feature.
  Object.assign(notice.style, {
    margin: '5px 4px', padding: '9px 10px', border: '1px solid #e5bd72', borderRadius: '5px',
    color: '#e5bd72', fontSize: '12px', lineHeight: '1.4'
  });
  if (!menu) Object.assign(notice.style, { margin: '0 0 20px', fontSize: '14px' });
  const source = document.querySelector('meta[name="development-source"]');
  if (source && source.content) {
    const line = document.createElement('div');
    line.id = 'developmentSource';
    // As text: a branch name may contain almost anything, including one very long word.
    line.textContent = 'Showing ' + source.content + '.';
    Object.assign(line.style, { marginTop: '5px', overflowWrap: 'anywhere' });
    notice.append(line);
  }
  place.prepend(notice);
})();
