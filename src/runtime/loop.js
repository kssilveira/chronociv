import { TICK_DURATION_MS } from '../engine/definitions.js';
import { createDefaultAutoplay, tick } from '../engine/simulation.js';

const MAX_FRAME_DELTA_MS = 250;

/**
 * Create a fixed-timestep simulation loop driven by requestAnimationFrame.
 */
export function createGameLoop({
  initialState,
  initialAutoplay = createDefaultAutoplay(),
  onSnapshot,
}) {
  let state = initialState;
  let autoplay = initialAutoplay;
  let pendingActions = [];
  let accumulatorMs = 0;
  let lastTimestampMs = null;
  let rafId = null;
  let running = false;

  function frame(timestampMs) {
    if (!running) return;

    if (lastTimestampMs === null) {
      lastTimestampMs = timestampMs;
    }

    const deltaMs = Math.min(Math.max(0, timestampMs - lastTimestampMs), MAX_FRAME_DELTA_MS);
    lastTimestampMs = timestampMs;
    accumulatorMs += deltaMs;

    let ticksRun = 0;
    const frameEvents = [];
    while (accumulatorMs >= TICK_DURATION_MS) {
      const actionsForTick = pendingActions;
      pendingActions = [];
      const result = tick(state, actionsForTick, autoplay);
      state = result.state;
      if (result.events.length > 0) {
        frameEvents.push(...result.events);
      }
      accumulatorMs -= TICK_DURATION_MS;
      ticksRun += 1;
    }

    if (ticksRun > 0 && typeof onSnapshot === 'function') {
      onSnapshot(state, frameEvents, autoplay);
    }

    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    lastTimestampMs = performance.now();
    accumulatorMs = 0;

    if (typeof onSnapshot === 'function') {
      onSnapshot(state, [], autoplay);
    }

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

  function dispatch(action) {
    pendingActions.push(action);
  }

  function getState() {
    return state;
  }

  function getAutoplay() {
    return autoplay;
  }

  function setAutoplay(nextAutoplay) {
    autoplay = nextAutoplay;
    if (running && typeof onSnapshot === 'function') {
      onSnapshot(state, [], autoplay);
    }
  }

  return {
    start,
    stop,
    dispatch,
    getState,
    getAutoplay,
    setAutoplay,
  };
}
