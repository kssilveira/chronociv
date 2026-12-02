import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_MORALE,
  BUILDINGS,
  COMPENDIUM_SCIENCE_CAP_MAX_RATIO,
  COMPENDIUM_SCIENCE_CAP_PER_UNIT,
  EXPEDITIONS,
  FOOD_UPKEEP_REDUCTION_SOFT_CAP,
  JOBS,
  LUXURY_UPKEEP_REDUCTION_SOFT_CAP,
  MIN_MORALE,
  MORALE_PENALTY_REDUCTION_SOFT_CAP,
  OVERPOPULATION_FREE_SETTLERS,
  RECIPES,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  TECHNOLOGIES,
  TICKS_PER_SECOND,
  UPGRADES,
} from '../src/engine/definitions.js';
import {
  canAfford,
  canBuyUpgrade,
  canCraftRecipe,
  canLaunchExpedition,
  canResearchTech,
  computeAutoplayActiveBuildingTargets,
  computeAutoplayJobTargets,
  createDefaultAutoplay,
  createInitialState,
  fastForward,
  getActiveLuxuries,
  getAutoplayRecipeInputReserve,
  getAutoplayRecipeThresholdCost,
  getAutoplaySummary,
  getAssignedWorkers,
  getBuildingCost,
  getBuildingMaxCount,
  getBuildingMaxProgress,
  getBuildingMoraleBonus,
  getCompendiumScienceCapDetails,
  getCostProgress,
  getCraftMultiplier,
  getExpeditionYields,
  getFoodUpkeepReduction,
  getGameClock,
  getIdleSettlers,
  getJobMultipliers,
  getLuxuryUpkeepReduction,
  getMaxCraftCount,
  getMaxSustainableActiveBuildings,
  getMorale,
  getPopulation,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSettlerFoodUpkeepPerSecond,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToEmptySeconds,
  getTimeToMaxBuilding,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  isBuildingUnlocked,
  isExpeditionUnlocked,
  isJobUnlocked,
  isRecipeUnlocked,
  isTechResearched,
  isTechUnlocked,
  isToggleableBuilding,
  isUpgradePurchased,
  isUpgradeUnlocked,
  tick,
  wouldBuildingMakeRateNegative,
} from '../src/engine/simulation.js';

test('createInitialState starts with enough food to buy the first Garden Plot and round-trips through JSON', () => {
  const state = createInitialState();
  assert.deepEqual(state, {
    version: 1,
    tick: 0,
    resources: {
      food: 12,
      wood: 0,
      minerals: 0,
      iron: 0,
      gold: 0,
      coal: 0,
      science: 0,
      culture: 0,
      stamina: 0,
      furs: 0,
      ivory: 0,
      whiteStags: 0,
      beam: 0,
      slab: 0,
      plate: 0,
      steel: 0,
      gear: 0,
      scaffold: 0,
      parchment: 0,
      manuscript: 0,
      compendium: 0,
      megalith: 0,
    },
    buildings: {
      gardenPlot: 0,
      hut: 0,
      library: 0,
      barn: 0,
      workshop: 0,
      pasture: 0,
      stagPasture: 0,
      mine: 0,
      smelter: 0,
      academy: 0,
      logHouse: 0,
      lumberMill: 0,
      aqueduct: 0,
      warehouse: 0,
      amphitheatre: 0,
      tradepost: 0,
      temple: 0,
    },
    activeBuildings: { smelter: 0 },
    jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
    technologies: {
      agriculture: false,
      archery: false,
      animalHusbandry: false,
      mining: false,
      metalWorking: false,
      mathematics: false,
      construction: false,
      engineering: false,
      machinery: false,
      writing: false,
      currency: false,
      philosophy: false,
    },
    upgrades: {
      foodEnrichment: false,
      mineralHoes: false,
      ironHoes: false,
      mineralAxe: false,
      ironAxe: false,
      expandedBarns: false,
      reinforcedBarns: false,
      compositeBow: false,
      bolas: false,
      huntingArmor: false,
      reinforcedSaw: false,
      goldOre: false,
      deepMining: false,
      coalFurnace: false,
      steelAxe: false,
      crossbow: false,
      steelArmor: false,
      reinforcedWarehouses: false,
      ironwoodHuts: false,
    },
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
    resources: { food: 0, wood: 0 },
    buildings: { gardenPlot: 1, hut: 0 },
  };

  assert.deepEqual(getResourceRates(state), {
    food: BUILDINGS.gardenPlot.productionPerSecond.food,
    wood: 0,
    minerals: 0,
    iron: 0,
    gold: 0,
    coal: 0,
    science: 0,
    culture: 0,
    stamina: 0,
    furs: 0,
    ivory: 0,
    whiteStags: 0,
    beam: 0,
    slab: 0,
    plate: 0,
    steel: 0,
    gear: 0,
    scaffold: 0,
    parchment: 0,
    manuscript: 0,
    compendium: 0,
    megalith: 0,
  });
  assert.deepEqual(getResourceCaps(state), {
    food: 1000,
    wood: 200,
    minerals: 250,
    iron: 50,
    gold: 10,
    coal: 60,
    science: 0,
    culture: 0,
    stamina: 100,
    furs: Infinity,
    ivory: Infinity,
    whiteStags: Infinity,
    beam: Infinity,
    slab: Infinity,
    plate: Infinity,
    steel: Infinity,
    gear: Infinity,
    scaffold: Infinity,
    parchment: Infinity,
    manuscript: Infinity,
    compendium: Infinity,
    megalith: Infinity,
  });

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
    resources: { food: 15, wood: 10 },
    buildings: { gardenPlot: 1, hut: 1 },
    jobs: { woodcutter: 1 },
  };
  const snapshot = structuredClone(input);
  const actions = [
    { type: 'BUY_BUILDING', buildingId: 'gardenPlot' },
    { type: 'ASSIGN_JOB', jobId: 'woodcutter', delta: 1 },
  ];

  const runA = tick(input, actions);
  const runB = tick(input, actions);

  assert.deepEqual(input, snapshot);
  assert.deepEqual(runA, runB);
});

test('createDefaultAutoplay defaults all buildings, activeBuildings, recipes, jobs, technologies, upgrades, and expeditions to false', () => {
  assert.deepEqual(createDefaultAutoplay(), {
    buildings: {
      gardenPlot: false,
      hut: false,
      library: false,
      barn: false,
      workshop: false,
      pasture: false,
      stagPasture: false,
      mine: false,
      smelter: false,
      academy: false,
      logHouse: false,
      lumberMill: false,
      aqueduct: false,
      warehouse: false,
      amphitheatre: false,
      tradepost: false,
      temple: false,
    },
    activeBuildings: { smelter: false },
    recipes: {
      refineFood: false,
      craftBeam: false,
      craftSlab: false,
      craftPlate: false,
      craftSteel: false,
      craftGear: false,
      craftScaffold: false,
      craftParchment: false,
      craftManuscript: false,
      craftCompendium: false,
      craftMegalith: false,
    },
    jobs: { woodcutter: false, scholar: false, farmer: false, hunter: false, miner: false },
    technologies: {
      agriculture: false,
      archery: false,
      animalHusbandry: false,
      mining: false,
      metalWorking: false,
      mathematics: false,
      construction: false,
      engineering: false,
      machinery: false,
      writing: false,
      currency: false,
      philosophy: false,
    },
    upgrades: {
      foodEnrichment: false,
      mineralHoes: false,
      ironHoes: false,
      mineralAxe: false,
      ironAxe: false,
      expandedBarns: false,
      reinforcedBarns: false,
      compositeBow: false,
      bolas: false,
      huntingArmor: false,
      reinforcedSaw: false,
      goldOre: false,
      deepMining: false,
      coalFurnace: false,
      steelAxe: false,
      crossbow: false,
      steelArmor: false,
      reinforcedWarehouses: false,
      ironwoodHuts: false,
    },
    expeditions: { sendHunters: false },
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

test('CRAFT_RECIPE refineFood requires 1 Garden Plot, converts 100 food to 1 wood, and refuses when locked, unaffordable, or wood is full', () => {
  const initial = createInitialState();
  assert.equal(isRecipeUnlocked(initial, 'refineFood'), false);
  assert.equal(hasRecipeOutputRoom(initial, 'refineFood'), true);
  assert.equal(canCraftRecipe(initial, 'refineFood'), false);

  const rejectedLocked = tick(
    { ...initial, resources: { ...initial.resources, food: 105 } },
    [{ type: 'CRAFT_RECIPE', recipeId: 'refineFood' }],
  );
  assert.equal(rejectedLocked.state.resources.food, 105);
  assert.equal(rejectedLocked.state.resources.wood, 0);
  assert.deepEqual(rejectedLocked.events, []);

  const unlockedPoor = {
    ...initial,
    buildings: { ...initial.buildings, gardenPlot: 1 },
  };
  assert.equal(isRecipeUnlocked(unlockedPoor, 'refineFood'), true);
  assert.equal(canCraftRecipe(unlockedPoor, 'refineFood'), false);

  const rejectedPoor = tick(unlockedPoor, [{ type: 'CRAFT_RECIPE', recipeId: 'refineFood' }]);
  assert.equal(rejectedPoor.state.resources.food, 12.04);
  assert.equal(rejectedPoor.state.resources.wood, 0);
  assert.deepEqual(rejectedPoor.events, []);

  const readyState = {
    ...unlockedPoor,
    resources: { ...unlockedPoor.resources, food: 105, wood: 0 },
  };
  assert.equal(canCraftRecipe(readyState, 'refineFood'), true);
  const crafted = tick(readyState, [{ type: 'CRAFT_RECIPE', recipeId: 'refineFood' }]);
  assert.equal(crafted.state.resources.food, 5.04);
  assert.equal(crafted.state.resources.wood, 1);
  assert.deepEqual(crafted.events, [
    {
      type: 'RECIPE_CRAFTED',
      recipeId: 'refineFood',
      inputs: RECIPES.refineFood.inputs,
      outputs: RECIPES.refineFood.outputs,
      source: 'player',
    },
  ]);

  const fullWoodState = {
    ...unlockedPoor,
    resources: { ...unlockedPoor.resources, food: 250, wood: RESOURCES.wood.baseCap },
  };
  assert.equal(hasRecipeOutputRoom(fullWoodState, 'refineFood'), false);
  assert.equal(canCraftRecipe(fullWoodState, 'refineFood'), false);
  const rejectedFull = tick(fullWoodState, [{ type: 'CRAFT_RECIPE', recipeId: 'refineFood' }]);
  assert.equal(rejectedFull.state.resources.food, 250.04);
  assert.equal(rejectedFull.state.resources.wood, RESOURCES.wood.baseCap);
  assert.deepEqual(rejectedFull.events, []);
});

test('early-game unlock ladder gates Refine Food, Hut, Woodcutter, and Library cleanly without flickering on spend', () => {
  const initial = createInitialState();
  assert.equal(isBuildingUnlocked(initial, 'gardenPlot'), true);
  assert.equal(isRecipeUnlocked(initial, 'refineFood'), false);
  assert.equal(isBuildingUnlocked(initial, 'hut'), false);
  assert.equal(isBuildingUnlocked(initial, 'library'), false);
  assert.equal(isJobUnlocked(initial, 'woodcutter'), false);

  // Buying a locked Hut or Library or assigning locked Woodcutter is rejected
  const blockedBuy = tick(
    { ...initial, resources: { ...initial.resources, wood: 0 } },
    [
      { type: 'BUY_BUILDING', buildingId: 'hut' },
      { type: 'BUY_BUILDING', buildingId: 'library' },
    ],
  );
  assert.equal(blockedBuy.state.buildings.hut, 0);
  assert.equal(blockedBuy.state.buildings.library, 0);
  assert.deepEqual(blockedBuy.events, []);

  // 1st Garden Plot unlocks Refine Food only
  const withPlot = {
    ...initial,
    buildings: { ...initial.buildings, gardenPlot: 1 },
  };
  assert.equal(isRecipeUnlocked(withPlot, 'refineFood'), true);
  assert.equal(isBuildingUnlocked(withPlot, 'hut'), false);
  assert.equal(isBuildingUnlocked(withPlot, 'library'), false);
  assert.equal(isJobUnlocked(withPlot, 'woodcutter'), false);

  // Reaching 1 Wood unlocks Hut (still keeps Library and Woodcutter locked)
  const withWood = {
    ...withPlot,
    resources: { ...withPlot.resources, wood: 5 },
  };
  assert.equal(isBuildingUnlocked(withWood, 'hut'), true);
  assert.equal(isBuildingUnlocked(withWood, 'library'), false);
  assert.equal(isJobUnlocked(withWood, 'woodcutter'), false);

  // Buying 1st Hut spends Wood back to 0: Hut stays unlocked and Library + Woodcutter unlock
  const afterHut = tick(withWood, [{ type: 'BUY_BUILDING', buildingId: 'hut' }]).state;
  assert.equal(afterHut.buildings.hut, 1);
  assert.equal(afterHut.resources.wood, 0);
  assert.equal(isBuildingUnlocked(afterHut, 'hut'), true);
  assert.equal(isBuildingUnlocked(afterHut, 'library'), true);
  assert.equal(isJobUnlocked(afterHut, 'woodcutter'), true);
});

test('Hut scales 5 * 2^n up to max 6, adds 2 immediate settlers, and applies food upkeep', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map((n) => getBuildingCost('hut', n).wood),
    [5, 10, 20, 40, 80, 160, 320],
  );
  assert.equal(getBuildingMaxCount(createInitialState(), 'hut'), 6);

  const beforeHut = {
    ...createInitialState(),
    resources: { food: 1.2, wood: 5 },
  };
  const boughtHut = tick(beforeHut, [{ type: 'BUY_BUILDING', buildingId: 'hut' }]);
  assert.equal(boughtHut.state.buildings.hut, 1);
  assert.equal(boughtHut.state.resources.wood, 0);
  assert.equal(getPopulation(boughtHut.state), 2);
  assert.equal(getAssignedWorkers(boughtHut.state), 0);
  assert.equal(getIdleSettlers(boughtHut.state), 2);

  // 2 settlers consume 2 * 0.6 = 1.2 food/s (0.06/tick)
  const rates = getResourceRates(boughtHut.state);
  assert.equal(rates.food, -(2 * SETTLER_FOOD_UPKEEP_PER_SECOND));
  assert.equal(boughtHut.state.resources.food, 1.14);
  assert.equal(getTimeToEmptySeconds(boughtHut.state, 'food'), 1.14 / 1.2);

  // Depletes cleanly to 0 without going negative
  let starving = boughtHut.state;
  for (let i = 0; i < 25; i += 1) {
    starving = tick(starving).state;
  }
  assert.equal(starving.resources.food, 0);
  assert.equal(getTimeToEmptySeconds(starving, 'food'), 0);
  assert.equal(getTimeToEmptySeconds(createInitialState(), 'food'), null);
});

test('ASSIGN_JOB assigns and unassigns Woodcutters within bounds and produces wood/s', () => {
  const camp = {
    ...createInitialState(),
    resources: { food: 50, wood: 0 },
    buildings: { gardenPlot: 2, hut: 1 },
  };

  // Assign 1 woodcutter (clamped to idle settlers = 2 even if delta=5)
  const step1 = tick(camp, [{ type: 'ASSIGN_JOB', jobId: 'woodcutter', delta: 5 }]);
  assert.equal(step1.state.jobs.woodcutter, 2);
  assert.equal(getIdleSettlers(step1.state), 0);
  assert.deepEqual(step1.events, [
    {
      type: 'JOB_ASSIGNED',
      jobId: 'woodcutter',
      delta: 2,
      assigned: 2,
      source: 'player',
    },
  ]);

  // 2 woodcutters * 0.2/s = 0.4 wood/s (0.02/tick); 2 gardenPlots (1.6) - 2 settlers (1.2) = +0.4 food/s
  const rates = getResourceRates(step1.state);
  assert.equal(rates.wood, 2 * JOBS.woodcutter.productionPerSecond.wood);
  assert.equal(rates.food, 0.4);
  assert.equal(step1.state.resources.wood, 0.02);

  // Unassign 1 woodcutter
  const step2 = tick(step1.state, [{ type: 'ASSIGN_JOB', jobId: 'woodcutter', delta: -1 }]);
  assert.equal(step2.state.jobs.woodcutter, 1);
  assert.equal(getIdleSettlers(step2.state), 1);
  assert.equal(step2.events[0].delta, -1);

  // Rejects unassigning below 0
  const zeroWorkers = tick(camp, [{ type: 'ASSIGN_JOB', jobId: 'woodcutter', delta: -1 }]);
  assert.equal(zeroWorkers.state.jobs.woodcutter, 0);
  assert.deepEqual(zeroWorkers.events, []);
});

test('getTimeToMaxBuilding estimates Hut max time accurately with Woodcutter production', () => {
  const stalled = createInitialState();
  assert.deepEqual(getTimeToMaxBuilding(stalled, 'hut'), {
    status: 'stalled',
    seconds: null,
    maxCount: 6,
  });

  const activeCamp = {
    ...createInitialState(),
    resources: { food: 100, wood: 0 },
    buildings: { gardenPlot: 2, hut: 1 },
    jobs: { woodcutter: 2 },
  };
  // Remaining huts cost 10 + 20 + 40 + 80 + 160 wood; beyond 5 settlers morale drops (-2%/settler):
  // hut 1 (2 pop): 10 / 0.4 = 25s
  // hut 2 (4 pop): 20 / 0.4 = 50s
  // hut 3 (6 pop, 0.98 morale): 40 / 0.392
  // hut 4 (8 pop, 0.94 morale): 80 / 0.376
  // hut 5 (10 pop, 0.90 morale): 160 / 0.36
  const expectedSeconds =
    10 / 0.4 + 20 / 0.4 + 40 / (0.4 * 0.98) + 80 / (0.4 * 0.94) + 160 / (0.4 * 0.9);
  const estimate = getTimeToMaxBuilding(activeCamp, 'hut');
  assert.equal(estimate.status, 'waiting');
  assert.equal(estimate.maxCount, 6);
  assert.ok(Math.abs(estimate.seconds - expectedSeconds) < 1e-9);
});

test('autoplay handles hut purchase, immediate woodcutter assignment, and food refining', () => {
  const state = {
    ...createInitialState(),
    // Consumer reserve includes next Garden Plot (16 food), so >= 116 food is required before auto-refining
    resources: { food: 120, wood: 5 },
    buildings: { gardenPlot: 2, hut: 0 },
  };
  const autoplay = {
    buildings: { gardenPlot: false, hut: true },
    recipes: { refineFood: true },
    jobs: { woodcutter: true },
  };

  const res = tick(state, [], autoplay);
  // Hut bought (5 wood), 2 settlers arrive & immediately assigned to woodcutter, 100 food refined to 1 wood
  assert.equal(res.state.buildings.hut, 1);
  assert.equal(res.state.jobs.woodcutter, 2);
  assert.equal(getIdleSettlers(res.state), 0);
  // 1 wood from refineFood + 0.02 wood from 2 woodcutters on the same tick
  assert.equal(res.state.resources.wood, 1.02);
  assert.deepEqual(
    res.events.map((e) => e.type),
    ['BUILDING_PURCHASED', 'JOB_ASSIGNED', 'RECIPE_CRAFTED'],
  );

  // When wood is full, autoplay refineFood does not burn food
  const fullWood = {
    ...res.state,
    resources: { food: 200, wood: RESOURCES.wood.baseCap },
  };
  const afterFull = tick(fullWood, [], {
    buildings: { gardenPlot: false, hut: false },
    recipes: { refineFood: true },
    jobs: { woodcutter: false },
  });
  assert.equal(afterFull.events.some((e) => e.type === 'RECIPE_CRAFTED'), false);
  assert.ok(afterFull.state.resources.food >= 200);
});

test('auto-buy skips buildings that make or worsen negative resource production while allowing recovery and manual buys', () => {
  const hutAutoplay = {
    buildings: { gardenPlot: false, hut: true },
    recipes: { refineFood: false },
    jobs: { woodcutter: false },
  };

  // 0 or 1 Garden Plot (< 1.2 food/s): buying a Hut would push food rate negative (-1.2/s or -0.4/s)
  for (const gardenPlot of [0, 1]) {
    const lowFoodState = {
      ...createInitialState(),
      resources: { food: 50, wood: 5 },
      buildings: { gardenPlot, hut: 0 },
    };
    assert.equal(wouldBuildingMakeRateNegative(lowFoodState, 'hut'), true);
    const autoRes = tick(lowFoodState, [], hutAutoplay);
    assert.equal(autoRes.state.buildings.hut, 0);
    assert.deepEqual(autoRes.events, []);
  }

  // 2 Garden Plots (1.6 food/s): 1st Hut leaves +0.4 food/s (>= 0) so auto-buy succeeds
  const twoPlots = {
    ...createInitialState(),
    resources: { food: 50, wood: 15 },
    buildings: { gardenPlot: 2, hut: 0 },
  };
  assert.equal(wouldBuildingMakeRateNegative(twoPlots, 'hut'), false);
  const firstAuto = tick(twoPlots, [], hutAutoplay);
  assert.equal(firstAuto.state.buildings.hut, 1);
  // 2nd Hut would drop food rate from +0.4 to -0.8, so it is skipped even though 10 wood is affordable
  assert.equal(wouldBuildingMakeRateNegative(firstAuto.state, 'hut'), true);
  const secondAuto = tick(firstAuto.state, [], hutAutoplay);
  assert.equal(secondAuto.state.buildings.hut, 1);

  // 3 Garden Plots (2.4 food/s) and 1 Hut: 2nd Hut breaks even at exactly 0.0 food/s, so auto-buy succeeds
  const threePlots = {
    ...createInitialState(),
    resources: { food: 50, wood: 10 },
    buildings: { gardenPlot: 3, hut: 1 },
  };
  assert.equal(wouldBuildingMakeRateNegative(threePlots, 'hut'), false);
  const breakEvenAuto = tick(threePlots, [], hutAutoplay);
  assert.equal(breakEvenAuto.state.buildings.hut, 2);
  assert.equal(getResourceRates(breakEvenAuto.state).food, 0);

  // Already in a food deficit: auto-buy Hut must not worsen it, while auto-buy Garden Plot is allowed to recover
  const deficitState = {
    ...createInitialState(),
    resources: { food: 20, wood: 10 },
    buildings: { gardenPlot: 1, hut: 1 }, // 0.8 - 1.2 = -0.4 food/s
  };
  assert.equal(wouldBuildingMakeRateNegative(deficitState, 'hut'), true);
  assert.equal(wouldBuildingMakeRateNegative(deficitState, 'gardenPlot'), false);
  const recoveryRes = tick(deficitState, [], {
    buildings: { gardenPlot: true, hut: true },
    recipes: { refineFood: false },
    jobs: { woodcutter: false },
  });
  assert.equal(recoveryRes.state.buildings.gardenPlot, 2);
  assert.equal(recoveryRes.state.buildings.hut, 1);

  // Manual player purchase of Hut remains unrestricted even when it causes negative food rate
  const manualState = {
    ...createInitialState(),
    resources: { food: 50, wood: 5 },
    buildings: { gardenPlot: 0, hut: 0 },
  };
  const manualRes = tick(manualState, [{ type: 'BUY_BUILDING', buildingId: 'hut' }], hutAutoplay);
  assert.equal(manualRes.state.buildings.hut, 1);
  assert.equal(manualRes.events.length, 1);
  assert.equal(manualRes.events[0].source, 'player');
});

test('Library scales 25 * 1.15^n up to max 15, raises Science cap dynamically on the purchase tick, and handles 0-cap ETA', () => {
  assert.deepEqual(
    [0, 1, 2].map((n) => getBuildingCost('library', n).wood),
    [25, 29, 34],
  );
  const initial = createInitialState();
  assert.equal(getBuildingMaxCount(initial, 'library'), 15);
  assert.equal(getResourceCaps(initial).science, 0);
  assert.equal(getTimeToCapSeconds(initial, 'science'), null);

  const readyToBuild = {
    ...initial,
    resources: { food: 50, wood: 25, science: 0 },
    buildings: { gardenPlot: 2, hut: 1, library: 0 },
    jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
  };
  const bought = tick(readyToBuild, [{ type: 'BUY_BUILDING', buildingId: 'library' }]);
  assert.equal(bought.state.buildings.library, 1);
  assert.equal(bought.state.resources.wood, 0);
  assert.equal(getResourceCaps(bought.state).science, 200);

  // Buying a Library and assigning a Scholar in the same tick produces Science immediately without clamping to old 0 cap
  const sameTick = tick(readyToBuild, [
    { type: 'BUY_BUILDING', buildingId: 'library' },
    { type: 'ASSIGN_JOB', jobId: 'scholar', delta: 1 },
  ]);
  assert.equal(sameTick.state.buildings.library, 1);
  assert.equal(sameTick.state.jobs.scholar, 1);
  assert.equal(sameTick.state.resources.science, 0.022); // 0.4 * 1.1 / 20
  assert.ok(getTimeToCapSeconds(sameTick.state, 'science') > 0);
});

test('Scholar requires 1 Library, produces Science boosted by Library multiplier, and does not scale Food upkeep', () => {
  const noLibrary = {
    ...createInitialState(),
    resources: { food: 50, wood: 0, science: 0 },
    buildings: { gardenPlot: 2, hut: 1, library: 0 },
  };
  assert.equal(isJobUnlocked(noLibrary, 'scholar'), false);
  const rejected = tick(noLibrary, [{ type: 'ASSIGN_JOB', jobId: 'scholar', delta: 1 }]);
  assert.equal(rejected.state.jobs.scholar, 0);
  assert.deepEqual(rejected.events, []);

  const twoLibraries = {
    ...noLibrary,
    buildings: { gardenPlot: 2, hut: 1, library: 2 },
    jobs: { woodcutter: 0, scholar: 2, farmer: 0 },
  };
  assert.equal(isJobUnlocked(twoLibraries, 'scholar'), true);
  assert.deepEqual(getResourceMultipliers(twoLibraries), {
    food: 1,
    wood: 1,
    minerals: 1,
    iron: 1,
    gold: 1,
    coal: 1,
    science: 1.2,
    culture: 1,
    stamina: 1,
    furs: 1,
    ivory: 1,
    whiteStags: 1,
    beam: 1,
    slab: 1,
    plate: 1,
    steel: 1,
    gear: 1,
    scaffold: 1,
    parchment: 1,
    manuscript: 1,
    compendium: 1,
    megalith: 1,
  });

  const rates = getResourceRates(twoLibraries);
  // 2 scholars * 0.4 * 1.2 = 0.96 science/s; 2 plots (1.6) - 2 settlers (1.2) = 0.4 food/s
  assert.equal(rates.science, 0.96);
  assert.equal(rates.food, 0.4);
});

test('RESEARCH_TECH agriculture requires Library and 100 Science, unlocks Farmer, and works via autoplay', () => {
  const lockedState = {
    ...createInitialState(),
    resources: { food: 50, wood: 0, science: 150 },
    buildings: { gardenPlot: 2, hut: 1, library: 0 },
  };
  assert.equal(isTechUnlocked(lockedState, 'agriculture'), false);
  assert.equal(canResearchTech(lockedState, 'agriculture'), false);
  assert.equal(isTechResearched(lockedState, 'agriculture'), false);

  const rejectedLocked = tick(lockedState, [{ type: 'RESEARCH_TECH', techId: 'agriculture' }]);
  assert.equal(rejectedLocked.state.technologies.agriculture, false);
  assert.deepEqual(rejectedLocked.events, []);

  const poorState = {
    ...lockedState,
    resources: { food: 50, wood: 0, science: 99 },
    buildings: { gardenPlot: 2, hut: 1, library: 1 },
  };
  assert.equal(isTechUnlocked(poorState, 'agriculture'), true);
  assert.equal(canResearchTech(poorState, 'agriculture'), false);

  const readyState = {
    ...poorState,
    resources: { food: 50, wood: 0, science: 100 },
  };
  assert.equal(canResearchTech(readyState, 'agriculture'), true);
  const researched = tick(readyState, [{ type: 'RESEARCH_TECH', techId: 'agriculture' }]);
  assert.equal(researched.state.technologies.agriculture, true);
  assert.equal(researched.state.resources.science, 0);
  assert.equal(isTechResearched(researched.state, 'agriculture'), true);
  assert.equal(canResearchTech(researched.state, 'agriculture'), false);
  assert.equal(isJobUnlocked(researched.state, 'farmer'), true);
  assert.deepEqual(researched.events, [
    {
      type: 'TECH_RESEARCHED',
      techId: 'agriculture',
      cost: TECHNOLOGIES.agriculture.cost,
      source: 'player',
    },
  ]);

  // Cannot research a second time
  const repeat = tick({ ...researched.state, resources: { food: 50, wood: 0, science: 150 } }, [
    { type: 'RESEARCH_TECH', techId: 'agriculture' },
  ]);
  assert.equal(repeat.state.resources.science, 150);
  assert.deepEqual(repeat.events, []);

  // Autoplay researches Agriculture and immediately unlocks/assigns Farmer on the same tick
  const autoRes = tick(readyState, [], {
    technologies: { agriculture: true },
    jobs: { farmer: true },
  });
  assert.equal(autoRes.state.technologies.agriculture, true);
  assert.equal(autoRes.state.jobs.farmer, 2);
  assert.deepEqual(
    autoRes.events.map((e) => e.type),
    ['TECH_RESEARCHED', 'JOB_ASSIGNED'],
  );
});

test('Farmer requires Agriculture and produces 1.5 food/s per worker', () => {
  const preTech = {
    ...createInitialState(),
    resources: { food: 50, wood: 0, science: 0 },
    buildings: { gardenPlot: 0, hut: 1, library: 0 },
  };
  assert.equal(isJobUnlocked(preTech, 'farmer'), false);
  const rejected = tick(preTech, [{ type: 'ASSIGN_JOB', jobId: 'farmer', delta: 1 }]);
  assert.equal(rejected.state.jobs.farmer, 0);

  const postTech = {
    ...preTech,
    technologies: { agriculture: true },
  };
  assert.equal(isJobUnlocked(postTech, 'farmer'), true);
  const assigned = tick(postTech, [{ type: 'ASSIGN_JOB', jobId: 'farmer', delta: 1 }]);
  assert.equal(assigned.state.jobs.farmer, 1);
  // 1 farmer (+1.5) - 2 settlers (1.2) = +0.3 food/s
  assert.equal(getResourceRates(assigned.state).food, 0.3);
});

test('job autoplay assigns Farmers first to cover food deficit, round-robins remaining settlers, and lets Auto-buy Hut expand', () => {
  // 2 huts = 4 settlers (-2.4 food/s), 0 plots:
  // Farmer 1 -> -0.9 food/s (still deficit -> assign Farmer 2 -> +0.6 food/s)
  // Remaining 2 idle settlers round-robin across enabled woodcutter, scholar, farmer:
  // woodcutter=0, scholar=0, farmer=2 -> picks woodcutter (1), then scholar (1)
  const deficitState = {
    ...createInitialState(),
    resources: { food: 50, wood: 0, science: 0 },
    buildings: { gardenPlot: 0, hut: 2, library: 1 },
    technologies: { agriculture: true },
  };
  const multiAutoplay = {
    jobs: { woodcutter: true, scholar: true, farmer: true },
  };
  const balanced = tick(deficitState, [], multiAutoplay);
  assert.deepEqual(balanced.state.jobs, {
    woodcutter: 1,
    scholar: 1,
    farmer: 2,
    hunter: 0,
    miner: 0,
  });
  assert.ok(getResourceRates(balanced.state).food >= 0);

  // Even distribution when food is already positive (3 huts = 6 settlers, 4 plots = +3.2 food/s vs 3.6 upkeep -> 1 farmer covers, or with 5 plots = +4.0 food/s no deficit -> 2 each)
  const surplusState = {
    ...createInitialState(),
    resources: { food: 50, wood: 0, science: 0 },
    buildings: { gardenPlot: 5, hut: 3, library: 1 },
    technologies: { agriculture: true },
  };
  const evenSplit = tick(surplusState, [], multiAutoplay);
  assert.deepEqual(evenSplit.state.jobs, {
    woodcutter: 2,
    scholar: 2,
    farmer: 2,
    hunter: 0,
    miner: 0,
  });

  // Auto-buy Hut succeeds when Auto-assign Farmer is enabled & unlocked because the 2 new settlers cover food upkeep
  const expandState = {
    ...createInitialState(),
    resources: { food: 50, wood: 5, science: 0 },
    buildings: { gardenPlot: 0, hut: 0, library: 0 },
    technologies: { agriculture: true },
  };
  const expandAutoplay = {
    buildings: { hut: true },
    jobs: { woodcutter: true, farmer: true },
  };
  assert.equal(wouldBuildingMakeRateNegative(expandState, 'hut'), true);
  assert.equal(wouldBuildingMakeRateNegative(expandState, 'hut', expandAutoplay), false);

  const expanded = tick(expandState, [], expandAutoplay);
  assert.equal(expanded.state.buildings.hut, 1);
  assert.equal(expanded.state.jobs.farmer, 1);
  assert.equal(expanded.state.jobs.woodcutter, 1);
  // 1 farmer (+1.5) - 2 settlers (1.2) = +0.3 food/s
  assert.equal(getResourceRates(expanded.state).food, 0.3);
});

test('Barn requires Agriculture, blocks manual and autoplay purchase while locked, and unlocks on same tick as Agriculture research', () => {
  const lockedState = {
    ...createInitialState(),
    resources: { food: 50, wood: 100, science: 100 },
    buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0 },
    technologies: { agriculture: false },
  };

  assert.equal(isBuildingUnlocked(lockedState, 'barn'), false);
  assert.equal(isBuildingUnlocked(lockedState, 'hut'), true);
  assert.equal(isBuildingUnlocked(lockedState, 'unknown'), false);

  const manualRejected = tick(lockedState, [{ type: 'BUY_BUILDING', buildingId: 'barn' }]);
  assert.equal(manualRejected.state.buildings.barn, 0);
  assert.equal(manualRejected.state.resources.wood, 100);
  assert.deepEqual(manualRejected.events, []);

  const autoRejected = tick(lockedState, [], { buildings: { barn: true } });
  assert.equal(autoRejected.state.buildings.barn, 0);
  assert.equal(autoRejected.state.resources.wood, 100);
  assert.deepEqual(autoRejected.events, []);

  const unlockedSameTick = tick(lockedState, [], {
    technologies: { agriculture: true },
    buildings: { barn: true },
  });
  assert.equal(unlockedSameTick.state.technologies.agriculture, true);
  assert.equal(unlockedSameTick.state.buildings.barn, 1);
  assert.equal(unlockedSameTick.state.resources.science, 0);
  assert.equal(unlockedSameTick.state.resources.wood, 50);
  assert.deepEqual(
    unlockedSameTick.events.map((e) => e.type),
    ['TECH_RESEARCHED', 'BUILDING_PURCHASED'],
  );
});

test('Barn scales 50 * 1.75^n, expands Food (+2500) and Wood (+200) caps, and lifts other building max counts', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map((n) => getBuildingCost('barn', n).wood),
    [50, 88, 154, 268, 469, 821, 1437],
  );

  const baseState = {
    ...createInitialState(),
    technologies: { agriculture: true },
  };
  assert.equal(getBuildingMaxCount(baseState, 'hut'), 6);

  const oneBarn = {
    ...baseState,
    buildings: { ...baseState.buildings, barn: 1 },
  };
  assert.deepEqual(getResourceCaps(oneBarn), {
    food: 3500,
    wood: 400,
    minerals: 500,
    iron: 100,
    gold: 20,
    coal: 110,
    science: 0,
    culture: 0,
    stamina: 100,
    furs: Infinity,
    ivory: Infinity,
    whiteStags: Infinity,
    beam: Infinity,
    slab: Infinity,
    plate: Infinity,
    steel: Infinity,
    gear: Infinity,
    scaffold: Infinity,
    parchment: Infinity,
    manuscript: Infinity,
    compendium: Infinity,
    megalith: Infinity,
  });
  // Hut costs at n=6,7: 320, 640 -> wood cap 400 allows 7 huts
  assert.equal(getBuildingMaxCount(oneBarn, 'hut'), 7);
  // Garden Plot cost at n=40: ceil(12 * 1.15^40) = 3215 <= 3500, n=41: 3697 > 3500
  assert.equal(getBuildingMaxCount(oneBarn, 'gardenPlot'), 41);
  // Library cost at n=19: ceil(25 * 1.15^19) = 356 <= 400, n=20: 410 > 400
  assert.equal(getBuildingMaxCount(oneBarn, 'library'), 20);

  const sixBarns = {
    ...baseState,
    buildings: { ...baseState.buildings, barn: 6 },
  };
  assert.deepEqual(getResourceCaps(sixBarns), {
    food: 16000,
    wood: 1400,
    minerals: 1750,
    iron: 350,
    gold: 70,
    coal: 360,
    science: 0,
    culture: 0,
    stamina: 100,
    furs: Infinity,
    ivory: Infinity,
    whiteStags: Infinity,
    beam: Infinity,
    slab: Infinity,
    plate: Infinity,
    steel: Infinity,
    gear: Infinity,
    scaffold: Infinity,
    parchment: Infinity,
    manuscript: Infinity,
    compendium: Infinity,
    megalith: Infinity,
  });
  // Hut costs at n=8,9: 1280, 2560 -> wood cap 1400 allows 9 huts
  assert.equal(getBuildingMaxCount(sixBarns, 'hut'), 9);
});

