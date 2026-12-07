import test from 'node:test';
import assert from 'node:assert/strict';
import { TICKS_PER_SECOND } from '../src/engine/definitions.js';
import {
  createDefaultAutoplay,
  createInitialState,
  fastForward,
  stepTicks,
  tick,
} from '../src/engine/simulation.js';
import {
  DEFAULT_TIMELINE_SPEED,
  MAX_TIMELINE_NAME_LENGTH,
  TIMELINE_SPEED_OPTIONS,
  createInitialWorkspace,
  createTimelineManager,
  sanitizeTimelineName,
} from '../src/runtime/manager.js';

test('createInitialWorkspace initializes Timeline 1 at fresh state, default autoplay, and 1x speed', () => {
  const workspace = createInitialWorkspace();
  assert.deepEqual(workspace, {
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 2,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        state: createInitialState(),
        autoplay: createDefaultAutoplay(),
        speed: DEFAULT_TIMELINE_SPEED,
      },
    ],
  });
});

test('createTimeline adds Timeline 2 with fresh state, switches activeTimelineId, and increments nextNumber', () => {
  const manager = createTimelineManager();
  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  manager.setAutoplay({ buildings: { gardenPlot: true } });
  manager.setTimelineSpeed(10);
  manager.stepTick();

  const created = manager.createTimeline();
  assert.equal(created.id, 'timeline-2');
  assert.equal(created.name, 'Timeline 2');
  assert.deepEqual(created.state, createInitialState());
  assert.deepEqual(created.autoplay, createDefaultAutoplay());
  assert.equal(created.speed, 1);

  const snapshot = manager.getSnapshot();
  assert.equal(snapshot.activeTimelineId, 'timeline-2');
  assert.equal(snapshot.nextNumber, 3);
  assert.equal(snapshot.timelines.length, 2);
  assert.equal(manager.getActiveTimeline().id, 'timeline-2');
});

test('stepTick advances all parallel timelines simultaneously and isolates actions and autoplay', () => {
  const manager = createTimelineManager();

  // Timeline 1 buys a Garden Plot and enables autoplay
  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  manager.setAutoplay({ buildings: { gardenPlot: true } });
  manager.stepTick();

  // Create and switch to Timeline 2 (active)
  manager.createTimeline();
  assert.equal(manager.getActiveTimeline().id, 'timeline-2');

  // Run enough ticks while Timeline 2 is active for Timeline 1 to auto-buy its 2nd Garden Plot.
  // Timeline 2 has no buildings and autoplay disabled, so it stays at 12 food and 0 plots.
  const allEvents = [];
  const targetTicks = Math.ceil(14 / (0.8 / TICKS_PER_SECOND)) + 5;
  for (let i = 1; i < targetTicks; i += 1) {
    const res = manager.stepTick();
    allEvents.push(...res.events);
  }

  const snapshot = manager.getSnapshot();
  const [t1, t2] = snapshot.timelines;
  assert.equal(t1.state.buildings.gardenPlot, 2);
  assert.equal(t2.state.buildings.gardenPlot, 0);
  assert.equal(t2.state.resources.food, 12);
  assert.deepEqual(t2.autoplay, createDefaultAutoplay());

  const t1AutoEvents = allEvents.filter((e) => e.timelineId === 'timeline-1');
  const t2Events = allEvents.filter((e) => e.timelineId === 'timeline-2');
  assert.equal(t1AutoEvents.length, 1);
  assert.equal(t1AutoEvents[0].source, 'autoplay');
  assert.equal(t1AutoEvents[0].count, 2);
  assert.equal(t2Events.length, 0);

  // Dispatching to active Timeline 2 does not affect Timeline 1
  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  const afterBuy = manager.stepTick();
  assert.equal(afterBuy.snapshot.timelines[0].state.buildings.gardenPlot, 2);
  assert.equal(afterBuy.snapshot.timelines[1].state.buildings.gardenPlot, 1);
  assert.equal(afterBuy.events.length, 1);
  assert.equal(afterBuy.events[0].timelineId, 'timeline-2');
  assert.equal(afterBuy.events[0].source, 'player');

  // Step 1 second to confirm both advance their ticks independently
  const beforeT1Food = afterBuy.snapshot.timelines[0].state.resources.food;
  const beforeT2Food = afterBuy.snapshot.timelines[1].state.resources.food;
  for (let i = 0; i < TICKS_PER_SECOND; i += 1) {
    manager.stepTick();
  }
  const afterSecond = manager.getSnapshot();
  assert.ok(afterSecond.timelines[0].state.resources.food > beforeT1Food);
  assert.ok(afterSecond.timelines[1].state.resources.food > beforeT2Food);
});

