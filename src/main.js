import { TICKS_PER_SECOND } from './engine/definitions.js';
import { createInitialWorkspace } from './runtime/manager.js';
import {
  createDefaultUiPreferences,
  exportWorkspaceBackup,
  loadTimelinesWorkspace,
  loadUiPreferences,
  parseWorkspaceBackup,
  sanitizeCollapsedSections,
  saveTimelinesWorkspace,
  saveUiPreferences,
} from './runtime/storage.js';
import { createTabGuard } from './runtime/tab-guard.js';
import { createWorkerGameLoop } from './runtime/worker-client.js';
import { createRenderScheduler } from './ui/frame-scheduler.js';
import { mountUI } from './ui/render.js';
import { createTutorialDirector } from './tutorial/director.js';
import {
  createCinemaTimelineRecorder,
  filterTutorialScriptByActs,
  parseTutorialUrlOptions,
} from './tutorial/cinema.js';
import { createTutorialOverlay } from './tutorial/overlay.js';
import { createTutorialScript } from './tutorial/script.js';
import { createTutorialSpeech } from './tutorial/speech.js';

const OFFLINE_SUMMARY_MIN_MS = 5_000;

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app mount container');
}

const tutorialUrlOptions = parseTutorialUrlOptions(window.location?.search ?? '');
const isCinemaUrl = tutorialUrlOptions.tutorial === 'cinema';

const loadedWorkspace = isCinemaUrl ? null : loadTimelinesWorkspace();
const initialWorkspace = loadedWorkspace ?? createInitialWorkspace();
const initialOfflineMs =
  !isCinemaUrl && typeof loadedWorkspace?.savedAt === 'number'
    ? Math.max(0, Date.now() - loadedWorkspace.savedAt)
    : 0;
let uiPreferences = isCinemaUrl
  ? createDefaultUiPreferences()
  : (loadUiPreferences() ?? createDefaultUiPreferences());
let ticksSinceLastSave = 0;
let pendingOfflineReport = null;
let loop;
let ui;
let tutorialDirector;

const cinemaRecorder = createCinemaTimelineRecorder();
let resolveCinemaComplete = null;
const cinemaCompletePromise = new Promise((resolve) => {
  resolveCinemaComplete = resolve;
});

const tabGuard = createTabGuard({
  onConflict() {
    ui?.showTabConflictNotice?.({
      onTakeOver() {
        tabGuard.claim();
        ui?.hideTabConflictNotice?.();
        persistWorkspace();
      },
      onReload() {
        window.location.reload();
      },
    });
  },
});

function persistWorkspace(snapshot = loop?.getSnapshot()) {
  if (isCinemaUrl || !snapshot || tabGuard.isSuperseded()) {
    return;
  }
  saveTimelinesWorkspace(snapshot, undefined, Date.now());
  ticksSinceLastSave = 0;
}

function persistUiPreferences(nextPrefs) {
  if (isCinemaUrl) return;
  saveUiPreferences(nextPrefs);
}

function updateAutoplayFlag(section, key, enabled) {
  loop.setAutoplayFlag(section, key, enabled);
}

