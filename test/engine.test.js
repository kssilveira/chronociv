import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS, RESOURCES, TICKS_PER_SECOND } from '../src/engine/definitions.js';
import {
  canAfford,
  createDefaultAutoplay,
  createInitialState,
  getBuildingCost,
  getBuildingMaxCount,
  getBuildingMaxProgress,
  getCostProgress,
  getResourceCaps,
  getResourceRates,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToMaxBuilding,
  tick,
} from '../src/engine/simulation.js';

test('createInitialState starts with enough food to buy the first Garden Plot and round-trips through JSON', () => {
  const state = createInitialState();
  assert.deepEqual(state, {
    version: 1,
    tick: 0,
    resources: { food: 12 },
    buildings: { gardenPlot: 0 },
  });

  assert.equal(RESOURCES.food.initialAmount, 12);
  assert.equal(canAfford(state, getBuildingCost('gardenPlot', 0)), true);

  const roundTripped = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTripped, state);
});

test('getBuildingCost scales exponentially with Math.ceil(12 * 1.15 ** n)', () => {
  assert.deepEqual(getBuildingCost('gardenPlot', 0), { food: 12 });
  assert.deepEqual(getBuildingCost('gardenPlot', 1), {
    food: Math.ceil(12 * Math.pow(1.15, 1)),
  });
  assert.deepEqual(getBuildingCost('gardenPlot', 5), {
    food: Math.ceil(12 * Math.pow(1.15, 5)),
  });
  assert.deepEqual(getBuildingCost('gardenPlot', 10), {
    food: Math.ceil(12 * Math.pow(1.15, 10)),
  });
});

test('BUY_BUILDING succeeds from initial state and is rejected when unaffordable', () => {
  const initial = createInitialState();
  const bought = tick(initial, [{ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }]);

  assert.equal(bought.state.buildings.gardenPlot, 1);
  // 12 paid, then 1 tick of production from 1 Garden Plot (+0.04)
  assert.equal(bought.state.resources.food, 0.04);
  assert.deepEqual(bought.events, [
    {
      type: 'BUILDING_PURCHASED',
      buildingId: 'gardenPlot',
      count: 1,
      cost: { food: 12 },
      source: 'player',
    },
  ]);

  // Second Garden Plot costs 14, only 0.04 available
  const rejected = tick(bought.state, [{ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }]);
  assert.equal(rejected.state.buildings.gardenPlot, 1);
  assert.equal(rejected.state.resources.food, 0.08);
  assert.deepEqual(rejected.events, []);
});

test('gardenPlot generates 0.04 food/tick (0.8/sec over 20 ticks) and clamps at cap', () => {
  let state = {
    ...createInitialState(),
    resources: { food: 0 },
    buildings: { gardenPlot: 1 },
  };

  assert.deepEqual(getResourceRates(state), {
    food: BUILDINGS.gardenPlot.productionPerSecond.food,
  });
  assert.deepEqual(getResourceCaps(state), { food: 1000 });

  state = tick(state).state;
  assert.equal(state.resources.food, 0.04);

  for (let i = 1; i < TICKS_PER_SECOND; i += 1) {
    state = tick(state).state;
  }
  assert.equal(state.tick, TICKS_PER_SECOND);
  assert.equal(state.resources.food, 0.8);

  let cappedState = {
    ...createInitialState(),
    resources: { food: 999.98 },
    buildings: { gardenPlot: 1 },
  };
  cappedState = tick(cappedState).state;
  assert.equal(cappedState.resources.food, 1000);
});

test('350 ticks of 1 Garden Plot yields 14.0 food and permits buying the 2nd Garden Plot cleanly', () => {
  let state = {
    ...createInitialState(),
    resources: { food: 0 },
    buildings: { gardenPlot: 1 },
  };

  for (let i = 0; i < 350; i += 1) {
    state = tick(state).state;
  }

  assert.equal(state.resources.food, 14);
  assert.equal(canAfford(state, getBuildingCost('gardenPlot', 1)), true);

  const purchase = tick(state, [{ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }]);
  assert.equal(purchase.state.buildings.gardenPlot, 2);
  assert.equal(purchase.state.resources.food, 0.08);
  assert.deepEqual(purchase.events, [
    {
      type: 'BUILDING_PURCHASED',
      buildingId: 'gardenPlot',
      count: 2,
      cost: { food: 14 },
      source: 'player',
    },
  ]);
});

test('tick is deterministic and does not mutate input state', () => {
  const input = {
    version: 1,
    tick: 5,
    resources: { food: 15 },
    buildings: { gardenPlot: 1 },
  };
  const snapshot = structuredClone(input);
  const actions = [{ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }];

  const runA = tick(input, actions);
  const runB = tick(input, actions);

  assert.deepEqual(input, snapshot);
  assert.deepEqual(runA, runB);
});

