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
      const params = new URLSearchParams(window.location.search);
      const requested = params.get('board');
      if(params.has('boardSwitch')){
        params.delete('boardSwitch');
        const cleanUrl = new URL(window.location.href);
        cleanUrl.search = params.toString();
        window.history.replaceState(window.history.state, '', cleanUrl.toString());
      }
      // A page may be the address of one board (data-board-address, issue #268). Its board then wins over the
      // saved one and over ?board=, and becomes the last-used board. The offline application has no such pages.
      const boardHasAddress = Boolean(document.body.dataset.boardAddress);
      const candidate = boardHasAddress ? defaultBoard : requested || remembered;
      const validBoard = registry.some(board => board.id === candidate);
      const boardId = validBoard ? candidate : defaultBoard;
      document.body.dataset.pcbBoard = boardId;
      if(boardHasAddress){
        storage.setPreference('lastBoardId', boardId).catch(error => console.warn('Unable to save the last-used board.', error));
      }
      const preferences = await storage.getPreferences();
      const storageInfo = storage.describe();
      // Memory-only contexts cannot retain preferences through a document
      // navigation. Accept the panel dimensions carried by carrySettings() so
      // the shared layout remains stable while changing boards.
      if(storageInfo.mode === 'memory'){
        let carried = false;
        for(const [queryKey, preferenceKey, min, max] of [
          ['panelWidth', 'panelWidth', 270, 650],
          ['panelHeight', 'panelHeight', 180, 600]
        ]){
          const value = Number(params.get(queryKey));
          if(params.has(queryKey) && Number.isFinite(value) && value >= min && value <= max){
            preferences[preferenceKey] = value;
            carried = true;
          }
          params.delete(queryKey);
        }
        // Likewise an undocked connection panel, its place, and whether its list is hidden (issue #251).
        const place = { x: Number(params.get('panelX')), y: Number(params.get('panelY')) };
        if(params.get('panelUndocked') === '1'){
          preferences.panelUndocked = true;
          if(params.has('panelX') && params.has('panelY') && Number.isFinite(place.x) && Number.isFinite(place.y)) preferences.panelPosition = place;
        }
        if(params.get('padsCollapsed') === '1') preferences.padsCollapsed = true;
        for(const key of ['panelUndocked', 'panelX', 'panelY', 'padsCollapsed']){
          if(params.has(key)) carried = true;
          params.delete(key);
        }
        // Likewise "Accelerated rendering", when it was turned off.
        if(params.has('acceleratedRendering')){
          if(params.get('acceleratedRendering') === '0') preferences.acceleratedRendering = false;
          params.delete('acceleratedRendering');
          carried = true;
        }
        if(carried){
          const cleanUrl = new URL(window.location.href);
          cleanUrl.search = params.toString();
          window.history.replaceState(window.history.state, '', cleanUrl.toString());
        }
      }
      const boardView = await storage.getBoardView(boardId);
      window.PCB_APP_SETTINGS = {
        preferences,
        boardView,
        storage: storageInfo
      };
      const script = document.createElement('script');
      script.src = (document.body.dataset.appRoot || '') + 'js/board-loader.js';
      script.onerror = () => {
        if(status) status.textContent = 'Unable to load the board loader.';
      };
      document.body.appendChild(script);
    } catch(error) {
      console.error('Workbench startup failed:', error);
      if(status) status.textContent = 'Unable to initialise local application storage: ' + error.message;
    }
  }
  start();
})();