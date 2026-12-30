// ONLINE-ONLY. The website's landing page and the way back to it (#268).
// - On the landing page: sends an old ?board= link to that board's own address, or says that there is no such
//   board; offers to continue with the board last used; and shows the pictures of the features in turn.
// - On a board's page: makes the logo a link to the landing page, opens the walkthrough when asked to, and puts
//   "Projects tour" first in the board menu.
// Depends on: window.PCB_ENVIRONMENT (js/environment.js); in landing.html, window.PCB_BOARD_REGISTRY
// (js/board-registry.js), window.PCBStorage (js/storage.js), #landingNotices, #continueBoard, #features with
// #featureCaption, and the links the build adds; in index.html, #appLogo, and the data-app-root that the build gives a board's page. Nothing in
// the core depends on this file.
(function () {
  'use strict';
  if (window.PCB_ENVIRONMENT !== 'ONLINE') return;

  const logo = document.getElementById('appLogo');
  const root = document.body.dataset.appRoot;
  if (logo && root) {
    const link = document.createElement('a');
    Object.assign(link, { id: 'allBoards', href: root, title: 'App homepage' });
    link.setAttribute('aria-label', 'App homepage');
    // The same box as the logo's own, which keeps the size and place css/explorer.css gives it.
    Object.assign(link.style, { display: 'flex', alignItems: 'center', minWidth: '0', maxWidth: '100%', height: '100%' });
    logo.replaceWith(link);
    link.append(logo);
  }

  // A board's page asked for with ?tour opens the walkthrough, once js/walkthrough.js has found it. The word is
  // then taken out of the address, so that loading the page again does not.
  if (root && new URLSearchParams(window.location.search).has('tour')) {
    const openTour = () => {
      const address = new URL(window.location.href);
      address.searchParams.delete('tour');
      window.history.replaceState(window.history.state, '', address.href);
      window.PCBWalkthrough.open(null);
    };
    if (window.PCBWalkthrough?.available) openTour();
    else document.addEventListener('pcb-walkthrough-ready', openTour, { once: true });
  }

  // "Projects tour" shows up to the end of 31 March 2027, by the visitor's clock: first on the landing page and in
  // the app's board menu. A build made after that day has no tile and no picture (scripts/online_build.js).
  const TOUR_OVER = new Date(2027, 3, 1);
  const tourOver = () => Date.now() >= TOUR_OVER.getTime();

  const landing = document.getElementById('landing');
  if (!landing) {
    // The board menu's entry. Phones have no such menu. Styles are set here: the page has no stylesheet of ours.
    const make = (tag, style) => {
      const element = document.createElement(tag);
      Object.assign(element.style, style);
      return element;
    };
    const entry = make('button', { background: '#7ed7b1', borderColor: '#7ed7b1' });
    entry.id = 'boardMenuTour';
    const frame = make('span', { position: 'relative', padding: '0' });
    frame.className = 'board-menu-picture';
    const picture = make('img', { width: '100%', height: '100%', maxHeight: 'none', objectFit: 'cover', opacity: '.55' });
    picture.alt = '';
    const svg = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
    const play = svg('svg'), circle = svg('circle'), arrow = svg('path');
    play.setAttribute('viewBox', '0 0 64 64');
    play.setAttribute('aria-hidden', 'true');
    Object.assign(play.style, { position: 'absolute', width: '52px', height: '52px' });
    Object.entries({ cx: 32, cy: 32, r: 30, fill: '#7ed7b1' }).forEach(([key, value]) => circle.setAttribute(key, value));
    arrow.setAttribute('d', 'M25 18l22 14-22 14z');
    arrow.setAttribute('fill', '#0b1a14');
    play.append(circle, arrow);
    frame.append(picture, play);
    const name = make('span', { color: '#0b1a14' });
    name.className = 'board-menu-name';
    name.textContent = 'Projects tour';
    entry.append(frame, name);
    window.PCBBoardMenu.addEntry({
      element: entry,
      shown: () => {
        const show = !tourOver() && Boolean(window.PCBWalkthrough?.available);
        // Fetched only when it is to be seen.
        if (show && !picture.src) picture.src = `${root || ''}online-only/projects-tour.jpg`;
        return show;
      },
      run: () => window.PCBWalkthrough.open(document.getElementById('boardSelect'))
    });
    return;
  }
  const tour = document.getElementById('projectsTour');
  if (tour) tour.hidden = tourOver() || window.PCBBoardMenu.isPhone(navigator.userAgent);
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
    if (tour) tour.href = `${card.getAttribute('href')}?tour`;
  }
  const offer = () => offerLastBoard().catch(error => console.warn('Unable to find the last board used.', error));
  offer();
  // Back can bring this page back as it was left, before a board was chosen.
  window.addEventListener('pageshow', event => { if (event.persisted) offer(); });

  // The features beside the introduction: a picture in online-only/features/, its caption and a description of it.
  // They change by themselves, with no controls. scripts/capture_feature_pictures.js takes them. The page itself
  // has the first, and each of the others is fetched while the one before it is showing.
  const FEATURE_TIME = 5000;
  const FEATURES = [
    ['trace', 'Highlight a whole connection'], // described in landing.html
    ['several', 'Compare several connections', 'Eight connections on the Amiga 1200 board, each in its own colour'],
    ['pin', 'See pin names', 'A label naming a pin of the processor on the Amiga 600 board'],
    ['overlay', 'See through to the other side', 'The other side of the CD32 board showing through in orange'],
    ['inner', 'Follow inner layers', 'Connections running through the inner layers of the Amiga 4000T board'],
    ['opposite', 'Follow connections to the other side', 'Connections on the Amiga 2000 board that continue, fainter, on its other side'],
    ['black', 'Choose a black board…', 'The Amiga 4000 board in black'],
    ['white', '…or a white one', 'The CD32 board in white'],
    ['underside', 'Turn the board over', 'Connections on the underside of the Amiga 2000 EATX board'],
    ['value', 'See component values', 'A label giving the value of a resistor on the Amiga 1200 board'],
  ];
  const features = document.getElementById('features');
  const caption = document.getElementById('featureCaption');
  const pictures = [features.querySelector('img')];
  // landing.css hides the pictures on a narrow screen; then none is fetched. They stay still for anyone who asks
  // their device for less movement.
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const moving = () => !document.hidden && !still.matches && features.offsetWidth > 0;
  function picture(index) {
    if (!pictures[index]) {
      const [name, , description] = FEATURES[index];
      pictures[index] = Object.assign(document.createElement('img'), { alt: description, src: `online-only/features/${name}.jpg` });
      pictures[index].setAttribute('aria-hidden', 'true');
      caption.before(pictures[index]);
    }
    return pictures[index];
  }
  const ready = image => image.complete && image.naturalWidth > 0;
  let feature = 0;
  function nextFeature() {
    if (!moving()) return;
    // One that has not arrived yet is waited for; one that cannot be fetched is passed over.
    let next = (feature + 1) % FEATURES.length;
    while (next !== feature && picture(next).complete && !ready(picture(next))) next = (next + 1) % FEATURES.length;
    if (next === feature || !ready(picture(next))) return;
    picture(feature).classList.remove('shown');
    picture(feature).setAttribute('aria-hidden', 'true');
    feature = next;
    picture(feature).classList.add('shown');
    picture(feature).removeAttribute('aria-hidden');
    caption.textContent = FEATURES[feature][1];
    picture((feature + 1) % FEATURES.length);
  }
  window.addEventListener('load', () => { if (moving()) picture(1); });
  window.setInterval(nextFeature, FEATURE_TIME);
})();
