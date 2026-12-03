import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK_DURATION_MS, TICKS_PER_SECOND } from '../src/engine/definitions.js';
import { createDefaultAutoplay } from '../src/engine/simulation.js';
import { createGameLoop } from '../src/runtime/loop.js';
import { createInitialWorkspace, createTimelineManager } from '../src/runtime/manager.js';
import { createWorkerMessageHandler } from '../src/runtime/worker.js';
import { createWorkerGameLoop } from '../src/runtime/worker-client.js';

function createFakeScheduler(startMs = 1000) {
  let currentMs = startMs;
  let nextTimerId = 1;
  const timers = new Map();

  function now() {
    return currentMs;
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

  function advanceBy(ms) {
    currentMs += ms;
  }

  function runNextTimer() {
    let earliest = null;
    for (const entry of timers.values()) {
      if (!earliest || entry.runAt < earliest.runAt || (entry.runAt === earliest.runAt && entry.id < earliest.id)) {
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

  function getScheduledTimers() {
    return [...timers.values()];
  }

  return {
    now,
    setTimer,
    clearTimer,
    advanceBy,
    runNextTimer,
    getScheduledTimers,
  };
}

function createMockWorker() {
  const postedMessages = [];
  let terminated = false;
  const worker = {
    onmessage: null,
    onerror: null,
    postMessage(message) {
      postedMessages.push(message);
    },
    terminate() {
      terminated = true;
    },
    emitMessage(data) {
      worker.onmessage?.({ data });
    },
    emitError(event = {}) {
      worker.onerror?.(event);
    },
    getPostedMessages() {
      return postedMessages;
    },
    isTerminated() {
      return terminated;
    },
  };
  return worker;
}

test('createGameLoop steps deterministically at TICK_DURATION_MS without requestAnimationFrame', () => {
  const scheduler = createFakeScheduler(0);
  const snapshots = [];

  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    onSnapshot(snapshot, events, meta) {
      snapshots.push({ snapshot, events, meta });
    },
  });

  loop.start();
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].meta.immediate, true);
  assert.equal(snapshots[0].meta.ticksRun, 0);
  assert.equal(scheduler.getScheduledTimers()[0].delayMs, TICK_DURATION_MS);

  loop.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  scheduler.runNextTimer();

  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[1].meta.immediate, false);
  assert.equal(snapshots[1].meta.ticksRun, 1);
  assert.equal(snapshots[1].snapshot.timelines[0].state.tick, 1);
  assert.equal(snapshots[1].snapshot.timelines[0].state.buildings.gardenPlot, 1);
  assert.equal(snapshots[1].events.length, 1);

  loop.stop();
  assert.equal(scheduler.getScheduledTimers().length, 0);
});

test('background catch-up executes full elapsed backlog across multiple timelines bit-for-bit', () => {
  const reference = createTimelineManager();
  reference.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  reference.setAutoplay({ buildings: { gardenPlot: true } });
  reference.createTimeline();
  reference.setTimelineSpeed(10, 'timeline-2');
  reference.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }, 'timeline-2');

  const refEvents = [];
  for (let i = 0; i < 100; i += 1) {
    refEvents.push(...reference.stepTick().events);
  }

  const scheduler = createFakeScheduler(10_000);
  const loopSnapshots = [];
  const loopEvents = [];

  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    maxStepWorkMs: 10_000,
    onSnapshot(snapshot, events, meta) {
      loopSnapshots.push({ snapshot, meta });
      loopEvents.push(...events);
    },
  });

  loop.start();
  loop.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  loop.setAutoplay({ buildings: { gardenPlot: true } });
  loop.createTimeline();
  loop.setTimelineSpeed(10, 'timeline-2');
  loop.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }, 'timeline-2');

  // Simulate a throttled 100-tick background timer wakeup
  scheduler.advanceBy(100 * TICK_DURATION_MS);
  scheduler.runNextTimer();

  assert.deepEqual(loop.getSnapshot(), reference.getSnapshot());
  assert.deepEqual(loopEvents, refEvents);
  assert.equal(loop.getSnapshot().timelines[0].state.tick, 100);
  assert.equal(loop.getSnapshot().timelines[1].state.tick, 1000);
  loop.stop();
});