test('Barn uses true self-expanding max count, continuous progress, and accurate max ETA', () => {
  const zeroBarns = {
    ...createInitialState(),
    resources: { food: 100, wood: 0, science: 0 },
    buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0 },
    jobs: { woodcutter: 2, scholar: 0, farmer: 0 },
    technologies: { agriculture: true },
  };
  const threeBarns = {
    ...zeroBarns,
    buildings: { ...zeroBarns.buildings, barn: 3 },
  };
  const sixBarns = {
    ...zeroBarns,
    buildings: { ...zeroBarns.buildings, barn: 6 },
  };

  assert.equal(getBuildingMaxCount(zeroBarns, 'barn'), 6);
  assert.equal(getBuildingMaxCount(threeBarns, 'barn'), 6);
  assert.equal(getBuildingMaxCount(sixBarns, 'barn'), 6);

  const beforeFirstBuy = {
    ...zeroBarns,
    resources: { food: 100, wood: 50, science: 0 },
  };
  const afterFirstBuy = {
    ...zeroBarns,
    resources: { food: 100, wood: 0, science: 0 },
    buildings: { ...zeroBarns.buildings, barn: 1 },
  };
  assert.equal(getBuildingMaxProgress(beforeFirstBuy, 'barn'), 1 / 6);
  assert.equal(getBuildingMaxProgress(afterFirstBuy, 'barn'), 1 / 6);
  assert.equal(getBuildingMaxProgress(sixBarns, 'barn'), 1);

  // Total wood for 6 Barns: 50 + 88 + 154 + 268 + 469 + 821 = 1850 wood at 0.4 wood/s = 4625s
  const estimate = getTimeToMaxBuilding(zeroBarns, 'barn');
  assert.equal(estimate.status, 'waiting');
  assert.equal(estimate.maxCount, 6);
  assert.equal(estimate.seconds, 4625);

  let sim = zeroBarns;
  const autoplay = { buildings: { barn: true } };
  while (sim.buildings.barn < 6) {
    sim = tick(sim, [], autoplay).state;
  }
  const simulatedSeconds = sim.tick / TICKS_PER_SECOND;
  assert.ok(Math.abs(estimate.seconds - simulatedSeconds) < 1);
});

test('ASSIGN_JOB supports MAX_SAFE_INTEGER deltas for assign-all and remove-all without auto-refill when disabled', () => {
  const state = {
    ...createInitialState(),
    resources: { food: 100, wood: 0, science: 0 },
    buildings: { gardenPlot: 2, hut: 3, library: 0, barn: 0 }, // 6 settlers
    jobs: { woodcutter: 2, scholar: 0, farmer: 0 },
  };

  // Assign all remaining idle settlers (4) using +Number.MAX_SAFE_INTEGER
  const assignAll = tick(state, [
    { type: 'ASSIGN_JOB', jobId: 'woodcutter', delta: Number.MAX_SAFE_INTEGER },
  ]);
  assert.equal(assignAll.state.jobs.woodcutter, 6);
  assert.equal(getIdleSettlers(assignAll.state), 0);
  assert.deepEqual(assignAll.events, [
    { type: 'JOB_ASSIGNED', jobId: 'woodcutter', delta: 4, assigned: 6, source: 'player' },
  ]);

  // Remove all settlers from woodcutter using -Number.MAX_SAFE_INTEGER with woodcutter autoplay disabled
  const removeAll = tick(
    assignAll.state,
    [{ type: 'ASSIGN_JOB', jobId: 'woodcutter', delta: -Number.MAX_SAFE_INTEGER }],
    { jobs: { woodcutter: false } },
  );
  assert.equal(removeAll.state.jobs.woodcutter, 0);
  assert.equal(getIdleSettlers(removeAll.state), 6);
  assert.deepEqual(removeAll.events, [
    { type: 'JOB_ASSIGNED', jobId: 'woodcutter', delta: -6, assigned: 0, source: 'player' },
  ]);

  // Subsequent ticks keep workers idle while autoplay for that job remains false
  const nextTick = tick(removeAll.state, [], { jobs: { woodcutter: false } });
  assert.equal(nextTick.state.jobs.woodcutter, 0);
  assert.equal(getIdleSettlers(nextTick.state), 6);
});

test('RESEARCH_TECH archery requires Library and 200 Science, unlocks Hunter and Send Hunters, and works via autoplay', () => {
  const lockedState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, science: 250 },
    buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0 },
  };
  assert.equal(isTechUnlocked(lockedState, 'archery'), false);
  assert.equal(canResearchTech(lockedState, 'archery'), false);
  assert.equal(isJobUnlocked(lockedState, 'hunter'), false);
  assert.equal(isExpeditionUnlocked(lockedState, 'sendHunters'), false);

  const rejectedLocked = tick(lockedState, [{ type: 'RESEARCH_TECH', techId: 'archery' }]);
  assert.equal(rejectedLocked.state.technologies.archery, false);
  assert.deepEqual(rejectedLocked.events, []);

  const poorState = {
    ...lockedState,
    resources: { ...lockedState.resources, science: 199 },
    buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0 },
  };
  assert.equal(isTechUnlocked(poorState, 'archery'), true);
  assert.equal(canResearchTech(poorState, 'archery'), false);

  const readyState = {
    ...poorState,
    resources: { ...poorState.resources, science: 200 },
  };
  assert.equal(canResearchTech(readyState, 'archery'), true);
  const researched = tick(readyState, [{ type: 'RESEARCH_TECH', techId: 'archery' }]);
  assert.equal(researched.state.technologies.archery, true);
  assert.equal(researched.state.resources.science, 0);
  assert.equal(isTechResearched(researched.state, 'archery'), true);
  assert.equal(isJobUnlocked(researched.state, 'hunter'), true);
  assert.equal(isExpeditionUnlocked(researched.state, 'sendHunters'), true);
  assert.deepEqual(researched.events, [
    {
      type: 'TECH_RESEARCHED',
      techId: 'archery',
      cost: TECHNOLOGIES.archery.cost,
      source: 'player',
    },
  ]);

  // Autoplay researches Archery and immediately unlocks/assigns Hunter on the same tick
  const autoRes = tick(readyState, [], {
    technologies: { archery: true },
    jobs: { hunter: true },
  });
  assert.equal(autoRes.state.technologies.archery, true);
  assert.equal(autoRes.state.jobs.hunter, 2);
  assert.deepEqual(
    autoRes.events.map((e) => e.type),
    ['TECH_RESEARCHED', 'JOB_ASSIGNED'],
  );
});

test('Hut expands Stamina cap by +50 per Hut without changing wood-based Hut max count', () => {
  const initial = createInitialState();
  assert.equal(getResourceCaps(initial).stamina, 100);
  assert.equal(getBuildingMaxCount(initial, 'hut'), 6);

  const twoHuts = {
    ...initial,
    buildings: { ...initial.buildings, hut: 2 },
  };
  assert.equal(getResourceCaps(twoHuts).stamina, 200);
  assert.equal(getBuildingMaxCount(twoHuts, 'hut'), 6);
});

test('Hunter requires Archery, produces 0.5 Stamina/s, and scales with morale', () => {
  const preTech = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 50 },
    buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0 },
  };
  assert.equal(isJobUnlocked(preTech, 'hunter'), false);
  const rejected = tick(preTech, [{ type: 'ASSIGN_JOB', jobId: 'hunter', delta: 1 }]);
  assert.equal(rejected.state.jobs.hunter, 0);

  const postTech = {
    ...preTech,
    technologies: { ...preTech.technologies, archery: true },
  };
  assert.equal(isJobUnlocked(postTech, 'hunter'), true);
  const assigned = tick(postTech, [{ type: 'ASSIGN_JOB', jobId: 'hunter', delta: 2 }]);
  assert.equal(assigned.state.jobs.hunter, 2);
  assert.equal(getResourceRates(assigned.state).stamina, 2 * JOBS.hunter.productionPerSecond.stamina);
  // 2 hunters * 0.5/s = 1.0/s -> 0.05 per tick
  assert.equal(assigned.state.resources.stamina, 0.05);

  const boosted = {
    ...assigned.state,
    resources: { ...assigned.state.resources, furs: 10, ivory: 5 },
  };
  assert.equal(getMorale(boosted), 1.2);
  assert.equal(getResourceRates(boosted).stamina, 1.2);
});

