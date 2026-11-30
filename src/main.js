import { createInitialState } from './engine/simulation.js';
import { createGameLoop } from './runtime/loop.js';
import { mountUI } from './ui/render.js';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app mount container');
}

let loop;

const ui = mountUI(root, {
  onGather(resourceId) {
    loop.dispatch({ type: 'GATHER', resourceId });
  },
  onBuyBuilding(buildingId) {
    loop.dispatch({ type: 'BUY_BUILDING', buildingId });
  },
});

loop = createGameLoop({
  initialState: createInitialState(),
  onSnapshot(state) {
    ui.update(state);
  },
});

loop.start();