test('work-budget chunking yields after maxStepWorkMs, schedules 0ms continuation, and processes dispatched actions', () => {
  const chunkedTimers = new Map();
  let chunkNextId = 1;
  let baseMs = 0;
  let insideWork = false;
  let nowCallsDuringWork = 0;
  const chunkSnapshots = [];

  const chunkLoop = createGameLoop({
    now() {
      if (insideWork) {
        nowCallsDuringWork += 1;
        if (nowCallsDuringWork > 2) {
          baseMs += 1;
        }
      }
      return baseMs;
    },
    setTimer(fn, delayMs) {
      const id = chunkNextId++;
      chunkedTimers.set(id, { id, fn, delayMs });
      return id;
    },
    clearTimer(id) {
      chunkedTimers.delete(id);
    },
    maxStepWorkMs: 3,
    onSnapshot(snapshot, events, meta) {
      chunkSnapshots.push({ snapshot, events, meta });
    },
  });

  chunkLoop.start();
  // Simulate 10-tick backlog
  baseMs += TICK_DURATION_MS * 10;
  const firstTimer = [...chunkedTimers.values()][0];
  chunkedTimers.delete(firstTimer.id);

  insideWork = true;
  firstTimer.fn();
  insideWork = false;

  const afterFirstChunk = chunkSnapshots[chunkSnapshots.length - 1];
  assert.ok(afterFirstChunk.meta.ticksRun > 0 && afterFirstChunk.meta.ticksRun < 10);
  assert.equal([...chunkedTimers.values()][0].delayMs, 0);

  // Dispatch an action mid-catch-up and drain remaining chunks
  chunkLoop.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  while (chunkedTimers.size > 0) {
    const next = [...chunkedTimers.values()][0];
    if (next.delayMs > 0) break;
    chunkedTimers.delete(next.id);
    nowCallsDuringWork = 0;
    insideWork = true;
    next.fn();
    insideWork = false;
  }

  assert.equal(chunkLoop.getSnapshot().timelines[0].state.tick, 10);
  assert.equal(chunkLoop.getSnapshot().timelines[0].state.buildings.gardenPlot, 1);
  chunkLoop.stop();
});

test('maxCatchUpMs caps runaway accumulated backlog', () => {
  const scheduler = createFakeScheduler(0);
  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    maxCatchUpMs: TICK_DURATION_MS * 10, // max 10 ticks
    maxStepWorkMs: 10_000,
  });

  loop.start();
  scheduler.advanceBy(60_000);
  scheduler.runNextTimer();

  assert.equal(loop.getSnapshot().timelines[0].state.tick, 10);
  loop.stop();
});

test('setBackground batches quiet hidden ticks to interval, flushes immediately on events, and flushes on return to foreground', () => {
  const scheduler = createFakeScheduler(0);
  const emissions = [];

  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    hiddenSnapshotIntervalTicks: TICKS_PER_SECOND,
    onSnapshot(snapshot, events, meta) {
      emissions.push({
        tick: snapshot.timelines[0].state.tick,
        events,
        meta,
      });
    },
  });

  loop.start();
  assert.equal(emissions.length, 1); // initial immediate snapshot

  loop.setBackground(true);

  // Run TICKS_PER_SECOND - 1 quiet ticks while hidden: no snapshot emitted yet
  const quietBatch = TICKS_PER_SECOND - 1;
  for (let i = 0; i < quietBatch; i += 1) {
    scheduler.runNextTimer();
  }
  assert.equal(emissions.length, 1);
  assert.equal(loop.getSnapshot().timelines[0].state.tick, quietBatch);

  // Crossing hiddenSnapshotIntervalTicks -> flushes batched ticks
  scheduler.runNextTimer();
  assert.equal(emissions.length, 2);
  assert.equal(emissions[1].tick, TICKS_PER_SECOND);
  assert.equal(emissions[1].meta.ticksRun, TICKS_PER_SECOND);

  // Dispatching an action that emits an event flushes immediately before interval
  loop.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  scheduler.runNextTimer();
  assert.equal(emissions.length, 3);
  assert.equal(emissions[2].tick, TICKS_PER_SECOND + 1);
  assert.equal(emissions[2].meta.ticksRun, 1);
  assert.equal(emissions[2].events.length, 1);

  // Run 3 quiet hidden ticks (< TICKS_PER_SECOND), then return to foreground after 3 ticks elapsed
  const bufferedQuiet = Math.min(3, TICKS_PER_SECOND - 1);
  for (let i = 0; i < bufferedQuiet; i += 1) {
    scheduler.runNextTimer();
  }
  assert.equal(emissions.length, 3);

  scheduler.advanceBy(3 * TICK_DURATION_MS);
  loop.setBackground(false);

  // Should immediately flush buffered quiet ticks + 3 newly caught-up ticks
  assert.equal(emissions.length, 4);
  assert.equal(emissions[3].tick, TICKS_PER_SECOND + 1 + bufferedQuiet + 3);
  assert.equal(emissions[3].meta.ticksRun, bufferedQuiet + 3);
  loop.stop();
});

