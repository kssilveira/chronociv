import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_UI_FRAME_INTERVAL_MS,
  createRenderScheduler,
} from '../src/ui/frame-scheduler.js';

function createSchedulerTestHarness(startMs = 1000) {
  let currentMs = startMs;
  let nextTimerId = 1;
  let nextRafId = 1;
  const timers = new Map();
  const rafs = new Map();

  function now() {
    return currentMs;
  }

  function advanceBy(ms) {
    currentMs += ms;
  }

  function setTimer(fn, delayMs) {
    const id = nextTimerId;
    nextTimerId += 1;
    timers.set(id, { id, fn, runAt: currentMs + delayMs, delayMs });
    return id;
  }

  function clearTimer(id) {
    timers.delete(id);
  }

  function requestFrame(fn) {
    const id = nextRafId;
    nextRafId += 1;
    rafs.set(id, fn);
    return id;
  }

  function cancelFrame(id) {
    rafs.delete(id);
  }

  function flushRaf() {
    const pending = [...rafs.entries()];
    rafs.clear();
    for (const [, fn] of pending) {
      fn(currentMs);
    }
  }

  function runNextTimer() {
    let earliest = null;
    for (const entry of timers.values()) {
      if (
        !earliest ||
        entry.runAt < earliest.runAt ||
        (entry.runAt === earliest.runAt && entry.id < earliest.id)
      ) {
        earliest = entry;
      }
    }
    if (!earliest) return null;
    timers.delete(earliest.id);
    if (earliest.runAt > currentMs) {
      currentMs = earliest.runAt;
    }
    earliest.fn();
    return earliest;
  }

  return {
    now,
    advanceBy,
    setTimer,
    clearTimer,
    requestFrame,
    cancelFrame,
    flushRaf,
    runNextTimer,
    getTimerCount: () => timers.size,
    getRafCount: () => rafs.size,
  };
}

test('createRenderScheduler renders first snapshot on rAF and throttles rapid routine updates to minIntervalMs', () => {
  const harness = createSchedulerTestHarness(1000);
  const rendered = [];

  const scheduler = createRenderScheduler({
    onRender: (snapshot) => rendered.push(snapshot),
    now: harness.now,
    requestFrame: harness.requestFrame,
    cancelFrame: harness.cancelFrame,
    setTimer: harness.setTimer,
    clearTimer: harness.clearTimer,
  });

  assert.equal(DEFAULT_UI_FRAME_INTERVAL_MS, 100);

  // First snapshot requests rAF immediately and coalesces updates before rAF fires
  scheduler.schedule({ tick: 1 });
  scheduler.schedule({ tick: 2 });
  assert.equal(harness.getRafCount(), 1);
  assert.equal(rendered.length, 0);

  harness.flushRaf();
  assert.deepEqual(rendered, [{ tick: 2 }]);

  // Subsequent routine updates within 100ms wait on a single throttle timer and coalesce to newest
  harness.advanceBy(25);
  scheduler.schedule({ tick: 3 });
  assert.equal(harness.getTimerCount(), 1);
  assert.equal(harness.getRafCount(), 0);

  harness.advanceBy(25);
  scheduler.schedule({ tick: 4 });
  assert.equal(harness.getTimerCount(), 1);
  assert.equal(rendered.length, 1);

  harness.runNextTimer();
  assert.equal(harness.getRafCount(), 1);
  assert.equal(rendered.length, 1);

  harness.flushRaf();
  assert.deepEqual(rendered, [{ tick: 2 }, { tick: 4 }]);
});

test('createRenderScheduler immediate updates cancel throttle timer and coalesce same-frame bursts', () => {
  const harness = createSchedulerTestHarness(1000);
  const rendered = [];

  const scheduler = createRenderScheduler({
    onRender: (snapshot) => rendered.push(snapshot),
    now: harness.now,
    requestFrame: harness.requestFrame,
    cancelFrame: harness.cancelFrame,
    setTimer: harness.setTimer,
    clearTimer: harness.clearTimer,
  });

  scheduler.schedule({ tick: 1 });
  harness.flushRaf();
  assert.equal(rendered.length, 1);

  // Schedule a throttled update, then trigger immediate updates in the same frame
  harness.advanceBy(10);
  scheduler.schedule({ tick: 2 });
  assert.equal(harness.getTimerCount(), 1);

  scheduler.schedule({ tick: 3 }, { immediate: true });
  scheduler.schedule({ tick: 4 }, { immediate: true });
  assert.equal(harness.getTimerCount(), 0);
  assert.equal(harness.getRafCount(), 1);

  harness.flushRaf();
  assert.deepEqual(rendered, [{ tick: 1 }, { tick: 4 }]);
});

test('createRenderScheduler suppresses backgrounded work and flushes latest snapshot synchronously on return', () => {
  const harness = createSchedulerTestHarness(1000);
  const rendered = [];

  const scheduler = createRenderScheduler({
    onRender: (snapshot) => rendered.push(snapshot),
    now: harness.now,
    requestFrame: harness.requestFrame,
    cancelFrame: harness.cancelFrame,
    setTimer: harness.setTimer,
    clearTimer: harness.clearTimer,
  });

  scheduler.schedule({ tick: 1 });
  assert.equal(harness.getRafCount(), 1);

  // Hiding cancels scheduled rAF/timers and keeps newest snapshot pending
  scheduler.setHidden(true);
  assert.equal(harness.getRafCount(), 0);
  assert.equal(harness.getTimerCount(), 0);

  scheduler.schedule({ tick: 5 });
  scheduler.schedule({ tick: 9 }, { immediate: true });
  assert.equal(harness.getRafCount(), 0);
  assert.equal(harness.getTimerCount(), 0);
  assert.equal(rendered.length, 0);

  // Returning to foreground flushes synchronously
  scheduler.setHidden(false);
  assert.deepEqual(rendered, [{ tick: 9 }]);
});

test('createRenderScheduler falls back to setTimer without requestAnimationFrame and supports cancel', () => {
  const harness = createSchedulerTestHarness(1000);
  const rendered = [];

  const scheduler = createRenderScheduler({
    onRender: (snapshot) => rendered.push(snapshot),
    now: harness.now,
    requestFrame: null,
    cancelFrame: null,
    setTimer: harness.setTimer,
    clearTimer: harness.clearTimer,
  });

  scheduler.schedule({ tick: 1 });
  assert.equal(harness.getTimerCount(), 1);
  harness.runNextTimer();
  assert.deepEqual(rendered, [{ tick: 1 }]);

  harness.advanceBy(150);
  scheduler.schedule({ tick: 2 });
  assert.equal(harness.getTimerCount(), 1);
  scheduler.cancel();
  assert.equal(harness.getTimerCount(), 0);
  harness.runNextTimer();
  assert.deepEqual(rendered, [{ tick: 1 }]);
});
