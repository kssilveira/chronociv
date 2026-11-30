import { TICKS_PER_SECOND } from './engine/definitions.js';
import { createInitialState } from './engine/simulation.js';
import { createGameLoop } from './runtime/loop.js';
import { loadSavedState, saveState } from './runtime/storage.js';
import { mountUI } from './ui/render.js';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app mount container');
}

const initialState = loadSavedState() ?? createInitialState();
let lastSavedTick = initialState.tick;
let loop;

const ui = mountUI(root, {
  onBuyBuilding(buildingId) {
    loop.dispatch({ type: 'BUY_BUILDING', buildingId });
  },
});

loop = createGameLoop({
  initialState,
  onSnapshot(state, events) {
    ui.update(state);
    if (events.length > 0 || state.tick - lastSavedTick >= TICKS_PER_SECOND) {
      saveState(state);
      lastSavedTick = state.tick;
    }
  },
});

function flushSave() {
  const current = loop.getState();
  saveState(current);
  lastSavedTick = current.tick;
}

window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushSave();
  }
});

loop.start();
