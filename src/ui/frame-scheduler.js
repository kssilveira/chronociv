export const DEFAULT_UI_FRAME_INTERVAL_MS = 100;

function defaultNow() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function getDefaultRequestFrame() {
  return typeof globalThis.requestAnimationFrame === 'function'
    ? globalThis.requestAnimationFrame.bind(globalThis)
    : null;
}

function getDefaultCancelFrame() {
  return typeof globalThis.cancelAnimationFrame === 'function'
    ? globalThis.cancelAnimationFrame.bind(globalThis)
    : null;
}

/**
 * Coalesce and gate UI renders to requestAnimationFrame at a bounded cadence (~10 Hz)
 * while flushing interactive/event updates on the next animation frame.
 */
export function createRenderScheduler({
  onRender,
  minIntervalMs = DEFAULT_UI_FRAME_INTERVAL_MS,
  now = defaultNow,
  requestFrame = getDefaultRequestFrame(),
  cancelFrame = getDefaultCancelFrame(),
  setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimer = (id) => globalThis.clearTimeout(id),
} = {}) {
  let pendingSnapshot = null;
  let hasPending = false;
  let hidden = false;
  let lastRenderMs = -Infinity;
  let rafId = null;
  let timerId = null;
  let usingTimerAsRaf = false;

  function cancelScheduled() {
    if (rafId !== null) {
      if (usingTimerAsRaf) {
        clearTimer(rafId);
      } else if (typeof cancelFrame === 'function') {
        cancelFrame(rafId);
      }
      rafId = null;
      usingTimerAsRaf = false;
    }
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  }

  function flush() {
    cancelScheduled();
    if (hidden || !hasPending) {
      return;
    }
    const snapshot = pendingSnapshot;
    pendingSnapshot = null;
    hasPending = false;
    lastRenderMs = now();
    onRender?.(snapshot);
  }

  function requestNextFrame() {
    if (rafId !== null || hidden) {
      return;
    }
    if (typeof requestFrame === 'function') {
      usingTimerAsRaf = false;
      rafId = requestFrame(() => {
        rafId = null;
        usingTimerAsRaf = false;
        flush();
      });
    } else {
      usingTimerAsRaf = true;
      rafId = setTimer(() => {
        rafId = null;
        usingTimerAsRaf = false;
        flush();
      }, 0);
    }
  }

  function schedule(snapshot, { immediate = false } = {}) {
    pendingSnapshot = snapshot;
    hasPending = true;

    if (hidden) {
      return;
    }

    if (immediate) {
      if (timerId !== null) {
        clearTimer(timerId);
        timerId = null;
      }
      requestNextFrame();
      return;
    }

    if (rafId !== null || timerId !== null) {
      return;
    }

    const elapsed = now() - lastRenderMs;
    if (elapsed >= minIntervalMs) {
      requestNextFrame();
    } else {
      const delay = Math.max(1, Math.ceil(minIntervalMs - elapsed));
      timerId = setTimer(() => {
        timerId = null;
        if (!hidden && hasPending) {
          requestNextFrame();
        }
      }, delay);
    }
  }

  function setHidden(nextHidden) {
    const next = Boolean(nextHidden);
    if (next === hidden) {
      return;
    }
    hidden = next;
    if (hidden) {
      cancelScheduled();
    } else if (hasPending) {
      flush();
    }
  }

  function flushNow() {
    cancelScheduled();
    flush();
  }

  function cancel() {
    cancelScheduled();
    pendingSnapshot = null;
    hasPending = false;
  }

  return {
    schedule,
    setHidden,
    flushNow,
    cancel,
  };
}