ui = mountUI(root, {
  initialHideLockedOrMaxByTimeline: uiPreferences.hideLockedOrMaxByTimeline,
  initialCollapsedSectionsByTimeline: uiPreferences.collapsedSectionsByTimeline,
  initialJobQuantity: uiPreferences.jobQuantity,
  initialCraftQuantity: uiPreferences.craftQuantity,
  initialCompactMode: uiPreferences.compactMode,
  onBuyBuilding(buildingId) {
    loop.dispatch({ type: 'BUY_BUILDING', buildingId });
  },
  onToggleAutoBuy(buildingId, enabled) {
    updateAutoplayFlag('buildings', buildingId, enabled);
  },
  onSetBuildingActive(buildingId, delta) {
    loop.dispatch({ type: 'SET_BUILDING_ACTIVE', buildingId, delta });
  },
  onToggleAutoActiveBuilding(buildingId, enabled) {
    updateAutoplayFlag('activeBuildings', buildingId, enabled);
  },
  onCraftRecipe(recipeId, count = 1) {
    loop.dispatch({ type: 'CRAFT_RECIPE', recipeId, count });
  },
  onToggleAutoRecipe(recipeId, enabled) {
    updateAutoplayFlag('recipes', recipeId, enabled);
  },
  onChangeCraftQuantity(quantity) {
    uiPreferences = {
      ...uiPreferences,
      craftQuantity: quantity,
    };
    persistUiPreferences(uiPreferences);
  },
  onAssignJob(jobId, delta) {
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
    persistUiPreferences(uiPreferences);
  },
  onResearchTech(techId) {
    loop.dispatch({ type: 'RESEARCH_TECH', techId });
  },
  onToggleAutoTech(techId, enabled) {
    updateAutoplayFlag('technologies', techId, enabled);
  },
  onBuyUpgrade(upgradeId) {
    loop.dispatch({ type: 'BUY_UPGRADE', upgradeId });
  },
  onToggleAutoUpgrade(upgradeId, enabled) {
    updateAutoplayFlag('upgrades', upgradeId, enabled);
  },
  onLaunchExpedition(expeditionId) {
    loop.dispatch({ type: 'LAUNCH_EXPEDITION', expeditionId });
  },
  onToggleAutoExpedition(expeditionId, enabled) {
    updateAutoplayFlag('expeditions', expeditionId, enabled);
  },
  onHoldFestival() {
    loop.dispatch({ type: 'HOLD_FESTIVAL' });
  },
  onToggleAutoFestival(enabled) {
    updateAutoplayFlag('civic', 'holdFestival', enabled);
  },
  onConsecrateFaith() {
    loop.dispatch({ type: 'CONSECRATE_FAITH' });
  },
  onToggleAutoConsecrateFaith(enabled) {
    updateAutoplayFlag('civic', 'consecrateFaith', enabled);
  },
  onAdoptDoctrine(doctrineId) {
    loop.dispatch({ type: 'ADOPT_DOCTRINE', doctrineId });
  },
  onToggleAutoDoctrine(doctrineId, enabled) {
    updateAutoplayFlag('doctrines', doctrineId, enabled);
  },
  onDiscoverPolity(polityId) {
    loop.dispatch({ type: 'DISCOVER_POLITY', polityId });
  },
  onToggleAutoPolity(polityId, enabled) {
    updateAutoplayFlag('diplomacy', polityId, enabled);
  },
  onBuildEmbassy(polityId) {
    loop.dispatch({ type: 'BUILD_EMBASSY', polityId });
  },
  onToggleAutoEmbassy(polityId, enabled) {
    updateAutoplayFlag('embassies', polityId, enabled);
  },
  onTradePolity(polityId, count = 1) {
    loop.dispatch({ type: 'TRADE_POLITY', polityId, count });
  },
  onToggleAutoTrade(polityId, enabled) {
    updateAutoplayFlag('trades', polityId, enabled);
  },
  onLaunchSpaceMission(missionId) {
    loop.dispatch({ type: 'LAUNCH_SPACE_MISSION', missionId });
  },
  onToggleAutoSpaceMission(missionId, enabled) {
    updateAutoplayFlag('spaceMissions', missionId, enabled);
  },
  onTriggerEpochLeap(leapId) {
    loop.dispatch({ type: 'EPOCH_LEAP', leapId });
  },
  onResetTimeline() {
    loop.dispatch({ type: 'RESET_TIMELINE' });
  },
  onBuyEpochPerk(perkId) {
    loop.dispatch({ type: 'BUY_EPOCH_PERK', perkId });
  },
  onStartChallenge(challengeId) {
    loop.dispatch({ type: 'START_CHALLENGE', challengeId });
  },
  onCompleteChallenge() {
    loop.dispatch({ type: 'COMPLETE_CHALLENGE' });
  },
  onAbandonChallenge() {
    loop.dispatch({ type: 'ABANDON_CHALLENGE' });
  },
  onSelectCosmetic(kind, id) {
    loop.dispatch({ type: 'SELECT_COSMETIC', kind, id });
  },
  onToggleAllAuto(enabled) {
    loop.setAllAutoplay(enabled);
  },
  onToggleHideLockedOrMax(timelineId, enabled) {
    if (!timelineId) return;
    const nextMap = { ...uiPreferences.hideLockedOrMaxByTimeline };
    if (enabled === false) {
      nextMap[timelineId] = false;
    } else {
      delete nextMap[timelineId];
    }
    uiPreferences = {
      ...uiPreferences,
      hideLockedOrMaxByTimeline: nextMap,
    };
    persistUiPreferences(uiPreferences);
  },
  onSetCollapsedSections(timelineId, collapsedSections) {
    if (!timelineId) return;
    const sanitized = sanitizeCollapsedSections(collapsedSections);
    const nextMap = { ...uiPreferences.collapsedSectionsByTimeline };
    nextMap[timelineId] = sanitized;
    uiPreferences = {
      ...uiPreferences,
      collapsedSectionsByTimeline: nextMap,
    };
    persistUiPreferences(uiPreferences);
  },
  onToggleCompactMode(enabled) {
    uiPreferences = {
      ...uiPreferences,
      compactMode: enabled === true,
    };
    persistUiPreferences(uiPreferences);
  },
  onNewTimeline() {
    loop.createTimeline();
  },
  onSelectTimeline(timelineId) {
    loop.selectTimeline(timelineId);
  },
  onRenameTimeline(timelineId, name) {
    loop.renameTimeline(timelineId, name);
  },
  onDeleteTimeline(timelineId) {
    const canDelete = (loop.getSnapshot().timelines?.length ?? 0) > 1;
    loop.deleteTimeline(timelineId);
    if (canDelete) {
      const hasHideOverride = uiPreferences.hideLockedOrMaxByTimeline?.[timelineId] !== undefined;
      const hasCollapseOverride =
        uiPreferences.collapsedSectionsByTimeline?.[timelineId] !== undefined;
      if (hasHideOverride || hasCollapseOverride) {
        const nextHideMap = { ...uiPreferences.hideLockedOrMaxByTimeline };
        const nextCollapseMap = { ...uiPreferences.collapsedSectionsByTimeline };
        delete nextHideMap[timelineId];
        delete nextCollapseMap[timelineId];
        uiPreferences = {
          ...uiPreferences,
          hideLockedOrMaxByTimeline: nextHideMap,
          collapsedSectionsByTimeline: nextCollapseMap,
        };
        persistUiPreferences(uiPreferences);
      }
    }
  },
  onSetTimelineSpeed(speed, timelineId) {
    loop.setTimelineSpeed(speed, timelineId);
  },
  onExportWorkspace() {
    return exportWorkspaceBackup(loop.getSnapshot(), uiPreferences, Date.now());
  },
  onImportWorkspace(jsonText) {
    const parsed = parseWorkspaceBackup(jsonText);
    if (!parsed.ok) {
      return parsed;
    }
    const replaced = loop.replaceWorkspace(parsed.workspace);
    if (!replaced) {
      return { ok: false, error: 'Failed to load workspace timelines.' };
    }
    if (parsed.uiPreferences) {
      uiPreferences = parsed.uiPreferences;
      saveUiPreferences(uiPreferences);
    }
    persistWorkspace(parsed.workspace);
    ui.clearAllActivityLogs?.();
    return { ok: true, timelineCount: parsed.workspace.timelines.length };
  },
  onStartTutorial() {
    if (tutorialDirector?.isActive()) {
      tutorialDirector.stop();
    } else {
      tutorialDirector?.start({ mode: 'autoplay', timelineName: 'Guided Tour' });
    }
  },
});