test('LAUNCH_EXPEDITION sendHunters spends 100 Stamina per click, grants deterministic fractional yields, and works via autoplay', () => {
  const base = createInitialState();
  assert.equal(isExpeditionUnlocked(base, 'sendHunters'), false);
  assert.equal(hasExpeditionOutputRoom(base, 'sendHunters'), true);
  assert.equal(canLaunchExpedition(base, 'sendHunters'), false);

  const unlockedPoor = {
    ...base,
    resources: { ...base.resources, stamina: 99 },
    technologies: { ...base.technologies, archery: true },
  };
  assert.equal(isExpeditionUnlocked(unlockedPoor, 'sendHunters'), true);
  assert.equal(canLaunchExpedition(unlockedPoor, 'sendHunters'), false);
  const rejected = tick(unlockedPoor, [{ type: 'LAUNCH_EXPEDITION', expeditionId: 'sendHunters' }]);
  assert.equal(rejected.state.resources.stamina, 99);
  assert.equal(rejected.state.resources.furs, 0);
  assert.deepEqual(rejected.events, []);

  // Even with 250 Stamina (with 3 Huts -> cap 250), one click spends exactly 100 Stamina
  const richState = {
    ...unlockedPoor,
    buildings: { ...unlockedPoor.buildings, hut: 3 },
    resources: { ...unlockedPoor.resources, food: 50, stamina: 250 },
  };
  assert.equal(canLaunchExpedition(richState, 'sendHunters'), true);
  const hunted = tick(richState, [{ type: 'LAUNCH_EXPEDITION', expeditionId: 'sendHunters' }]);
  assert.equal(hunted.state.resources.stamina, 150);
  // 3 Huts (6 settlers) consume 6 * 0.02 / 20 = 0.006 furs and 6 * 0.01 / 20 = 0.003 ivory on the same tick
  assert.equal(hunted.state.resources.furs, 29.994);
  assert.equal(hunted.state.resources.ivory, 9.997);
  assert.equal(hunted.state.resources.whiteStags, 0.05);
  assert.deepEqual(hunted.events, [
    {
      type: 'EXPEDITION_LAUNCHED',
      expeditionId: 'sendHunters',
      cost: EXPEDITIONS.sendHunters.cost,
      yields: EXPEDITIONS.sendHunters.yields,
      source: 'player',
    },
  ]);

  // Accumulating 20 hunts yields exactly 1.00 White Stag without caps
  let stagState = {
    ...unlockedPoor,
    resources: { ...unlockedPoor.resources, stamina: 100 },
  };
  for (let i = 0; i < 20; i += 1) {
    stagState = {
      ...stagState,
      resources: { ...stagState.resources, stamina: 100 },
    };
    stagState = tick(stagState, [{ type: 'LAUNCH_EXPEDITION', expeditionId: 'sendHunters' }]).state;
  }
  assert.equal(stagState.resources.whiteStags, 1);
  assert.equal(stagState.resources.furs, 600);
  assert.equal(stagState.resources.ivory, 200);

  // Autoplay sends hunters when stamina >= 100
  const autoState = {
    ...unlockedPoor,
    resources: { ...unlockedPoor.resources, stamina: 100 },
  };
  const autoRes = tick(autoState, [], { expeditions: { sendHunters: true } });
  assert.equal(autoRes.state.resources.stamina, 0);
  assert.equal(autoRes.state.resources.furs, 30);
  assert.equal(autoRes.state.resources.ivory, 10);
  assert.equal(autoRes.state.resources.whiteStags, 0.05);
  assert.equal(autoRes.events[0].source, 'autoplay');
});

test('Morale and luxury upkeep scale job output, preserve Garden Plot and food upkeep, and decay cleanly to 0', () => {
  const base = createInitialState();
  assert.equal(getMorale(base), BASE_MORALE);
  assert.deepEqual(getActiveLuxuries(base), []);

  const camp = {
    ...base,
    resources: { ...base.resources, food: 50, furs: 10, ivory: 0 },
    buildings: { gardenPlot: 2, hut: 1, library: 2, barn: 0 }, // 2 settlers
    jobs: { woodcutter: 1, scholar: 1, farmer: 0, hunter: 0 },
  };
  assert.equal(getMorale(camp), 1.1);
  assert.deepEqual(
    getActiveLuxuries(camp).map((d) => d.id),
    ['furs'],
  );

  const oneLuxuryRates = getResourceRates(camp);
  // Garden Plot (2 * 0.8 = 1.6) unaffected by morale; upkeep (2 * 0.6 = 1.2) -> +0.4 food/s
  assert.equal(oneLuxuryRates.food, 0.4);
  // Woodcutter: 0.2 * 1.1 = 0.22
  assert.equal(oneLuxuryRates.wood, 0.22);
  // Scholar: 0.4 * 1.1 (morale) * 1.2 (2 libraries) = 0.528
  assert.equal(oneLuxuryRates.science, 0.528);
  // Luxury decay: Furs = -2 * 0.02 = -0.04/s; Ivory is 0 so no negative rate
  assert.equal(oneLuxuryRates.furs, -0.04);
  assert.equal(oneLuxuryRates.ivory, 0);

  // Both luxuries active -> 1.2 morale
  const bothLuxuries = {
    ...camp,
    resources: { ...camp.resources, furs: 0.002, ivory: 0.001 },
  };
  assert.equal(getMorale(bothLuxuries), 1.2);
  const bothRates = getResourceRates(bothLuxuries);
  assert.equal(bothRates.wood, 0.24);
  assert.equal(bothRates.science, 0.576);
  assert.equal(bothRates.furs, -0.04);
  assert.equal(bothRates.ivory, -0.02);

  // 1 tick decays furs by 0.002 and ivory by 0.001 -> both clamp cleanly at 0 and morale resets to 1.0
  const afterDecay = tick(bothLuxuries).state;
  assert.equal(afterDecay.resources.furs, 0);
  assert.equal(afterDecay.resources.ivory, 0);
  assert.equal(getMorale(afterDecay), 1);
  assert.equal(getResourceRates(afterDecay).furs, 0);
  assert.equal(getResourceRates(afterDecay).ivory, 0);
});

test('wouldBuildingMakeRateNegative ignores luxury decay so Auto-buy Hut still expands with stocked luxuries', () => {
  const state = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 50, wood: 5, furs: 30, ivory: 10 },
    buildings: { gardenPlot: 2, hut: 0, library: 0, barn: 0 },
  };

  assert.equal(wouldBuildingMakeRateNegative(state, 'hut'), false);
  const res = tick(state, [], {
    buildings: { hut: true },
    jobs: { woodcutter: true },
  });
  assert.equal(res.state.buildings.hut, 1);
  assert.equal(res.state.jobs.woodcutter, 2);
});

test('fastForward handles zero, negative, and invalid ticks without mutating input state', () => {
  const initial = createInitialState();
  const snapshot = structuredClone(initial);

  for (const invalid of [0, -10, NaN, Infinity, null, '10']) {
    const res = fastForward(initial, invalid, { buildings: { gardenPlot: true } });
    assert.deepEqual(res.state, initial);
    assert.equal(res.ticksSimulated, 0);
    assert.deepEqual(res.summary, {
      buildings: {},
      technologies: [],
      upgrades: [],
      jobs: {},
      recipes: {},
      expeditions: {},
    });
  }
  assert.deepEqual(initial, snapshot);
});

test('fastForward matches tick-by-tick simulation for linear growth and staggered luxury decay', () => {
  const start = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 50, furs: 12, ivory: 10 },
    buildings: { gardenPlot: 2, hut: 1, library: 2, barn: 0 },
    jobs: { woodcutter: 1, scholar: 1, farmer: 0, hunter: 0 },
  };

  let ref = start;
  const totalTicks = 20_000;
  for (let i = 0; i < totalTicks; i += 1) {
    ref = tick(ref).state;
  }

  const ff = fastForward(start, totalTicks);
  assert.equal(ff.ticksSimulated, totalTicks);
  assert.equal(ff.state.tick, ref.tick);
  assert.deepEqual(ff.state.buildings, ref.buildings);
  assert.deepEqual(ff.state.jobs, ref.jobs);
  assert.deepEqual(ff.state.technologies, ref.technologies);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-4,
      `resource ${r} mismatch: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});

test('fastForward matches tick-by-tick simulation across full autoplay progression', () => {
  const start = createInitialState();
  const autoplay = {
    buildings: { gardenPlot: true, hut: true, library: true, barn: true },
    recipes: { refineFood: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, hunter: true },
    technologies: { agriculture: true, archery: true },
    expeditions: { sendHunters: false },
  };

  let ref = start;
  const totalTicks = 12_000;
  for (let i = 0; i < totalTicks; i += 1) {
    ref = tick(ref, [], autoplay).state;
  }

  const ff = fastForward(start, totalTicks, autoplay);
  assert.equal(ff.ticksSimulated, totalTicks);
  assert.equal(ff.state.tick, ref.tick);
  assert.deepEqual(ff.state.buildings, ref.buildings);
  assert.deepEqual(ff.state.jobs, ref.jobs);
  assert.deepEqual(ff.state.technologies, ref.technologies);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-3,
      `resource ${r} mismatch: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
  assert.ok(ff.summary.buildings.gardenPlot >= 1);
  assert.ok(ff.summary.buildings.hut >= 1);
  assert.ok(ff.summary.technologies.includes('agriculture'));
});

test('fastForward Case I accelerates constant-morale repeatable expeditions accurately', () => {
  // 2 Huts (4 settlers): 2 Hunters (+1.0 stamina/s -> ~1 hunt/100s = 2000 ticks),
  // 2 Farmers (+3.0 food/s - 2.4 = +0.6 food/s). Furs/Ivory net positive!
  const start = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 100, furs: 30, ivory: 10 },
    buildings: { gardenPlot: 2, hut: 2, library: 1, barn: 0 },
    jobs: { woodcutter: 0, scholar: 0, farmer: 2, hunter: 2 },
    technologies: { agriculture: true, archery: true },
  };
  const autoplay = {
    ...createDefaultAutoplay(),
    expeditions: { sendHunters: true },
  };

  let ref = start;
  let refHunts = 0;
  const totalTicks = 60_000;
  for (let i = 0; i < totalTicks; i += 1) {
    const res = tick(ref, [], autoplay);
    ref = res.state;
    for (const ev of res.events) {
      if (ev.type === 'EXPEDITION_LAUNCHED') refHunts += 1;
    }
  }

  const ff = fastForward(start, totalTicks, autoplay);
  assert.equal(ff.state.tick, ref.tick);
  assert.equal(ff.summary.expeditions.sendHunters, refHunts);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-3,
      `resource ${r} mismatch: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});

test('fastForward Case II accelerates oscillating-luxury expedition cycles accurately', () => {
  // 6 Huts (12 settlers): 12 * 0.02 = 0.24 furs/s drain; 1 Hunter (+0.5 stamina/s -> 1 hunt / 200s -> 0.15 furs/s avg).
  // So furs & ivory drain completely to 0 between hunts, oscillating morale between 1.2 and 1.0!
  const start = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 500 },
    buildings: { gardenPlot: 15, hut: 6, library: 1, barn: 0 },
    jobs: { woodcutter: 0, scholar: 0, farmer: 10, hunter: 2 },
    technologies: { agriculture: true, archery: true },
  };
  const autoplay = {
    ...createDefaultAutoplay(),
    expeditions: { sendHunters: true },
  };

  let ref = start;
  let refHunts = 0;
  const totalTicks = 60_000;
  for (let i = 0; i < totalTicks; i += 1) {
    const res = tick(ref, [], autoplay);
    ref = res.state;
    for (const ev of res.events) {
      if (ev.type === 'EXPEDITION_LAUNCHED') refHunts += 1;
    }
  }

  const ff = fastForward(start, totalTicks, autoplay);
  assert.equal(ff.state.tick, ref.tick);
  assert.ok(Math.abs((ff.summary.expeditions.sendHunters ?? 0) - refHunts) <= 1);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-2,
      `resource ${r} mismatch: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});

test('fastForward simulates 365 days at 100x speed with all autoplay enabled quickly and cleanly', () => {
  const start = createInitialState();
  const autoplay = createDefaultAutoplay(true);

  const oneYearAt100xTicks = 365 * 86400 * TICKS_PER_SECOND * 100;
  const t0 = performance.now();
  const ff = fastForward(start, oneYearAt100xTicks, autoplay);
  const elapsedMs = performance.now() - t0;

  assert.equal(ff.ticksSimulated, oneYearAt100xTicks);
  assert.equal(ff.state.tick, oneYearAt100xTicks);
  assert.ok(elapsedMs < 5000, `expected < 5000ms, took ${elapsedMs.toFixed(1)}ms`);
  assert.equal(ff.state.technologies.agriculture, true);
  assert.equal(ff.state.technologies.archery, true);
  assert.equal(ff.state.technologies.animalHusbandry, true);
  assert.ok(ff.state.buildings.pasture >= 1);
  assert.ok(ff.state.buildings.stagPasture >= 1);
  assert.equal(ff.state.technologies.mining, true);
  assert.ok(ff.state.buildings.mine >= 1);
  assert.ok(ff.state.resources.minerals > 0);
  assert.equal(ff.state.technologies.metalWorking, true);
  assert.ok(ff.state.buildings.smelter >= 1);
  assert.ok(ff.state.resources.iron > 0);
  assert.equal(ff.state.technologies.mathematics, true);
  assert.ok(ff.state.buildings.academy >= 1);
  assert.equal(ff.state.technologies.construction, true);
  assert.ok(ff.state.buildings.logHouse >= 1);
  assert.ok(ff.state.buildings.lumberMill >= 1);
  assert.ok(ff.state.buildings.workshop >= 1);
  assert.ok(ff.state.buildings.warehouse >= 1);
  assert.equal(ff.state.technologies.writing, true);
  assert.ok(ff.state.buildings.amphitheatre >= 1);
  assert.equal(ff.state.technologies.currency, true);
  assert.ok(ff.state.buildings.tradepost >= 1);
  assert.equal(ff.state.technologies.philosophy, true);
  assert.ok(ff.state.buildings.temple >= 1);
  assert.ok(ff.state.resources.compendium > 0);
  assert.equal(ff.state.technologies.engineering, true);
  assert.ok(ff.state.buildings.aqueduct >= 1);
  assert.equal(ff.state.technologies.machinery, true);
  assert.ok(ff.state.resources.coal >= 0);
  assert.ok(ff.state.resources.steel > 0 || ff.state.resources.gear > 0);
  assert.ok(Object.values(ff.state.upgrades).every((purchased) => purchased === true));
  assert.ok(ff.summary.expeditions.sendHunters > 1_000_000);
  assert.ok(Number.isFinite(ff.state.resources.whiteStags) && ff.state.resources.whiteStags >= 0);
  assert.ok(Number.isFinite(ff.state.resources.furs) && ff.state.resources.furs >= 0);
});

test('autoplay rebalances enabled jobs when zero idle settlers exist and is idempotent', () => {
  const state = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 100 },
    buildings: { gardenPlot: 4, hut: 2, library: 1, barn: 0 }, // 4 settlers
    jobs: { woodcutter: 4, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
  };
  const autoplay = {
    jobs: { woodcutter: true, scholar: true },
  };

  assert.deepEqual(computeAutoplayJobTargets(state, autoplay), {
    woodcutter: 2,
    scholar: 2,
    farmer: 0,
    hunter: 0,
    miner: 0,
  });

  const first = tick(state, [], autoplay);
  assert.deepEqual(first.state.jobs, {
    woodcutter: 2,
    scholar: 2,
    farmer: 0,
    hunter: 0,
    miner: 0,
  });
  assert.deepEqual(first.events, [
    { type: 'JOB_ASSIGNED', jobId: 'woodcutter', delta: -2, assigned: 2, source: 'autoplay' },
    { type: 'JOB_ASSIGNED', jobId: 'scholar', delta: 2, assigned: 2, source: 'autoplay' },
  ]);

  const second = tick(first.state, [], autoplay);
  assert.deepEqual(second.state.jobs, first.state.jobs);
  assert.deepEqual(second.events, []);
});

test('autoplay rebalances with farmer priority on tech unlock and returns to equal split as plots increase', () => {
  // 3 huts = 6 settlers (-3.6 food/s), 0 plots, 1 library, 100 science
  const preTech = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 100, science: 100 },
    buildings: { gardenPlot: 0, hut: 3, library: 1, barn: 0 },
    jobs: { woodcutter: 3, scholar: 3, farmer: 0, hunter: 0, miner: 0 },
  };
  const autoplay = {
    technologies: { agriculture: true },
    jobs: { woodcutter: true, scholar: true, farmer: true },
  };

  // Researches Agriculture and shifts existing workers so 3 Farmers cover -3.6 food/s (6 settlers -> 0.98 morale, 3*1.5*0.98 - 3.6 = +0.81/s)
  const afterUnlock = tick(preTech, [], autoplay);
  assert.equal(afterUnlock.state.technologies.agriculture, true);
  assert.deepEqual(afterUnlock.state.jobs, {
    woodcutter: 2,
    scholar: 1,
    farmer: 3,
    hunter: 0,
    miner: 0,
  });
  assert.equal(getResourceRates(afterUnlock.state).food, 0.81);

  // With 3 Garden Plots (+2.4 food/s), only 1 Farmer is required so all 3 enabled jobs split 2/2/2
  const withPlots = {
    ...afterUnlock.state,
    buildings: { ...afterUnlock.state.buildings, gardenPlot: 3 },
  };
  const recovered = tick(withPlots, [], autoplay);
  assert.deepEqual(recovered.state.jobs, {
    woodcutter: 2,
    scholar: 2,
    farmer: 2,
    hunter: 0,
    miner: 0,
  });
});

test('autoplay preserves disabled jobs during rebalancing and caps farmers to the enabled pool', () => {
  // 3 huts = 6 settlers, 5 garden plots (+4.0 food/s - 3.6 = +0.4/s), scholar disabled
  const positiveState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 100 },
    buildings: { gardenPlot: 5, hut: 3, library: 1, barn: 0 },
    jobs: { woodcutter: 4, scholar: 2, farmer: 0, hunter: 0, miner: 0 },
    technologies: { agriculture: true },
  };
  const autoplay = {
    jobs: { woodcutter: true, scholar: false, farmer: true },
  };

  const rebalanced = tick(positiveState, [], autoplay);
  assert.deepEqual(rebalanced.state.jobs, {
    woodcutter: 2,
    scholar: 2,
    farmer: 2,
    hunter: 0,
    miner: 0,
  });

  // Extreme deficit where total enabled pool (2) < needed farmers (6 huts = 12 settlers -> -7.2 food/s -> needs 5 farmers):
  // disabled jobs (scholar=6, hunter=4) stay untouched and pool (2) goes completely to farmer.
  const deficitState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 100 },
    buildings: { gardenPlot: 0, hut: 6, library: 1, barn: 0 },
    jobs: { woodcutter: 2, scholar: 6, farmer: 0, hunter: 4, miner: 0 },
    technologies: { agriculture: true, archery: true },
  };
  const capped = tick(deficitState, [], autoplay);
  assert.deepEqual(capped.state.jobs, {
    woodcutter: 0,
    scholar: 6,
    farmer: 2,
    hunter: 4,
    miner: 0,
  });
});

test('morale decay triggers farmer rebalance in both tick() and fastForward()', () => {
  // 5 huts = 10 settlers (-6.0 food/s, -10% crowding penalty), 2 plots (+1.6 food/s -> base deficit -4.4 food/s)
  // With furs + ivory stocked (morale 1.1), 1 farmer produces 1.65/s -> 3 farmers = +4.95/s (>= 4.4)
  // When luxuries run out (morale 0.9), 1 farmer produces 1.35/s -> 4 farmers needed (+5.4/s >= 4.4)
  const start = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 200, furs: 0.4, ivory: 0.2 },
    buildings: { ...createInitialState().buildings, gardenPlot: 2, hut: 5, library: 1, barn: 0 },
    jobs: { woodcutter: 4, scholar: 3, farmer: 3, hunter: 0, miner: 0 },
    technologies: { ...createInitialState().technologies, agriculture: true },
  };
  const autoplay = {
    jobs: { woodcutter: true, scholar: true, farmer: true },
  };

  assert.deepEqual(computeAutoplayJobTargets(start, autoplay), {
    woodcutter: 4,
    scholar: 3,
    farmer: 3,
    hunter: 0,
    miner: 0,
  });

  let ref = start;
  const totalTicks = 100; // 5s; luxuries run out after 2s (40 ticks)
  for (let i = 0; i < totalTicks; i += 1) {
    ref = tick(ref, [], autoplay).state;
  }

  assert.deepEqual(ref.jobs, {
    woodcutter: 3,
    scholar: 3,
    farmer: 4,
    hunter: 0,
    miner: 0,
  });

  const ff = fastForward(start, totalTicks, autoplay);
  assert.equal(ff.ticksSimulated, totalTicks);
  assert.equal(ff.state.tick, ref.tick);
  assert.deepEqual(ff.state.jobs, ref.jobs);
  assert.ok(Math.abs(ff.state.resources.food - ref.resources.food) <= 1e-4);
  assert.equal(ff.summary.jobs.farmer, 1);
  assert.equal(ff.summary.jobs.woodcutter, -1);
});

test('wouldBuildingMakeRateNegative accounts for rebalancing existing enabled workers into farmers', () => {
  // 2 huts = 4 settlers (-2.4 food/s), 0 plots, all 4 settlers currently woodcutters (0 idle)
  // Buying a 3rd hut -> 6 settlers (-3.6 food/s); rebalancing shifts 3 of the enabled woodcutters into farmers (+4.5 - 3.6 = +0.9 >= 0)
  const state = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 100, wood: 20 },
    buildings: { gardenPlot: 0, hut: 2, library: 0, barn: 0 },
    jobs: { woodcutter: 4, scholar: 0, farmer: 0, hunter: 0 },
    technologies: { agriculture: true },
  };

  assert.equal(
    wouldBuildingMakeRateNegative(state, 'hut', { jobs: { woodcutter: true, farmer: true } }),
    false,
  );
  assert.equal(
    wouldBuildingMakeRateNegative(state, 'hut', { jobs: { woodcutter: true, farmer: false } }),
    true,
  );
});