test('selectTimeline switches active timeline and rejects unknown IDs', () => {
  const manager = createTimelineManager();
  manager.createTimeline();
  assert.equal(manager.getActiveTimeline().id, 'timeline-2');

  assert.equal(manager.selectTimeline('timeline-1'), true);
  assert.equal(manager.getActiveTimeline().id, 'timeline-1');

  assert.equal(manager.selectTimeline('missing-timeline'), false);
  assert.equal(manager.getActiveTimeline().id, 'timeline-1');
});

test('deleteTimeline removes an inactive timeline, keeps activeTimelineId unchanged, and preserves monotonic nextNumber', () => {
  const manager = createTimelineManager();
  manager.createTimeline(); // timeline-2 (active)
  manager.createTimeline(); // timeline-3 (active)
  manager.selectTimeline('timeline-2');

  assert.equal(manager.deleteTimeline('timeline-1'), true);

  const snapshot = manager.getSnapshot();
  assert.deepEqual(
    snapshot.timelines.map((t) => t.id),
    ['timeline-2', 'timeline-3'],
  );
  assert.equal(snapshot.activeTimelineId, 'timeline-2');
  assert.equal(snapshot.nextNumber, 4);

  const created = manager.createTimeline();
  assert.equal(created.id, 'timeline-4');
  assert.equal(created.name, 'Timeline 4');
});

test('deleteTimeline falls back to adjacent surviving timeline when deleting active first, middle, or last tab', () => {
  const manager = createTimelineManager();
  manager.createTimeline(); // timeline-2
  manager.createTimeline(); // timeline-3
  manager.createTimeline(); // timeline-4

  // Deleting active first tab selects new first tab (timeline-2)
  manager.selectTimeline('timeline-1');
  assert.equal(manager.deleteTimeline('timeline-1'), true);
  assert.equal(manager.getActiveTimeline().id, 'timeline-2');

  // Deleting active middle tab (timeline-3) selects next tab (timeline-4)
  manager.selectTimeline('timeline-3');
  assert.equal(manager.deleteTimeline('timeline-3'), true);
  assert.equal(manager.getActiveTimeline().id, 'timeline-4');

  // Deleting active last tab (timeline-4) selects previous surviving tab (timeline-2)
  assert.equal(manager.deleteTimeline('timeline-4'), true);
  assert.equal(manager.getActiveTimeline().id, 'timeline-2');
});

test('deleteTimeline refuses to delete the last remaining timeline and rejects unknown IDs', () => {
  const manager = createTimelineManager();
  assert.equal(manager.deleteTimeline('timeline-1'), false);
  assert.equal(manager.getSnapshot().timelines.length, 1);

  manager.createTimeline();
  assert.equal(manager.deleteTimeline('missing-timeline'), false);
  assert.equal(manager.getSnapshot().timelines.length, 2);
});

test('deleteTimeline discards pending queued actions for the deleted timeline', () => {
  const manager = createTimelineManager();
  manager.createTimeline(); // timeline-2

  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }, 'timeline-2');
  assert.equal(manager.deleteTimeline('timeline-2'), true);

  const result = manager.stepTick();
  assert.equal(result.events.length, 0);
  assert.deepEqual(
    result.snapshot.timelines.map((t) => t.id),
    ['timeline-1'],
  );
});

