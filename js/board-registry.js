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
})();