test('createDefaultAutoplay supports defaultEnabled boolean and getAutoplaySummary summarizes all sections', () => {
  const allOff = createDefaultAutoplay();
  const explicitOff = createDefaultAutoplay(false);
  const allOn = createDefaultAutoplay(true);

  assert.deepEqual(explicitOff, allOff);
  const expectedTotal =
    Object.keys(BUILDINGS).length +
    Object.values(BUILDINGS).filter((def) => def.toggleable === true).length +
    Object.keys(RECIPES).length +
    Object.keys(JOBS).length +
    Object.keys(TECHNOLOGIES).length +
    Object.keys(UPGRADES).length +
    Object.keys(EXPEDITIONS).length;

  for (const section of [
    allOn.buildings,
    allOn.activeBuildings,
    allOn.recipes,
    allOn.jobs,
    allOn.technologies,
    allOn.upgrades,
    allOn.expeditions,
  ]) {
    assert.ok(Object.values(section).every((v) => v === true));
  }

  assert.deepEqual(getAutoplaySummary(null), {
    total: expectedTotal,
    enabled: 0,
    anyEnabled: false,
    allEnabled: false,
    partial: false,
  });

  assert.deepEqual(getAutoplaySummary(allOff), {
    total: expectedTotal,
    enabled: 0,
    anyEnabled: false,
    allEnabled: false,
    partial: false,
  });

  assert.deepEqual(getAutoplaySummary(allOn), {
    total: expectedTotal,
    enabled: expectedTotal,
    anyEnabled: true,
    allEnabled: true,
    partial: false,
  });

  // Partial config missing other sections should report partial, never allEnabled
  assert.deepEqual(getAutoplaySummary({ buildings: { gardenPlot: true, hut: false } }), {
    total: expectedTotal,
    enabled: 1,
    anyEnabled: true,
    allEnabled: false,
    partial: true,
  });
});

test('getGameClock derives deterministic calendar dates, season rollovers, and elapsed seconds from tick', () => {
  assert.deepEqual(getGameClock(createInitialState()), {
    tick: 0,
    elapsedSeconds: 0,
    totalDays: 0,
    year: 1,
    seasonId: 'spring',
    seasonName: 'Spring',
    seasonShortName: 'Spr',
    dayOfSeason: 1,
    dayOfYear: 1,
  });

  // 40 ticks = 2 seconds = 1 game day (tick 39 is still Day 1, tick 40 is Day 2)
  assert.equal(getGameClock({ tick: 39 }).dayOfSeason, 1);
  assert.equal(getGameClock({ tick: 40 }).dayOfSeason, 2);
  assert.equal(getGameClock({ tick: 40 }).elapsedSeconds, 2);

  // Season rollovers (90 days/season * 40 ticks/day = 3600 ticks/season)
  assert.deepEqual(getGameClock({ tick: 3599 }), {
    tick: 3599,
    elapsedSeconds: 3599 / 20,
    totalDays: 89,
    year: 1,
    seasonId: 'spring',
    seasonName: 'Spring',
    seasonShortName: 'Spr',
    dayOfSeason: 90,
    dayOfYear: 90,
  });

  assert.deepEqual(getGameClock({ tick: 3600 }), {
    tick: 3600,
    elapsedSeconds: 180,
    totalDays: 90,
    year: 1,
    seasonId: 'summer',
    seasonName: 'Summer',
    seasonShortName: 'Sum',
    dayOfSeason: 1,
    dayOfYear: 91,
  });

  assert.equal(getGameClock({ tick: 7200 }).seasonId, 'autumn');
  assert.equal(getGameClock({ tick: 10800 }).seasonId, 'winter');

  // Year rollover (360 days * 40 ticks/day = 14400 ticks/year)
  assert.deepEqual(getGameClock({ tick: 14400 }), {
    tick: 14400,
    elapsedSeconds: 720,
    totalDays: 360,
    year: 2,
    seasonId: 'spring',
    seasonName: 'Spring',
    seasonShortName: 'Spr',
    dayOfSeason: 1,
    dayOfYear: 1,
  });

  // Invalid / negative / missing ticks clamp safely to tick 0
  for (const badState of [null, undefined, {}, { tick: -5 }, { tick: NaN }, { tick: Infinity }]) {
    assert.equal(getGameClock(badState).tick, 0);
    assert.equal(getGameClock(badState).year, 1);
    assert.equal(getGameClock(badState).seasonId, 'spring');
    assert.equal(getGameClock(badState).dayOfSeason, 1);
  }
});

test('simulation read helpers match bit-for-bit with and without precomputed derived values', () => {
  const base = createInitialState();
  const state = {
    ...base,
    tick: 4200,
    resources: {
      ...base.resources,
      food: 450,
      wood: 120,
      minerals: 50,
      iron: 10,
      science: 150,
      stamina: 80,
      furs: 15,
      ivory: 0,
      whiteStags: 0.25,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 8,
      hut: 3,
      library: 2,
      barn: 1,
      pasture: 2,
      stagPasture: 1,
      mine: 1,
      smelter: 1,
    },
    activeBuildings: {
      smelter: 1,
    },
    jobs: {
      woodcutter: 1,
      scholar: 1,
      farmer: 1,
      hunter: 1,
      miner: 1,
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      archery: true,
      animalHusbandry: true,
      mining: true,
      metalWorking: true,
    },
  };

  const caps = getResourceCaps(state);
  const morale = getMorale(state);
  const multipliers = getResourceMultipliers(state);
  const population = getPopulation(state);
  const rates = getResourceRates(state, { morale, multipliers, population });
  const derived = { caps, rates, morale, multipliers, population };

  assert.deepEqual(rates, getResourceRates(state));

  for (const resourceId of Object.keys(RESOURCES)) {
    assert.equal(
      getTimeToCapSeconds(state, resourceId, derived),
      getTimeToCapSeconds(state, resourceId),
    );
    assert.equal(
      getTimeToEmptySeconds(state, resourceId, derived),
      getTimeToEmptySeconds(state, resourceId),
    );
  }

  for (const recipeId of Object.keys(RECIPES)) {
    assert.equal(hasRecipeOutputRoom(state, recipeId, derived), hasRecipeOutputRoom(state, recipeId));
    assert.deepEqual(
      getTimeToAfford(state, RECIPES[recipeId].inputs, derived),
      getTimeToAfford(state, RECIPES[recipeId].inputs),
    );
  }

  for (const expeditionId of Object.keys(EXPEDITIONS)) {
    assert.equal(
      hasExpeditionOutputRoom(state, expeditionId, derived),
      hasExpeditionOutputRoom(state, expeditionId),
    );
    assert.deepEqual(
      getTimeToAfford(state, EXPEDITIONS[expeditionId].cost, derived),
      getTimeToAfford(state, EXPEDITIONS[expeditionId].cost),
    );
  }

  for (const buildingId of Object.keys(BUILDINGS)) {
    const owned = state.buildings[buildingId];
    const nextCost = getBuildingCost(buildingId, owned);
    const maxCount = getBuildingMaxCount(state, buildingId, derived);
    assert.equal(maxCount, getBuildingMaxCount(state, buildingId));
    assert.deepEqual(
      getTimeToAfford(state, nextCost, derived),
      getTimeToAfford(state, nextCost),
    );
    assert.deepEqual(
      getTimeToMaxBuilding(state, buildingId, derived),
      getTimeToMaxBuilding(state, buildingId),
    );
    assert.equal(
      getBuildingMaxProgress(state, buildingId, {
        caps,
        maxCount,
        nextProgress: getCostProgress(state, nextCost),
      }),
      getBuildingMaxProgress(state, buildingId),
    );
  }
});

test('Mining requires Agriculture and 400 Science, unlocks Mine, and keeps Miner locked until a Mine is built', () => {
  const withoutAgri = {
    ...createInitialState(),
    resources: { food: 100, wood: 200, science: 500 },
    buildings: { gardenPlot: 2, hut: 1, library: 3, barn: 0, mine: 0 },
  };
  assert.equal(isTechUnlocked(withoutAgri, 'mining'), false);
  assert.equal(canResearchTech(withoutAgri, 'mining'), false);
  assert.equal(isBuildingUnlocked(withoutAgri, 'mine'), false);
  assert.equal(isJobUnlocked(withoutAgri, 'miner'), false);

  const blocked = tick(withoutAgri, [{ type: 'RESEARCH_TECH', techId: 'mining' }]);
  assert.equal(blocked.state.technologies.mining, false);
  assert.deepEqual(blocked.events, []);

  const withAgriPoor = {
    ...withoutAgri,
    resources: { food: 100, wood: 200, science: 399 },
    technologies: { agriculture: true, archery: false, mining: false },
  };
  assert.equal(isTechUnlocked(withAgriPoor, 'mining'), true);
  assert.equal(canResearchTech(withAgriPoor, 'mining'), false);

  const withAgriReady = {
    ...withAgriPoor,
    resources: { food: 100, wood: 200, science: 400 },
  };
  assert.equal(canResearchTech(withAgriReady, 'mining'), true);
  const researched = tick(withAgriReady, [{ type: 'RESEARCH_TECH', techId: 'mining' }]);
  assert.equal(researched.state.technologies.mining, true);
  assert.equal(researched.state.resources.science, 0);
  assert.equal(isBuildingUnlocked(researched.state, 'mine'), true);
  assert.equal(isJobUnlocked(researched.state, 'miner'), false);
  assert.deepEqual(researched.events, [
    {
      type: 'TECH_RESEARCHED',
      techId: 'mining',
      cost: TECHNOLOGIES.mining.cost,
      source: 'player',
    },
  ]);

  const blockedMiner = tick(researched.state, [{ type: 'ASSIGN_JOB', jobId: 'miner', delta: 1 }]);
  assert.equal(blockedMiner.state.jobs.miner, 0);
  assert.deepEqual(blockedMiner.events, []);
});

test('Mine scales 100 * 1.15^n, acts as a pure +20% minerals multiplier, unlocks Miner, and Barn adds +250 mineral cap', () => {
  assert.deepEqual(
    [0, 1, 2, 5].map((n) => getBuildingCost('mine', n).wood),
    [100, Math.ceil(100 * 1.15), Math.ceil(100 * Math.pow(1.15, 2)), Math.ceil(100 * Math.pow(1.15, 5))],
  );
  assert.equal(BUILDINGS.mine.productionPerSecond, undefined);

  const baseMining = {
    ...createInitialState(),
    resources: { food: 100, wood: 150, minerals: 0 },
    buildings: { gardenPlot: 2, hut: 1, library: 2, barn: 1, mine: 0 },
    technologies: { agriculture: true, mining: true },
  };

  assert.equal(getResourceCaps(baseMining).minerals, 500);

  const boughtMine = tick(baseMining, [{ type: 'BUY_BUILDING', buildingId: 'mine' }]);
  assert.equal(boughtMine.state.buildings.mine, 1);
  assert.equal(boughtMine.state.resources.wood, 50);
  assert.equal(boughtMine.state.resources.minerals, 0);
  assert.equal(isJobUnlocked(boughtMine.state, 'miner'), true);

  const withMinerAndTwoMines = {
    ...boughtMine.state,
    resources: { ...boughtMine.state.resources, furs: 10, ivory: 10 },
    buildings: { ...boughtMine.state.buildings, mine: 2 },
    jobs: { ...boughtMine.state.jobs, miner: 1 },
  };
  assert.equal(getResourceMultipliers(withMinerAndTwoMines).minerals, 1.4);
  // 1 miner (0.5/s) * 1.2 morale * 1.4 mine multiplier = 0.84 Minerals/s
  assert.equal(getResourceRates(withMinerAndTwoMines).minerals, 0.84);

  const stepped = tick(withMinerAndTwoMines);
  assert.equal(stepped.state.resources.minerals, 0.042);
});