test('createTimelineManager avoids ID collisions when initialized with a post-deletion workspace', () => {
  const manager = createTimelineManager({
    version: 1,
    activeTimelineId: 'timeline-3',
    nextNumber: 2,
    timelines: [
      {
        id: 'timeline-3',
        name: 'Timeline 3',
        state: createInitialState(),
        autoplay: createDefaultAutoplay(),
      },
    ],
  });

  assert.equal(manager.getSnapshot().nextNumber, 4);
  const created = manager.createTimeline();
  assert.equal(created.id, 'timeline-4');
  assert.equal(created.name, 'Timeline 4');
});

test('setTimelineSpeed updates active or specified timelines and rejects invalid speeds and unknown IDs', () => {
  const manager = createTimelineManager();
  manager.createTimeline(); // timeline-2 (active)

  for (const speed of TIMELINE_SPEED_OPTIONS) {
    assert.equal(manager.setTimelineSpeed(speed), true);
    assert.equal(manager.getActiveTimeline().speed, speed);
  }

  assert.equal(manager.setTimelineSpeed(5, 'timeline-1'), true);
  assert.equal(manager.getSnapshot().timelines[0].speed, 5);
  assert.equal(manager.getSnapshot().timelines[1].speed, 100);

  for (const invalidSpeed of [0, -1, 3, 1000, NaN, '10', null, undefined]) {
    assert.equal(manager.setTimelineSpeed(invalidSpeed), false);
    assert.equal(manager.getActiveTimeline().speed, 100);
  }

  assert.equal(manager.setTimelineSpeed(10, 'missing-timeline'), false);
});

test('stepTick advances each timeline independently by its own speed multiplier', () => {
  const manager = createTimelineManager();
  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }, 'timeline-1');
  manager.setTimelineSpeed(10, 'timeline-1');

  manager.createTimeline(); // timeline-2 stays at 1x
  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }, 'timeline-2');

  const result = manager.stepTick();
  const [t1, t2] = result.snapshot.timelines;

  assert.equal(t1.state.tick, 10);
  assert.equal(t1.state.buildings.gardenPlot, 1);
  assert.equal(t1.state.resources.food, Number((10 * (0.8 / TICKS_PER_SECOND)).toFixed(4)));

  assert.equal(t2.state.tick, 1);
  assert.equal(t2.state.buildings.gardenPlot, 1);
  assert.equal(t2.state.resources.food, Number((0.8 / TICKS_PER_SECOND).toFixed(4)));
});

test('running a timeline at 10x for 36 base ticks matches 1x for 360 base ticks bit-for-bit', () => {
  const managerFast = createTimelineManager();
  managerFast.setAutoplay({ buildings: { gardenPlot: true } });
  managerFast.setTimelineSpeed(10);

  const managerBase = createTimelineManager();
  managerBase.setAutoplay({ buildings: { gardenPlot: true } });

  const fastEvents = [];
  for (let i = 0; i < 36; i += 1) {
    fastEvents.push(...managerFast.stepTick().events);
  }

  const baseEvents = [];
  for (let i = 0; i < 360; i += 1) {
    baseEvents.push(...managerBase.stepTick().events);
  }

  assert.deepEqual(managerFast.getActiveTimeline().state, managerBase.getActiveTimeline().state);
  assert.deepEqual(fastEvents, baseEvents);
});

