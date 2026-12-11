import { TICK_DURATION_MS, TICKS_PER_SECOND } from '../engine/definitions.js';
import { createInitialWorkspace, createTimelineManager } from './manager.js';

export const MAX_CATCHUP_MS = 24 * 60 * 60 * 1000;
export const MAX_STEP_WORK_MS = 35;
export const HIDDEN_SNAPSHOT_INTERVAL_TICKS = TICKS_PER_SECOND;
export const WAKE_FAST_FORWARD_THRESHOLD_MS = 60 * 1000;

/**
 * Create a fixed-timestep simulation loop driven by a wall-clock catch-up timer
 * across all active parallel timelines.
 */
export function createGameLoop({
  manager: providedManager,
  initialWorkspace = createInitialWorkspace(),
  initialOfflineMs = 0,
  onSnapshot,
  now = () => Date.now(),
  setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimer = (id) => globalThis.clearTimeout(id),
  maxCatchUpMs = Infinity,
  maxStepWorkMs = MAX_STEP_WORK_MS,
  hiddenSnapshotIntervalTicks = HIDDEN_SNAPSHOT_INTERVAL_TICKS,
  wakeFastForwardThresholdMs = WAKE_FAST_FORWARD_THRESHOLD_MS,
} = {}) {
  const manager = providedManager ?? createTimelineManager(initialWorkspace);
  let pendingInitialOfflineMs =
    typeof initialOfflineMs === 'number' && Number.isFinite(initialOfflineMs) && initialOfflineMs > 0
      ? initialOfflineMs
      : 0;
  let accumulatorMs = 0;
  let lastTimestampMs = null;
  let timerId = null;
  let running = false;
  let backgrounded = false;
  let pendingHiddenSnapshot = null;
  let pendingHiddenTicks = 0;
  let pendingHiddenEvents = [];

  function clearPendingTimer() {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  }

  function clearHiddenBuffer() {
    pendingHiddenSnapshot = null;
    pendingHiddenTicks = 0;
    pendingHiddenEvents = [];
  }

  function flushSnapshot(snapshot, events, ticksRun, immediate, offlineReport = null) {
    const mergedEvents = pendingHiddenEvents.length > 0
      ? [...pendingHiddenEvents, ...events]
      : events;
    const mergedTicks = pendingHiddenTicks + ticksRun;
    clearHiddenBuffer();

    if (typeof onSnapshot === 'function') {
      onSnapshot(snapshot, mergedEvents, {
        ticksRun: mergedTicks,
        immediate,
        offlineReport,
      });
    }
  }

  function step() {
    if (!running) return;

    timerId = null;
    const currentMs = now();
    if (lastTimestampMs === null) {
      lastTimestampMs = currentMs;
    }

    const deltaMs = Math.max(0, currentMs - lastTimestampMs);
    lastTimestampMs = currentMs;
    const effectiveDeltaMs = Number.isFinite(maxCatchUpMs)
      ? Math.min(deltaMs, maxCatchUpMs)
      : deltaMs;

    if (
      effectiveDeltaMs >= wakeFastForwardThresholdMs &&
      typeof manager.fastForward === 'function'
    ) {
      const caughtUp = manager.fastForward(effectiveDeltaMs);
      if (caughtUp) {
        const nextAccumulator = accumulatorMs + (effectiveDeltaMs % TICK_DURATION_MS);
        accumulatorMs = Number.isFinite(maxCatchUpMs)
          ? Math.min(nextAccumulator, maxCatchUpMs)
          : nextAccumulator;
        flushSnapshot(
          caughtUp.snapshot,
          [],
          Math.floor(effectiveDeltaMs / TICK_DURATION_MS),
          false,
          caughtUp.report,
        );
        if (running) {
          const nextDelayMs = accumulatorMs >= TICK_DURATION_MS
            ? 0
            : Math.max(1, Math.ceil(TICK_DURATION_MS - accumulatorMs));
          timerId = setTimer(step, nextDelayMs);
        }
        return;
      }
    }

    const nextAccumulator = accumulatorMs + effectiveDeltaMs;
    accumulatorMs = Number.isFinite(maxCatchUpMs)
      ? Math.min(nextAccumulator, maxCatchUpMs)
      : nextAccumulator;

    const workStartMs = now();
    let ticksRun = 0;
    let lastSnapshot = null;
    const frameEvents = [];

    while (accumulatorMs >= TICK_DURATION_MS) {
      if (ticksRun > 0 && now() - workStartMs >= maxStepWorkMs) {
        break;
      }
      const result = manager.stepTick();
      lastSnapshot = result.snapshot;
      if (result.events.length > 0) {
        frameEvents.push(...result.events);
      }
      accumulatorMs -= TICK_DURATION_MS;
      ticksRun += 1;
    }

    if (ticksRun > 0) {
      if (!backgrounded) {
        flushSnapshot(lastSnapshot, frameEvents, ticksRun, false);
      } else {
        pendingHiddenSnapshot = lastSnapshot;
        pendingHiddenTicks += ticksRun;
        if (frameEvents.length > 0) {
          pendingHiddenEvents.push(...frameEvents);
        }
        if (pendingHiddenEvents.length > 0 || pendingHiddenTicks >= hiddenSnapshotIntervalTicks) {
          flushSnapshot(pendingHiddenSnapshot, [], 0, false);
        }
      }
    } else if (!backgrounded && pendingHiddenSnapshot !== null) {
      flushSnapshot(pendingHiddenSnapshot, [], 0, false);
    }

    if (running) {
      const nextDelayMs = accumulatorMs >= TICK_DURATION_MS
        ? 0
        : Math.max(1, Math.ceil(TICK_DURATION_MS - accumulatorMs));
      timerId = setTimer(step, nextDelayMs);
    }
  }

  function start() {
    if (running) return;
    running = true;
    lastTimestampMs = now();
    accumulatorMs = 0;
    clearHiddenBuffer();

    if (pendingInitialOfflineMs > 0 && typeof manager.fastForward === 'function') {
      const offlineMs = pendingInitialOfflineMs;
      pendingInitialOfflineMs = 0;
      const caughtUp = manager.fastForward(offlineMs);
      if (caughtUp) {
        accumulatorMs = offlineMs % TICK_DURATION_MS;
        flushSnapshot(
          caughtUp.snapshot,
          [],
          Math.floor(caughtUp.report.elapsedMs / TICK_DURATION_MS),
          true,
          caughtUp.report,
        );
      } else {
        flushSnapshot(manager.getSnapshot(), [], 0, true, null);
      }
    } else {
      pendingInitialOfflineMs = 0;
      flushSnapshot(manager.getSnapshot(), [], 0, true, null);
    }

    const initialDelayMs = accumulatorMs > 0
      ? Math.max(1, Math.ceil(TICK_DURATION_MS - accumulatorMs))
      : TICK_DURATION_MS;
    timerId = setTimer(step, initialDelayMs);
  }

  function stop() {
    if (!running) return;
    running = false;
    clearPendingTimer();
    lastTimestampMs = null;
    clearHiddenBuffer();
  }

  function wake() {
    if (!running) return;
    clearPendingTimer();
    step();
  }

  function setBackground(nextBackgrounded) {
    const next = Boolean(nextBackgrounded);
    if (next === backgrounded) {
      return;
    }
    backgrounded = next;
    if (!backgrounded && running) {
      wake();
    }
  }

  function dispatch(action, timelineId) {
    manager.dispatch(action, timelineId);
  }

  function getSnapshot() {
    return manager.getSnapshot();
  }

  function getActiveTimeline() {
    return manager.getActiveTimeline();
  }

  function setAutoplay(nextAutoplay, timelineId) {
    const updated = manager.setAutoplay(nextAutoplay, timelineId);
    if (updated && running) {
      flushSnapshot(manager.getSnapshot(), [], 0, true);
    }
    return updated;
  }

  function setAutoplayFlag(section, key, enabled, timelineId) {
    const updated = manager.setAutoplayFlag(section, key, enabled, timelineId);
    if (updated && running) {
      flushSnapshot(manager.getSnapshot(), [], 0, true);
    }
    return updated;
  }

  function setAllAutoplay(enabled, timelineId) {
    const updated = manager.setAllAutoplay(enabled, timelineId);
    if (updated && running) {
      flushSnapshot(manager.getSnapshot(), [], 0, true);
    }
    return updated;
  }

  function setTimelineSpeed(speed, timelineId) {
    const updated = manager.setTimelineSpeed(speed, timelineId);
    if (updated && running) {
      flushSnapshot(manager.getSnapshot(), [], 0, true);
    }
    return updated;
  }

  function createTimeline(name = null) {
    const created = manager.createTimeline(name);
    if (running) {
      flushSnapshot(manager.getSnapshot(), [], 0, true);
    }
    return created;
  }

  function selectTimeline(timelineId) {
    const selected = manager.selectTimeline(timelineId);
    if (selected && running) {
      flushSnapshot(manager.getSnapshot(), [], 0, true);
    }
    return selected;
  }

  function deleteTimeline(timelineId) {
    const deleted = manager.deleteTimeline(timelineId);
    if (deleted && running) {
      flushSnapshot(manager.getSnapshot(), [], 0, true);
    }
    return deleted;
  }

  function renameTimeline(timelineId, name) {
    const renamed = manager.renameTimeline(timelineId, name);
    if (renamed && running) {
      flushSnapshot(manager.getSnapshot(), [], 0, true);
    }
    return renamed;
  }

  function replaceWorkspace(nextWorkspace) {
    const replaced = manager.replaceWorkspace(nextWorkspace);
    if (!replaced) {
      return false;
    }
    accumulatorMs = 0;
    clearHiddenBuffer();
    if (running) {
      flushSnapshot(manager.getSnapshot(), [], 0, true);
    }
    return true;
  }

  function fastForwardTimelineTicks(ticks, timelineId) {
    if (typeof manager.fastForwardTimelineTicks !== 'function') {
      return null;
    }
    const result = manager.fastForwardTimelineTicks(ticks, timelineId);
    if (!result) {
      return null;
    }
    if (running) {
      flushSnapshot(result.snapshot, result.events ?? [], 0, true, null);
    }
    return result;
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
  };
}