test('autoplay and fastForward match tick-by-tick through Mining research, Mine construction, and Miner assignment', () => {
  const start = {
    ...createInitialState(),
    resources: { food: 300, wood: 150, science: 400, minerals: 0 },
    buildings: { gardenPlot: 6, hut: 2, library: 2, barn: 1, mine: 0 },
    jobs: { woodcutter: 2, scholar: 1, farmer: 1, hunter: 0, miner: 0 },
    technologies: { agriculture: true, archery: false, mining: false },
  };
  const autoplay = {
    buildings: { mine: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, miner: true },
    technologies: { mining: true },
  };

  let ref = start;
  const totalTicks = 4_000;
  for (let i = 0; i < totalTicks; i += 1) {
    ref = tick(ref, [], autoplay).state;
  }

  const ff = fastForward(start, totalTicks, autoplay);
  assert.equal(ff.state.tick, ref.tick);
  assert.deepEqual(ff.state.technologies, ref.technologies);
  assert.deepEqual(ff.state.buildings, ref.buildings);
  assert.deepEqual(ff.state.jobs, ref.jobs);
  assert.equal(ff.state.technologies.mining, true);
  assert.ok(ff.state.buildings.mine >= 1);
  assert.ok(ff.state.jobs.miner >= 1);
  assert.ok(ff.state.resources.minerals > 0);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-3,
      `resource ${r} mismatch: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});

test('Metal Working requires Mining + 800 Science, unlocks Smelter and Iron, and Barn adds +50 Iron cap', () => {
  const withoutMining = {
    ...createInitialState(),
    resources: { food: 100, wood: 100, minerals: 300, science: 900 },
    buildings: { gardenPlot: 2, hut: 1, library: 5, barn: 1, mine: 1, smelter: 0 },
    technologies: { agriculture: true, archery: false, mining: false, metalWorking: false },
  };
  assert.equal(isTechUnlocked(withoutMining, 'metalWorking'), false);
  assert.equal(canResearchTech(withoutMining, 'metalWorking'), false);
  assert.equal(isBuildingUnlocked(withoutMining, 'smelter'), false);

  const blocked = tick(withoutMining, [{ type: 'RESEARCH_TECH', techId: 'metalWorking' }]);
  assert.equal(blocked.state.technologies.metalWorking, false);
  assert.deepEqual(blocked.events, []);

  const withMiningPoor = {
    ...withoutMining,
    resources: { ...withoutMining.resources, science: 799 },
    technologies: { ...withoutMining.technologies, mining: true },
  };
  assert.equal(isTechUnlocked(withMiningPoor, 'metalWorking'), true);
  assert.equal(canResearchTech(withMiningPoor, 'metalWorking'), false);

  const withMiningReady = {
    ...withMiningPoor,
    resources: { ...withMiningPoor.resources, science: 800 },
  };
  assert.equal(canResearchTech(withMiningReady, 'metalWorking'), true);
  const researched = tick(withMiningReady, [{ type: 'RESEARCH_TECH', techId: 'metalWorking' }]);
  assert.equal(researched.state.technologies.metalWorking, true);
  assert.equal(researched.state.resources.science, 0);
  assert.equal(isBuildingUnlocked(researched.state, 'smelter'), true);
  assert.equal(getResourceCaps(researched.state).iron, 100);
  assert.equal(isToggleableBuilding('smelter'), true);
  assert.equal(isToggleableBuilding('mine'), false);
  assert.deepEqual(researched.events, [
    {
      type: 'TECH_RESEARCHED',
      techId: 'metalWorking',
      cost: TECHNOLOGIES.metalWorking.cost,
      source: 'player',
    },
  ]);

  assert.deepEqual(
    [0, 1, 2].map((n) => getBuildingCost('smelter', n).minerals),
    [200, Math.ceil(200 * 1.15), Math.ceil(200 * Math.pow(1.15, 2))],
  );

  // Buying a Smelter starts with activeBuildings.smelter = 0
  const bought = tick(researched.state, [{ type: 'BUY_BUILDING', buildingId: 'smelter' }]);
  assert.equal(bought.state.buildings.smelter, 1);
  assert.equal(bought.state.activeBuildings.smelter, 0);
  assert.equal(bought.state.resources.minerals, 100);
});

test('SET_BUILDING_ACTIVE toggles Smelters within 0..owned and converts Wood + Minerals into Iron', () => {
  const base = {
    ...createInitialState(),
    resources: { food: 100, wood: 50, minerals: 50, iron: 0 },
    buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0, mine: 0, smelter: 2 },
    activeBuildings: { smelter: 0 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: true },
  };

  // Clamps high delta to owned (2) and negative delta to 0
  const turnedOn = tick(base, [{ type: 'SET_BUILDING_ACTIVE', buildingId: 'smelter', delta: 99 }]);
  assert.equal(turnedOn.state.activeBuildings.smelter, 2);
  assert.deepEqual(turnedOn.events, [
    {
      type: 'BUILDING_TOGGLED',
      buildingId: 'smelter',
      delta: 2,
      active: 2,
      owned: 2,
      source: 'player',
    },
  ]);
  // 2 active smelters: -0.2 wood/s (-0.01/tick), -0.4 minerals/s (-0.02/tick), +0.1 iron/s (+0.005/tick)
  assert.equal(turnedOn.state.resources.wood, 49.99);
  assert.equal(turnedOn.state.resources.minerals, 49.98);
  assert.equal(turnedOn.state.resources.iron, 0.005);

  const rates = getResourceRates(turnedOn.state);
  assert.equal(rates.wood, -0.2);
  assert.equal(rates.minerals, -0.4);
  assert.equal(rates.iron, 0.1);

  const turnedOffOne = tick(turnedOn.state, [{ type: 'SET_BUILDING_ACTIVE', buildingId: 'smelter', delta: -1 }]);
  assert.equal(turnedOffOne.state.activeBuildings.smelter, 1);
  assert.deepEqual(turnedOffOne.events, [
    {
      type: 'BUILDING_TOGGLED',
      buildingId: 'smelter',
      delta: -1,
      active: 1,
      owned: 2,
      source: 'player',
    },
  ]);

  // Rejects non-toggleable buildings and zero-change deltas
  const ignored = tick(turnedOffOne.state, [
    { type: 'SET_BUILDING_ACTIVE', buildingId: 'mine', delta: 1 },
    { type: 'SET_BUILDING_ACTIVE', buildingId: 'smelter', delta: 0 },
  ]);
  assert.deepEqual(ignored.events, []);
});

test('Smelter pauses at Iron storage cap without turning off and resumes when cap expands', () => {
  const fullIron = {
    ...createInitialState(),
    resources: { food: 100, wood: 50, minerals: 50, iron: 50 },
    buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0, mine: 0, smelter: 2 },
    activeBuildings: { smelter: 2 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: true },
  };

  assert.equal(hasBuildingOutputRoom(fullIron, 'smelter'), false);
  const pausedRates = getResourceRates(fullIron);
  assert.equal(pausedRates.wood, 0);
  assert.equal(pausedRates.minerals, 0);
  assert.equal(pausedRates.iron, 0);

  const afterPausedTick = tick(fullIron);
  // Stays ON (2/2 active), emits no starved toggle, wastes zero Wood/Minerals
  assert.equal(afterPausedTick.state.activeBuildings.smelter, 2);
  assert.equal(afterPausedTick.state.resources.wood, 50);
  assert.equal(afterPausedTick.state.resources.minerals, 50);
  assert.equal(afterPausedTick.state.resources.iron, 50);
  assert.deepEqual(afterPausedTick.events, []);

  // Even at 0 Wood + 0 Minerals, a paused Smelter does NOT starve while Iron is full
  const pausedEmptyInputs = {
    ...fullIron,
    resources: { food: 100, wood: 0, minerals: 0, iron: 50 },
  };
  const stillOn = tick(pausedEmptyInputs);
  assert.equal(stillOn.state.activeBuildings.smelter, 2);
  assert.deepEqual(stillOn.events, []);

  // Expanding Iron cap via Barn immediately resumes smelting without re-toggling
  const withBarn = {
    ...fullIron,
    buildings: { ...fullIron.buildings, barn: 1 },
  };
  assert.equal(hasBuildingOutputRoom(withBarn, 'smelter'), true);
  const resumed = tick(withBarn);
  assert.equal(resumed.state.activeBuildings.smelter, 2);
  assert.equal(resumed.state.resources.wood, 49.99);
  assert.equal(resumed.state.resources.minerals, 49.98);
  assert.equal(resumed.state.resources.iron, 50.005);
});

test('manual Smelter starvation permanently shuts off only excess units and drops to 0 with no inflow', () => {
  // 1 Hut (2 settlers): 1 Woodcutter (+0.2/s -> supports 2 smelters), 1 Miner (+0.5/s -> supports 2 smelters)
  // Actually set 1 Woodcutter at 0.2/s -> wait: let's have 1 Woodcutter (+0.2/s? No, 1 woodcutter = 0.2/s = 2 smelters).
  // Wait: with 2 smelters active out of 3, if Woodcutter=0 and Miner=0 -> 0 inflow, drops to 0.
  // With 1 Woodcutter (0.2/s = 2 smelters) and 1 Miner (0.5/s = 2 smelters) and 3 Smelters active:
  // 1 Woodcutter + 1 Miner supports 2 Smelters; 3rd Smelter drains stockpile to 0 and ONLY 1 excess shuts off (3 -> 2)!
  // Let's also check 1 Miner + 1 Woodcutter? Wait: let's set 1 Woodcutter (0.2/s -> 2 smelters) and 0 Miners? No, 0.2/s vs 0.1/s:
  // With 1 Hut (2 settlers), 1 Woodcutter (+0.2 wood/s) & 1 Miner (+0.5 minerals/s), 1.0 morale:
  // Wood sustainable = floor(0.2 / 0.1) = 2; Minerals sustainable = floor(0.5 / 0.2) = 2.
  const partialStarve = {
    ...createInitialState(),
    resources: { food: 100, wood: 0.05, minerals: 50, iron: 0 },
    buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0, mine: 1, smelter: 3 },
    activeBuildings: { smelter: 3 },
    jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 0, miner: 1 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: true },
  };
  assert.equal(getMaxSustainableActiveBuildings(partialStarve, 'smelter'), 2);

  // 3 active consume 0.3 wood/s vs +0.2/s inflow => net -0.1 wood/s (-0.005/tick).
  // Starting at 0.05 wood, 10 ticks drain wood to 0; tick 11 starves and shuts off ONLY 1 excess unit (3 -> 2).
  let state = partialStarve;
  const events = [];
  for (let i = 0; i < 11; i += 1) {
    const res = tick(state);
    state = res.state;
    events.push(...res.events);
  }

  assert.equal(state.activeBuildings.smelter, 2);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], {
    type: 'BUILDING_TOGGLED',
    buildingId: 'smelter',
    delta: -1,
    active: 2,
    owned: 3,
    reason: 'starved',
    source: 'player',
  });

  // Adding wood back does NOT turn the shut-off 3rd unit back on; the 2 sustainable units keep running
  const refilled = tick({
    ...state,
    resources: { ...state.resources, wood: 10 },
  });
  assert.equal(refilled.state.activeBuildings.smelter, 2);
  assert.equal(refilled.state.resources.iron > state.resources.iron, true);

  // With 0 wood inflow and 0 wood in stock, all active smelters shut off permanently to 0
  const zeroInflow = {
    ...createInitialState(),
    resources: { food: 100, wood: 0, minerals: 20, iron: 0 },
    buildings: { gardenPlot: 2, hut: 0, library: 0, barn: 0, mine: 0, smelter: 2 },
    activeBuildings: { smelter: 2 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: true },
  };
  const shutAll = tick(zeroInflow);
  assert.equal(shutAll.state.activeBuildings.smelter, 0);
  assert.deepEqual(shutAll.events, [
    {
      type: 'BUILDING_TOGGLED',
      buildingId: 'smelter',
      delta: -2,
      active: 0,
      owned: 2,
      reason: 'starved',
      source: 'player',
    },
  ]);
  const afterRefillZero = tick({ ...shutAll.state, resources: { ...shutAll.state.resources, wood: 20 } });
  assert.equal(afterRefillZero.state.activeBuildings.smelter, 0);
});

test('autoplay.activeBuildings scales Smelters to sustainable rate and does not toggle while Iron is full', () => {
  // 2 Woodcutters (+0.4 wood/s -> 4 smelters) + 1 Miner with 1 Mine (+0.6 minerals/s -> 3 smelters) => sustainable = 3
  const state = {
    ...createInitialState(),
    resources: { food: 200, wood: 50, minerals: 50, iron: 0 },
    buildings: { gardenPlot: 4, hut: 2, library: 0, barn: 0, mine: 1, smelter: 4 },
    activeBuildings: { smelter: 0 },
    jobs: { woodcutter: 2, scholar: 0, farmer: 0, hunter: 0, miner: 1 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: true },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    activeBuildings: { smelter: true },
  };

  assert.deepEqual(computeAutoplayActiveBuildingTargets(state, autoplay), { smelter: 3 });
  const r1 = tick(state, [], autoplay);
  assert.equal(r1.state.activeBuildings.smelter, 3);
  assert.deepEqual(r1.events, [
    {
      type: 'BUILDING_TOGGLED',
      buildingId: 'smelter',
      delta: 3,
      active: 3,
      owned: 4,
      source: 'autoplay',
    },
  ]);

  // Removing Woodcutters drops sustainable Smelters to 0
  const noWoodcutter = {
    ...r1.state,
    jobs: { ...r1.state.jobs, woodcutter: 0 },
  };
  const r2 = tick(noWoodcutter, [], autoplay);
  assert.equal(r2.state.activeBuildings.smelter, 0);
  assert.deepEqual(r2.events, [
    {
      type: 'BUILDING_TOGGLED',
      buildingId: 'smelter',
      delta: -3,
      active: 0,
      owned: 4,
      source: 'autoplay',
    },
  ]);

  // When Iron is full, autoplay does NOT toggle activeBuildings off/on
  const fullIron = {
    ...r1.state,
    resources: { ...r1.state.resources, iron: 50 },
  };
  assert.deepEqual(computeAutoplayActiveBuildingTargets(fullIron, autoplay), { smelter: 3 });
  const rFull = tick(fullIron, [], autoplay);
  assert.equal(rFull.state.activeBuildings.smelter, 3);
  assert.deepEqual(rFull.events, []);
});

test('fastForward matches tick-by-tick simulation across manual starvation, Iron cap pause, and Metal Working autoplay', () => {
  // (a) Manual starvation across excess-unit shutoff
  const manualStarveStart = {
    ...createInitialState(),
    resources: { food: 200, wood: 2.5, minerals: 100, iron: 0 },
    buildings: { gardenPlot: 4, hut: 1, library: 0, barn: 0, mine: 1, smelter: 3 },
    activeBuildings: { smelter: 3 },
    jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 0, miner: 1 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: true },
  };
  let refStarve = manualStarveStart;
  for (let i = 0; i < 1_000; i += 1) {
    refStarve = tick(refStarve).state;
  }
  const ffStarve = fastForward(manualStarveStart, 1_000);
  assert.deepEqual(ffStarve.state.activeBuildings, refStarve.activeBuildings);
  assert.equal(ffStarve.state.activeBuildings.smelter, 2);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ffStarve.state.resources[r] ?? 0) - (refStarve.resources[r] ?? 0)) <= 1e-3,
      `manual starve ${r}: ff=${ffStarve.state.resources[r]} vs ref=${refStarve.resources[r]}`,
    );
  }

  // (b) Manual Smelter hitting Iron storage cap without wasting Wood/Minerals
  const capPauseStart = {
    ...createInitialState(),
    resources: { food: 200, wood: 20, minerals: 40, iron: 45 },
    buildings: { gardenPlot: 2, hut: 0, library: 0, barn: 0, mine: 0, smelter: 2 },
    activeBuildings: { smelter: 2 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: true },
  };
  let refCap = capPauseStart;
  for (let i = 0; i < 2_000; i += 1) {
    refCap = tick(refCap).state;
  }
  const ffCap = fastForward(capPauseStart, 2_000);
  assert.deepEqual(ffCap.state.activeBuildings, refCap.activeBuildings);
  assert.equal(ffCap.state.activeBuildings.smelter, 2);
  assert.equal(ffCap.state.resources.iron, 50);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ffCap.state.resources[r] ?? 0) - (refCap.resources[r] ?? 0)) <= 1e-3,
      `cap pause ${r}: ff=${ffCap.state.resources[r]} vs ref=${refCap.resources[r]}`,
    );
  }

  // (c) Full autoplay through Metal Working research, Smelter building, and activeBuildings management
  const autoStart = {
    ...createInitialState(),
    resources: { food: 400, wood: 200, minerals: 300, science: 800, iron: 0 },
    buildings: { gardenPlot: 8, hut: 3, library: 4, barn: 1, mine: 2, smelter: 0 },
    activeBuildings: { smelter: 0 },
    jobs: { woodcutter: 2, scholar: 1, farmer: 1, hunter: 0, miner: 2 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: false },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    buildings: { smelter: true },
    activeBuildings: { smelter: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, miner: true },
    technologies: { metalWorking: true },
  };
  let refAuto = autoStart;
  for (let i = 0; i < 5_000; i += 1) {
    refAuto = tick(refAuto, [], autoplay).state;
  }
  const ffAuto = fastForward(autoStart, 5_000, autoplay);
  assert.equal(ffAuto.state.tick, refAuto.tick);
  assert.deepEqual(ffAuto.state.technologies, refAuto.technologies);
  assert.deepEqual(ffAuto.state.buildings, refAuto.buildings);
  assert.deepEqual(ffAuto.state.activeBuildings, refAuto.activeBuildings);
  assert.deepEqual(ffAuto.state.jobs, refAuto.jobs);
  assert.equal(ffAuto.state.technologies.metalWorking, true);
  assert.ok(ffAuto.state.buildings.smelter >= 1);
  assert.ok(ffAuto.state.resources.iron > 0);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ffAuto.state.resources[r] ?? 0) - (refAuto.resources[r] ?? 0)) <= 1e-3,
      `auto metalWorking ${r}: ff=${ffAuto.state.resources[r]} vs ref=${refAuto.resources[r]}`,
    );
  }
});

test('Animal Husbandry requires Agriculture and 300 Science, and unlocks Pasture', () => {
  const withoutAgri = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 300, wood: 100, science: 300 },
    buildings: { ...createInitialState().buildings, library: 2 },
  };
  assert.equal(isTechUnlocked(withoutAgri, 'animalHusbandry'), false);
  assert.equal(canResearchTech(withoutAgri, 'animalHusbandry'), false);
  assert.equal(isBuildingUnlocked(withoutAgri, 'pasture'), false);

  const blocked = tick(withoutAgri, [{ type: 'RESEARCH_TECH', techId: 'animalHusbandry' }]);
  assert.equal(blocked.state.technologies.animalHusbandry, false);
  assert.deepEqual(blocked.events, []);

  const withAgriPoor = {
    ...withoutAgri,
    resources: { ...withoutAgri.resources, science: 299 },
    technologies: { ...withoutAgri.technologies, agriculture: true },
  };
  assert.equal(isTechUnlocked(withAgriPoor, 'animalHusbandry'), true);
  assert.equal(canResearchTech(withAgriPoor, 'animalHusbandry'), false);

  const withAgriReady = {
    ...withAgriPoor,
    resources: { ...withAgriPoor.resources, science: 300 },
  };
  assert.equal(canResearchTech(withAgriReady, 'animalHusbandry'), true);
  const researched = tick(withAgriReady, [{ type: 'RESEARCH_TECH', techId: 'animalHusbandry' }]);
  assert.equal(researched.state.technologies.animalHusbandry, true);
  assert.equal(researched.state.resources.science, 0);
  assert.equal(isBuildingUnlocked(researched.state, 'pasture'), true);
  assert.equal(isBuildingUnlocked(researched.state, 'stagPasture'), false);
  assert.deepEqual(researched.events, [
    {
      type: 'TECH_RESEARCHED',
      techId: 'animalHusbandry',
      cost: TECHNOLOGIES.animalHusbandry.cost,
      source: 'player',
    },
  ]);
});

test('Pasture reduces settler food upkeep with soft-capped diminishing returns, allows auto-buy, and lowers auto Farmers', () => {
  const baseState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 500, wood: 100 },
    buildings: { ...createInitialState().buildings, hut: 5, library: 1 }, // 10 settlers -> 6.0 food/s base upkeep
    technologies: { ...createInitialState().technologies, agriculture: true, animalHusbandry: true },
  };

  assert.equal(getFoodUpkeepReduction(baseState), 0);
  assert.equal(getSettlerFoodUpkeepPerSecond(baseState), SETTLER_FOOD_UPKEEP_PER_SECOND);
  assert.equal(getResourceRates(baseState).food, -6);
  assert.equal(getBuildingMaxCount(baseState, 'pasture'), 17);

  // Cost scaling: 100 food, 10 wood * 1.15^n
  assert.deepEqual(getBuildingCost('pasture', 0), { food: 100, wood: 10 });
  assert.deepEqual(getBuildingCost('pasture', 1), {
    food: Math.ceil(100 * 1.15),
    wood: Math.ceil(10 * 1.15),
  });

  // Linear below soft cap (10 pastures -> 5% reduction)
  const tenPastures = {
    ...baseState,
    buildings: { ...baseState.buildings, pasture: 10 },
  };
  assert.equal(getFoodUpkeepReduction(tenPastures), 0.05);
  assert.equal(getSettlerFoodUpkeepPerSecond(tenPastures), 0.57);
  assert.equal(getResourceRates(tenPastures).food, -5.7);

  // Exact soft cap (150 pastures * 0.005 = 0.75)
  const softCapState = {
    ...baseState,
    buildings: { ...baseState.buildings, pasture: 150 },
  };
  assert.equal(getFoodUpkeepReduction(softCapState), FOOD_UPKEEP_REDUCTION_SOFT_CAP);

  // Above soft cap (200 pastures -> raw 1.0, excess 0.25 -> 0.75 + 0.25*0.25/(0.25+0.25) = 0.875)
  const overSoftCapState = {
    ...baseState,
    buildings: { ...baseState.buildings, pasture: 200 },
  };
  assert.equal(getFoodUpkeepReduction(overSoftCapState), 0.875);
  assert.equal(getSettlerFoodUpkeepPerSecond(overSoftCapState), 0.075);
  assert.equal(getResourceRates(overSoftCapState).food, -0.75);

  // Extreme count stays strictly < 1
  const extremeState = {
    ...baseState,
    buildings: { ...baseState.buildings, pasture: 100_000 },
  };
  assert.ok(getFoodUpkeepReduction(extremeState) < 1);
  assert.ok(getSettlerFoodUpkeepPerSecond(extremeState) > 0);

  // Buying a Pasture reduces negative food rate, so negative-rate guard allows it
  assert.equal(wouldBuildingMakeRateNegative(baseState, 'pasture'), false);

  // Autoplay job targets: 10 settlers -> -10% crowding (0.9 morale -> 1.35 food/s per farmer):
  // 6.0/s base upkeep needs 5 Farmers (5 * 1.35 = 6.75);
  // with 50 Pastures (25% reduction -> 4.5/s upkeep) only 4 Farmers are needed (4 * 1.35 = 5.4)!
  const jobAuto = { jobs: { farmer: true, woodcutter: true, scholar: true, miner: true } };
  const withoutPastures = computeAutoplayJobTargets(baseState, jobAuto);
  assert.equal(withoutPastures.farmer, 5);

  const fiftyPastures = {
    ...baseState,
    buildings: { ...baseState.buildings, pasture: 50 },
  };
  const withPastures = computeAutoplayJobTargets(fiftyPastures, jobAuto);
  assert.equal(withPastures.farmer, 4);
});

test('Stag Pasture unlocks with Animal Husbandry + Archery, breeds whiteStags, reduces upkeep, and is unbounded', () => {
  const onlyAnimalHusbandry = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, whiteStags: 5 },
    technologies: { ...createInitialState().technologies, animalHusbandry: true },
  };
  assert.equal(isBuildingUnlocked(onlyAnimalHusbandry, 'stagPasture'), false);

  const unlocked = {
    ...onlyAnimalHusbandry,
    technologies: { ...onlyAnimalHusbandry.technologies, archery: true },
  };
  assert.equal(isBuildingUnlocked(unlocked, 'stagPasture'), true);
  assert.equal(getBuildingMaxCount(unlocked, 'stagPasture'), null);
  assert.deepEqual(getBuildingCost('stagPasture', 0), { whiteStags: 2 });
  assert.deepEqual(getBuildingCost('stagPasture', 1), { whiteStags: Math.ceil(2 * 1.75) });
  assert.deepEqual(getTimeToMaxBuilding(unlocked, 'stagPasture'), {
    status: 'unbounded',
    seconds: null,
    maxCount: null,
  });

  // With 0 Stag Pastures and 1 whiteStags, afford ETA is stalled (0 whiteStags/s)
  const oneStag = {
    ...unlocked,
    resources: { ...unlocked.resources, whiteStags: 1 },
  };
  assert.deepEqual(getTimeToAfford(oneStag, getBuildingCost('stagPasture', 0)), {
    status: 'stalled',
    seconds: null,
  });

  // Buying 1 Stag Pasture costs 2 whiteStags and yields 0.005 whiteStags/s + 0.15% upkeep reduction
  const bought = tick(unlocked, [{ type: 'BUY_BUILDING', buildingId: 'stagPasture' }]);
  assert.equal(bought.state.buildings.stagPasture, 1);
  assert.equal(bought.state.resources.whiteStags, 3 + 0.005 / TICKS_PER_SECOND);
  assert.equal(getResourceRates(bought.state).whiteStags, 0.005);
  assert.equal(getFoodUpkeepReduction(bought.state), 0.0015);

  // Combined reduction with Pasture
  const combined = {
    ...bought.state,
    buildings: { ...bought.state.buildings, pasture: 4, stagPasture: 2 },
  };
  assert.equal(getFoodUpkeepReduction(combined), 4 * 0.005 + 2 * 0.0015);

  // Next Stag Pasture (costs 4) is now waiting instead of stalled
  const affordNext = getTimeToAfford(bought.state, getBuildingCost('stagPasture', 1));
  assert.equal(affordNext.status, 'waiting');
  assert.ok(affordNext.seconds > 0);
});

test('fastForward matches tick-by-tick simulation with Animal Husbandry, Pasture, Stag Pasture, and Send Hunters autoplay', () => {
  const start = {
    ...createInitialState(),
    resources: {
      ...createInitialState().resources,
      food: 600,
      wood: 150,
      science: 300,
      stamina: 50,
      whiteStags: 1.9,
    },
    buildings: {
      ...createInitialState().buildings,
      gardenPlot: 6,
      hut: 3, // 6 settlers, 250 max stamina
      library: 2,
      barn: 1,
    },
    jobs: {
      woodcutter: 2,
      scholar: 1,
      farmer: 2,
      hunter: 1,
      miner: 0,
    },
    technologies: {
      ...createInitialState().technologies,
      agriculture: true,
      archery: true,
      animalHusbandry: false,
    },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    buildings: { pasture: true, stagPasture: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, hunter: true },
    technologies: { animalHusbandry: true },
    expeditions: { sendHunters: true },
  };

  let ref = start;
  for (let i = 0; i < 20_000; i += 1) {
    ref = tick(ref, [], autoplay).state;
  }
  const ff = fastForward(start, 20_000, autoplay);

  assert.equal(ff.state.tick, ref.tick);
  assert.deepEqual(ff.state.technologies, ref.technologies);
  assert.deepEqual(ff.state.buildings, ref.buildings);
  assert.deepEqual(ff.state.jobs, ref.jobs);
  assert.equal(ff.state.technologies.animalHusbandry, true);
  assert.ok(ff.state.buildings.pasture >= 1);
  assert.ok(ff.state.buildings.stagPasture >= 1);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-3,
      `auto animalHusbandry ${r}: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});

test('Mathematics technology requires Mining, costs 1000 science, and unlocks Academy', () => {
  const withoutMining = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, science: 2000 },
    buildings: { ...createInitialState().buildings, library: 5 },
    technologies: { ...createInitialState().technologies, agriculture: true, mining: false },
  };
  assert.equal(isTechUnlocked(withoutMining, 'mathematics'), false);
  assert.equal(canResearchTech(withoutMining, 'mathematics'), false);
  assert.equal(isBuildingUnlocked(withoutMining, 'academy'), false);

  const blocked = tick(withoutMining, [{ type: 'RESEARCH_TECH', techId: 'mathematics' }]);
  assert.equal(blocked.state.technologies.mathematics, false);
  assert.equal(blocked.events.length, 0);

  const withMiningPoor = {
    ...withoutMining,
    resources: { ...withoutMining.resources, science: 999 },
    technologies: { ...withoutMining.technologies, mining: true },
  };
  assert.equal(isTechUnlocked(withMiningPoor, 'mathematics'), true);
  assert.equal(canResearchTech(withMiningPoor, 'mathematics'), false);

  const withMiningReady = {
    ...withMiningPoor,
    resources: { ...withMiningPoor.resources, science: 1000 },
  };
  assert.equal(canResearchTech(withMiningReady, 'mathematics'), true);
  const researched = tick(withMiningReady, [{ type: 'RESEARCH_TECH', techId: 'mathematics' }]);
  assert.equal(researched.state.technologies.mathematics, true);
  assert.equal(researched.state.resources.science, 0);
  assert.equal(isBuildingUnlocked(researched.state, 'academy'), true);
  assert.deepEqual(researched.events, [
    {
      type: 'TECH_RESEARCHED',
      techId: 'mathematics',
      cost: TECHNOLOGIES.mathematics.cost,
      source: 'player',
    },
  ]);
});

test('Academy adds science cap and multiplier stacking with Library, and scales costs exponentially', () => {
  const lockedState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, wood: 200, minerals: 200, science: 200 },
    buildings: { ...createInitialState().buildings, library: 1 },
  };
  assert.equal(isBuildingUnlocked(lockedState, 'academy'), false);
  const blockedBuy = tick(lockedState, [{ type: 'BUY_BUILDING', buildingId: 'academy' }]);
  assert.equal(blockedBuy.state.buildings.academy, 0);

  const unlockedState = {
    ...lockedState,
    buildings: { ...lockedState.buildings, hut: 1, library: 1 },
    jobs: { ...lockedState.jobs, scholar: 1 },
    technologies: { ...lockedState.technologies, mining: true, mathematics: true },
  };
  assert.equal(isBuildingUnlocked(unlockedState, 'academy'), true);
  assert.deepEqual(getBuildingCost('academy', 0), { wood: 50, minerals: 70, science: 100 });
  assert.deepEqual(getBuildingCost('academy', 1), {
    wood: Math.ceil(50 * 1.15),
    minerals: Math.ceil(70 * 1.15),
    science: Math.ceil(100 * 1.15),
  });

  // Before Academy: 1 Library -> 200 science cap, 1.1x science multiplier, 0.44 science/s
  assert.equal(getResourceCaps(unlockedState).science, 200);
  assert.equal(getResourceMultipliers(unlockedState).science, 1.1);
  assert.equal(getResourceRates(unlockedState).science, 0.44);

  const bought = tick(unlockedState, [{ type: 'BUY_BUILDING', buildingId: 'academy' }]);
  assert.equal(bought.state.buildings.academy, 1);
  assert.equal(bought.state.resources.wood, 150);
  assert.equal(bought.state.resources.minerals, 130);
  assert.equal(getResourceCaps(bought.state).science, 700); // 200 + 500
  assert.equal(getResourceMultipliers(bought.state).science, 1.3); // 1 + 0.1 + 0.2
  assert.equal(getResourceRates(bought.state).science, 0.52); // 0.4 * 1.3
  assert.equal(
    bought.state.resources.science,
    Math.round((100 + 0.52 / TICKS_PER_SECOND) * 1e6) / 1e6,
  );
  assert.deepEqual(bought.events, [
    {
      type: 'BUILDING_PURCHASED',
      buildingId: 'academy',
      count: 1,
      cost: { wood: 50, minerals: 70, science: 100 },
      source: 'player',
    },
  ]);
});

test('getBuildingMaxCount and getTimeToMaxBuilding handle Academy self-raising science cap cleanly', () => {
  const barnSixState = {
    ...createInitialState(),
    buildings: {
      ...createInitialState().buildings,
      gardenPlot: 4,
      hut: 2,
      library: 29, // 5800 science cap
      barn: 6, // 1400 wood cap, 1750 minerals cap
    },
    jobs: {
      ...createInitialState().jobs,
      woodcutter: 2,
      scholar: 1,
      miner: 1,
    },
    technologies: {
      ...createInitialState().technologies,
      agriculture: true,
      mining: true,
      mathematics: true,
    },
  };
  // At Barn 6: 24th Academy costs 1245 wood / 1743 minerals <= 1400 / 1750; 25th costs 1432 / 2004 > caps
  assert.equal(getBuildingMaxCount(barnSixState, 'academy'), 24);
  const maxEta = getTimeToMaxBuilding(barnSixState, 'academy');
  assert.equal(maxEta.status, 'waiting');
  assert.equal(maxEta.maxCount, 24);
  assert.ok(maxEta.seconds > 0);

  // Even when wood and minerals caps are enormous, science cap (200 + 500*n) is overtaken by 100*1.15^n
  const scienceBoundedState = {
    ...barnSixState,
    buildings: { ...barnSixState.buildings, library: 1, barn: 1000 },
  };
  const scienceMax = getBuildingMaxCount(scienceBoundedState, 'academy');
  assert.ok(Number.isInteger(scienceMax) && scienceMax > 0 && scienceMax < 50);
  const lastAffordableCost = getBuildingCost('academy', scienceMax - 1).science;
  const firstBlockedCost = getBuildingCost('academy', scienceMax).science;
  assert.ok(lastAffordableCost <= 200 + (scienceMax - 1) * 500);
  assert.ok(firstBlockedCost > 200 + scienceMax * 500);
});