test('wake catches up elapsed time immediately without waiting for the scheduled timer', () => {
  const scheduler = createFakeScheduler(0);
  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
  });

  loop.start();
  assert.equal(loop.getSnapshot().timelines[0].state.tick, 0);

  scheduler.advanceBy(1000);
  loop.wake();

  assert.equal(loop.getSnapshot().timelines[0].state.tick, TICKS_PER_SECOND);
  assert.equal(scheduler.getScheduledTimers().length, 1);
  loop.stop();
});

test('createWorkerMessageHandler handles full worker protocol including rapid SET_AUTOPLAY_FLAG toggles', () => {
  const scheduler = createFakeScheduler(0);
  const posted = [];

  const handler = createWorkerMessageHandler({
    postMessage(msg) {
      posted.push(msg);
    },
    loopOptions: {
      now: scheduler.now,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
    },
  });

  // Ignores invalid messages
  handler.handleMessage(null);
  handler.handleMessage('invalid');

  handler.handleMessage({
    type: 'INIT',
    workspace: createInitialWorkspace(),
    backgrounded: false,
  });

  assert.equal(posted.length, 1);
  assert.equal(posted[0].type, 'SNAPSHOT');
  assert.equal(posted[0].immediate, true);

  handler.handleMessage({ type: 'SET_AUTOPLAY_FLAG', section: 'buildings', key: 'gardenPlot', enabled: true });
  handler.handleMessage({ type: 'SET_AUTOPLAY_FLAG', section: 'buildings', key: 'hut', enabled: true });
  const latestAfterFlags = posted[posted.length - 1].snapshot;
  assert.equal(latestAfterFlags.timelines[0].autoplay.buildings.gardenPlot, true);
  assert.equal(latestAfterFlags.timelines[0].autoplay.buildings.hut, true);

  handler.handleMessage({ type: 'SET_SPEED', speed: 10 });
  assert.equal(posted[posted.length - 1].snapshot.timelines[0].speed, 10);

  handler.handleMessage({ type: 'CREATE_TIMELINE' });
  assert.equal(posted[posted.length - 1].snapshot.timelines.length, 2);
  assert.equal(posted[posted.length - 1].snapshot.activeTimelineId, 'timeline-2');

  handler.handleMessage({ type: 'SELECT_TIMELINE', timelineId: 'timeline-1' });
  assert.equal(posted[posted.length - 1].snapshot.activeTimelineId, 'timeline-1');

  handler.handleMessage({ type: 'DISPATCH', action: { type: 'BUY_BUILDING', buildingId: 'gardenPlot' } });
  scheduler.advanceBy(TICK_DURATION_MS);
  handler.handleMessage({ type: 'WAKE' });
  assert.equal(posted[posted.length - 1].snapshot.timelines[0].state.buildings.gardenPlot, 1);

  handler.handleMessage({ type: 'SET_BACKGROUND', backgrounded: true });
  const hiddenQuietTicks = Math.min(3, TICKS_PER_SECOND - 1);
  scheduler.advanceBy(TICK_DURATION_MS * hiddenQuietTicks);
  handler.handleMessage({ type: 'WAKE' });
  // Quiet background ticks are buffered until foregrounded
  const countBeforeForeground = posted.length;
  handler.handleMessage({ type: 'SET_BACKGROUND', backgrounded: false });
  assert.equal(posted.length, countBeforeForeground + 1);
  assert.equal(posted[posted.length - 1].ticksRun, hiddenQuietTicks);

  handler.handleMessage({ type: 'DELETE_TIMELINE', timelineId: 'timeline-2' });
  assert.equal(posted[posted.length - 1].snapshot.timelines.length, 1);

  handler.handleMessage({ type: 'STOP' });
  assert.equal(scheduler.getScheduledTimers().length, 0);
});

