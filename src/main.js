import { TICKS_PER_SECOND } from './engine/definitions.js';
import { createDefaultAutoplay, createInitialState } from './engine/simulation.js';
import { createGameLoop } from './runtime/loop.js';
import {
  loadAutoplayConfig,
  loadSavedState,
  saveAutoplayConfig,
  saveState,
} from './runtime/storage.js';
import { mountUI } from './ui/render.js';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app mount container');
}

const initialState = loadSavedState() ?? createInitialState();
const initialAutoplay = loadAutoplayConfig() ?? createDefaultAutoplay();
let lastSavedTick = initialState.tick;
let loop;

const ui = mountUI(root, {
  onBuyBuilding(buildingId) {
    loop.dispatch({ type: 'BUY_BUILDING', buildingId });
  },
  onToggleAutoBuy(buildingId, enabled) {
    const current = loop.getAutoplay();
    const nextAutoplay = {
      ...current,
      buildings: {
        ...current.buildings,
        [buildingId]: Boolean(enabled),
      },
    };
    saveAutoplayConfig(nextAutoplay);
    loop.setAutoplay(nextAutoplay);
  },
});

loop = createGameLoop({
  initialState,
  initialAutoplay,
  onSnapshot(state, events, autoplay) {
    ui.update(state, autoplay);
    if (events.length > 0 || state.tick - lastSavedTick >= TICKS_PER_SECOND) {
      saveState(state);
      lastSavedTick = state.tick;
    }
  },
});

function flushSave() {
  const current = loop.getState();
  saveState(current);
  saveAutoplayConfig(loop.getAutoplay());
  lastSavedTick = current.tick;
}

window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushSave();
  }
});

loop.start();
