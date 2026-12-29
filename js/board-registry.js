// Supported offline board packages and their user-facing labels.
// Keep them in order of label, with numbers compared by size: the board menu and the website's front
// page show them as listed, and docs/testing/board_order_test.js checks it (issue #289).
(function(){
  window.PCB_BOARD_REGISTRY = Object.freeze([
    { id: 'a500-rev8a', label: 'Amiga 500 — Rev 8A' },
    { id: 'a600-rev2a', label: 'Amiga 600 — Rev 2A' },
    { id: 'a1200-rev1d1', label: 'Amiga 1200 — Rev 1D.1' },
    { id: 'a1200-rev2b', label: 'Amiga 1200 — Rev 2B' },
    { id: 'a2000-eatx-r31', label: 'Amiga 2000 EATX — Rev 3.1' },
    { id: 'a2000-rev6a', label: 'Amiga 2000 Remake — Rev 1.7' },
    { id: 'a4000d-rev2', label: 'Amiga 4000D — Rev 2' },
    { id: 'a4000t-rev4', label: 'Amiga 4000T — Rev 4' },
    { id: 'cd32-rev3', label: 'Amiga CD32 — Rev 3' },
    { id: 'cd32-rev4-1', label: 'Amiga CD32 — Rev 4.1' },
    { id: 'reamiga-4000cr', label: 'ReAmiga 4000CR' }
  ]);
  // What a picture of a board has to say of its artwork, from docs/provenance/LICENCES.md. The report of a repair project has it
  // under its pictures (issue #284).
  const CHRIS = 'Board artwork: Chris (Scrat), Amiga PCB Explorer, published by Stefan Skotte, with additions by benur75; CC BY-SA 4.0, creativecommons.org/licenses/by-sa/4.0. Changed: colours, and the tests marked.';
  window.PCB_BOARD_CREDITS = Object.freeze({
    'a500-rev8a': CHRIS, 'a600-rev2a': CHRIS, 'a1200-rev1d1': CHRIS, 'a1200-rev2b': CHRIS, 'a4000d-rev2': CHRIS, 'a4000t-rev4': CHRIS, 'cd32-rev3': CHRIS, 'cd32-rev4-1': CHRIS,
    'a2000-eatx-r31': 'Board artwork: jasonsbeer, Amiga 2000 EATX; GPL-3.0, www.gnu.org/licenses/gpl-3.0.html. Changed: colours, and the tests marked.',
    'a2000-rev6a': 'Board artwork: Floppie209, Amiga 2000 Remake; CC0 1.0, creativecommons.org/publicdomain/zero/1.0. Converted by benur75.',
    'reamiga-4000cr': 'Board artwork: John Hertell and R\u00f3bert Tihanyi, ReAmiga 4000CR, on the designers\u2019 own terms: www.reamiga.info. Changed: colours, and the tests marked.'
  });
})();