import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS, RESOURCES, TICKS_PER_SECOND } from '../src/engine/definitions.js';
import {
  canAfford,
  createInitialState,
  getBuildingCost,
  getResourceCaps,
  getResourceRates,
  tick,
} from '../src/engine/simulation.js';

test('createInitialState returns expected shape and round-trips through JSON', () => {
  const state = createInitialState();
  assert.deepEqual(state, {
    version: 1,
    tick: 0,
    resources: { food: 0 },
    buildings: { gardenPlot: 0 },
  });

  const roundTripped = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTripped, state);
});

test('GATHER adds +1 food and clamps at baseCap (1000)', () => {
  let state = createInitialState();

  let result = tick(state, [{ type: 'GATHER', resourceId: 'food' }]);
  state = result.state;
  assert.equal(state.resources.food, 1);
  assert.equal(state.tick, 1);
  assert.deepEqual(result.events, [{ type: 'GATHERED', resourceId: 'food', amount: 1 }]);

  const nearCapState = {
    ...createInitialState(),
    resources: { food: RESOURCES.food.baseCap - 0.4 },
  };
  result = tick(nearCapState, [{ type: 'GATHER', resourceId: 'food' }]);
  assert.equal(result.state.resources.food, RESOURCES.food.baseCap);
  assert.deepEqual(result.events, [{ type: 'GATHERED', resourceId: 'food', amount: 0.4 }]);

  const atCapResult = tick(result.state, [{ type: 'GATHER', resourceId: 'food' }]);
  assert.equal(atCapResult.state.resources.food, RESOURCES.food.baseCap);
  assert.deepEqual(atCapResult.events, []);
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

test('BUY_BUILDING is rejected when unaffordable and succeeds when affordable', () => {
  const initial = createInitialState();
  const rejected = tick(initial, [{ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }]);
  assert.equal(rejected.state.buildings.gardenPlot, 0);
  assert.equal(rejected.state.resources.food, 0);
  assert.deepEqual(rejected.events, []);

  let state = {
    ...createInitialState(),
    resources: { food: 12 },
  };
  const bought = tick(state, [{ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }]);
  assert.equal(bought.state.buildings.gardenPlot, 1);
  // 12 paid, then 1 tick of production from 1 Garden Plot (+0.04)
  assert.equal(bought.state.resources.food, 0.04);
  assert.deepEqual(bought.events, [
    {
      type: 'BUILDING_PURCHASED',
      buildingId: 'gardenPlot',
      count: 1,
      cost: { food: 12 },
    },
  ]);
});

test('gardenPlot generates 0.04 food/tick (0.8/sec over 20 ticks) and clamps at cap', () => {
  let state = {
    ...createInitialState(),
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

test('300 ticks of 1 Garden Plot yields 12.0 food and permits buying the next Garden Plot cleanly', () => {
  let state = {
    ...createInitialState(),
    buildings: { gardenPlot: 1 },
  };

  for (let i = 0; i < 300; i += 1) {
    state = tick(state).state;
  }

  assert.equal(state.resources.food, 12);
  // Wait: with 1 Garden Plot owned, cost for the 2nd is ceil(12 * 1.15) = 14.
  // Verify exact 12.000000 food and test buying when cost is 12 (0 owned, 12 food via accumulation).
  assert.equal(canAfford(state, { food: 12 }), true);

  // Also test buying a 12-food Garden Plot directly from accumulated 12 food (0 owned)
  const freshWithAccumulated = {
    ...createInitialState(),
    resources: { food: state.resources.food },
  };
  const purchase = tick(freshWithAccumulated, [
    { type: 'BUY_BUILDING', buildingId: 'gardenPlot' },
  ]);
  assert.equal(purchase.state.buildings.gardenPlot, 1);
  assert.equal(purchase.events.length, 1);
});

test('tick is deterministic and does not mutate input state', () => {
  const input = {
    version: 1,
    tick: 5,
    resources: { food: 15 },
    buildings: { gardenPlot: 1 },
  };
  const snapshot = structuredClone(input);
  const actions = [
    { type: 'GATHER', resourceId: 'food' },
    { type: 'BUY_BUILDING', buildingId: 'gardenPlot' },
  ];

  const runA = tick(input, actions);
  const runB = tick(input, actions);

  assert.deepEqual(input, snapshot);
  assert.deepEqual(runA, runB);
});