test('createWorkerGameLoop forwards commands, tracks snapshots, terminates on stop, and falls back cleanly on unavailability or error', () => {
  const mockWorker = createMockWorker();
  const received = [];

  const client = createWorkerGameLoop({
    createWorker: () => mockWorker,
    onSnapshot(snapshot, events, meta) {
      received.push({ snapshot, events, meta });
    },
  });

  client.start();
  assert.equal(client.isUsingWorker(), true);
  assert.equal(received.length, 1);
  assert.equal(mockWorker.getPostedMessages()[0].type, 'INIT');

  client.setBackground(true);
  client.setAutoplayFlag('buildings', 'gardenPlot', true);
  client.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  client.setTimelineSpeed(10);
  client.createTimeline();
  client.selectTimeline('timeline-1');
  client.deleteTimeline('timeline-2');
  client.wake();

  assert.deepEqual(
    mockWorker.getPostedMessages().map((m) => m.type),
    [
      'INIT',
      'SET_BACKGROUND',
      'SET_AUTOPLAY_FLAG',
      'DISPATCH',
      'SET_SPEED',
      'CREATE_TIMELINE',
      'SELECT_TIMELINE',
      'DELETE_TIMELINE',
      'WAKE',
    ],
  );

  // Worker sends back an updated snapshot
  const updatedWorkspace = createInitialWorkspace();
  updatedWorkspace.timelines[0].state.tick = 42;
  updatedWorkspace.timelines[0].state.buildings.gardenPlot = 3;
  mockWorker.emitMessage({
    type: 'SNAPSHOT',
    snapshot: updatedWorkspace,
    events: [],
    ticksRun: 42,
    immediate: false,
  });

  assert.equal(client.getSnapshot().timelines[0].state.tick, 42);
  assert.equal(client.getActiveTimeline().state.buildings.gardenPlot, 3);

  // Worker error triggers automatic fallback preserving latestSnapshot
  const scheduler = createFakeScheduler(0);
  const errorClient = createWorkerGameLoop({
    createWorker: () => mockWorker,
    fallbackLoopFactory: (opts) =>
      createGameLoop({
        ...opts,
        now: scheduler.now,
        setTimer: scheduler.setTimer,
        clearTimer: scheduler.clearTimer,
      }),
    onSnapshot(snapshot, events, meta) {
      received.push({ snapshot, events, meta });
    },
  });

  errorClient.start();
  const progressed = createInitialWorkspace();
  progressed.timelines[0].state.tick = 15;
  mockWorker.emitMessage({
    type: 'SNAPSHOT',
    snapshot: progressed,
    events: [],
    ticksRun: 15,
    immediate: false,
  });
  mockWorker.emitError({ preventDefault() {} });

  assert.equal(errorClient.isUsingWorker(), false);
  assert.equal(mockWorker.isTerminated(), true);
  assert.equal(errorClient.getSnapshot().timelines[0].state.tick, 15);
  scheduler.runNextTimer();
  assert.equal(errorClient.getSnapshot().timelines[0].state.tick, 16);
  errorClient.stop();

  // Unavailable Worker falls back immediately
  const unavailableScheduler = createFakeScheduler(0);
  const noWorkerClient = createWorkerGameLoop({
    createWorker: () => null,
    fallbackLoopFactory: (opts) =>
      createGameLoop({
        ...opts,
        now: unavailableScheduler.now,
        setTimer: unavailableScheduler.setTimer,
        clearTimer: unavailableScheduler.clearTimer,
      }),
  });
  noWorkerClient.start();
  assert.equal(noWorkerClient.isUsingWorker(), false);
  unavailableScheduler.runNextTimer();
  assert.equal(noWorkerClient.getSnapshot().timelines[0].state.tick, 1);
  noWorkerClient.stop();

  // Throwing Worker constructor also falls back immediately
  const throwScheduler = createFakeScheduler(0);
  const throwingClient = createWorkerGameLoop({
    createWorker: () => {
      throw new Error('Worker blocked');
    },
    fallbackLoopFactory: (opts) =>
      createGameLoop({
        ...opts,
        now: throwScheduler.now,
        setTimer: throwScheduler.setTimer,
        clearTimer: throwScheduler.clearTimer,
      }),
  });
  throwingClient.start();
  assert.equal(throwingClient.isUsingWorker(), false);
  throwScheduler.runNextTimer();
  assert.equal(throwingClient.getSnapshot().timelines[0].state.tick, 1);
  throwingClient.stop();

  // Stopping worker client posts STOP and terminates worker
  const cleanWorker = createMockWorker();
  const stopClient = createWorkerGameLoop({
    createWorker: () => cleanWorker,
  });
  stopClient.start();
  stopClient.stop();
  assert.equal(cleanWorker.getPostedMessages().at(-1).type, 'STOP');
  assert.equal(cleanWorker.isTerminated(), true);
});