const renderScheduler = createRenderScheduler({
  onRender(snapshot) {
    ui.update(snapshot);
    tutorialDirector?.onRendered(snapshot);
  },
});

loop = createWorkerGameLoop({
  initialWorkspace,
  initialOfflineMs,
  onSnapshot(snapshot, events, { ticksRun, immediate, offlineReport }) {
    if (offlineReport && offlineReport.elapsedMs >= OFFLINE_SUMMARY_MIN_MS) {
      if (document.visibilityState === 'hidden') {
        pendingOfflineReport = offlineReport;
      } else {
        ui.showOfflineSummary(offlineReport);
      }
    }
    if (events.length > 0) {
      ui.recordEvents(events, snapshot);
    }
    tutorialDirector?.onSnapshot(snapshot, events);
    const hasPlayerEvent = events.some((event) => event.source === 'player');
    renderScheduler.schedule(snapshot, {
      immediate: Boolean(immediate || offlineReport || hasPlayerEvent),
    });
    ticksSinceLastSave += ticksRun;
    if (immediate || offlineReport || hasPlayerEvent || ticksSinceLastSave >= TICKS_PER_SECOND) {
      persistWorkspace(snapshot);
    }
  },
});

const tutorialSpeech = createTutorialSpeech();

const tutorialOverlay = createTutorialOverlay(ui.element, {
  onPrimary: () => tutorialDirector?.next(),
  onTogglePause: () => tutorialDirector?.togglePause(),
  onToggleMode: () => tutorialDirector?.toggleMode(),
  onToggleVoice: () => tutorialDirector?.toggleVoice(),
  onChangeSpeechRate: (rate) => tutorialDirector?.setSpeechRate(rate),
  onSkipChapter: () => tutorialDirector?.skipChapter(),
  onStop: () => tutorialDirector?.stop(),
});