test('fastForward matches tick-by-tick simulation with Mathematics and Academy autoplay', () => {
  const start = {
    ...createInitialState(),
    resources: {
      ...createInitialState().resources,
      food: 500,
      wood: 150,
      minerals: 200,
      science: 990,
    },
    buildings: {
      ...createInitialState().buildings,
      gardenPlot: 5,
      hut: 3, // 6 settlers
      library: 5, // 1000 science cap
      barn: 1,
      mine: 2,
    },
    jobs: {
      woodcutter: 2,
      scholar: 2,
      farmer: 1,
      hunter: 0,
      miner: 1,
    },
    technologies: {
      ...createInitialState().technologies,
      agriculture: true,
      mining: true,
      mathematics: false,
    },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    buildings: { academy: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, miner: true },
    technologies: { mathematics: true },
  };

  let ref = start;
  for (let i = 0; i < 10_000; i += 1) {
    ref = tick(ref, [], autoplay).state;
  }
  const ff = fastForward(start, 10_000, autoplay);

  assert.equal(ff.state.tick, ref.tick);
  assert.deepEqual(ff.state.technologies, ref.technologies);
  assert.deepEqual(ff.state.buildings, ref.buildings);
  assert.deepEqual(ff.state.jobs, ref.jobs);
  assert.equal(ff.state.technologies.mathematics, true);
  assert.ok(ff.state.buildings.academy >= 1);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-3,
      `auto mathematics ${r}: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});

test('Construction technology requires Mathematics and Metal Working, costs 1300 science, and unlocks Log House and Lumber Mill', () => {
  const base = createInitialState();
  const missingMetalWorking = {
    ...base,
    resources: { ...base.resources, science: 2000 },
    buildings: { ...base.buildings, library: 8 },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      mathematics: true,
      metalWorking: false,
    },
  };
  assert.equal(isTechUnlocked(missingMetalWorking, 'construction'), false);
  assert.equal(canResearchTech(missingMetalWorking, 'construction'), false);
  assert.equal(isBuildingUnlocked(missingMetalWorking, 'logHouse'), false);
  assert.equal(isBuildingUnlocked(missingMetalWorking, 'lumberMill'), false);

  const missingMathematics = {
    ...missingMetalWorking,
    technologies: {
      ...missingMetalWorking.technologies,
      mathematics: false,
      metalWorking: true,
    },
  };
  assert.equal(isTechUnlocked(missingMathematics, 'construction'), false);
  assert.equal(canResearchTech(missingMathematics, 'construction'), false);

  const blocked = tick(missingMetalWorking, [{ type: 'RESEARCH_TECH', techId: 'construction' }]);
  assert.equal(blocked.state.technologies.construction, false);
  assert.equal(blocked.events.length, 0);

  const bothPrereqsPoor = {
    ...missingMetalWorking,
    resources: { ...missingMetalWorking.resources, science: 1299 },
    technologies: {
      ...missingMetalWorking.technologies,
      mathematics: true,
      metalWorking: true,
    },
  };
  assert.equal(isTechUnlocked(bothPrereqsPoor, 'construction'), true);
  assert.equal(canResearchTech(bothPrereqsPoor, 'construction'), false);

  const bothPrereqsReady = {
    ...bothPrereqsPoor,
    resources: { ...bothPrereqsPoor.resources, science: 1300 },
  };
  assert.equal(canResearchTech(bothPrereqsReady, 'construction'), true);
  const researched = tick(bothPrereqsReady, [{ type: 'RESEARCH_TECH', techId: 'construction' }]);
  assert.equal(researched.state.technologies.construction, true);
  assert.equal(researched.state.resources.science, 0);
  assert.equal(isBuildingUnlocked(researched.state, 'logHouse'), true);
  assert.equal(isBuildingUnlocked(researched.state, 'lumberMill'), true);
  assert.deepEqual(researched.events, [
    {
      type: 'TECH_RESEARCHED',
      techId: 'construction',
      cost: TECHNOLOGIES.construction.cost,
      source: 'player',
    },
  ]);
});

test('Log House scales at 1.15x on wood and minerals, grants +1 settler and +50 max stamina, and respects autoplay food-upkeep safety', () => {
  const lockedState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 50, wood: 500, minerals: 500 },
    buildings: { ...createInitialState().buildings, gardenPlot: 2, barn: 2 },
  };
  assert.equal(isBuildingUnlocked(lockedState, 'logHouse'), false);
  const blockedBuy = tick(lockedState, [{ type: 'BUY_BUILDING', buildingId: 'logHouse' }]);
  assert.equal(blockedBuy.state.buildings.logHouse, 0);

  assert.deepEqual(getBuildingCost('logHouse', 0), { wood: 200, minerals: 250 });
  assert.deepEqual(getBuildingCost('logHouse', 1), {
    wood: Math.ceil(200 * 1.15),
    minerals: Math.ceil(250 * 1.15),
  });

  // Base caps (200 wood / 250 minerals) allow 1 Log House; 6 Barns (1400 wood / 1750 minerals) allow 14
  assert.equal(getBuildingMaxCount(createInitialState(), 'logHouse'), 1);
  assert.equal(
    getBuildingMaxCount(
      { ...createInitialState(), buildings: { ...createInitialState().buildings, barn: 6 } },
      'logHouse',
    ),
    14,
  );

  // Food-deficit safety: 1 garden plot (0.8/s) + 1 settler from Log House (0.6/s) = +0.2/s -> safe;
  // 2nd Log House (1.2/s upkeep > 0.8/s) -> blocked by autoplay when no Farmer is available
  const lowFoodState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 50, wood: 500, minerals: 600 },
    buildings: { ...createInitialState().buildings, gardenPlot: 1, barn: 2 },
    technologies: {
      ...createInitialState().technologies,
      mathematics: true,
      metalWorking: true,
      construction: true,
    },
  };
  const logHouseAutoplay = {
    ...createDefaultAutoplay(false),
    buildings: { logHouse: true },
  };

  assert.equal(wouldBuildingMakeRateNegative(lowFoodState, 'logHouse', logHouseAutoplay), false);
  const firstAuto = tick(lowFoodState, [], logHouseAutoplay);
  assert.equal(firstAuto.state.buildings.logHouse, 1);
  assert.equal(getPopulation(firstAuto.state), 1);
  assert.equal(getIdleSettlers(firstAuto.state), 1);
  assert.equal(getResourceCaps(firstAuto.state).stamina, 150); // 100 base + 50
  assert.equal(firstAuto.state.resources.wood, 300);
  assert.equal(firstAuto.state.resources.minerals, 350);

  assert.equal(wouldBuildingMakeRateNegative(firstAuto.state, 'logHouse', logHouseAutoplay), true);
  const secondAuto = tick(firstAuto.state, [], logHouseAutoplay);
  assert.equal(secondAuto.state.buildings.logHouse, 1);

  // With Agriculture + Farmer autoplay enabled, a new settler can become a Farmer (+1.5 food/s > 0.6 upkeep)
  const farmerSupportedState = {
    ...firstAuto.state,
    technologies: { ...firstAuto.state.technologies, agriculture: true },
  };
  const farmerSupportedAutoplay = {
    ...logHouseAutoplay,
    jobs: { farmer: true },
  };
  assert.equal(
    wouldBuildingMakeRateNegative(farmerSupportedState, 'logHouse', farmerSupportedAutoplay),
    false,
  );
  const secondWithFarmer = tick(farmerSupportedState, [], farmerSupportedAutoplay);
  assert.equal(secondWithFarmer.state.buildings.logHouse, 2);
  assert.equal(getPopulation(secondWithFarmer.state), 2);
  assert.equal(getResourceCaps(secondWithFarmer.state).stamina, 200);
});

test('Lumber Mill scales at 1.15x on wood, minerals, and iron, multiplies wood output by +10% each, and expands sustainable active Smelters', () => {
  const lockedState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, wood: 500, minerals: 500, iron: 100 },
    buildings: { ...createInitialState().buildings, barn: 2 },
  };
  assert.equal(isBuildingUnlocked(lockedState, 'lumberMill'), false);
  const blockedBuy = tick(lockedState, [{ type: 'BUY_BUILDING', buildingId: 'lumberMill' }]);
  assert.equal(blockedBuy.state.buildings.lumberMill, 0);

  assert.deepEqual(getBuildingCost('lumberMill', 0), { wood: 100, minerals: 250, iron: 50 });
  assert.deepEqual(getBuildingCost('lumberMill', 1), {
    wood: Math.ceil(100 * 1.15),
    minerals: Math.ceil(250 * 1.15),
    iron: Math.ceil(50 * 1.15),
  });

  // Base caps allow 1 Lumber Mill; 6 Barns (1400 wood / 1750 minerals / 350 iron) allow 14
  assert.equal(getBuildingMaxCount(createInitialState(), 'lumberMill'), 1);
  assert.equal(
    getBuildingMaxCount(
      { ...createInitialState(), buildings: { ...createInitialState().buildings, barn: 6 } },
      'lumberMill',
    ),
    14,
  );

  // With 8 settlers (0.94 morale) and 3 Woodcutters = 0.6 * 0.94 = 0.564 wood/s -> supports 5 Smelters;
  // adding 1 Lumber Mill (+10% wood) raises wood/s to 0.6204 -> supports 6 Smelters!
  const unlockedState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 500, wood: 500, minerals: 800, iron: 200 },
    buildings: {
      ...createInitialState().buildings,
      gardenPlot: 8,
      hut: 4, // 8 settlers (0.94 morale)
      barn: 2,
      mine: 1,
      smelter: 8,
      lumberMill: 0,
    },
    jobs: {
      ...createInitialState().jobs,
      woodcutter: 3, // 0.6 * 0.94 = 0.564 wood/s
      miner: 3, // 1.5 * 0.94 * 1.2 = 1.692 minerals/s (enough for 8 smelters)
      farmer: 2,
    },
    technologies: {
      ...createInitialState().technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
    },
  };

  assert.equal(getResourceMultipliers(unlockedState).wood, 1);
  assert.equal(getResourceRates(unlockedState).wood, 0.564);
  assert.equal(getMaxSustainableActiveBuildings(unlockedState, 'smelter'), 5);

  const afterOne = tick(unlockedState, [{ type: 'BUY_BUILDING', buildingId: 'lumberMill' }]);
  assert.equal(afterOne.state.buildings.lumberMill, 1);
  assert.equal(getResourceMultipliers(afterOne.state).wood, 1.1);
  assert.equal(getResourceRates(afterOne.state).wood, 0.6204); // 0.564 * 1.1
  assert.equal(getMaxSustainableActiveBuildings(afterOne.state, 'smelter'), 6); // floor(0.6204 / 0.1) = 6

  const afterTwo = tick(afterOne.state, [{ type: 'BUY_BUILDING', buildingId: 'lumberMill' }]);
  assert.equal(afterTwo.state.buildings.lumberMill, 2);
  assert.equal(getResourceMultipliers(afterTwo.state).wood, 1.2);
  assert.equal(getResourceRates(afterTwo.state).wood, 0.6768); // 0.564 * 1.2
  assert.equal(getMaxSustainableActiveBuildings(afterTwo.state, 'smelter'), 6);
});

test('fastForward matches tick-by-tick simulation with Construction, Log House, and Lumber Mill autoplay', () => {
  const start = {
    ...createInitialState(),
    resources: {
      ...createInitialState().resources,
      food: 500,
      wood: 250,
      minerals: 500,
      iron: 100,
      science: 1290,
    },
    buildings: {
      ...createInitialState().buildings,
      gardenPlot: 6,
      hut: 3, // 6 settlers
      library: 5,
      academy: 1, // 1000 + 500 = 1500 science cap
      barn: 2, // 600 wood, 750 minerals, 150 iron caps
      mine: 2,
      smelter: 1,
    },
    activeBuildings: {
      smelter: 1,
    },
    jobs: {
      woodcutter: 2,
      scholar: 1,
      farmer: 1,
      hunter: 0,
      miner: 2,
    },
    technologies: {
      ...createInitialState().technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: false,
    },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    buildings: { logHouse: true, lumberMill: true },
    activeBuildings: { smelter: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, miner: true },
    technologies: { construction: true },
  };

  let ref = start;
  for (let i = 0; i < 6_000; i += 1) {
    ref = tick(ref, [], autoplay).state;
  }
  const ff = fastForward(start, 6_000, autoplay);

  assert.equal(ff.state.tick, ref.tick);
  assert.deepEqual(ff.state.technologies, ref.technologies);
  assert.deepEqual(ff.state.buildings, ref.buildings);
  assert.deepEqual(ff.state.activeBuildings, ref.activeBuildings);
  assert.deepEqual(ff.state.jobs, ref.jobs);
  assert.equal(ff.state.technologies.construction, true);
  assert.ok(ff.state.buildings.logHouse >= 1);
  assert.ok(ff.state.buildings.lumberMill >= 1);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-4,
      `auto construction ${r}: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});

test('Engineering technology requires Construction, costs 1500 science, and unlocks Aqueduct', () => {
  const base = createInitialState();
  const lockedState = {
    ...base,
    resources: { ...base.resources, science: 2000 },
    buildings: { ...base.buildings, library: 8 },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      mathematics: true,
      metalWorking: true,
      construction: false,
    },
  };
  assert.equal(isTechUnlocked(lockedState, 'engineering'), false);
  assert.equal(canResearchTech(lockedState, 'engineering'), false);
  assert.equal(isBuildingUnlocked(lockedState, 'aqueduct'), false);

  const blocked = tick(lockedState, [{ type: 'RESEARCH_TECH', techId: 'engineering' }]);
  assert.equal(blocked.state.technologies.engineering, false);
  assert.deepEqual(blocked.events, []);

  const poorState = {
    ...lockedState,
    resources: { ...lockedState.resources, science: 1499 },
    technologies: { ...lockedState.technologies, construction: true },
  };
  assert.equal(isTechUnlocked(poorState, 'engineering'), true);
  assert.equal(canResearchTech(poorState, 'engineering'), false);

  const readyState = {
    ...poorState,
    resources: { ...poorState.resources, science: 1500 },
  };
  assert.equal(canResearchTech(readyState, 'engineering'), true);
  const researched = tick(readyState, [{ type: 'RESEARCH_TECH', techId: 'engineering' }]);
  assert.equal(researched.state.technologies.engineering, true);
  assert.equal(researched.state.resources.science, 0);
  assert.equal(isTechResearched(researched.state, 'engineering'), true);
  assert.equal(isBuildingUnlocked(researched.state, 'aqueduct'), true);
  assert.deepEqual(researched.events, [
    {
      type: 'TECH_RESEARCHED',
      techId: 'engineering',
      cost: TECHNOLOGIES.engineering.cost,
      source: 'player',
    },
  ]);
});

test('Aqueduct requires Engineering, scales at 1.12x minerals, boosts Garden Plot and Farmer food output without raising upkeep, and lowers autoplay Farmer needs', () => {
  const lockedState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, minerals: 200 },
  };
  assert.equal(isBuildingUnlocked(lockedState, 'aqueduct'), false);
  const blockedBuy = tick(lockedState, [{ type: 'BUY_BUILDING', buildingId: 'aqueduct' }]);
  assert.equal(blockedBuy.state.buildings.aqueduct, 0);

  assert.deepEqual(getBuildingCost('aqueduct', 0), { minerals: 75 });
  assert.deepEqual(getBuildingCost('aqueduct', 1), {
    minerals: Math.ceil(75 * 1.12),
  });

  // Base 250 minerals cap allows 11 Aqueducts (12th costs ceil(75 * 1.12^11) = 261)
  assert.equal(getBuildingMaxCount(createInitialState(), 'aqueduct'), 11);

  const unlockedState = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 500, minerals: 250 },
    buildings: {
      ...createInitialState().buildings,
      gardenPlot: 1, // 0.8 food/s base
      hut: 2, // 4 settlers -> 2.4 food/s upkeep
      aqueduct: 0,
    },
    jobs: {
      ...createInitialState().jobs,
      farmer: 1, // 1.5 food/s base
      woodcutter: 3,
    },
    technologies: {
      ...createInitialState().technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: true,
    },
  };

  assert.equal(getResourceMultipliers(unlockedState).food, 1);
  assert.equal(getSettlerFoodUpkeepPerSecond(unlockedState), 0.6);
  // (0.8 + 1.5) * 1 - 2.4 = -0.1
  assert.equal(getResourceRates(unlockedState).food, -0.1);

  const afterOne = tick(unlockedState, [{ type: 'BUY_BUILDING', buildingId: 'aqueduct' }]);
  assert.equal(afterOne.state.buildings.aqueduct, 1);
  assert.equal(getResourceMultipliers(afterOne.state).food, 1.03);
  assert.equal(getSettlerFoodUpkeepPerSecond(afterOne.state), 0.6);
  // (0.8 + 1.5) * 1.03 - 2.4 = 2.369 - 2.4 = -0.031
  assert.equal(getResourceRates(afterOne.state).food, -0.031);

  const afterTwo = tick(afterOne.state, [{ type: 'BUY_BUILDING', buildingId: 'aqueduct' }]);
  assert.equal(afterTwo.state.buildings.aqueduct, 2);
  assert.equal(getResourceMultipliers(afterTwo.state).food, 1.06);
  assert.equal(getSettlerFoodUpkeepPerSecond(afterTwo.state), 0.6);
  // (0.8 + 1.5) * 1.06 - 2.4 = 2.438 - 2.4 = +0.038
  assert.equal(getResourceRates(afterTwo.state).food, 0.038);

  // Autoplay Farmer assignment drops as Aqueducts multiply food output:
  // 12 settlers (0.86 morale -> 1 farmer = 1.29 food/s) -> 7.2 food/s upkeep; 0 gardenPlots
  // 2 jobs (6/6): equal split already covers 7.2/s (6 * 1.29 = 7.74 >= 7.2)
  // 3 jobs (12 / 3 = 4 each): 0 aqueducts -> 4 * 1.29 = 5.16 < 7.2 so minFarmers = 6,
  // whereas with 20 Aqueducts (+60% food) 4 * (1.29 * 1.6 = 2.064) = 8.256 >= 7.2 so equal share (4) suffices.
  const jobBaseState = {
    ...createInitialState(),
    buildings: {
      ...createInitialState().buildings,
      hut: 6, // 12 settlers
      aqueduct: 0,
    },
    technologies: {
      ...createInitialState().technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: true,
    },
  };
  const jobAutoplay = {
    jobs: { farmer: true, woodcutter: true },
  };
  const targetsNoAqueduct = computeAutoplayJobTargets(jobBaseState, jobAutoplay);
  assert.equal(targetsNoAqueduct.farmer, 6);

  const threeJobAutoplay = {
    jobs: { farmer: true, woodcutter: true, miner: true },
  };
  const threeNoAqueduct = computeAutoplayJobTargets(
    {
      ...jobBaseState,
      buildings: { ...jobBaseState.buildings, mine: 1 },
    },
    threeJobAutoplay,
  );
  const threeWithAqueducts = computeAutoplayJobTargets(
    {
      ...jobBaseState,
      buildings: { ...jobBaseState.buildings, mine: 1, aqueduct: 20 },
    },
    threeJobAutoplay,
  );
  assert.equal(threeNoAqueduct.farmer, 6);
  assert.equal(threeWithAqueducts.farmer, 4);
});

