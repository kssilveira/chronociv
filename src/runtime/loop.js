import { TICK_DURATION_MS } from '../engine/definitions.js';
import { createInitialWorkspace, createTimelineManager } from './manager.js';

const MAX_FRAME_DELTA_MS = 250;

/**
 * Create a fixed-timestep simulation loop driven by requestAnimationFrame
 * across all active parallel timelines.
 */
export function createGameLoop({
  manager: providedManager,
  initialWorkspace = createInitialWorkspace(),
  onSnapshot,
}) {
  const manager = providedManager ?? createTimelineManager(initialWorkspace);
  let accumulatorMs = 0;
  let lastTimestampMs = null;
  let rafId = null;
  let running = false;

  function emitSnapshot(events, ticksRun, immediate) {
    if (typeof onSnapshot === 'function') {
      onSnapshot(manager.getSnapshot(), events, { ticksRun, immediate });
    }
  }

  function frame(timestampMs) {
    if (!running) return;

    if (lastTimestampMs === null) {
      lastTimestampMs = timestampMs;
    }

    const deltaMs = Math.min(Math.max(0, timestampMs - lastTimestampMs), MAX_FRAME_DELTA_MS);
    lastTimestampMs = timestampMs;
    accumulatorMs += deltaMs;

    let ticksRun = 0;
    let lastSnapshot = null;
    const frameEvents = [];

    while (accumulatorMs >= TICK_DURATION_MS) {
      const result = manager.stepTick();
      lastSnapshot = result.snapshot;
      if (result.events.length > 0) {
        frameEvents.push(...result.events);
      }
      accumulatorMs -= TICK_DURATION_MS;
      ticksRun += 1;
    }

    if (ticksRun > 0 && typeof onSnapshot === 'function') {
      onSnapshot(lastSnapshot, frameEvents, { ticksRun, immediate: false });
    }

    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    lastTimestampMs = performance.now();
    accumulatorMs = 0;

    emitSnapshot([], 0, true);

    rafId = requestAnimationFrame(frame);
  }

  function stop() {
    if (!running) return;
    running = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTimestampMs = null;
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
      emitSnapshot([], 0, true);
    }
    return updated;
  }

  function setTimelineSpeed(speed, timelineId) {
    const updated = manager.setTimelineSpeed(speed, timelineId);
    if (updated && running) {
      emitSnapshot([], 0, true);
    }
    return updated;
  }

  function createTimeline() {
    const created = manager.createTimeline();
    if (running) {
      emitSnapshot([], 0, true);
    }
    return created;
  }

  function selectTimeline(timelineId) {
    const selected = manager.selectTimeline(timelineId);
    if (selected && running) {
      emitSnapshot([], 0, true);
    }
    return selected;
  }

  function deleteTimeline(timelineId) {
    const deleted = manager.deleteTimeline(timelineId);
    if (deleted && running) {
      emitSnapshot([], 0, true);
    }
    return deleted;
  }

  return {
    start,
    stop,
    dispatch,
    getSnapshot,
    getActiveTimeline,
    setAutoplay,
    setTimelineSpeed,
    createTimeline,
    selectTimeline,
    deleteTimeline,
  };
}