const tutorialSteps = filterTutorialScriptByActs(createTutorialScript(), tutorialUrlOptions.acts);

tutorialDirector = createTutorialDirector({
  steps: tutorialSteps,
  runtime: loop,
  ui,
  overlay: tutorialOverlay,
  speech: tutorialSpeech,
  initialVoiceEnabled: isCinemaUrl
    ? tutorialUrlOptions.voice === true
    : uiPreferences.tutorialVoiceEnabled,
  initialSpeechRate: uiPreferences.tutorialSpeechRate,
  stepHoldScale: tutorialUrlOptions.holdScale,
  onVoiceChange(enabled) {
    uiPreferences = {
      ...uiPreferences,
      tutorialVoiceEnabled: enabled,
    };
    persistUiPreferences(uiPreferences);
  },
  onSpeechRateChange(rate) {
    uiPreferences = {
      ...uiPreferences,
      tutorialSpeechRate: rate,
    };
    persistUiPreferences(uiPreferences);
  },
  onEvent(event) {
    cinemaRecorder.handleEvent(event);
    if (event.type === 'tutorial_complete' || event.type === 'tutorial_stop') {
      resolveCinemaComplete?.({
        type: event.type,
        recording: cinemaRecorder.getRecording(),
        chaptersText: cinemaRecorder.getChaptersText(),
        srtText: cinemaRecorder.getSrtText(),
      });
    }
  },
});

if (isCinemaUrl) {
  window.__CHRONOCIV_CINEMA__ = {
    getState: () => tutorialDirector?.getState?.() ?? null,
    setStepMinHoldMs: (map) => tutorialDirector?.setStepMinHoldMs?.(map),
    start: (opts = {}) =>
      tutorialDirector?.start?.({
        mode: 'autoplay',
        presentation: 'cinema',
        showCursor: tutorialUrlOptions.cursor,
        voiceEnabled: tutorialUrlOptions.voice === true,
        stepHoldScale: tutorialUrlOptions.holdScale,
        timelineName: 'Guided Tour',
        ...opts,
      }),
    stop: () => tutorialDirector?.stop?.(),
    getRecording: () => cinemaRecorder.getRecording(),
    getChaptersText: () => cinemaRecorder.getChaptersText(),
    getSrtText: (opts) => cinemaRecorder.getSrtText(opts),
    waitForComplete: () => cinemaCompletePromise,
  };
}

function flushSave() {
  persistWorkspace(loop.getSnapshot());
}

function handlePageHide() {
  tutorialSpeech.cancel();
  flushSave();
}

function handleVisibilityChange() {
  const hidden = document.visibilityState === 'hidden';
  renderScheduler.setHidden(hidden);
  loop.setBackground(hidden);
  if (hidden) {
    flushSave();
  } else {
    if (pendingOfflineReport) {
      ui.showOfflineSummary(pendingOfflineReport);
      pendingOfflineReport = null;
    }
    loop.wake();
  }
}

window.addEventListener('pagehide', handlePageHide);
document.addEventListener('visibilitychange', handleVisibilityChange);

const initiallyHidden = isCinemaUrl ? false : document.visibilityState === 'hidden';
renderScheduler.setHidden(initiallyHidden);
loop.setBackground(initiallyHidden);
loop.start();

if (isCinemaUrl && tutorialUrlOptions.autoStart) {
  window.__CHRONOCIV_CINEMA__?.start();
} else if (
  (tutorialUrlOptions.tutorial === 'autoplay' || tutorialUrlOptions.tutorial === 'interactive') &&
  tutorialUrlOptions.autoStart
) {
  tutorialDirector?.start?.({
    mode: tutorialUrlOptions.tutorial,
    timelineName: 'Guided Tour',
    ...(tutorialUrlOptions.voice !== null ? { voiceEnabled: tutorialUrlOptions.voice } : {}),
  });
}

if (
  !isCinemaUrl &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}