test('queued player actions apply only once during a multi-tick step at high speed', () => {
  const manager = createTimelineManager();
  // Give enough food to afford multiple plots if action were accidentally duplicated
  manager.createTimeline();
  const customManager = createTimelineManager({
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 2,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        state: {
          version: 1,
          tick: 0,
          resources: { food: 100 },
          buildings: { gardenPlot: 0 },
        },
        autoplay: createDefaultAutoplay(),
        speed: 10,
      },
    ],
  });

  customManager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  const result = customManager.stepTick();

  assert.equal(result.snapshot.timelines[0].state.tick, 10);
  assert.equal(result.snapshot.timelines[0].state.buildings.gardenPlot, 1);
  assert.equal(result.events.length, 1);
  assert.deepEqual(result.events[0], {
    type: 'BUILDING_PURCHASED',
    buildingId: 'gardenPlot',
    count: 1,
    cost: { food: 12 },
    source: 'player',
    tick: 1,
    timelineId: 'timeline-1',
  });
});

test('setAutoplayFlag toggles individual flags without disturbing sibling flags or other timelines', () => {
  const manager = createTimelineManager();
  manager.setAutoplay({
    buildings: { gardenPlot: true, hut: false },
    jobs: { woodcutter: true },
  });
  manager.createTimeline(); // timeline-2 (active)

  assert.equal(manager.setAutoplayFlag('buildings', 'hut', true, 'timeline-1'), true);
  assert.equal(manager.setAutoplayFlag('jobs', 'woodcutter', false, 'timeline-1'), true);
  assert.equal(manager.setAutoplayFlag('buildings', 'gardenPlot', true), true);

  const snapshot = manager.getSnapshot();
  const [t1, t2] = snapshot.timelines;
  assert.equal(t1.autoplay.buildings.gardenPlot, true);
  assert.equal(t1.autoplay.buildings.hut, true);
  assert.equal(t1.autoplay.jobs.woodcutter, false);
  assert.equal(t2.autoplay.buildings.gardenPlot, true);
  assert.equal(t2.autoplay.buildings.hut, false);

  assert.equal(manager.setAutoplayFlag('buildings', 'hut', false, 'missing-timeline'), false);
});

test('fastForward advances all timelines using each timeline speed and autoplay and builds per-timeline report', () => {
  const manager = createTimelineManager();
  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }, 'timeline-1');
  manager.setAutoplay({ buildings: { gardenPlot: true } }, 'timeline-1');
  manager.stepTick(); // timeline-1 has 1 plot, 0 food

  manager.createTimeline(); // timeline-2 (active)
  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }, 'timeline-2');
  manager.setTimelineSpeed(100, 'timeline-2');
  manager.stepTick(); // timeline-2 advances 100 ticks -> 1 plot, 16 food

  const beforeT1Tick = manager.getSnapshot().timelines[0].state.tick;
  const beforeT2Tick = manager.getSnapshot().timelines[1].state.tick;

  const baseTicks60s = 60 * TICKS_PER_SECOND;
  const res = manager.fastForward(60_000);
  assert.ok(res);
  assert.equal(res.report.elapsedMs, 60_000);
  assert.equal(res.report.elapsedSeconds, 60);
  assert.equal(res.report.activeTimelineId, 'timeline-2');
  assert.equal(res.report.timelines.length, 2);

  const [r1, r2] = res.report.timelines;
  assert.equal(r1.speed, 1);
  assert.equal(r1.ticksSimulated, baseTicks60s);
  assert.equal(r1.simulatedSeconds, 60);
  assert.ok(r1.buildings.gardenPlot >= 1);
  assert.deepEqual(r1.polities, []);
  assert.deepEqual(r1.embassies, {});
  assert.deepEqual(r1.trades, {});
  assert.equal(res.snapshot.timelines[0].state.tick, beforeT1Tick + baseTicks60s);

  assert.equal(r2.speed, 100);
  assert.equal(r2.ticksSimulated, baseTicks60s * 100);
  assert.equal(r2.simulatedSeconds, 6000);
  assert.equal(res.snapshot.timelines[1].state.tick, beforeT2Tick + baseTicks60s * 100);
  assert.equal(res.snapshot.timelines[1].state.resources.food, 1000);
  assert.equal(r2.resourceDeltas.food, 1000 - Number((100 * (0.8 / TICKS_PER_SECOND)).toFixed(4)));

  assert.equal(manager.fastForward(0), null);
  assert.equal(manager.fastForward(-100), null);
  assert.equal(manager.fastForward(10), null);
});

