// ONLINE-ONLY. Says once, in the middle of the page, that the website has a newer version than the one this
// browser last used, and offers the changelog (#191).
// Depends on: window.PCB_ENVIRONMENT (js/environment.js), window.APP_VERSION (js/version.js),
// window.PCBStorage (js/storage.js), and in index.html the .app-header, #status and #openChangelog
// elements. Nothing in the core depends on this file.
(function () {
  'use strict';
  if (window.PCB_ENVIRONMENT !== 'ONLINE') return;
  const KEY = 'lastUsedVersion';
  const header = document.querySelector('.app-header');
  const status = document.getElementById('status');
  const changelog = document.getElementById('openChangelog');
  const storage = window.PCBStorage;
  const current = window.APP_VERSION && window.APP_VERSION.release;
  if (!header || !status || !changelog || !storage) return;

  // '0.19.00' gives [0, 19, 0]. Anything else gives null: stored values are untrusted.
  const parse = text => {
    const match = typeof text === 'string' && /^(\d{1,6})\.(\d{1,6})(?:\.(\d{1,6}))?$/.exec(text);
    return match ? [Number(match[1]), Number(match[2]), Number(match[3] || 0)] : null;
  };
  const isNewer = (a, b) => {
    const at = a.findIndex((part, index) => part !== b[index]);
    return at >= 0 && a[at] > b[at];
  };
  const loaded = parse(current);
  if (!loaded) return;

  function show() {
    const notice = document.createElement('div');
    notice.id = 'updateNotice';
    const message = document.createElement('div');
    message.setAttribute('role', 'status');
    const actions = document.createElement('div');
    const button = (id, text) => {
      const element = document.createElement('button');
      return Object.assign(element, { id, type: 'button', textContent: text });
    };
    const view = button('updateNoticeChangelog', 'View changelog');
    const dismiss = button('updateNoticeDismiss', 'Dismiss');
    actions.append(view, dismiss);
    notice.append(message, actions);
    // Styled here, not in css/explorer.css, so that the offline ZIP holds nothing of this feature.
    // It is fixed to the middle of the window and moves nothing. Being inside the header keeps it above the
    // board and the connection panel, but under the Settings menu and the search results.
    Object.assign(notice.style, {
      position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: '0',
      boxSizing: 'border-box', width: 'max-content', maxWidth: 'calc(100vw - 24px)', padding: '10px 12px', background: '#17212b', color: '#e8edf2',
      border: '1px solid #7ed7b1', borderRadius: '8px', boxShadow: '0 12px 32px #000c', fontSize: '13px', lineHeight: '1.4',
      textAlign: 'center'
    });
    Object.assign(actions.style, { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginTop: '8px' });
    for (const element of [view, dismiss]) element.style.minHeight = '36px';
    header.append(notice);
    // Filled in after it is on the page, so that screen readers announce it. Focus is not moved.
    // The version is whatever has just loaded, from js/version.js. It is never written here.
    message.textContent = `Amiga PCB Workbench has been updated to v${current}.`;

    const close = () => { notice.remove(); changelog.removeEventListener('click', close); };
    changelog.addEventListener('click', close); // Opened from the Settings menu, or by the button below.
    view.addEventListener('click', () => changelog.click());
    dismiss.addEventListener('click', close);
  }

  async function check() {
    const stored = await storage.getPreference(KEY, null);
    if (stored === current) return;
    // Saved before the message is shown, so that it can appear only once. If saving fails, it is not shown.
    await storage.setPreference(KEY, current);
    const last = parse(stored); // null on a first visit, or if the stored value is unreadable.
    if (last && isNewer(loaded, last)) show();
  }

  // js/loupe.js clears or replaces the text of #status when it has started, and only then does
  // #openChangelog work. If the app fails to start there is no #pcbSvg, and nothing is shown or stored.
  const started = () => document.getElementById('pcbSvg') && status.textContent !== 'Loading board data…';
  const run = () => check().catch(error => console.warn('Unable to check for a new version', error));
  if (started()) { run(); return; }
  const observer = new MutationObserver(() => { if (started()) { observer.disconnect(); run(); } });
  observer.observe(status, { childList: true, characterData: true, subtree: true });
})();