test('createDefaultAutoplay defaults gardenPlot auto-buy to false', () => {
  assert.deepEqual(createDefaultAutoplay(), {
    buildings: { gardenPlot: false },
  });
});

test('autoplay automatically buys Garden Plot when enabled and affordable, and does nothing when disabled', () => {
  const initial = createInitialState();

  // Disabled / omitted autoplay does not auto-buy
  const disabledResult = tick(initial, [], createDefaultAutoplay());
  assert.equal(disabledResult.state.buildings.gardenPlot, 0);
  assert.equal(disabledResult.state.resources.food, 12);
  assert.deepEqual(disabledResult.events, []);

  // Enabled autoplay buys the 1st Garden Plot immediately on tick 1
  const autoplay = { buildings: { gardenPlot: true } };
  let state = initial;
  const firstTick = tick(state, [], autoplay);
  assert.equal(firstTick.state.buildings.gardenPlot, 1);
  assert.equal(firstTick.state.resources.food, 0.04);
  assert.deepEqual(firstTick.events, [
    {
      type: 'BUILDING_PURCHASED',
      buildingId: 'gardenPlot',
      count: 1,
      cost: { food: 12 },
      source: 'autoplay',
    },
  ]);

  // Over 360 total ticks with autoplay enabled, it buys both 1st (12) and 2nd (14) Garden Plot
  state = firstTick.state;
  const autoEvents = [...firstTick.events];
  for (let i = 1; i < 360; i += 1) {
    const res = tick(state, [], autoplay);
    state = res.state;
    autoEvents.push(...res.events);
  }

  assert.equal(state.buildings.gardenPlot, 2);
  assert.equal(autoEvents.length, 2);
  assert.deepEqual(autoEvents[1], {
    type: 'BUILDING_PURCHASED',
    buildingId: 'gardenPlot',
    count: 2,
    cost: { food: 14 },
    source: 'autoplay',
  });
});

test('getTimeToCapSeconds computes remaining fill duration, 0 when full, and null when rate is 0', () => {
  const initial = createInitialState();
  assert.equal(getTimeToCapSeconds(initial, 'food'), null);

  const fullState = {
    ...initial,
    resources: { food: 1000 },
    buildings: { gardenPlot: 0 },
  };
  assert.equal(getTimeToCapSeconds(fullState, 'food'), 0);

  const fillingState = {
    ...initial,
    resources: { food: 200 },
    buildings: { gardenPlot: 1 },
  };
  // (1000 - 200) / 0.8 = 1000 seconds
  assert.equal(getTimeToCapSeconds(fillingState, 'food'), 1000);
});

test('getTimeToAfford reports ready, waiting, stalled, and capped states accurately', () => {
  const initial = createInitialState();
  assert.deepEqual(getTimeToAfford(initial, getBuildingCost('gardenPlot', 0)), {
    status: 'ready',
    seconds: 0,
  });

  const waitingState = {
    ...initial,
    resources: { food: 2 },
    buildings: { gardenPlot: 1 },
  };
  // cost = 14, deficit = 12, rate = 0.8/s -> 15s
  assert.deepEqual(getTimeToAfford(waitingState, getBuildingCost('gardenPlot', 1)), {
    status: 'waiting',
    seconds: 15,
  });

  const stalledState = {
    ...initial,
    resources: { food: 5 },
    buildings: { gardenPlot: 0 },
  };
  assert.deepEqual(getTimeToAfford(stalledState, getBuildingCost('gardenPlot', 0)), {
    status: 'stalled',
    seconds: null,
  });

  const cappedState = {
    ...initial,
    resources: { food: 1000 },
    buildings: { gardenPlot: 32 },
  };
  // 32 owned -> cost ceil(12 * 1.15^32) = 1052 > 1000 cap
  const highCost = getBuildingCost('gardenPlot', 32);
  assert.ok(highCost.food > 1000);
  assert.deepEqual(getTimeToAfford(cappedState, highCost), {
    status: 'capped',
    seconds: null,
  });
});

test('getCostProgress computes normalized bottleneck progress across resources', () => {
  const emptyState = {
    ...createInitialState(),
    resources: { food: 0 },
  };
  assert.equal(getCostProgress(emptyState, { food: 12 }), 0);

  const halfState = {
    ...emptyState,
    resources: { food: 7 },
  };
  assert.equal(getCostProgress(halfState, { food: 14 }), 0.5);

  const readyState = {
    ...emptyState,
    resources: { food: 25 },
  };
  assert.equal(getCostProgress(readyState, { food: 12 }), 1);

  const bottleneckState = {
    ...emptyState,
    resources: { food: 10 },
  };
  assert.equal(getCostProgress(bottleneckState, { food: 10, timber: 10 }), 0);

  const cappedState = {
    ...emptyState,
    resources: { food: 1000 },
  };
  const highCost = getBuildingCost('gardenPlot', 32);
  assert.equal(getCostProgress(cappedState, highCost), 1000 / highCost.food);
});