test('fastForward matches tick-by-tick simulation with Engineering and Aqueduct autoplay enabled', () => {
  const start = {
    ...createInitialState(),
    resources: {
      ...createInitialState().resources,
      food: 500,
      wood: 200,
      minerals: 200,
      science: 1490,
    },
    buildings: {
      ...createInitialState().buildings,
      gardenPlot: 6,
      hut: 2, // 4 settlers
      library: 6,
      academy: 1, // 1200 + 500 = 1700 science cap
      barn: 1, // 450 minerals cap
      mine: 2,
    },
    jobs: {
      woodcutter: 1,
      scholar: 1,
      farmer: 1,
      hunter: 0,
      miner: 1,
    },
    technologies: {
      ...createInitialState().technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: false,
    },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    buildings: { aqueduct: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, miner: true },
    technologies: { engineering: true },
  };

  let ref = start;
  for (let i = 0; i < 6_000; i += 1) {
    ref = tick(ref, [], autoplay).state;
  }
  const ff = fastForward(start, 6_000, autoplay);

  assert.equal(ff.state.tick, ref.tick);
  assert.deepEqual(ff.state.technologies, ref.technologies);
  assert.deepEqual(ff.state.buildings, ref.buildings);
  assert.deepEqual(ff.state.activeBuildings, ref.activeBuildings);
  assert.deepEqual(ff.state.jobs, ref.jobs);
  assert.equal(ff.state.technologies.engineering, true);
  assert.ok(ff.state.buildings.aqueduct >= 1);
  for (const r of Object.keys(RESOURCES)) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-4,
      `auto engineering ${r}: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});

test('Workshop unlocks at Agriculture, scales 100 * 1.15^n wood, and boosts all recipe outputs including Refine Food', () => {
  const locked = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, wood: 150, food: 300 },
    buildings: { ...createInitialState().buildings, gardenPlot: 1 },
  };
  assert.equal(isBuildingUnlocked(locked, 'workshop'), false);
  const blockedBuy = tick(locked, [{ type: 'BUY_BUILDING', buildingId: 'workshop' }]);
  assert.equal(blockedBuy.state.buildings.workshop, 0);

  const unlocked = {
    ...locked,
    technologies: { ...locked.technologies, agriculture: true },
  };
  assert.equal(isBuildingUnlocked(unlocked, 'workshop'), true);
  assert.deepEqual(getBuildingCost('workshop', 0), { wood: 100 });
  assert.deepEqual(getBuildingCost('workshop', 1), { wood: Math.ceil(100 * 1.15) });

  const bought = tick(unlocked, [{ type: 'BUY_BUILDING', buildingId: 'workshop' }]);
  assert.equal(bought.state.buildings.workshop, 1);
  assert.equal(getCraftMultiplier(bought.state), 1.06);
  assert.deepEqual(getRecipeOutputs(bought.state, 'refineFood'), { wood: 1.06 });
  assert.deepEqual(getRecipeOutputs(bought.state, 'craftBeam'), { beam: 1.06 });

  const withThree = {
    ...bought.state,
    resources: { ...bought.state.resources, wood: 200, food: 200 },
    buildings: { ...bought.state.buildings, workshop: 3 },
  };
  assert.equal(getCraftMultiplier(withThree), 1.18);

  const crafted = tick(withThree, [
    { type: 'CRAFT_RECIPE', recipeId: 'craftBeam' },
    { type: 'CRAFT_RECIPE', recipeId: 'refineFood' },
  ]);
  // craftBeam spends 100 wood (making room) -> 1.18 beam; refineFood then yields 1.18 wood; gardenPlot -> +0.04 food
  assert.equal(crafted.state.resources.wood, 101.18);
  assert.equal(crafted.state.resources.beam, 1.18);
  assert.equal(crafted.state.resources.food, 100.04);
  assert.equal('count' in crafted.events[0], false);
  assert.deepEqual(crafted.events[0].outputs, { beam: 1.18 });
  assert.deepEqual(crafted.events[1].outputs, { wood: 1.18 });
});

test('Workshop crafting recipes unlock properly and support bulk crafting capped at Wood storage room', () => {
  const base = createInitialState();
  const prep = {
    ...base,
    resources: {
      ...base.resources,
      food: 1000,
      wood: 500,
      minerals: 500,
      iron: 300,
      furs: 500,
      culture: 400,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 1,
      barn: 5, // 300 iron cap (50 + 5*50) and 1200 wood cap
      workshop: 2, // 1.12x craft
      amphitheatre: 4, // 400 culture cap
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      construction: true,
      engineering: true,
      machinery: true,
      writing: true,
      philosophy: true,
    },
    upgrades: {
      ...base.upgrades,
      deepMining: true,
    },
  };

  for (const recipeId of Object.keys(RECIPES)) {
    assert.equal(isRecipeUnlocked(prep, recipeId), true);
  }

  // Bulk x5 craftBeam: 500 wood -> 5 * 1.12 = 5.6 beam
  const beams = tick(prep, [{ type: 'CRAFT_RECIPE', recipeId: 'craftBeam', count: 5 }]);
  assert.equal(beams.state.resources.wood, 0);
  assert.equal(beams.state.resources.beam, 5.6);
  assert.equal(beams.events[0].count, 5);

  // Bulk x25 craftSlab exceeds 500 minerals (max 3), so capped at 3
  const slabs = tick(beams.state, [{ type: 'CRAFT_RECIPE', recipeId: 'craftSlab', count: 25 }]);
  assert.equal(slabs.state.resources.slab, 3.36); // 3 * 1.12
  assert.equal(slabs.state.resources.minerals, 50);
  assert.equal(slabs.events[0].count, 3);

  // Craft All (MAX_SAFE_INTEGER) plate + parchment + manuscript + scaffold + megalith chain
  const plates = tick(slabs.state, [
    { type: 'CRAFT_RECIPE', recipeId: 'craftPlate', count: Number.MAX_SAFE_INTEGER },
  ]);
  assert.equal(plates.state.resources.plate, 6.72); // 6 * 1.12
  assert.equal(plates.state.resources.iron, 0);

  const parchments = tick(plates.state, [
    { type: 'CRAFT_RECIPE', recipeId: 'craftParchment', count: Number.MAX_SAFE_INTEGER },
  ]);
  assert.equal(parchments.state.resources.parchment, 5.6); // 5 * 1.12

  // Bulk refineFood caps cleanly at available Wood storage room
  const woodCapState = {
    ...prep,
    resources: {
      ...prep.resources,
      food: 1000,
      wood: 1197, // barn 5 wood cap = 1200 -> room = 3 wood -> with 1.12 per craft, ceil(3 / 1.12) = 3 crafts max
    },
  };
  assert.equal(getMaxCraftCount(woodCapState, 'refineFood'), 3);
  const refined = tick(woodCapState, [
    { type: 'CRAFT_RECIPE', recipeId: 'refineFood', count: Number.MAX_SAFE_INTEGER },
  ]);
  assert.equal(refined.state.resources.wood, 1200);
  assert.equal(refined.state.resources.food, 700.04); // spent 300 food + 0.04 tick from gardenPlot
  assert.equal(refined.events[0].count, 3);

  // Chain scaffold & megalith recipes
  const readyChain = {
    ...prep,
    resources: {
      ...prep.resources,
      beam: 40, // 25 for scaffold, 15 remaining for megalith
      slab: 25,
      plate: 5,
      parchment: 10,
      culture: 100,
    },
  };
  const chainRes = tick(readyChain, [
    { type: 'CRAFT_RECIPE', recipeId: 'craftScaffold' },
    { type: 'CRAFT_RECIPE', recipeId: 'craftManuscript' },
    { type: 'CRAFT_RECIPE', recipeId: 'craftMegalith' },
  ]);
  assert.equal(chainRes.state.resources.scaffold, 1.12);
  assert.equal(chainRes.state.resources.manuscript, 1.12);
  assert.equal(chainRes.state.resources.megalith, 1.12);
  assert.equal(chainRes.state.resources.beam, 0);
  assert.equal(chainRes.state.resources.slab, 0);
  assert.equal(chainRes.state.resources.plate, 0);
});

test('all 12 Workshop upgrades enforce prerequisites and apply exact scoped effects', () => {
  const base = createInitialState();
  const rich = {
    ...base,
    resources: {
      ...base.resources,
      food: 5000,
      wood: 5000,
      minerals: 5000,
      iron: 2000,
      science: 10_000,
      furs: 1000,
      ivory: 1000,
      stamina: 500,
      beam: 100,
      slab: 100,
      plate: 100,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 4,
      hut: 2, // 4 settlers (no crowding penalty)
      library: 2,
      academy: 8, // 4400 science cap
      barn: 6, // 350 iron cap + 1750 minerals cap
      warehouse: 6, // +150 iron cap -> 500 iron cap
      workshop: 1,
      mine: 1,
      smelter: 2,
      lumberMill: 2,
    },
    activeBuildings: {
      smelter: 2,
    },
    jobs: {
      woodcutter: 1,
      scholar: 1,
      farmer: 1,
      hunter: 1,
      miner: 0,
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      archery: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
    },
  };

  // Predecessor gating (ironHoes requires mineralHoes, ironAxe requires mineralAxe, reinforcedBarns requires expandedBarns, huntingArmor requires bolas)
  assert.equal(isUpgradeUnlocked(rich, 'foodEnrichment'), true);
  assert.equal(isUpgradeUnlocked(rich, 'mineralHoes'), true);
  assert.equal(isUpgradeUnlocked(rich, 'ironHoes'), false);
  assert.equal(isUpgradeUnlocked(rich, 'ironAxe'), false);
  assert.equal(isUpgradeUnlocked(rich, 'reinforcedBarns'), false);
  assert.equal(isUpgradeUnlocked(rich, 'huntingArmor'), false);
  assert.equal(canBuyUpgrade(rich, 'ironHoes'), false);

  const rejectedPre = tick(rich, [{ type: 'BUY_UPGRADE', upgradeId: 'ironHoes' }]);
  assert.equal(rejectedPre.state.upgrades.ironHoes, false);
  assert.deepEqual(rejectedPre.events, []);

  // Without workshop = 1, even mineralHoes is locked
  const noWorkshop = {
    ...rich,
    buildings: { ...rich.buildings, workshop: 0 },
  };
  assert.equal(isUpgradeUnlocked(noWorkshop, 'mineralHoes'), false);

  // 1. foodEnrichment: halves refineFood input (100 -> 50 food), stacks with workshop craft bonus (1.06)
  assert.deepEqual(getRecipeInputs(rich, 'refineFood'), { food: 100 });
  const withFoodEnrich = tick(rich, [{ type: 'BUY_UPGRADE', upgradeId: 'foodEnrichment' }]);
  assert.equal(isUpgradePurchased(withFoodEnrich.state, 'foodEnrichment'), true);
  assert.deepEqual(withFoodEnrich.events[0], {
    type: 'UPGRADE_PURCHASED',
    upgradeId: 'foodEnrichment',
    cost: UPGRADES.foodEnrichment.cost,
    source: 'player',
  });
  assert.deepEqual(getRecipeInputs(withFoodEnrich.state, 'refineFood'), { food: 50 });
  assert.deepEqual(getRecipeOutputs(withFoodEnrich.state, 'refineFood'), { wood: 1.06 });

  // 2. mineralHoes (+50%) & ironHoes (+30% -> 1.8x) boost Farmer only
  const afterHoes = tick(withFoodEnrich.state, [{ type: 'BUY_UPGRADE', upgradeId: 'mineralHoes' }]);
  assert.equal(isUpgradeUnlocked(afterHoes.state, 'ironHoes'), true);
  const afterIronHoes = tick(afterHoes.state, [{ type: 'BUY_UPGRADE', upgradeId: 'ironHoes' }]);
  assert.equal(getJobMultipliers(afterIronHoes.state).farmer, 1.8);
  assert.equal(getJobMultipliers(afterIronHoes.state).woodcutter, 1);

  // 3. mineralAxe (+70%) & ironAxe (+50% -> 2.2x) boost Woodcutter only; reinforcedSaw boosts Lumber Mill (+20%: 0.1 -> 0.12 each)
  const afterAxes = tick(
    tick(afterIronHoes.state, [{ type: 'BUY_UPGRADE', upgradeId: 'mineralAxe' }]).state,
    [
      { type: 'BUY_UPGRADE', upgradeId: 'ironAxe' },
      { type: 'BUY_UPGRADE', upgradeId: 'reinforcedSaw' },
    ],
  );
  assert.equal(getJobMultipliers(afterAxes.state).woodcutter, 2.2);
  // 2 lumber mills * 0.10 * 1.20 = +0.24 -> 1.24x wood multiplier
  assert.equal(getResourceMultipliers(afterAxes.state).wood, 1.24);
  // 1 woodcutter = 0.2 * 2.2 * 1.2 (morale) * 1.24 = 0.65472 wood/s - 2 smelters (0.2) = 0.45472
  assert.equal(getResourceRates(afterAxes.state).wood, 0.45472);

  // 4. expandedBarns (+75%) & reinforcedBarns (+80% -> 2.55x) boost BOTH Barn and Warehouse caps & Barn self-expanding max count
  const beforeBarns = getResourceCaps(afterAxes.state);
  // Base 200 + 6 barns (1200) + 6 warehouses (900) = 2300 wood; Gold: base 10 + 6 barns (60) + 6 warehouses (60) = 130
  assert.equal(beforeBarns.wood, 2300);
  assert.equal(beforeBarns.gold, 130);
  const maxBarnsBefore = getBuildingMaxCount(afterAxes.state, 'barn');

  const afterExpanded = tick(afterAxes.state, [{ type: 'BUY_UPGRADE', upgradeId: 'expandedBarns' }]);
  assert.equal(isUpgradeUnlocked(afterExpanded.state, 'reinforcedBarns'), true);
  const afterReinforced = tick(afterExpanded.state, [
    { type: 'BUY_UPGRADE', upgradeId: 'reinforcedBarns' },
  ]);
  const boostedCaps = getResourceCaps(afterReinforced.state);
  // Storage mult = 1 + 0.75 + 0.80 = 2.55 -> Barn(6)*200*2.55 (3060) + Warehouse(6)*150*2.55 (2295) + base 200 = 5555 wood
  assert.equal(boostedCaps.wood, 5555);
  // Gold: 10 + (60 + 60) * 2.55 = 316
  assert.equal(boostedCaps.gold, 316);
  assert.ok(getBuildingMaxCount(afterReinforced.state, 'barn') > maxBarnsBefore);

  // 5. compositeBow (+50% Hunter stamina), bolas (+100%) & huntingArmor (+200% -> 4x all Send Hunters yields)
  const afterHuntUpgrades = tick(
    tick(afterReinforced.state, [
      { type: 'BUY_UPGRADE', upgradeId: 'compositeBow' },
      { type: 'BUY_UPGRADE', upgradeId: 'bolas' },
    ]).state,
    [{ type: 'BUY_UPGRADE', upgradeId: 'huntingArmor' }],
  );
  assert.equal(getJobMultipliers(afterHuntUpgrades.state).hunter, 1.5);
  assert.deepEqual(getExpeditionYields(afterHuntUpgrades.state, 'sendHunters'), {
    furs: 120,
    ivory: 40,
    whiteStags: 0.2,
  });

  // 6. goldOre adds +0.005 Gold/s per active Smelter and keeps Smelter active while either Iron or Gold has room
  const afterGoldOre = tick(afterHuntUpgrades.state, [
    { type: 'BUY_UPGRADE', upgradeId: 'goldOre' },
  ]);
  assert.equal(getResourceRates(afterGoldOre.state).gold, 0.01); // 2 smelters * 0.005

  const goldCaps = getResourceCaps(afterGoldOre.state);
  const ironFullGoldOpen = {
    ...afterGoldOre.state,
    resources: { ...afterGoldOre.state.resources, iron: goldCaps.iron, gold: 0 },
  };
  assert.equal(hasBuildingOutputRoom(ironFullGoldOpen, 'smelter'), true);
  assert.equal(getResourceRates(ironFullGoldOpen).gold, 0.01);

  const bothFull = {
    ...ironFullGoldOpen,
    resources: { ...ironFullGoldOpen.resources, iron: goldCaps.iron, gold: goldCaps.gold },
  };
  assert.equal(hasBuildingOutputRoom(bothFull, 'smelter'), false);
  assert.equal(getResourceRates(bothFull).wood, 0.65472); // 0.2 * 2.2 * 1.2 * 1.24, no smelter wood burn when paused

  // Autoplay buys unlocked upgrades automatically
  const autoUpgrade = tick(rich, [], { upgrades: { foodEnrichment: true, mineralHoes: true } });
  assert.equal(autoUpgrade.state.upgrades.foodEnrichment, true);
  assert.equal(autoUpgrade.state.upgrades.mineralHoes, true);
});

test('Warehouse, Writing, Amphitheatre, Overpopulation penalty, Currency, and Tradepost work accurately', () => {
  const base = createInitialState();

  // Overpopulation penalty: <= 5 free settlers = 0 penalty; > 5 = -2% per extra settler; floored at MIN_MORALE (0.25)
  assert.equal(OVERPOPULATION_FREE_SETTLERS, 5);
  assert.equal(MIN_MORALE, 0.25);
  const fiveSettlers = {
    ...base,
    buildings: { ...base.buildings, hut: 2, logHouse: 1 }, // 5 settlers
  };
  assert.equal(getMorale(fiveSettlers), BASE_MORALE);

  const eightSettlers = {
    ...base,
    buildings: { ...base.buildings, hut: 4 }, // 8 settlers -> 3 over * 0.02 = -0.06
  };
  assert.equal(getMorale(eightSettlers), 0.94);

  const hugePop = {
    ...base,
    buildings: { ...base.buildings, hut: 30 }, // 60 settlers -> raw 1.0 - 1.1 = -0.1 -> clamped to 0.25
  };
  assert.equal(getMorale(hugePop), MIN_MORALE);

  // Writing unlocks Culture, Amphitheatre, Parchment, Manuscript; requires Mathematics
  const preWriting = {
    ...base,
    resources: { ...base.resources, science: 2000, wood: 500, minerals: 500, parchment: 10 },
    technologies: { ...base.technologies, agriculture: true, mining: true },
  };
  assert.equal(isTechUnlocked(preWriting, 'writing'), false);
  const withMath = { ...preWriting, technologies: { ...preWriting.technologies, mathematics: true } };
  assert.equal(isTechUnlocked(withMath, 'writing'), true);
  assert.equal(isBuildingUnlocked(withMath, 'amphitheatre'), false);
  assert.equal(isBuildingUnlocked(withMath, 'warehouse'), false);

  const afterWriting = tick(withMath, [{ type: 'RESEARCH_TECH', techId: 'writing' }]);
  assert.equal(afterWriting.state.technologies.writing, true);
  assert.equal(isBuildingUnlocked(afterWriting.state, 'amphitheatre'), true);
  assert.equal(isBuildingUnlocked(afterWriting.state, 'warehouse'), false);

  // Amphitheatre produces +0.05 Culture/s, stores +100 Culture, and mitigates crowding (-5% each, soft-capped at 75%)
  const crowded = {
    ...afterWriting.state,
    buildings: {
      ...afterWriting.state.buildings,
      hut: 5, // 10 settlers -> -10% base crowding penalty
      amphitheatre: 4, // 20% reduction -> penalty becomes 0.10 * 0.80 = 0.08 -> morale 0.92
    },
  };
  assert.equal(getMorale(crowded), 0.92);
  assert.equal(getResourceRates(crowded).culture, 0.2);
  assert.equal(getResourceCaps(crowded).culture, 400);

  const overSoftCapAmph = {
    ...crowded,
    buildings: { ...crowded.buildings, amphitheatre: 20 }, // raw 1.0 -> excess 0.25 -> 0.75 + 0.25*0.25/(0.25+0.25) = 0.875
  };
  assert.ok(MORALE_PENALTY_REDUCTION_SOFT_CAP === 0.75);
  assert.equal(getMorale(overSoftCapAmph), 0.9875); // 1 - 0.10 * (1 - 0.875) = 0.9875

  // Currency requires Writing + Gold Ore upgrade and costs 1400 Science + 2 Manuscript; unlocks Tradepost
  const readyCurrency = {
    ...afterWriting.state,
    resources: { ...afterWriting.state.resources, science: 1400, manuscript: 2, wood: 500, minerals: 500, gold: 20 },
    buildings: { ...afterWriting.state.buildings, workshop: 1 },
    technologies: { ...afterWriting.state.technologies, metalWorking: true },
    upgrades: { ...afterWriting.state.upgrades, goldOre: false },
  };
  assert.equal(isTechUnlocked(readyCurrency, 'currency'), false);
  const withGoldOre = {
    ...readyCurrency,
    upgrades: { ...readyCurrency.upgrades, goldOre: true },
  };
  assert.equal(isTechUnlocked(withGoldOre, 'currency'), true);
  const afterCurrency = tick(withGoldOre, [{ type: 'RESEARCH_TECH', techId: 'currency' }]);
  assert.equal(afterCurrency.state.technologies.currency, true);
  assert.equal(isBuildingUnlocked(afterCurrency.state, 'tradepost'), true);

  // Tradepost adds +25 Gold cap and soft-capped -4% luxury upkeep reduction
  const withTradeposts = {
    ...afterCurrency.state,
    resources: { ...afterCurrency.state.resources, furs: 50, ivory: 50 },
    buildings: {
      ...afterCurrency.state.buildings,
      hut: 5, // 10 settlers -> base furs -0.2/s, ivory -0.1/s
      tradepost: 10, // 40% reduction (below 75% soft cap) -> furs -0.12/s, ivory -0.06/s
    },
  };
  assert.equal(LUXURY_UPKEEP_REDUCTION_SOFT_CAP, 0.75);
  assert.equal(getLuxuryUpkeepReduction(withTradeposts), 0.4);
  assert.equal(getResourceCaps(withTradeposts).gold, 10 + 250);
  assert.equal(getResourceRates(withTradeposts).furs, -0.12);
  assert.equal(getResourceRates(withTradeposts).ivory, -0.06);

  // Warehouse unlocks at Construction and expands wood/minerals/iron/gold storage
  const withWarehouse = {
    ...afterCurrency.state,
    buildings: { ...afterCurrency.state.buildings, warehouse: 2 },
    technologies: { ...afterCurrency.state.technologies, construction: true },
  };
  assert.equal(isBuildingUnlocked(withWarehouse, 'warehouse'), true);
  const whCaps = getResourceCaps(withWarehouse);
  assert.equal(whCaps.wood, 500);
  assert.equal(whCaps.minerals, 650);
  assert.equal(whCaps.iron, 100);
  assert.equal(whCaps.gold, 30);
});

test('consumer-aware auto-craft preserves unlocked building/tech/upgrade reserves and >= 1 luxury reserve, crafting at cap or surplus', () => {
  const base = createInitialState();
  // Amphitheatre (writing unlocked) costs 150 wood > Workshop(1) 115 wood > Barn(1) 88 wood
  // craftBeam input = 100 wood -> threshold = min(capWood, 100 + 150 = 250)
  const state = {
    ...base,
    resources: {
      ...base.resources,
      wood: 200, // enough for craftBeam manually (100) and Amphitheatre (150), NOT enough for surplus!
      furs: 100, // craftParchment needs 100 furs + >= 1 luxury reserve = 101 furs
      stamina: 0,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 2,
      hut: 1,
      barn: 1, // wood cap = 400
      workshop: 1, // next Workshop costs 115 wood
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      writing: true,
    },
  };

  assert.equal(getAutoplayRecipeInputReserve(state, 'wood'), 150); // Amphitheatre = 150 wood
  assert.equal(getAutoplayRecipeInputReserve(state, 'furs'), 1); // luxury floor = 1
  assert.deepEqual(getAutoplayRecipeThresholdCost(state, 'craftBeam'), { wood: 250 });
  assert.deepEqual(getAutoplayRecipeThresholdCost(state, 'craftParchment'), { furs: 101 });

  // At 200 wood and 100 furs: NEITHER craftBeam NOR craftParchment auto-crafts!
  const blocked = tick(state, [], {
    recipes: { craftBeam: true, craftParchment: true },
  });
  assert.equal(blocked.state.resources.beam, 0);
  assert.equal(blocked.state.resources.parchment, 0);
  assert.equal(blocked.state.resources.furs, 99.998); // 2 settlers * 0.02/s / 20 ticks = 0.002/tick; luxury preserved!

  // Above threshold (250 wood and 101 furs): both auto-craft cleanly, leaving 1+ furs and >= 150 wood for Amphitheatre
  const surplus = {
    ...state,
    resources: { ...state.resources, wood: 260, furs: 105 },
  };
  const crafted = tick(surplus, [], {
    recipes: { craftBeam: true, craftParchment: true },
  });
  assert.equal(crafted.state.resources.beam, 1.06);
  assert.equal(crafted.state.resources.wood, 160); // >= 150 reserve intact!
  assert.equal(crafted.state.resources.parchment, 1.06);
  assert.ok(crafted.state.resources.furs >= 4.9); // >= 1 reserve intact!

  // When an unlocked building/upgrade costs MORE than storage cap (capped at e.g. 200 wood without Barn),
  // auto-craft triggers at the storage cap itself (min(cap, threshold))!
  const smallCapState = {
    ...base,
    resources: { ...base.resources, wood: 200 },
    buildings: { ...base.buildings, workshop: 1, barn: 0 }, // wood cap = 200; next Workshop costs 115 (115+100=215 > 200 -> clamped to 200)
    technologies: { ...base.technologies, agriculture: true },
  };
  assert.deepEqual(getAutoplayRecipeThresholdCost(smallCapState, 'craftBeam'), { wood: 200 });
  const atCap = tick(smallCapState, [], { recipes: { craftBeam: true } });
  assert.equal(atCap.state.resources.beam, 1.06);
  assert.equal(atCap.state.resources.wood, 100);
});

test('Philosophy, Compendium, and Temple unlocks, effects, caps, auto-craft, and fastForward parity work accurately', () => {
  const base = createInitialState();

  // 1. Philosophy requires Writing, costs 1600 Science + 10 Manuscript, unlocks craftCompendium (with Workshop) and Temple (with Gold Ore)
  const prePhilosophy = {
    ...base,
    resources: { ...base.resources, science: 2000, manuscript: 20 },
    buildings: { ...base.buildings, workshop: 1, library: 8 },
    technologies: { ...base.technologies, agriculture: true, mining: true, metalWorking: true, mathematics: true },
  };
  assert.equal(isTechUnlocked(prePhilosophy, 'philosophy'), false);
  const withWriting = {
    ...prePhilosophy,
    technologies: { ...prePhilosophy.technologies, writing: true },
  };
  assert.equal(isTechUnlocked(withWriting, 'philosophy'), true);
  assert.equal(canResearchTech(withWriting, 'philosophy'), true);
  assert.equal(isRecipeUnlocked(withWriting, 'craftCompendium'), false);
  assert.equal(isBuildingUnlocked(withWriting, 'temple'), false);

  const afterPhilo = tick(withWriting, [{ type: 'RESEARCH_TECH', techId: 'philosophy' }]);
  assert.equal(afterPhilo.state.technologies.philosophy, true);
  assert.equal(afterPhilo.state.resources.science, 400);
  assert.equal(afterPhilo.state.resources.manuscript, 10);
  assert.equal(isRecipeUnlocked(afterPhilo.state, 'craftCompendium'), true);
  // Temple also requires Gold Ore upgrade
  assert.equal(isBuildingUnlocked(afterPhilo.state, 'temple'), false);
  const withGoldOre = {
    ...afterPhilo.state,
    upgrades: { ...afterPhilo.state.upgrades, goldOre: true },
  };
  assert.equal(isBuildingUnlocked(withGoldOre, 'temple'), true);

  // 2. Temple cost/scaling, +0.10 Culture/s, +200 Culture cap, and +2% flat morale stacking cleanly
  assert.deepEqual(getBuildingCost('temple', 0), { slab: 15, plate: 8, gold: 10, manuscript: 5 });
  assert.deepEqual(getBuildingCost('temple', 1), {
    slab: Math.ceil(15 * 1.15),
    plate: Math.ceil(8 * 1.15),
    gold: Math.ceil(10 * 1.15),
    manuscript: Math.ceil(5 * 1.15),
  });
  const templeReady = {
    ...withGoldOre,
    resources: { ...withGoldOre.resources, slab: 15, plate: 8, gold: 10, manuscript: 5, furs: 10 },
    buildings: { ...withGoldOre.buildings, hut: 4, barn: 1 }, // 8 settlers -> -6% crowding
    jobs: { ...withGoldOre.jobs, woodcutter: 2 },
  };
  // Before Temple: 1.0 base + 0.1 furs - 0.06 crowding = 1.04
  assert.equal(getMorale(templeReady), 1.04);
  const afterTemple = tick(templeReady, [{ type: 'BUY_BUILDING', buildingId: 'temple' }]);
  assert.equal(afterTemple.state.buildings.temple, 1);
  assert.equal(getBuildingMoraleBonus(afterTemple.state), 0.02);
  // After 1 Temple: 1.04 + 0.02 = 1.06 morale; wood rate = 2 * 0.2 * 1.06 = 0.424
  assert.equal(getMorale(afterTemple.state), 1.06);
  assert.equal(getResourceRates(afterTemple.state).wood, 0.424);
  assert.equal(getResourceRates(afterTemple.state).culture, 0.1);
  assert.equal(getResourceCaps(afterTemple.state).culture, 200);

  // 3. Compendium crafting (+6% per Workshop), +10 Max Science per whole Compendium, capped at +100% building Science cap
  assert.equal(COMPENDIUM_SCIENCE_CAP_PER_UNIT, 10);
  assert.equal(COMPENDIUM_SCIENCE_CAP_MAX_RATIO, 1);
  const craftReady = {
    ...afterPhilo.state,
    resources: { ...afterPhilo.state.resources, science: 1200, manuscript: 10, compendium: 0 },
    buildings: { ...afterPhilo.state.buildings, library: 2, academy: 1, workshop: 2 }, // 2*200 + 500 = 900 base sci cap
  };
  const crafted = tick(craftReady, [{ type: 'CRAFT_RECIPE', recipeId: 'craftCompendium' }]);
  assert.equal(crafted.state.resources.compendium, 1.12);
  assert.equal(crafted.state.resources.manuscript, 0);
  assert.equal(crafted.state.resources.science, 200);
  // 1 whole compendium -> +10 Max Science (910 total)
  assert.deepEqual(getCompendiumScienceCapDetails(crafted.state), {
    count: 1,
    rawBonus: 10,
    maxBonus: 900,
    bonus: 10,
  });
  assert.equal(getResourceCaps(crafted.state).science, 910);

  // At 200 Compendiums, rawBonus=2000 capped at maxBonus=900 -> 1800 Science cap; adding a Library raises cap & ceiling
  const highComp = {
    ...crafted.state,
    resources: { ...crafted.state.resources, compendium: 200 },
  };
  assert.equal(getResourceCaps(highComp).science, 1800);
  const moreLib = {
    ...highComp,
    buildings: { ...highComp.buildings, library: 3 }, // building cap = 1100 -> maxBonus = 1100 -> 2200 total
  };
  assert.equal(getResourceCaps(moreLib).science, 2200);

  // 4. Consumer-aware auto-craft for Compendium reserves Science & Manuscript for unlocked consumers,
  //    and still crafts surplus even after hitting the +100% Science cap ceiling
  const reserveState = {
    ...withGoldOre,
    resources: { ...withGoldOre.resources, manuscript: 12, science: 2000, compendium: 1000 },
    buildings: { ...withGoldOre.buildings, library: 10, workshop: 1, barn: 1 }, // 2000 base + 2000 comp = 4000 sci cap
    technologies: { ...withGoldOre.technologies, engineering: true, machinery: true },
    upgrades: { ...withGoldOre.upgrades, ironwoodHuts: true },
  };
  // Manuscript reserve = 5 (Temple), Science reserve = max unlocked science consumer (Mineral Axe/Food? Wait: Food Enrichment=0 sci, Mineral Hoes=150 sci)
  // Actually let's include an unlocked Science tech (Currency = 1400 sci, 2 ms)
  assert.equal(isTechUnlocked(reserveState, 'currency'), true);
  assert.equal(getAutoplayRecipeInputReserve(reserveState, 'science'), 1400);
  assert.equal(getAutoplayRecipeInputReserve(reserveState, 'manuscript'), 5);
  assert.deepEqual(getAutoplayRecipeThresholdCost(reserveState, 'craftCompendium'), {
    manuscript: 15,
    science: 2400,
  });

  // Below threshold (manuscript=12 < 15, science=2000 < 2400): blocked
  const blockedAuto = tick(reserveState, [], { recipes: { craftCompendium: true } });
  assert.equal(blockedAuto.state.resources.compendium, 1000);

  // Above threshold (manuscript=16 >= 15, science=2500 >= 2400): crafts even with Compendium cap already saturated!
  const surplusAuto = {
    ...reserveState,
    resources: { ...reserveState.resources, manuscript: 16, science: 2500 },
  };
  const craftedAuto = tick(surplusAuto, [], { recipes: { craftCompendium: true } });
  assert.equal(craftedAuto.state.resources.compendium, 1001.06);
  assert.equal(craftedAuto.state.resources.manuscript, 6);
  assert.equal(craftedAuto.state.resources.science, 1500);

  // 5. fastForward parity test with craftCompendium actively raising Science cap
  const ffStart = {
    ...afterPhilo.state,
    resources: {
      ...afterPhilo.state.resources,
      food: 500,
      furs: 500,
      culture: 400,
      parchment: 0,
      manuscript: 0,
      science: 800,
      compendium: 0,
    },
    buildings: {
      ...afterPhilo.state.buildings,
      gardenPlot: 5,
      hut: 2, // 4 settlers
      library: 8, // 1600 base sci cap (+1600 max compendium bonus)
      workshop: 1,
      amphitheatre: 4, // +0.20 culture/s, 400 cap
    },
    jobs: { woodcutter: 0, scholar: 4, farmer: 0, hunter: 0, miner: 0 },
  };
  const ffAuto = {
    ...createDefaultAutoplay(false),
    recipes: { craftParchment: true, craftManuscript: true, craftCompendium: true },
  };
  const totalTicks = 2000;
  let ref = ffStart;
  for (let i = 0; i < totalTicks; i += 1) {
    ref = tick(ref, [], ffAuto).state;
  }
  const ff = fastForward(ffStart, totalTicks, ffAuto);
  assert.equal(ff.state.tick, ref.tick);
  for (const r of ['science', 'culture', 'furs', 'parchment', 'manuscript', 'compendium']) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-2,
      `resource ${r} mismatch: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});

