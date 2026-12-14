// Resolve the remembered board and settings before the board package is loaded.
(function(){
  'use strict';
  async function start(){
    const status = document.getElementById('status');
    try {
      const storage = window.PCBStorage;
      await storage.init();
      const registry = window.PCB_BOARD_REGISTRY || [];
      const defaultBoard = document.body.dataset.pcbBoard || 'a600-rev2a';
      const remembered = await storage.getPreference('lastBoardId', defaultBoard);
      const requested = new URLSearchParams(window.location.search).get('board');
      const candidate = requested || remembered;
      const validBoard = registry.some(board => board.id === candidate);
      const boardId = validBoard ? candidate : defaultBoard;
      document.body.dataset.pcbBoard = boardId;
      const preferences = await storage.getPreferences();
      const boardView = await storage.getBoardView(boardId);
      window.PCB_APP_SETTINGS = {
        preferences,
        boardView,
        storage: storage.describe()
      };
      const script = document.createElement('script');
      script.src = 'js/board-loader.js';
      script.onerror = () => {
        if(status) status.textContent = 'Unable to load the board loader.';
      };
      document.body.appendChild(script);
    } catch(error) {
      console.error('Prowler startup failed:', error);
      if(status) status.textContent = 'Unable to initialise local application storage: ' + error.message;
    }
  }
  start();
})();