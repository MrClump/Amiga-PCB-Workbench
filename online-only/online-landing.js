// ONLINE-ONLY. The website's landing page and the way back to it (#268).
// - On the landing page: sends an old ?board= link to that board's own address, or says that there is no such
//   board; and offers to continue with the board last used.
// - On a board's page: makes the logo a link to the landing page.
// Depends on: window.PCB_ENVIRONMENT (js/environment.js); in landing.html, window.PCB_BOARD_REGISTRY
// (js/board-registry.js), window.PCBStorage (js/storage.js), #landingNotices, #continueBoard and the links the
// build adds; in index.html, #appLogo, and the data-app-root that the build gives a board's page. Nothing in
// the core depends on this file.
(function () {
  'use strict';
  if (window.PCB_ENVIRONMENT !== 'ONLINE') return;

  const logo = document.getElementById('appLogo');
  const root = document.body.dataset.appRoot;
  if (logo && root) {
    const link = document.createElement('a');
    Object.assign(link, { id: 'allBoards', href: root, title: 'All boards' });
    link.setAttribute('aria-label', 'All boards');
    // The same box as the logo's own, which keeps the size and place css/explorer.css gives it.
    Object.assign(link.style, { display: 'flex', alignItems: 'center', minWidth: '0', maxWidth: '100%', height: '100%' });
    logo.replaceWith(link);
    link.append(logo);
  }

  const landing = document.getElementById('landing');
  if (!landing) return;
  // The ID comes from the address or from storage, so it is only ever compared with the registry's own.
  const find = id => window.PCB_BOARD_REGISTRY.find(board => board.id === id);
  const query = new URLSearchParams(window.location.search);

  if (query.has('board')) {
    const board = find(query.get('board'));
    if (board) {
      query.delete('board');
      const address = new URL(`board/${board.id}/`, window.location.href);
      address.search = query.toString();
      address.hash = window.location.hash;
      window.location.replace(address.href); // Not a step of its own for the Back button.
      return;
    }
    const message = document.createElement('div');
    message.id = 'unknownBoard';
    message.className = 'landing-message';
    message.setAttribute('role', 'status');
    document.getElementById('landingNotices').append(message);
    message.textContent = 'That address names a board that is not here. Choose one below.';
  }

  // Without browser storage nothing is remembered, and there is no button.
  async function offerLastBoard() {
    await window.PCBStorage.init();
    const board = find(await window.PCBStorage.getPreference('lastBoardId', null));
    const card = board && landing.querySelector(`.board[href="board/${board.id}/"]`);
    if (!card) return;
    const button = document.getElementById('continueBoard');
    const words = document.createElement('span');
    words.append('Continue with ', ...[...card.querySelector('.name').cloneNode(true).childNodes]);
    button.replaceChildren(card.querySelector('img').cloneNode(), words);
    button.href = card.getAttribute('href');
    button.hidden = false;
  }
  const offer = () => offerLastBoard().catch(error => console.warn('Unable to find the last board used.', error));
  offer();
  // Back can bring this page back as it was left, before a board was chosen.
  window.addEventListener('pageshow', event => { if (event.persisted) offer(); });
})();