test('setAllAutoplay enables or disables all autoplay flags for active or specified timeline only', () => {
  const manager = createTimelineManager();
  manager.createTimeline(); // timeline-2 (active)

  // Enable all on active timeline-2
  assert.equal(manager.setAllAutoplay(true), true);
  let snapshot = manager.getSnapshot();
  assert.deepEqual(snapshot.timelines[0].autoplay, createDefaultAutoplay(false));
  assert.deepEqual(snapshot.timelines[1].autoplay, createDefaultAutoplay(true));

  // Enable all on explicit timeline-1 and disable all on timeline-2
  assert.equal(manager.setAllAutoplay(true, 'timeline-1'), true);
  assert.equal(manager.setAllAutoplay(false, 'timeline-2'), true);
  snapshot = manager.getSnapshot();
  assert.deepEqual(snapshot.timelines[0].autoplay, createDefaultAutoplay(true));
  assert.deepEqual(snapshot.timelines[1].autoplay, createDefaultAutoplay(false));

  // Reject unknown timeline IDs
  assert.equal(manager.setAllAutoplay(true, 'missing-timeline'), false);
});

test('sanitizeTimelineName trims, collapses whitespace, clamps length, and rejects invalid inputs', () => {
  assert.equal(sanitizeTimelineName('  Alpha   Run  '), 'Alpha Run');
  assert.equal(sanitizeTimelineName('Main\t\nBranch'), 'Main Branch');
  assert.equal(sanitizeTimelineName('   '), null);
  assert.equal(sanitizeTimelineName(''), null);
  assert.equal(sanitizeTimelineName(null), null);
  assert.equal(sanitizeTimelineName(123), null);

  const longName = 'A'.repeat(MAX_TIMELINE_NAME_LENGTH + 15);
  assert.equal(sanitizeTimelineName(longName), 'A'.repeat(MAX_TIMELINE_NAME_LENGTH));
});

test('renameTimeline updates active or inactive timeline names while preserving state and rejecting invalid inputs', () => {
  const manager = createTimelineManager();
  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });
  manager.setTimelineSpeed(10);
  manager.setAutoplayFlag('buildings', 'gardenPlot', true);
  manager.stepTick();

  const t2 = manager.createTimeline();
  assert.equal(manager.getActiveTimeline().id, t2.id);

  // Rename active timeline-2
  assert.equal(manager.renameTimeline('timeline-2', '  Fast   Auto  '), true);
  // Rename inactive timeline-1
  assert.equal(manager.renameTimeline('timeline-1', 'Manual Baseline'), true);

  const snapshot = manager.getSnapshot();
  assert.equal(snapshot.timelines[0].id, 'timeline-1');
  assert.equal(snapshot.timelines[0].name, 'Manual Baseline');
  assert.equal(snapshot.timelines[0].speed, 10);
  assert.equal(snapshot.timelines[0].state.buildings.gardenPlot, 1);
  assert.equal(snapshot.timelines[0].autoplay.buildings.gardenPlot, true);

  assert.equal(snapshot.timelines[1].id, 'timeline-2');
  assert.equal(snapshot.timelines[1].name, 'Fast Auto');

  // Reject unknown IDs and blank/non-string names without changing existing names
  assert.equal(manager.renameTimeline('missing-timeline', 'Other'), false);
  assert.equal(manager.renameTimeline('timeline-1', '   '), false);
  assert.equal(manager.renameTimeline('timeline-1', null), false);
  assert.equal(manager.getSnapshot().timelines[0].name, 'Manual Baseline');
});

