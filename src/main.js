import { TICKS_PER_SECOND } from './engine/definitions.js';
import { createGameLoop } from './runtime/loop.js';
import { createInitialWorkspace, createTimelineManager } from './runtime/manager.js';
import {
  createDefaultUiPreferences,
  loadTimelinesWorkspace,
  loadUiPreferences,
  saveTimelinesWorkspace,
  saveUiPreferences,
} from './runtime/storage.js';
import { mountUI } from './ui/render.js';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app mount container');
}

const initialWorkspace = loadTimelinesWorkspace() ?? createInitialWorkspace();
let uiPreferences = loadUiPreferences() ?? createDefaultUiPreferences();
const manager = createTimelineManager(initialWorkspace);
let ticksSinceLastSave = 0;
let loop;

function persistWorkspace(snapshot = loop.getSnapshot()) {
  saveTimelinesWorkspace(snapshot);
  ticksSinceLastSave = 0;
}

function updateAutoplayFlag(section, key, enabled) {
  const active = loop.getActiveTimeline();
  const current = active.autoplay;
  const nextAutoplay = {
    ...current,
    [section]: {
      ...current?.[section],
      [key]: Boolean(enabled),
    },
  };
  loop.setAutoplay(nextAutoplay, active.id);
  persistWorkspace();
}

const ui = mountUI(root, {
  initialHideResearched: uiPreferences.hideResearched,
  initialJobQuantity: uiPreferences.jobQuantity,
  onBuyBuilding(buildingId) {
    loop.dispatch({ type: 'BUY_BUILDING', buildingId });
  },
  onToggleAutoBuy(buildingId, enabled) {
    updateAutoplayFlag('buildings', buildingId, enabled);
  },
  onCraftRecipe(recipeId) {
    loop.dispatch({ type: 'CRAFT_RECIPE', recipeId });
  },
  onToggleAutoRecipe(recipeId, enabled) {
    updateAutoplayFlag('recipes', recipeId, enabled);
  },
  onAssignJob(jobId, delta) {
    if (delta < 0 && loop.getActiveTimeline().autoplay?.jobs?.[jobId] === true) {
      updateAutoplayFlag('jobs', jobId, false);
    }
    loop.dispatch({ type: 'ASSIGN_JOB', jobId, delta });
  },
  onToggleAutoJob(jobId, enabled) {
    updateAutoplayFlag('jobs', jobId, enabled);
  },
  onChangeJobQuantity(quantity) {
    uiPreferences = {
      ...uiPreferences,
      jobQuantity: quantity,
    };
    saveUiPreferences(uiPreferences);
  },
  onResearchTech(techId) {
    loop.dispatch({ type: 'RESEARCH_TECH', techId });
  },
  onToggleAutoTech(techId, enabled) {
    updateAutoplayFlag('technologies', techId, enabled);
  },
  onLaunchExpedition(expeditionId) {
    loop.dispatch({ type: 'LAUNCH_EXPEDITION', expeditionId });
  },
  onToggleAutoExpedition(expeditionId, enabled) {
    updateAutoplayFlag('expeditions', expeditionId, enabled);
  },
  onToggleHideResearched(enabled) {
    uiPreferences = {
      ...uiPreferences,
      hideResearched: Boolean(enabled),
    };
    saveUiPreferences(uiPreferences);
  },
  onNewTimeline() {
    loop.createTimeline();
    persistWorkspace();
  },
  onSelectTimeline(timelineId) {
    if (loop.selectTimeline(timelineId)) {
      persistWorkspace();
    }
  },
  onDeleteTimeline(timelineId) {
    if (loop.deleteTimeline(timelineId)) {
      persistWorkspace();
    }
  },
  onSetTimelineSpeed(speed, timelineId) {
    const targetId = timelineId ?? loop.getActiveTimeline().id;
    if (loop.setTimelineSpeed(speed, targetId)) {
      persistWorkspace();
    }
  },
});

loop = createGameLoop({
  manager,
  onSnapshot(snapshot, events, { ticksRun }) {
    ui.update(snapshot);
    ticksSinceLastSave += ticksRun;
    if (events.length > 0 || ticksSinceLastSave >= TICKS_PER_SECOND) {
      persistWorkspace(snapshot);
    }
  },
});

function flushSave() {
  persistWorkspace();
}

window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushSave();
  }
});

loop.start();