test('createGameLoop applies uncapped initialOfflineMs on start without re-applying on restart', () => {
  const scheduler = createFakeScheduler(0);
  const workspace = createInitialWorkspace();
  workspace.timelines[0].state.buildings.gardenPlot = 1;
  workspace.timelines[0].state.resources.food = 0;

  const emissions = [];
  const fortyEightHoursMs = 48 * 60 * 60 * 1000;
  const loop = createGameLoop({
    initialWorkspace: workspace,
    initialOfflineMs: fortyEightHoursMs,
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    onSnapshot(snapshot, events, meta) {
      emissions.push({ snapshot, events, meta });
    },
  });

  loop.start();
  assert.equal(emissions.length, 1);
  assert.equal(emissions[0].meta.immediate, true);
  assert.ok(emissions[0].meta.offlineReport);
  assert.equal(emissions[0].meta.offlineReport.elapsedMs, fortyEightHoursMs);
  // 48h exceeds old 24h cap -> 48 * 3600 * 20 ticks
  const expectedTicks = 48 * 3600 * TICKS_PER_SECOND;
  assert.equal(emissions[0].snapshot.timelines[0].state.tick, expectedTicks);
  assert.equal(emissions[0].snapshot.timelines[0].state.resources.food, 1000);

  // Stop & start again: initialOfflineMs is not re-applied
  loop.stop();
  loop.start();
  assert.equal(emissions[1].meta.offlineReport, null);
  assert.equal(emissions[1].snapshot.timelines[0].state.tick, expectedTicks);
  loop.stop();
});

test('createGameLoop fast-forwards wake-from-sleep gaps >= wakeFastForwardThresholdMs', () => {
  const scheduler = createFakeScheduler(0);
  const workspace = createInitialWorkspace();
  workspace.timelines[0].state.buildings.gardenPlot = 1;
  workspace.timelines[0].state.resources.food = 0;

  const emissions = [];
  const loop = createGameLoop({
    initialWorkspace: workspace,
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    onSnapshot(snapshot, events, meta) {
      emissions.push({ snapshot, events, meta });
    },
  });

  loop.start();
  // Advance 2 hours in a single wake jump (> 60s threshold)
  const twoHoursMs = 2 * 60 * 60 * 1000;
  scheduler.advanceBy(twoHoursMs);
  loop.wake();

  const last = emissions.at(-1);
  assert.ok(last.meta.offlineReport);
  assert.equal(last.meta.offlineReport.elapsedMs, twoHoursMs);
  assert.equal(last.snapshot.timelines[0].state.tick, 2 * 3600 * TICKS_PER_SECOND);
  assert.equal(last.snapshot.timelines[0].state.resources.food, 1000);
  loop.stop();
});