test('getBuildingMaxCount returns the cap-limited building count and throws for unknown buildings', () => {
  const initial = createInitialState();
  assert.equal(getBuildingMaxCount(initial, 'gardenPlot'), 32);
  assert.throws(() => getBuildingMaxCount(initial, 'unknownBuilding'), /Unknown building/);
});

test('getTimeToMaxBuilding estimates total time to max plots and matches autoplay simulation', () => {
  const initial = createInitialState();
  const snapshot = structuredClone(initial);

  const estimate = getTimeToMaxBuilding(initial, 'gardenPlot');
  assert.deepEqual(initial, snapshot);
  assert.equal(estimate.status, 'waiting');
  assert.equal(estimate.maxCount, 32);
  assert.ok(typeof estimate.seconds === 'number' && Number.isFinite(estimate.seconds));

  let sim = initial;
  const autoplay = { buildings: { gardenPlot: true } };
  while (sim.buildings.gardenPlot < 32) {
    sim = tick(sim, [], autoplay).state;
  }

  const simulatedSeconds = sim.tick / TICKS_PER_SECOND;
  assert.ok(Math.abs(estimate.seconds - simulatedSeconds) < 1);
});

test('getTimeToMaxBuilding handles stalled, surplus, maxed-without-full-cap, maxed, and unknown cases', () => {
  const initial = createInitialState();

  const stalledState = {
    ...initial,
    resources: { food: 5 },
    buildings: { gardenPlot: 0 },
  };
  assert.deepEqual(getTimeToMaxBuilding(stalledState, 'gardenPlot'), {
    status: 'stalled',
    seconds: null,
    maxCount: 32,
  });

  const zeroFoodOnePlot = {
    ...initial,
    resources: { food: 0 },
    buildings: { gardenPlot: 1 },
  };
  const surplusState = {
    ...initial,
    resources: { food: 50 },
    buildings: { gardenPlot: 1 },
  };
  const baseEstimate = getTimeToMaxBuilding(zeroFoodOnePlot, 'gardenPlot');
  const surplusEstimate = getTimeToMaxBuilding(surplusState, 'gardenPlot');
  assert.equal(surplusEstimate.status, 'waiting');
  assert.equal(surplusEstimate.maxCount, 32);
  assert.ok(surplusEstimate.seconds < baseEstimate.seconds);

  const maxedWithoutFullFoodState = {
    ...initial,
    resources: { food: 200 },
    buildings: { gardenPlot: 32 },
  };
  assert.deepEqual(getTimeToMaxBuilding(maxedWithoutFullFoodState, 'gardenPlot'), {
    status: 'maxed',
    seconds: 0,
    maxCount: 32,
  });

  const maxedState = {
    ...initial,
    resources: { food: 1000 },
    buildings: { gardenPlot: 32 },
  };
  assert.deepEqual(getTimeToMaxBuilding(maxedState, 'gardenPlot'), {
    status: 'maxed',
    seconds: 0,
    maxCount: 32,
  });

  assert.throws(() => getTimeToMaxBuilding(initial, 'unknownBuilding'), /Unknown building/);
});

test('getBuildingMaxProgress computes continuous count-based progress toward maxCount', () => {
  const initial = createInitialState();
  // owned = 0, food = 12 (next cost = 12), maxCount = 32 -> (0 + 1) / 32
  assert.equal(getBuildingMaxProgress(initial, 'gardenPlot'), 1 / 32);

  // Continuity immediately after purchasing the 1st plot with 0 leftover food
  const afterFirstBuy = {
    ...initial,
    resources: { food: 0 },
    buildings: { gardenPlot: 1 },
  };
  assert.equal(getBuildingMaxProgress(afterFirstBuy, 'gardenPlot'), 1 / 32);

  // Fractional progress toward the 2nd plot (next cost = 14)
  const midSecond = {
    ...initial,
    resources: { food: 7 },
    buildings: { gardenPlot: 1 },
  };
  assert.equal(getBuildingMaxProgress(midSecond, 'gardenPlot'), 1.5 / 32);

  // Surplus food clamps next-unit progress to 1
  const surplusState = {
    ...initial,
    resources: { food: 100 },
    buildings: { gardenPlot: 1 },
  };
  assert.equal(getBuildingMaxProgress(surplusState, 'gardenPlot'), 2 / 32);

  // Maxed state clamps at 1 without adding progress toward the capped 33rd unit
  const maxedState = {
    ...initial,
    resources: { food: 200 },
    buildings: { gardenPlot: 32 },
  };
  assert.equal(getBuildingMaxProgress(maxedState, 'gardenPlot'), 1);

  assert.throws(() => getBuildingMaxProgress(initial, 'unknownBuilding'), /Unknown building/);
});
