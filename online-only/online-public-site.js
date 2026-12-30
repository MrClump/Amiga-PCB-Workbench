// ONLINE-ONLY. The websites' additions to the Settings menu, and to the foot of the landing page (#268). Both websites get a link that opens a new
// issue on GitHub (#183). The public website alone gets links to the release being served, and a notice
// that the site counts visits (#151).
// Depends on: window.PCB_ENVIRONMENT (js/environment.js), developmentOrigin and webAnalyticsOrigin in
// js/site-config.js, window.APP_VERSION (js/version.js), the #settingsMenu element in index.html
// or #siteLinks and #siteNotes in landing.html, and the GitHub project link in each. Nothing in the core depends on this file.
(function () {
  'use strict';
  if (window.PCB_ENVIRONMENT !== 'ONLINE') return;
  const { developmentOrigin, webAnalyticsOrigin } = window.PCB_SITE_CONFIG;
  const { origin } = window.location;
  const menu = document.getElementById('settingsMenu');
  const place = menu || document.getElementById('siteLinks');
  if (!place) return;

  const project = place.querySelector('a.settings-link[href^="https://github.com/"]');
  if (project) {
    const repository = project.href.replace(/\/+$/, '');
    const link = (id, text, href) => {
      const element = document.createElement('a');
      const arrow = document.createElement('span');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      element.append(text + ' ', arrow);
      return Object.assign(element, { id, href, className: 'settings-link', target: '_blank', rel: 'noopener noreferrer' });
    };
    // A blank issue. /issues/new/choose would show the list with the Add a board form instead.
    project.after(link('reportIssue', 'Raise GitHub Issue', repository + '/issues/new'));

    // The release's own ZIPs and page, so that after a rollback they match the version being served.
    // A development build has no release, so it gets no links.
    const version = window.APP_VERSION;
    if (origin !== developmentOrigin && version && !version.development) {
      const tag = 'v' + version.release;
      const releases = repository + '/releases';
      const links = [
        link('downloadOffline', 'Download offline version', `${releases}/download/${tag}/Amiga_PCB_Workbench_${tag}.zip`),
        link('downloadWalkthrough', 'Download with walkthrough', `${releases}/download/${tag}/Amiga_PCB_Workbench_${tag}_with_walkthrough.zip`),
        link('releaseNotes', 'Release notes', `${releases}/tag/${tag}`)
      ];
      // Last in the menu, but first on the landing page, where a visitor may be looking for the download.
      if (menu) project.nextSibling.after(...links); else project.before(...links);
    }
  }

  if (origin === webAnalyticsOrigin && origin !== developmentOrigin) {
    const notice = document.createElement('div');
    notice.id = 'analyticsNotice';
    notice.setAttribute('role', 'note');
    notice.textContent = 'This site counts visits, including which board is opened, with Cloudflare Web Analytics. It uses no cookies and does not track individual visitors.';
    if (menu) {
      Object.assign(notice.style, { padding: '9px 11px', color: '#91a4b5', fontSize: '12px', lineHeight: '1.4' });
      menu.append(notice);
    } else document.getElementById('siteNotes').prepend(notice);
  }
  if (!menu) return;

  // The additions, with the development site's notice (#150), make the menu taller than a phone held
  // sideways, so let it scroll there. The room is measured each time the menu opens.
  new MutationObserver(() => {
    if (menu.hidden) return;
    menu.style.overflowY = 'auto';
    menu.style.maxHeight = Math.max(120, window.innerHeight - menu.getBoundingClientRect().top - 8) + 'px';
  }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
})();