test('worker message handler and worker client forward initialOfflineMs and offlineReport without double-applying on fallback', () => {
  const scheduler = createFakeScheduler(0);
  const posted = [];
  const workspace = createInitialWorkspace();
  workspace.timelines[0].state.buildings.gardenPlot = 1;
  workspace.timelines[0].state.resources.food = 0;

  const handler = createWorkerMessageHandler({
    postMessage(msg) {
      posted.push(msg);
    },
    loopOptions: {
      now: scheduler.now,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
    },
  });

  handler.handleMessage({
    type: 'INIT',
    workspace,
    backgrounded: false,
    initialOfflineMs: 120_000,
  });

  assert.equal(posted.length, 1);
  assert.ok(posted[0].offlineReport);
  assert.equal(posted[0].offlineReport.elapsedMs, 120_000);
  assert.equal(posted[0].snapshot.timelines[0].state.tick, 120 * TICKS_PER_SECOND);
  handler.handleMessage({ type: 'STOP' });

  // Client with initialOfflineMs > 0 suppresses premature pre-catchup snapshot
  const mockWorker = createMockWorker();
  const clientSnapshots = [];
  const client = createWorkerGameLoop({
    initialWorkspace: workspace,
    initialOfflineMs: 120_000,
    createWorker: () => mockWorker,
    fallbackLoopFactory: (opts) =>
      createGameLoop({
        ...opts,
        now: scheduler.now,
        setTimer: scheduler.setTimer,
        clearTimer: scheduler.clearTimer,
      }),
    onSnapshot(snapshot, events, meta) {
      clientSnapshots.push({ snapshot, events, meta });
    },
  });

  client.start();
  assert.equal(clientSnapshots.length, 0);
  assert.equal(mockWorker.getPostedMessages()[0].initialOfflineMs, 120_000);

  // Worker completes catch-up and emits SNAPSHOT with offlineReport
  mockWorker.emitMessage({
    type: 'SNAPSHOT',
    snapshot: posted[0].snapshot,
    events: [],
    ticksRun: posted[0].ticksRun,
    immediate: true,
    offlineReport: posted[0].offlineReport,
  });
  assert.equal(clientSnapshots.length, 1);
  assert.equal(clientSnapshots[0].meta.offlineReport.elapsedMs, 120_000);

  // Subsequent worker crash falls back with 0 offlineMs (no double-application)
  mockWorker.emitError({ preventDefault() {} });
  assert.equal(client.isUsingWorker(), false);
  assert.equal(client.getSnapshot().timelines[0].state.tick, 120 * TICKS_PER_SECOND);
  client.stop();

  // If worker dies BEFORE returning initial SNAPSHOT, fallback applies initialOfflineMs once
  const failingWorker = createMockWorker();
  const fallbackSnapshots = [];
  const fallbackClient = createWorkerGameLoop({
    initialWorkspace: workspace,
    initialOfflineMs: 120_000,
    createWorker: () => failingWorker,
    fallbackLoopFactory: (opts) =>
      createGameLoop({
        ...opts,
        now: scheduler.now,
        setTimer: scheduler.setTimer,
        clearTimer: scheduler.clearTimer,
      }),
    onSnapshot(snapshot, events, meta) {
      fallbackSnapshots.push({ snapshot, events, meta });
    },
  });

  fallbackClient.start();
  failingWorker.emitError({ preventDefault() {} });
  assert.equal(fallbackSnapshots.length, 1);
  assert.equal(fallbackSnapshots[0].meta.offlineReport.elapsedMs, 120_000);
  assert.equal(fallbackClient.getSnapshot().timelines[0].state.tick, 120 * TICKS_PER_SECOND);
  fallbackClient.stop();
});

