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
