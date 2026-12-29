// ONLINE-ONLY. The websites' feedback form and privacy statement (#323): two windows, opened from the Settings
// menu and from the foot of the landing page. The form sends to the Worker in workers/feedback/, and nothing is
// sent until the visitor presses Send. Nothing is kept in the browser's storage.
// Depends on: window.PCB_ENVIRONMENT (js/environment.js), window.APP_VERSION (js/version.js),
// window.PCB_BOARD_REGISTRY (js/board-registry.js), online-only/feedback.css, in index.html the #settingsMenu
// and #settingsToggle elements, or in landing.html #siteLinks, and the link that online-public-site.js adds.
// Nothing in the core depends on this file.
(function () {
  'use strict';
  if (window.PCB_ENVIRONMENT !== 'ONLINE') return;
  const ADDRESS = 'https://api.amigapcbworkbench.app/feedback';
  // The same limits and address rule as the Worker, which checks everything again.
  const LONGEST_MESSAGE = 5000, LONGEST_EMAIL = 254;
  const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;
  const SEND_TIMEOUT = 20000;
  const menu = document.getElementById('settingsMenu');
  const toggle = document.getElementById('settingsToggle');
  const place = menu || document.getElementById('siteLinks');
  const boards = window.PCB_BOARD_REGISTRY || [];
  const version = window.APP_VERSION && window.APP_VERSION.label;
  if (!place || !version) return;

  const root = document.body.dataset.appRoot || '';
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: root + 'online-only/feedback.css' }));

  // Text goes into the page as text only: append() never reads it as HTML.
  const make = (tag, properties = {}, ...content) => {
    const element = Object.assign(document.createElement(tag), properties);
    element.append(...content);
    return element;
  };
  const button = (text, properties = {}) => make('button', { type: 'button', textContent: text, ...properties });

  // A window with a title and a button that closes it. Focus returns to what opened it.
  function dialogWindow(id, title, subtitle) {
    const heading = make('h2', { id: id + 'Title', textContent: title, tabIndex: -1 });
    const close = button('✕', { className: 'fb-close', title: 'Close window' });
    close.setAttribute('aria-label', 'Close window');
    const body = make('div', { className: 'fb-body' });
    const dialog = make('dialog', { id, className: 'fb-dialog' },
      make('div', { className: 'fb-window' },
        make('div', { className: 'fb-head' }, make('div', {}, heading, make('p', { textContent: subtitle })), close), body));
    dialog.setAttribute('aria-labelledby', heading.id);
    let opener = null;
    close.addEventListener('click', () => dialog.close());
    // The content fills the window, so a click on the dialog itself is a click outside it.
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    // The board's keyboard shortcuts must not act behind an open window. Esc still closes it.
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('close', () => { if (opener && opener.isConnected) opener.focus(); });
    document.body.append(dialog);
    return {
      dialog, body,
      open(from) {
        if (dialog.open) return;
        opener = from;
        dialog.showModal();
        heading.focus();
        dialog.scrollTop = 0;
        body.scrollTop = 0;
      }
    };
  }

  // --- The privacy statement ---
  const privacy = dialogWindow('privacyDialog', 'Privacy', 'What this website receives and keeps. Last updated 29 December 2026.');
  const section = (title, ...paragraphs) => privacy.body.append(make('h3', { textContent: title }), ...paragraphs.map(text => make('p', { textContent: text })));
  section('Feedback form',
    'Nothing is sent until you press Send. Then your message, its type, the board you chose, the app version and, if you give one, your email address are sent.',
    'They go through Cloudflare, which receives them and delivers them by email to the project owner’s mailbox. They are used to fix problems, to consider ideas and, if you gave an address, to reply to you.',
    'Messages are kept for up to 6 months and then deleted.',
    'Cloudflare also receives your IP address, which is used to limit sending to one message a minute. The form’s service keeps no copy or log of your message. Cloudflare keeps its own record that an email was delivered, with details such as the time and the subject, which says only Bug, Idea or Other.',
    'To have a message deleted sooner, send another with this form asking for that, and give the same email address as before. A message sent without an address cannot be matched to you.');
  section('Visits to the public website',
    'The public website counts visits with Cloudflare Web Analytics: the page’s address, the site that referred you, country, browser, operating system, type of device and how fast the page loaded. It uses no cookies and does not track individual visitors. The development website does not count visits.',
    'If your browser cannot connect to the public website, it may tell Cloudflare, so that the failure can be found.');
  section('The websites’ hosts',
    'To send you the pages, the host receives your IP address and what your browser asks for: Cloudflare for the public website, GitHub Pages for the development website. Each handles this under its own privacy policy.');
  section('What stays in your browser',
    'Your settings, saved circuits and repair projects are kept in your browser and are not uploaded. The app sets no cookies. To delete what it has stored, open a board and choose Save and Import in Settings.');

  // --- The feedback form ---
  const feedback = dialogWindow('feedbackDialog', 'Send feedback', 'Report a bug, suggest an idea or say something else.');
  const form = make('form', { noValidate: true });
  const types = make('fieldset', {}, make('legend', { textContent: 'Type' }));
  for (const [value, text] of [['bug', 'Bug'], ['idea', 'Idea'], ['other', 'Other']]) {
    types.append(make('label', {}, make('input', { type: 'radio', name: 'fbType', value, checked: value === 'bug' }), ' ' + text));
  }
  const message = make('textarea', { id: 'fbMessage', rows: 6, maxLength: LONGEST_MESSAGE, required: true });
  const email = make('input', { id: 'fbEmail', type: 'email', maxLength: LONGEST_EMAIL, autocomplete: 'email' });
  email.setAttribute('aria-describedby', 'fbEmailHint');
  const board = make('select', { id: 'fbBoard' }, new Option('Not applicable', ''));
  for (const { id, label } of boards) board.append(new Option(label, id));
  let boardChosen = false;
  board.addEventListener('change', () => { boardChosen = true; });
  // A field for no one: people cannot see or reach it, and a program that fills every field gives itself away.
  const trap = make('input', { id: 'fbTrap', type: 'text', tabIndex: -1, autocomplete: 'off' });
  const trapBox = make('div', { className: 'fb-trap' }, trap);
  trapBox.setAttribute('aria-hidden', 'true');
  const statement = button('Privacy statement', { id: 'fbPrivacy', className: 'fb-inline' });
  statement.addEventListener('click', () => privacy.open(statement));
  const status = make('p', { className: 'fb-status' });
  status.setAttribute('role', 'status');
  const cancel = button('Cancel');
  const send = make('button', { type: 'submit', id: 'fbSend', className: 'fb-primary', textContent: 'Send' });
  const field = (label, control, ...hint) => make('div', { className: 'fb-field' }, make('label', { htmlFor: control.id, textContent: label }), ...hint, control);
  form.append(types,
    field('Message', message),
    field('Your email address (optional)', email, make('small', { id: 'fbEmailHint', textContent: 'Leave blank to stay anonymous; we won’t be able to reply.' })),
    field('Board', board),
    trapBox,
    make('p', { className: 'fb-notice' }, `Your message goes through Cloudflare and ends up in the project owner’s mailbox, with the app version (${version}). `, statement),
    status,
    make('div', { className: 'fb-actions' }, cancel, send));
  feedback.body.append(form);
  cancel.addEventListener('click', () => feedback.dialog.close());

  const say = (text, kind = '') => {
    status.textContent = text;
    status.className = 'fb-status' + (kind && ' ' + kind);
  };
  let sending = false;
  const KEPT = ' Your message is still here.';
  async function failure(response) {
    if (response.status === 429) return 'Please wait a minute before sending another message.';
    if (response.status === 413) return 'The message is too long. Please shorten it.';
    if (response.status === 400) {
      const { field: wrong } = await response.json().catch(() => ({}));
      if (wrong === 'email') return 'Please check the email address.';
    }
    return 'The message could not be sent. Please try again later.';
  }
  // Sent with fetch, not as a form: the security policy allows no form submission.
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    const text = message.value.trim(), address = email.value.trim();
    if (!text) { say('Please write a message.', 'is-bad'); message.focus(); return; }
    if (address && !EMAIL.test(address)) { say('Please check the email address.', 'is-bad'); email.focus(); return; }
    const chosen = boards.find(({ id }) => id === board.value);
    const body = JSON.stringify({
      type: form.elements.fbType.value, message: text, version, board: chosen ? chosen.label : '', email: address, website: trap.value
    });
    sending = true;
    send.setAttribute('aria-disabled', 'true'); // Not disabled, so that it keeps the focus.
    say('Sending…');
    const abort = new AbortController(), timer = window.setTimeout(() => abort.abort(), SEND_TIMEOUT);
    try {
      const response = await window.fetch(ADDRESS, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, credentials: 'omit', signal: abort.signal });
      if (response.ok) {
        // What was typed while it was being sent is not thrown away.
        if (message.value.trim() === text) message.value = '';
        say('Thank you. Your message has been sent.', 'is-good');
        cancel.textContent = 'Close';
      } else say(await failure(response) + KEPT, 'is-bad');
    } catch {
      say('The message could not be sent. Check your connection and try again.' + KEPT, 'is-bad');
    } finally {
      window.clearTimeout(timer);
      sending = false;
      send.removeAttribute('aria-disabled');
    }
  });

  // The board that is open, unless the visitor has chosen one. The landing page has none.
  function openForm(from) {
    if (!boardChosen) board.value = boards.some(({ id }) => id === document.body.dataset.pcbBoard) ? document.body.dataset.pcbBoard : '';
    if (!sending) say('');
    cancel.textContent = 'Cancel';
    feedback.open(from);
  }

  // --- Where the two are opened from: after "Raise GitHub Issue" ---
  const opener = (id, text, open) => {
    const element = button(text, { id, className: menu ? 'settings-link settings-action' : 'fb-link' });
    element.setAttribute('aria-haspopup', 'dialog');
    element.addEventListener('click', () => {
      // Closes the Settings menu, as its own items do, and leaves its button to get the focus back.
      if (menu && !menu.hidden) toggle.click();
      open(menu ? toggle : element);
    });
    return element;
  };
  const after = document.getElementById('reportIssue') || place.querySelector('a.settings-link');
  const items = [opener('sendFeedback', 'Send feedback', openForm), opener('openPrivacy', 'Privacy', from => privacy.open(from))];
  if (after) after.after(...items); else place.append(...items);
})();