test('setAllAutoplay updates loop, worker message handler, worker client, and fallback loop', () => {
  const scheduler = createFakeScheduler(0);
  const loopSnapshots = [];

  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    onSnapshot(snapshot, events, meta) {
      loopSnapshots.push({ snapshot, events, meta });
    },
  });

  loop.start();
  assert.equal(loop.setAllAutoplay(true), true);
  assert.equal(loopSnapshots.length, 2);
  assert.equal(loopSnapshots[1].meta.immediate, true);
  assert.deepEqual(loopSnapshots[1].snapshot.timelines[0].autoplay, createDefaultAutoplay(true));
  assert.equal(loop.setAllAutoplay(false), true);
  assert.deepEqual(loopSnapshots[2].snapshot.timelines[0].autoplay, createDefaultAutoplay(false));
  assert.equal(loop.setAllAutoplay(true, 'missing-timeline'), false);
  loop.stop();

  // Worker message handler handles SET_ALL_AUTOPLAY
  const posted = [];
  const handler = createWorkerMessageHandler({
    postMessage(msg) {
      posted.push(msg);
    },
    loopOptions: {
      now: scheduler.now,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
    },
  });
  handler.handleMessage({
    type: 'INIT',
    workspace: createInitialWorkspace(),
    backgrounded: false,
  });
  handler.handleMessage({
    type: 'SET_ALL_AUTOPLAY',
    enabled: true,
    timelineId: 'timeline-1',
  });
  assert.deepEqual(posted.at(-1).snapshot.timelines[0].autoplay, createDefaultAutoplay(true));
  handler.handleMessage({ type: 'STOP' });

  // Worker client posts SET_ALL_AUTOPLAY in worker mode and delegates in fallback mode
  const mockWorker = createMockWorker();
  const client = createWorkerGameLoop({
    createWorker: () => mockWorker,
    fallbackLoopFactory: (opts) =>
      createGameLoop({
        ...opts,
        now: scheduler.now,
        setTimer: scheduler.setTimer,
        clearTimer: scheduler.clearTimer,
      }),
  });
  client.start();
  assert.equal(client.setAllAutoplay(1, 'timeline-1'), true);
  assert.deepEqual(mockWorker.getPostedMessages().at(-1), {
    type: 'SET_ALL_AUTOPLAY',
    enabled: true,
    timelineId: 'timeline-1',
  });

  mockWorker.emitError({ preventDefault() {} });
  assert.equal(client.isUsingWorker(), false);
  assert.equal(client.setAllAutoplay(true, 'timeline-1'), true);
  assert.deepEqual(client.getSnapshot().timelines[0].autoplay, createDefaultAutoplay(true));
  client.stop();
});

test('renameTimeline updates loop, worker message handler, worker client, and fallback loop', () => {
  const scheduler = createFakeScheduler(0);
  const loopSnapshots = [];

  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    onSnapshot(snapshot, events, meta) {
      loopSnapshots.push({ snapshot, events, meta });
    },
  });

  loop.start();
  assert.equal(loop.renameTimeline('timeline-1', '  Alpha  Run '), true);
  assert.equal(loopSnapshots.length, 2);
  assert.equal(loopSnapshots[1].meta.immediate, true);
  assert.equal(loopSnapshots[1].snapshot.timelines[0].name, 'Alpha Run');

  // Invalid or unknown rename returns false and does not emit an extra snapshot
  assert.equal(loop.renameTimeline('timeline-1', '   '), false);
  assert.equal(loop.renameTimeline('missing-timeline', 'Beta'), false);
  assert.equal(loopSnapshots.length, 2);
  loop.stop();

  // Worker message handler handles RENAME_TIMELINE
  const posted = [];
  const handler = createWorkerMessageHandler({
    postMessage(msg) {
      posted.push(msg);
    },
    loopOptions: {
      now: scheduler.now,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
    },
  });
  handler.handleMessage({
    type: 'INIT',
    workspace: createInitialWorkspace(),
    backgrounded: false,
  });
  handler.handleMessage({
    type: 'RENAME_TIMELINE',
    timelineId: 'timeline-1',
    name: 'Worker Timeline',
  });
  assert.equal(posted.at(-1).snapshot.timelines[0].name, 'Worker Timeline');
  handler.handleMessage({ type: 'STOP' });

  // Worker client posts RENAME_TIMELINE in worker mode and delegates in fallback mode
  const mockWorker = createMockWorker();
  const client = createWorkerGameLoop({
    createWorker: () => mockWorker,
    fallbackLoopFactory: (opts) =>
      createGameLoop({
        ...opts,
        now: scheduler.now,
        setTimer: scheduler.setTimer,
        clearTimer: scheduler.clearTimer,
      }),
  });
  client.start();
  assert.equal(client.renameTimeline('timeline-1', 'Branched'), true);
  assert.deepEqual(mockWorker.getPostedMessages().at(-1), {
    type: 'RENAME_TIMELINE',
    timelineId: 'timeline-1',
    name: 'Branched',
  });

  mockWorker.emitError({ preventDefault() {} });
  assert.equal(client.isUsingWorker(), false);
  assert.equal(client.renameTimeline('timeline-1', 'Fallback Name'), true);
  assert.equal(client.getSnapshot().timelines[0].name, 'Fallback Name');
  client.stop();
});