test('stepTick at 100x stamps exact per-event tick numbers across multi-tick steps', () => {
  const manager = createTimelineManager();
  manager.setAutoplay({ buildings: { gardenPlot: true } });
  manager.setTimelineSpeed(100);

  const result = manager.stepTick();
  assert.equal(result.snapshot.timelines[0].state.tick, 100);
  assert.ok(result.events.length >= 1);
  assert.equal(result.events[0].tick, 1);

  // Step 2 crosses into ticks 101..200 where 3rd plot (ceil(17 / 0.32) ticks after plot 2) arrives
  const result2 = manager.stepTick();
  assert.equal(result2.snapshot.timelines[0].state.tick, 200);
  const all = [...result.events, ...result2.events];
  const thirdPlotEvent = all.find((ev) => ev.type === 'BUILDING_PURCHASED' && ev.count === 3);
  assert.ok(thirdPlotEvent);
  assert.ok(thirdPlotEvent.tick > 100 && thirdPlotEvent.tick < 200);
});

test('stepTicks matches repeated tick() bit-for-bit on late-game state with all autoplay enabled', () => {
  const autoplay = createDefaultAutoplay(true);
  const start = fastForward(createInitialState(), 600 * TICKS_PER_SECOND * 100, autoplay).state;

  let refState = start;
  const refEvents = [];
  for (let i = 0; i < 100; i += 1) {
    const res = tick(refState, [], autoplay);
    refState = res.state;
    refEvents.push(...res.events);
  }

  const batched = stepTicks(start, 100, [], autoplay);
  assert.deepEqual(batched.state, refState);
  assert.deepEqual(batched.events, refEvents);
});

test('stepTicks does not mutate input state and matches tick() across same-tick unlocks and resource-gated buildings', () => {
  const base = createInitialState();
  const start = {
    ...base,
    resources: {
      ...base.resources,
      food: 200,
      wood: 150,
      science: 150,
      whiteStags: 1.9,
      stamina: 0,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 4,
      hut: 2,
      library: 1,
      barn: 0,
      pasture: 0,
      stagPasture: 0,
    },
    jobs: {
      woodcutter: 2,
      scholar: 1,
      farmer: 1,
      hunter: 0,
      miner: 0,
    },
    technologies: {
      ...base.technologies,
      agriculture: false,
      archery: true,
      animalHusbandry: true,
    },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    buildings: { barn: true, stagPasture: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, hunter: true },
    technologies: { agriculture: true },
    recipes: { refineFood: true },
    expeditions: { sendHunters: true },
  };

  // Manual count=1 and count=25 non-mutation checks
  const manualSnapshot = structuredClone(start);
  const manual1 = stepTicks(start, 1, [{ type: 'ASSIGN_JOB', jobId: 'woodcutter', delta: -1 }], null);
  assert.deepEqual(start, manualSnapshot);
  assert.deepEqual(
    manual1.state,
    tick(start, [{ type: 'ASSIGN_JOB', jobId: 'woodcutter', delta: -1 }], null).state,
  );
  const manual25 = stepTicks(start, 25, [], null);
  assert.deepEqual(start, manualSnapshot);
  let refManual = start;
  for (let i = 0; i < 25; i += 1) {
    refManual = tick(refManual, [], null).state;
  }
  assert.deepEqual(manual25.state, refManual);

  // Autoplay count=1 non-mutation check
  const auto1 = stepTicks(start, 1, [], autoplay);
  assert.deepEqual(start, manualSnapshot);
  assert.deepEqual(auto1.state, tick(start, [], autoplay).state);

  // Autoplay count=600 across same-tick agriculture -> barn unlock and stagPasture resource-gated unlock
  const stagStart = {
    ...start,
    resources: { ...start.resources, whiteStags: 1.95, stamina: 95 },
  };
  const stagSnapshot = structuredClone(stagStart);
  let refState = stagStart;
  const refEvents = [];
  for (let i = 0; i < 600; i += 1) {
    const res = tick(refState, [], autoplay);
    refState = res.state;
    refEvents.push(...res.events);
  }

  const batched = stepTicks(stagStart, 600, [], autoplay);
  assert.deepEqual(stagStart, stagSnapshot);
  assert.deepEqual(batched.state, refState);
  assert.deepEqual(batched.events, refEvents);
  assert.equal(batched.state.technologies.agriculture, true);
  assert.ok(batched.state.buildings.barn >= 1);
  assert.ok(batched.state.buildings.stagPasture >= 1);
});