test('Deep Mining and Coal Furnace produce Coal passively and keep Smelters active while Coal has room', () => {
  const base = createInitialState();
  const prep = {
    ...base,
    resources: {
      ...base.resources,
      food: 500,
      wood: 200,
      minerals: 700,
      iron: 200,
      gold: 50,
      plate: 25,
      science: 2000,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 5,
      hut: 1, // 2 settlers -> 1.2 food/s upkeep
      library: 10, // 2000 science cap
      workshop: 1,
      barn: 2,
      mine: 4,
      smelter: 2,
    },
    activeBuildings: {
      smelter: 2,
    },
    jobs: {
      ...base.jobs,
      woodcutter: 2, // 0.4 wood/s (covers 2 smelters * 0.1 = 0.2 wood/s)
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: true,
    },
  };

  // Locked before Engineering -> true once Engineering + Workshop present
  assert.equal(isUpgradeUnlocked(prep, 'deepMining'), true);
  assert.equal(isUpgradeUnlocked(prep, 'coalFurnace'), true);
  assert.equal(canBuyUpgrade(prep, 'deepMining'), true);
  assert.equal(canBuyUpgrade(prep, 'coalFurnace'), true);

  // Before Coal upgrades, Coal rate is 0
  assert.equal(getResourceRates(prep).coal, 0);

  // Buy Deep Mining -> 4 Mines * +0.005 Coal/s = +0.02 Coal/s
  const afterDeep = tick(prep, [{ type: 'BUY_UPGRADE', upgradeId: 'deepMining' }]);
  assert.equal(afterDeep.state.upgrades.deepMining, true);
  assert.equal(getResourceRates(afterDeep.state).coal, 0.02);

  // Buy Coal Furnace -> +0.01 Coal/s per active Smelter (2 * 0.01 = +0.02 -> total +0.04 Coal/s),
  // with zero extra Wood upkeep (wood rate remains 0.4 - 0.2 = +0.2/s)
  const afterFurnace = tick(afterDeep.state, [{ type: 'BUY_UPGRADE', upgradeId: 'coalFurnace' }]);
  assert.equal(afterFurnace.state.upgrades.coalFurnace, true);
  const ratesAfter = getResourceRates(afterFurnace.state);
  assert.equal(ratesAfter.coal, 0.04);
  assert.equal(ratesAfter.wood, 0.2);

  // Smelter stays active when Iron and Gold are full as long as Coal still has room
  const fullIron = {
    ...afterFurnace.state,
    upgrades: { ...afterFurnace.state.upgrades, goldOre: true },
    resources: {
      ...afterFurnace.state.resources,
      iron: getResourceCaps(afterFurnace.state).iron,
      gold: getResourceCaps(afterFurnace.state).gold,
      coal: 0,
    },
  };
  assert.equal(hasBuildingOutputRoom(fullIron, 'smelter'), true);
  assert.equal(getResourceRates(fullIron).coal, 0.04);

  // Once Coal is also at cap, Smelter pauses
  const fullAll = {
    ...fullIron,
    resources: { ...fullIron.resources, coal: getResourceCaps(fullIron).coal },
  };
  assert.equal(hasBuildingOutputRoom(fullAll, 'smelter'), false);
});

test('Coal storage caps expand with Barn and Warehouse and Reinforced Warehouses boosts Warehouse only', () => {
  const base = createInitialState();
  assert.equal(getResourceCaps(base).coal, 60);

  const stored = {
    ...base,
    buildings: { ...base.buildings, barn: 2, warehouse: 3 },
  };
  // Base 60 + 2*50 + 3*30 = 250 Coal
  assert.equal(getResourceCaps(stored).coal, 250);

  // expandedBarns (+75%) + reinforcedBarns (+80%) => 2.55x on both Barn & Warehouse
  const withBarns = {
    ...stored,
    upgrades: { ...stored.upgrades, expandedBarns: true, reinforcedBarns: true },
  };
  // 60 + 2*50*2.55 + 3*30*2.55 = 60 + 255 + 229.5 = 544.5
  assert.equal(getResourceCaps(withBarns).coal, 544.5);
  assert.equal(getResourceCaps(withBarns).wood, 200 + 2 * 200 * 2.55 + 3 * 150 * 2.55);

  // reinforcedWarehouses (+100%) => Warehouse becomes 3.55x while Barn remains 2.55x
  const withReinforcedWh = {
    ...withBarns,
    upgrades: { ...withBarns.upgrades, reinforcedWarehouses: true },
  };
  // 60 + 2*50*2.55 + 3*30*3.55 = 60 + 255 + 319.5 = 634.5
  assert.equal(getResourceCaps(withReinforcedWh).coal, 634.5);
  // Barn food cap unchanged by reinforcedWarehouses (Warehouse has no food storage)
  assert.equal(getResourceCaps(withReinforcedWh).food, getResourceCaps(withBarns).food);
  // Warehouse wood/minerals/iron/gold all gain +100% of Warehouse base
  assert.equal(getResourceCaps(withReinforcedWh).wood, getResourceCaps(withBarns).wood + 3 * 150);
  assert.equal(getResourceCaps(withReinforcedWh).iron, getResourceCaps(withBarns).iron + 3 * 25);
});

test('Steel, Machinery, Gear, Steel Axe, Crossbow, and Steel Armor progression and effects', () => {
  const base = createInitialState();
  const setup = {
    ...base,
    resources: {
      ...base.resources,
      food: 1000,
      wood: 1000,
      iron: 500,
      coal: 500,
      plate: 50,
      furs: 500,
      science: 10000,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 5,
      hut: 2,
      library: 10,
      academy: 20, // 2000 + 10000 = 12000 science cap
      workshop: 1, // +6% craft
      barn: 4,
      warehouse: 2,
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      archery: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: true,
    },
    upgrades: {
      ...base.upgrades,
      mineralAxe: true,
      ironAxe: true,
      compositeBow: true,
      bolas: true,
      huntingArmor: true,
      expandedBarns: true,
      reinforcedBarns: true,
    },
  };

  // craftSteel requires Workshop + Engineering + (Deep Mining OR Coal Furnace)
  assert.equal(isRecipeUnlocked(setup, 'craftSteel'), false);
  const withCoalUpgrade = {
    ...setup,
    upgrades: { ...setup.upgrades, coalFurnace: true },
  };
  assert.equal(isRecipeUnlocked(withCoalUpgrade, 'craftSteel'), true);
  assert.equal(canCraftRecipe(withCoalUpgrade, 'craftSteel'), true);

  // Craft 5 Steel -> 5 * 1.06 = 5.3 Steel (costs 300 Iron, 300 Coal)
  const afterSteel = tick(withCoalUpgrade, [
    { type: 'CRAFT_RECIPE', recipeId: 'craftSteel', count: 5 },
  ]);
  assert.equal(afterSteel.state.resources.steel, 5.3);
  assert.equal(afterSteel.state.resources.iron, 200);
  assert.equal(afterSteel.state.resources.coal, 200);

  // Machinery costs 2000 Science + 5 Steel and unlocks Gear + Machinery upgrades
  assert.equal(isTechUnlocked(afterSteel.state, 'machinery'), true);
  assert.equal(isRecipeUnlocked(afterSteel.state, 'craftGear'), false);
  const afterMachinery = tick(afterSteel.state, [{ type: 'RESEARCH_TECH', techId: 'machinery' }]);
  assert.equal(afterMachinery.state.technologies.machinery, true);
  assert.equal(afterMachinery.state.resources.steel, 0.3);
  assert.equal(isRecipeUnlocked(afterMachinery.state, 'craftGear'), true);

  // Give Steel to craft Gear -> 10 Steel yields 1.06 Gear
  const withMoreSteel = {
    ...afterMachinery.state,
    resources: { ...afterMachinery.state.resources, steel: 100 },
  };
  const afterGear = tick(withMoreSteel, [
    { type: 'CRAFT_RECIPE', recipeId: 'craftGear', count: 5 },
  ]);
  assert.equal(afterGear.state.resources.gear, 5.3);
  assert.equal(afterGear.state.resources.steel, 50);

  // Purchase Steel Axe (+50% Woodcutter), Crossbow (+75% Hunter), Steel Armor (+300% Send Hunters yields)
  const afterUpgrades = tick(afterGear.state, [
    { type: 'BUY_UPGRADE', upgradeId: 'steelAxe' },
    { type: 'BUY_UPGRADE', upgradeId: 'crossbow' },
    { type: 'BUY_UPGRADE', upgradeId: 'steelArmor' },
  ]);
  const jobMults = getJobMultipliers(afterUpgrades.state);
  // Woodcutter: 1 + 0.7 (mineralAxe) + 0.5 (ironAxe) + 0.5 (steelAxe) = 2.7
  assert.equal(jobMults.woodcutter, 2.7);
  // Hunter: 1 + 0.5 (compositeBow) + 0.75 (crossbow) = 2.25
  assert.equal(jobMults.hunter, 2.25);

  const yields = getExpeditionYields(afterUpgrades.state, 'sendHunters');
  // 1 + 1.0 (bolas) + 2.0 (huntingArmor) + 3.0 (steelArmor) = 7.0x
  assert.deepEqual(yields, { furs: 210, ivory: 70, whiteStags: 0.35 });
});

test('Ironwood Huts halves Hut Wood cost, increases Hut maxCount, and preserves 2-arg getBuildingCost', () => {
  const base = createInitialState();
  const state = {
    ...base,
    buildings: { ...base.buildings, hut: 4, logHouse: 2 },
  };

  // Before Ironwood Huts: Hut #4 costs 5 * 2^4 = 80 Wood; maxCount at 200 Wood cap = 6 (320 > 200)
  assert.deepEqual(getBuildingCost('hut', 4, state), { wood: 80 });
  assert.equal(getBuildingMaxCount(state, 'hut'), 6);
  const logHouseCostBefore = getBuildingCost('logHouse', 2, state);

  const withIronwood = {
    ...state,
    technologies: { ...state.technologies, machinery: true },
    upgrades: { ...state.upgrades, ironwoodHuts: true },
  };

  // With Ironwood Huts: Hut #4 costs 40 Wood; maxCount at 200 Wood cap = 7 (5*2^6*0.5=160 <= 200, #7=320 > 200)
  assert.deepEqual(getBuildingCost('hut', 4, withIronwood), { wood: 40 });
  assert.deepEqual(getBuildingCost('hut', 6, withIronwood), { wood: 160 });
  assert.equal(getBuildingMaxCount(withIronwood, 'hut'), 7);
  // Log House cost unaffected
  assert.deepEqual(getBuildingCost('logHouse', 2, withIronwood), logHouseCostBefore);
  // 2-argument call without state remains backwards-compatible
  assert.deepEqual(getBuildingCost('hut', 4), { wood: 80 });

  // getTimeToMaxBuilding shrinks with halved Hut cost
  const withIncome = {
    ...state,
    buildings: { ...state.buildings, gardenPlot: 5, hut: 2 },
    jobs: { ...state.jobs, woodcutter: 4 },
  };
  const withIncomeIronwood = {
    ...withIncome,
    technologies: { ...withIncome.technologies, machinery: true },
    upgrades: { ...withIncome.upgrades, ironwoodHuts: true },
  };
  const tBefore = getTimeToMaxBuilding(withIncome, 'hut');
  const tAfter = getTimeToMaxBuilding(withIncomeIronwood, 'hut');
  assert.equal(tBefore.maxCount, 6);
  assert.equal(tAfter.maxCount, 7);
  assert.equal(tAfter.status, 'waiting');

  const tAffordBefore = getTimeToAfford(withIncome, getBuildingCost('hut', 2, withIncome));
  const tAffordAfter = getTimeToAfford(
    withIncomeIronwood,
    getBuildingCost('hut', 2, withIncomeIronwood),
  );
  assert.ok(tAffordAfter.seconds < tAffordBefore.seconds);
});

test('Autoplay prioritizes craftSteel over craftPlate when Coal is ready and fastForward matches tick', () => {
  const base = createInitialState();
  // When coal >= 60 and iron is between 50+reserve and 59+reserve, craftPlate must NOT steal Iron away from craftSteel
  const waitingForSteel = {
    ...base,
    resources: {
      ...base.resources,
      food: 500,
      iron: 55,
      coal: 80,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 4,
      hut: 1,
      barn: 5, // 300 iron cap
      workshop: 1,
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      engineering: true,
      machinery: true,
    },
    upgrades: {
      ...base.upgrades,
      deepMining: true,
    },
  };
  const ironReserve = getAutoplayRecipeInputReserve(waitingForSteel, 'iron');
  waitingForSteel.resources.iron = ironReserve + 55;

  const craftAuto = {
    ...createDefaultAutoplay(false),
    recipes: { craftPlate: true, craftSteel: true, craftGear: true },
  };

  const afterWait = tick(waitingForSteel, [], craftAuto);
  assert.equal(afterWait.state.resources.plate, 0);
  assert.equal(afterWait.state.resources.steel, 0);

  // Once iron >= ironReserve + 60, craftSteel fires first
  const readyForSteel = {
    ...waitingForSteel,
    resources: { ...waitingForSteel.resources, iron: ironReserve + 62 },
  };
  const afterSteel = tick(readyForSteel, [], craftAuto);
  assert.ok(afterSteel.state.resources.steel > 0);
  assert.equal(afterSteel.state.resources.plate, 0);

  // When coal < 60, craftPlate crafts normally without blocking
  const lowCoal = {
    ...waitingForSteel,
    resources: { ...waitingForSteel.resources, iron: ironReserve + 55, coal: 20 },
  };
  const afterPlate = tick(lowCoal, [], craftAuto);
  assert.ok(afterPlate.state.resources.plate > 0);

  // fastForward parity with craftSteel + craftPlate + craftGear active concurrently
  const ffStart = {
    ...base,
    resources: {
      ...base.resources,
      food: 500,
      wood: 200,
      minerals: 500,
      iron: 10,
      coal: 10,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 5,
      hut: 2, // 4 settlers
      barn: 3,
      workshop: 1,
      mine: 6,
      smelter: 2,
    },
    activeBuildings: { smelter: 2 },
    jobs: { woodcutter: 2, scholar: 0, farmer: 0, hunter: 0, miner: 2 },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: true,
      machinery: true,
    },
    upgrades: {
      ...base.upgrades,
      deepMining: true,
      coalFurnace: true,
    },
  };
  const totalTicks = 2500;
  let ref = ffStart;
  for (let i = 0; i < totalTicks; i += 1) {
    ref = tick(ref, [], craftAuto).state;
  }
  const ff = fastForward(ffStart, totalTicks, craftAuto);
  assert.equal(ff.state.tick, ref.tick);
  for (const r of ['wood', 'minerals', 'iron', 'coal', 'plate', 'steel', 'gear']) {
    assert.ok(
      Math.abs((ff.state.resources[r] ?? 0) - (ref.resources[r] ?? 0)) <= 1e-2,
      `resource ${r} mismatch: ff=${ff.state.resources[r]} vs ref=${ref.resources[r]}`,
    );
  }
});
