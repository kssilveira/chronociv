import { createGameLoop } from './loop.js';
import { createInitialWorkspace } from './manager.js';

function createDefaultWorker() {
  if (typeof Worker === 'undefined') {
    return null;
  }
  return new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
}

/**
 * Create a main-thread loop facade that runs the simulation inside a Web Worker
 * and automatically falls back to an in-thread loop if Workers are unavailable.
 */
export function createWorkerGameLoop({
  initialWorkspace = createInitialWorkspace(),
  initialOfflineMs = 0,
  onSnapshot,
  createWorker = createDefaultWorker,
  fallbackLoopFactory = createGameLoop,
} = {}) {
  let latestSnapshot = structuredClone(initialWorkspace);
  let pendingOfflineMs =
    typeof initialOfflineMs === 'number' && Number.isFinite(initialOfflineMs) && initialOfflineMs > 0
      ? initialOfflineMs
      : 0;
  let worker = null;
  let fallbackLoop = null;
  let running = false;
  let backgrounded = false;

  function emitSnapshot(snapshot, events, meta) {
    latestSnapshot = snapshot;
    if (typeof onSnapshot === 'function') {
      onSnapshot(snapshot, events, meta);
    }
  }

  function detachWorker() {
    if (!worker) return;
    worker.onmessage = null;
    worker.onerror = null;
    try {
      worker.terminate?.();
    } catch {
      // Ignore worker termination failures during teardown.
    }
    worker = null;
  }

  function activateFallback() {
    detachWorker();
    if (fallbackLoop) return;

    const offlineMs = pendingOfflineMs;
    pendingOfflineMs = 0;

    fallbackLoop = fallbackLoopFactory({
      initialWorkspace: latestSnapshot,
      initialOfflineMs: offlineMs,
      onSnapshot: emitSnapshot,
    });
    if (backgrounded) {
      fallbackLoop.setBackground(true);
    }
    if (running) {
      fallbackLoop.start();
    }
  }

  function start() {
    if (running) return;
    running = true;

    let nextWorker = null;
    try {
      nextWorker = createWorker();
    } catch {
      nextWorker = null;
    }

    if (!nextWorker) {
      activateFallback();
      return;
    }

    const offlineMs = pendingOfflineMs;
    worker = nextWorker;
    worker.onmessage = (event) => {
      const data = event?.data;
      if (!running || !data || data.type !== 'SNAPSHOT') {
        return;
      }
      pendingOfflineMs = 0;
      emitSnapshot(data.snapshot, data.events ?? [], {
        ticksRun: data.ticksRun ?? 0,
        immediate: Boolean(data.immediate),
        offlineReport: data.offlineReport ?? null,
      });
    };
    worker.onerror = (event) => {
      event?.preventDefault?.();
      activateFallback();
    };

    if (offlineMs === 0) {
      emitSnapshot(latestSnapshot, [], { ticksRun: 0, immediate: true, offlineReport: null });
    }
    worker.postMessage({
      type: 'INIT',
      workspace: latestSnapshot,
      backgrounded,
      initialOfflineMs: offlineMs,
    });
  }

  function stop() {
    if (!running) return;
    running = false;
    if (worker) {
      try {
        worker.postMessage({ type: 'STOP' });
      } catch {
        // Ignore postMessage failure if worker already died.
      }
      detachWorker();
    }
    if (fallbackLoop) {
      fallbackLoop.stop();
      fallbackLoop = null;
    }
  }

  function getSnapshot() {
    return fallbackLoop ? fallbackLoop.getSnapshot() : latestSnapshot;
  }

  function getActiveTimeline() {
    if (fallbackLoop) {
      return fallbackLoop.getActiveTimeline();
    }
    return (
      latestSnapshot.timelines.find((t) => t.id === latestSnapshot.activeTimelineId) ??
      latestSnapshot.timelines[0]
    );
  }

  function dispatch(action, timelineId) {
    if (fallbackLoop) {
      fallbackLoop.dispatch(action, timelineId);
    } else if (worker) {
      worker.postMessage({ type: 'DISPATCH', action, timelineId });
    }
  }

  function setAutoplay(autoplay, timelineId) {
    if (fallbackLoop) {
      return fallbackLoop.setAutoplay(autoplay, timelineId);
    }
    if (worker) {
      worker.postMessage({ type: 'SET_AUTOPLAY', autoplay, timelineId });
      return true;
    }
    return false;
  }

  function setAutoplayFlag(section, key, enabled, timelineId) {
    if (fallbackLoop) {
      return fallbackLoop.setAutoplayFlag(section, key, enabled, timelineId);
    }
    if (worker) {
      worker.postMessage({
        type: 'SET_AUTOPLAY_FLAG',
        section,
        key,
        enabled: Boolean(enabled),
        timelineId,
      });
      return true;
    }
    return false;
  }

  function setAllAutoplay(enabled, timelineId) {
    if (fallbackLoop) {
      return fallbackLoop.setAllAutoplay(enabled, timelineId);
    }
    if (worker) {
      worker.postMessage({
        type: 'SET_ALL_AUTOPLAY',
        enabled: Boolean(enabled),
        timelineId,
      });
      return true;
    }
    return false;
  }

  function setTimelineSpeed(speed, timelineId) {
    if (fallbackLoop) {
      return fallbackLoop.setTimelineSpeed(speed, timelineId);
    }
    if (worker) {
      worker.postMessage({ type: 'SET_SPEED', speed, timelineId });
      return true;
    }
    return false;
  }

  function createTimeline(name = null) {
    if (fallbackLoop) {
      return fallbackLoop.createTimeline(name);
    }
    if (worker) {
      worker.postMessage({ type: 'CREATE_TIMELINE', name });
      return true;
    }
    return false;
  }

  function selectTimeline(timelineId) {
    if (fallbackLoop) {
      return fallbackLoop.selectTimeline(timelineId);
    }
    if (worker) {
      worker.postMessage({ type: 'SELECT_TIMELINE', timelineId });
      return true;
    }
    return false;
  }

  function deleteTimeline(timelineId) {
    if (fallbackLoop) {
      return fallbackLoop.deleteTimeline(timelineId);
    }
    if (worker) {
      worker.postMessage({ type: 'DELETE_TIMELINE', timelineId });
      return true;
    }
    return false;
  }

  function renameTimeline(timelineId, name) {
    if (fallbackLoop) {
      return fallbackLoop.renameTimeline(timelineId, name);
    }
    if (worker) {
      worker.postMessage({ type: 'RENAME_TIMELINE', timelineId, name });
      return true;
    }
    return false;
  }

  function replaceWorkspace(workspace) {
    latestSnapshot = structuredClone(workspace);
    if (fallbackLoop) {
      return fallbackLoop.replaceWorkspace(workspace);
    }
    if (worker) {
      worker.postMessage({ type: 'REPLACE_WORKSPACE', workspace });
      return true;
    }
    return false;
  }

  function setBackground(nextBackgrounded) {
    backgrounded = Boolean(nextBackgrounded);
    if (fallbackLoop) {
      fallbackLoop.setBackground(backgrounded);
    } else if (worker) {
      worker.postMessage({ type: 'SET_BACKGROUND', backgrounded });
    }
  }

  function wake() {
    if (fallbackLoop) {
      fallbackLoop.wake();
    } else if (worker) {
      worker.postMessage({ type: 'WAKE' });
    }
  }

  function isUsingWorker() {
    return worker !== null;
  }

  function fastForwardTimelineTicks(ticks, timelineId) {
    if (fallbackLoop) {
      return fallbackLoop.fastForwardTimelineTicks(ticks, timelineId);
    }
    if (worker) {
      worker.postMessage({ type: 'FAST_FORWARD_TICKS', ticks, timelineId });
      return true;
    }
    return false;
  }

  return {
    start,
    stop,
    wake,
    setBackground,
    dispatch,
    getSnapshot,
    getActiveTimeline,
    setAutoplay,
    setAutoplayFlag,
    setAllAutoplay,
    setTimelineSpeed,
    createTimeline,
    selectTimeline,
    deleteTimeline,
    renameTimeline,
    replaceWorkspace,
    fastForwardTimelineTicks,
    isUsingWorker,
  };
}