test('per-timeline prestige and challenge state remain 100% isolated across timelines', () => {
  const manager = createTimelineManager();
  manager.createTimeline(); // timeline-2

  // Advance timeline-1 enough to reset and earn Legacy
  const t1 = manager.getSnapshot().timelines[0];
  t1.state.technologies.agriculture = true;
  t1.state.technologies.mining = true;
  t1.state.technologies.engineering = true;
  t1.state.buildings.hut = 6; // 12 pop -> +7 pop, +10 era4, +1 tech = 18 Legacy

  manager.selectTimeline('timeline-1');
  manager.dispatch({ type: 'RESET_TIMELINE' }, 'timeline-1');
  manager.stepTick();
  manager.dispatch({ type: 'BUY_EPOCH_PERK', perkId: 'headStartSupplies' }, 'timeline-1');
  manager.stepTick();

  manager.dispatch({ type: 'START_CHALLENGE', challengeId: 'ironman' }, 'timeline-2');
  manager.stepTick();

  const snap = manager.getSnapshot();
  const afterT1 = snap.timelines[0].state;
  const afterT2 = snap.timelines[1].state;

  assert.equal(afterT1.meta.resets, 1);
  assert.equal(afterT1.meta.legacy, 8);
  assert.equal(afterT1.meta.perks.headStartSupplies, true);
  assert.equal(afterT1.meta.activeChallenge, null);

  assert.equal(afterT2.meta.resets, 0);
  assert.equal(afterT2.meta.legacy, 0);
  assert.equal(afterT2.meta.perks.headStartSupplies, false);
  assert.equal(afterT2.meta.activeChallenge, 'ironman');
});

test('replaceWorkspace swaps timelines cleanly and fastForward reports Era transitions and newly unlocked achievements', () => {
  const manager = createTimelineManager();
  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' });

  const importedState = createInitialState();
  importedState.resources.food = 1000;
  importedState.resources.wood = 500;
  importedState.resources.science = 500;
  importedState.buildings.gardenPlot = 4;
  importedState.buildings.hut = 4; // 8 settlers; Autoplay builds Hut #5 -> 10 settlers -> firstSettlement
  importedState.buildings.library = 1;

  const replaced = manager.replaceWorkspace({
    version: 1,
    activeTimelineId: 'timeline-3',
    nextNumber: 4,
    timelines: [
      {
        id: 'timeline-3',
        name: 'Imported Era',
        state: importedState,
        autoplay: createDefaultAutoplay(true),
        speed: 10,
      },
    ],
  });
  assert.equal(replaced, true);
  assert.equal(manager.replaceWorkspace({ timelines: [] }), false);

  const snap = manager.getSnapshot();
  assert.equal(snap.activeTimelineId, 'timeline-3');
  assert.equal(snap.timelines.length, 1);
  assert.equal(snap.timelines[0].name, 'Imported Era');
  assert.equal(snap.timelines[0].speed, 10);

  // Fast-forward long enough to research Agriculture (Era I -> Era II) and unlock firstSettlement achievement
  const ff = manager.fastForward(120_000);
  assert.ok(ff);
  const entry = ff.report.timelines[0];
  assert.equal(entry.eraBefore.id, 'era1');
  assert.notEqual(entry.eraAfter.id, 'era1');
  assert.ok(entry.achievementsUnlocked.includes('firstSettlement'));
});
