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
  LAUNCH_COST_REDUCTION_SOFT_CAP,
  LUXURY_UPKEEP_REDUCTION_SOFT_CAP,
  MIN_MORALE,
  MORALE_PENALTY_REDUCTION_SOFT_CAP,
  OVERPOPULATION_FREE_SETTLERS,
  POLITIES,
  RECIPES,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  SPACE_MISSIONS,
  TECH_COST_DISCOUNT_SOFT_CAP,
  TECHNOLOGIES,
  TICKS_PER_SECOND,
  UPGRADES,
} from '../src/engine/definitions.js';
import {
  canAfford,
  canBuildEmbassy,
  canBuyUpgrade,
  canCraftRecipe,
  canDiscoverPolity,
  canLaunchExpedition,
  canLaunchSpaceMission,
  canResearchTech,
  canTradePolity,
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
  getBuildingCapacityLimit,
  getBuildingCost,
  getBuildingEnergyProduction,
  getBuildingMaxCount,
  getBuildingMaxProgress,
  getBuildingMoraleBonus,
  getCompendiumScienceCapDetails,
  getCostProgress,
  getCraftMultiplier,
  getEmbassyCost,
  getEnergyContext,
  getExpeditionYields,
  getFoodUpkeepReduction,
  getGameClock,
  getGlobalStorageMultiplier,
  getHarborShipCapacityPerUnit,
  getIdleSettlers,
  getJobMultipliers,
  getLaunchCostReduction,
  getLuxuryUpkeepReduction,
  getMaxCraftCount,
  getMaxSustainableActiveBuildings,
  getMaxTradeCount,
  getMorale,
  getPolityStanding,
  getPolityTradeYields,
  getPopulation,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSettlementEra,
  getSettlerFoodUpkeepPerSecond,
  getShipHarborStorageBonus,
  getSpaceMissionCost,
  getTechCost,
  getTechCostDiscount,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToEmptySeconds,
  getTimeToMaxBuilding,
  getTradeYieldMultiplier,
  hasActiveToggleableConsumer,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  hasTradeOutputRoom,
  isBuildingAtCapacity,
  isBuildingUnlocked,
  isDiplomacyUnlocked,
  isExpeditionUnlocked,
  isJobUnlocked,
  isPolityDiscovered,
  isPolityUnlocked,
  isRecipeUnlocked,
  isSpaceMissionCompleted,
  isSpaceMissionUnlocked,
  isSpaceUnlocked,
  isTechResearched,
  isTechUnlocked,
  isToggleableBuilding,
  isUpgradePurchased,
  isUpgradeUnlocked,
  tick,
  wouldBuildingMakeRateNegative,
} from '../src/engine/simulation.js';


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

  const foodTick = Number((0.8 / TICKS_PER_SECOND).toFixed(4));
  const rejectedPoor = tick(unlockedPoor, [{ type: 'CRAFT_RECIPE', recipeId: 'refineFood' }]);
  assert.equal(rejectedPoor.state.resources.food, Number((12 + foodTick).toFixed(4)));
  assert.equal(rejectedPoor.state.resources.wood, 0);
  assert.deepEqual(rejectedPoor.events, []);

  const readyState = {
    ...unlockedPoor,
    resources: { ...unlockedPoor.resources, food: 105, wood: 0 },
  };
  assert.equal(canCraftRecipe(readyState, 'refineFood'), true);
  const crafted = tick(readyState, [{ type: 'CRAFT_RECIPE', recipeId: 'refineFood' }]);
  assert.equal(crafted.state.resources.food, Number((5 + foodTick).toFixed(4)));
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
  assert.equal(rejectedFull.state.resources.food, Number((250 + foodTick).toFixed(4)));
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

  // 2 settlers consume 2 * 0.6 = 1.2 food/s
  const rates = getResourceRates(boughtHut.state);
  assert.equal(rates.food, -(2 * SETTLER_FOOD_UPKEEP_PER_SECOND));
  const afterOneTickFood = Number((1.2 - 1.2 / TICKS_PER_SECOND).toFixed(4));
  assert.equal(boughtHut.state.resources.food, afterOneTickFood);
  assert.equal(getTimeToEmptySeconds(boughtHut.state, 'food'), afterOneTickFood / 1.2);

  // Depletes cleanly to 0 without going negative
  let starving = boughtHut.state;
  for (let i = 0; i < TICKS_PER_SECOND + 5; i += 1) {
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

  // 2 woodcutters * 0.2/s = 0.4 wood/s; 2 gardenPlots (1.6) - 2 settlers (1.2) = +0.4 food/s
  const rates = getResourceRates(step1.state);
  assert.equal(rates.wood, 2 * JOBS.woodcutter.productionPerSecond.wood);
  assert.equal(rates.food, 0.4);
  assert.equal(step1.state.resources.wood, Number((0.4 / TICKS_PER_SECOND).toFixed(4)));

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
  assert.equal(sameTick.state.resources.science, Number((0.4 * 1.1 / TICKS_PER_SECOND).toFixed(4)));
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
    faith: 1,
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
    antiquities: 1,
    titanium: 1,
    blueprint: 1,
    spices: 1,
    silk: 1,
    oil: 1,
    concrete: 1,
    alloy: 1,
    kerosene: 1,
    starchart: 1,
    uranium: 1,
    helion: 1,
    exoticIsotope: 1,
    antimatter: 1,
    chronoCell: 1,
  });

  const rates = getResourceRates(twoLibraries);
  // 2 scholars * 0.4 * 1.2 = 0.96 science/s; 2 plots (1.6) - 2 settlers (1.2) = 0.4 food/s
  assert.equal(rates.science, 0.96);
  assert.equal(rates.food, 0.4);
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
    faith: 100,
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
    antiquities: Infinity,
    titanium: 25,
    blueprint: Infinity,
    spices: Infinity,
    silk: Infinity,
    oil: 150,
    concrete: Infinity,
    alloy: Infinity,
    kerosene: Infinity,
    starchart: Infinity,
    uranium: 50,
    helion: 50,
    exoticIsotope: Infinity,
    antimatter: 25,
    chronoCell: Infinity,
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
    faith: 100,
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
    antiquities: Infinity,
    titanium: 25,
    blueprint: Infinity,
    spices: Infinity,
    silk: Infinity,
    oil: 150,
    concrete: Infinity,
    alloy: Infinity,
    kerosene: Infinity,
    starchart: Infinity,
    uranium: 50,
    helion: 50,
    exoticIsotope: Infinity,
    antimatter: 25,
    chronoCell: Infinity,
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
  // 2 hunters * 0.5/s = 1.0/s
  assert.equal(assigned.state.resources.stamina, Number((1.0 / TICKS_PER_SECOND).toFixed(4)));

  const boosted = {
    ...assigned.state,
    resources: { ...assigned.state.resources, furs: 10, ivory: 5 },
  };
  assert.equal(getMorale(boosted), 1.2);
  assert.equal(getResourceRates(boosted).stamina, 1.2);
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
  assert.equal(stepped.state.resources.minerals, Number((0.84 / TICKS_PER_SECOND).toFixed(4)));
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
  // 2 active smelters: -0.2 wood/s, -0.4 minerals/s, +0.1 iron/s
  assert.equal(turnedOn.state.resources.wood, Number((50 - 0.2 / TICKS_PER_SECOND).toFixed(4)));
  assert.equal(turnedOn.state.resources.minerals, Number((50 - 0.4 / TICKS_PER_SECOND).toFixed(4)));
  assert.equal(turnedOn.state.resources.iron, Number((0.1 / TICKS_PER_SECOND).toFixed(4)));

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
  assert.equal(resumed.state.resources.wood, Number((50 - 0.2 / TICKS_PER_SECOND).toFixed(4)));
  assert.equal(resumed.state.resources.minerals, Number((50 - 0.4 / TICKS_PER_SECOND).toFixed(4)));
  assert.equal(resumed.state.resources.iron, Number((50 + 0.1 / TICKS_PER_SECOND).toFixed(4)));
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
  // craftBeam spends 100 wood (making room) -> 1.18 beam; refineFood then yields 1.18 wood; gardenPlot -> +0.8/s food
  assert.equal(crafted.state.resources.wood, 101.18);
  assert.equal(crafted.state.resources.beam, 1.18);
  assert.equal(crafted.state.resources.food, Number((100 + 0.8 / TICKS_PER_SECOND).toFixed(4)));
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
      navigation: true,
      cartography: true,
      chemistry: true,
      metallurgy: true,
      industrialization: true,
      combustion: true,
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
  assert.equal(refined.state.resources.food, Number((700 + 0.8 / TICKS_PER_SECOND).toFixed(4))); // spent 300 food + 1 tick from gardenPlot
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

test('Wave 2 Diplomacy, Polities, Harbors, Trade Ships, Cartography, Blueprints, Spices/Silk, and Titanium upgrades work accurately', () => {
  const base = createInitialState();
  assert.equal(isDiplomacyUnlocked(base), false);

  const preNav = {
    ...base,
    resources: {
      ...base.resources,
      food: 5000,
      wood: 2000,
      minerals: 2000,
      iron: 500,
      coal: 300,
      gold: 550,
      culture: 1500,
      science: 90000,
      ivory: 500,
      parchment: 30,
      manuscript: 80,
      compendium: 300,
      beam: 100,
      scaffold: 50,
      plate: 200,
      steel: 50,
      gear: 20,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 5,
      hut: 3, // 6 settlers
      library: 100,
      academy: 100,
      barn: 10,
      workshop: 2, // 1.12x craft
      amphitheatre: 16,
      tradepost: 20,
      smelter: 1,
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: true,
      machinery: true,
      writing: true,
      currency: true,
      philosophy: true,
    },
    upgrades: {
      ...base.upgrades,
      goldOre: true,
      steelAxe: true,
    },
  };

  // Currency + Tradepost unlocks Riverland Agrarians & Mountain Clans immediately
  assert.equal(isDiplomacyUnlocked(preNav), true);
  assert.equal(isPolityUnlocked(preNav, 'riverlandAgrarians'), true);
  assert.equal(isPolityUnlocked(preNav, 'mountainClans'), true);
  assert.equal(isPolityUnlocked(preNav, 'caravanConfederacy'), false);
  assert.equal(isPolityUnlocked(preNav, 'scholarRepublic'), false);
  assert.equal(isPolityUnlocked(preNav, 'maritimeLeague'), false);
  assert.equal(canDiscoverPolity(preNav, 'riverlandAgrarians'), true);

  // Discover Mountain Clans and build 1 Embassy
  let res = tick(preNav, [{ type: 'DISCOVER_POLITY', polityId: 'mountainClans' }]);
  assert.equal(isPolityDiscovered(res.state, 'mountainClans'), true);
  assert.equal(res.events[0].type, 'POLITY_DISCOVERED');
  assert.equal(getPolityStanding(res.state, 'mountainClans').name, 'Contact');

  // Base Mountain Clans yields without embassy: 450 minerals, 40 iron, 15 coal, 0.5 titanium
  assert.deepEqual(getPolityTradeYields(res.state, 'mountainClans'), {
    minerals: 450,
    iron: 40,
    coal: 15,
    titanium: 0.5,
  });

  // Build Embassy -> Cordial standing, +10% yields and +1 Titanium base bonus -> (0.5 + 1) * 1.1 = 1.65 titanium
  assert.equal(canBuildEmbassy(res.state, 'mountainClans'), true);
  assert.deepEqual(getEmbassyCost('mountainClans', 0), POLITIES.mountainClans.embassyBaseCost);
  res = tick(res.state, [{ type: 'BUILD_EMBASSY', polityId: 'mountainClans' }]);
  assert.equal(res.state.diplomacy.polities.mountainClans.embassies, 1);
  assert.equal(getPolityStanding(res.state, 'mountainClans').name, 'Cordial');
  assert.equal(getPolityTradeYields(res.state, 'mountainClans').titanium, 1.65);

  // Research Civil Service + Navigation -> unlocks Harbor, Trade Ship, Titanium, Blueprint, Maritime League, Era V
  res = tick(res.state, [
    { type: 'RESEARCH_TECH', techId: 'civilService' },
    { type: 'RESEARCH_TECH', techId: 'navigation' },
  ]);
  assert.equal(res.state.technologies.civilService, true);
  assert.equal(res.state.technologies.navigation, true);
  assert.equal(getSettlementEra(res.state).id, 'era5');
  assert.equal(isBuildingUnlocked(res.state, 'harbor'), true);
  assert.equal(isBuildingUnlocked(res.state, 'tradeShip'), false);
  assert.equal(isRecipeUnlocked(res.state, 'craftBlueprint'), true);
  assert.equal(isPolityUnlocked(res.state, 'caravanConfederacy'), true);
  assert.equal(isPolityUnlocked(res.state, 'scholarRepublic'), true);

  // Build 1 Harbor -> ship capacity 3, expands Titanium cap (+50 -> 75), unlocks Trade Ship & Maritime League
  res = tick(res.state, [{ type: 'BUY_BUILDING', buildingId: 'harbor' }]);
  assert.equal(res.state.buildings.harbor, 1);
  assert.equal(getHarborShipCapacityPerUnit(res.state), 3);
  assert.equal(getBuildingCapacityLimit(res.state, 'tradeShip'), 3);
  assert.equal(getBuildingMaxCount(res.state, 'tradeShip'), 3);
  assert.equal(isBuildingUnlocked(res.state, 'tradeShip'), true);
  assert.equal(isPolityUnlocked(res.state, 'maritimeLeague'), true);
  assert.equal(getResourceCaps(res.state).titanium, 75);

  // Build 3 Trade Ships (hits berth cap) -> 4th rejected
  res = tick(res.state, [
    { type: 'BUY_BUILDING', buildingId: 'tradeShip' },
    { type: 'BUY_BUILDING', buildingId: 'tradeShip' },
    { type: 'BUY_BUILDING', buildingId: 'tradeShip' },
    { type: 'BUY_BUILDING', buildingId: 'tradeShip' },
  ]);
  assert.equal(res.state.buildings.tradeShip, 3);
  assert.equal(isBuildingAtCapacity(res.state, 'tradeShip'), true);
  assert.equal(getShipHarborStorageBonus(res.state), 0.05);
  // Harbor storage multiplier = 1 + 3*0.05 = 1.15 -> Harbor titanium bonus 50 * 1.15 = 57.5 -> total 82.5
  assert.equal(getResourceCaps(res.state).titanium, 82.5);

  // Discover Scholar-Republic & build 2 Embassies -> -4% Tech Science cost
  res = tick(res.state, [{ type: 'DISCOVER_POLITY', polityId: 'scholarRepublic' }]);
  res = tick(res.state, [
    { type: 'BUILD_EMBASSY', polityId: 'scholarRepublic' },
    { type: 'BUILD_EMBASSY', polityId: 'scholarRepublic' },
  ]);
  assert.equal(getTechCostDiscount(res.state), 0.04);
  assert.equal(getTechCost(res.state, 'cartography').science, Math.ceil(4500 * 0.96));

  // Craft Blueprint (10 compendium + 2500 science -> 1.12 blueprint) & trade with Maritime League (shipYieldScale=2)
  res = tick(res.state, [
    { type: 'DISCOVER_POLITY', polityId: 'maritimeLeague' },
    { type: 'BUY_UPGRADE', upgradeId: 'merchantGuilds' },
    { type: 'CRAFT_RECIPE', recipeId: 'craftBlueprint', count: 2 },
  ]);
  assert.equal(res.state.resources.blueprint, 2.24);
  // Maritime League multiplier: 1 + 3*0.05*2 (ships) + 20*0.04 (merchantGuilds tradepost=20) = 2.1
  assert.equal(getTradeYieldMultiplier(res.state, 'maritimeLeague'), 2.1);
  res = tick(res.state, [{ type: 'TRADE_POLITY', polityId: 'maritimeLeague', count: 6 }]);
  assert.equal(res.state.diplomacy.polities.maritimeLeague.trades, 6);
  assert.ok(res.state.resources.titanium >= 65);
  assert.ok(res.state.resources.blueprint >= 8);

  // Research Cartography -> +20% trade yields & unlocks Cargo Holds, Titanium Tools, Alloyed Axes
  res = tick(res.state, [{ type: 'RESEARCH_TECH', techId: 'cartography' }]);
  assert.equal(res.state.technologies.cartography, true);
  res = tick(res.state, [{ type: 'CRAFT_RECIPE', recipeId: 'craftBlueprint', count: 16 }]);
  res = tick(res.state, [
    { type: 'BUY_UPGRADE', upgradeId: 'cargoHolds' },
    { type: 'BUY_UPGRADE', upgradeId: 'titaniumTools' },
    { type: 'BUY_UPGRADE', upgradeId: 'alloyedAxes' },
  ]);
  assert.equal(getHarborShipCapacityPerUnit(res.state), 5);
  assert.equal(getBuildingCapacityLimit(res.state, 'tradeShip'), 5);
  assert.equal(getShipHarborStorageBonus(res.state), 0.08);
  assert.equal(getJobMultipliers(res.state).miner, 1.5);
  assert.equal(getJobMultipliers(res.state).woodcutter, 2.1);

  // Caravan Confederacy -> Spices & Silk luxury morale + upkeep
  res = tick(res.state, [{ type: 'DISCOVER_POLITY', polityId: 'caravanConfederacy' }]);
  assert.equal(canTradePolity(res.state, 'caravanConfederacy'), true);
  assert.equal(hasTradeOutputRoom(res.state, 'caravanConfederacy'), true);
  assert.ok(getMaxTradeCount(res.state, 'caravanConfederacy') >= 1);
  res = tick(res.state, [{ type: 'TRADE_POLITY', polityId: 'caravanConfederacy', count: 1 }]);
  assert.ok(res.state.resources.spices > 0);
  assert.ok(res.state.resources.silk > 0);
  // 6 settlers without amphitheatres -> -0.02 overpop penalty + 0.1 ivory + 0.1 spices + 0.1 silk = 1.28 morale
  assert.equal(
    getMorale({ ...res.state, buildings: { ...res.state.buildings, amphitheatre: 0 } }),
    1.28,
  );
  // Tech discount soft cap at 25%
  const cappedDiscountState = {
    ...res.state,
    diplomacy: {
      ...res.state.diplomacy,
      polities: {
        ...res.state.diplomacy.polities,
        scholarRepublic: { discovered: true, embassies: 20, trades: 0 },
      },
    },
  };
  assert.equal(getTechCostDiscount(cappedDiscountState), TECH_COST_DISCOUNT_SOFT_CAP);
});

test('Wave 3 progression, Industrial Facilities, Geologist, upgrades, Era VI, and Power Grid brownout/recovery work accurately', () => {
  let state = createInitialState();
  state.buildings.gardenPlot = 10;
  state.buildings.hut = 3; // 6 settlers
  state.buildings.library = 10;
  state.buildings.academy = 100;
  state.buildings.barn = 10;
  state.buildings.warehouse = 15;
  state.buildings.harbor = 15;
  state.buildings.workshop = 2; // 1.12 craft
  state.buildings.tradepost = 2;
  state.technologies = {
    ...state.technologies,
    agriculture: true,
    archery: true,
    animalHusbandry: true,
    mining: true,
    metalWorking: true,
    mathematics: true,
    construction: true,
    engineering: true,
    machinery: true,
    writing: true,
    currency: true,
    philosophy: true,
    civilService: true,
    navigation: true,
    cartography: true,
  };
  state.upgrades = {
    ...state.upgrades,
    goldOre: true,
    deepMining: true,
    coalFurnace: true,
  };
  state.resources = {
    ...state.resources,
    food: 2000,
    wood: 1000,
    minerals: 2500,
    iron: 600,
    gold: 150,
    coal: 600,
    steel: 1200,
    gear: 300,
    slab: 1500,
    plate: 150,
    scaffold: 100,
    titanium: 600,
    blueprint: 300,
    science: 45000,
    stamina: 200,
    oil: 100,
  };

  // Research Chemistry -> unlocks Oil, Geologist, Quarry, Mint, Oil Well
  let res = tick(state, [{ type: 'RESEARCH_TECH', techId: 'chemistry' }]);
  assert.equal(res.state.technologies.chemistry, true);
  assert.equal(isJobUnlocked(res.state, 'geologist'), true);
  assert.equal(isBuildingUnlocked(res.state, 'quarry'), true);
  assert.equal(isBuildingUnlocked(res.state, 'mint'), true);
  assert.equal(isBuildingUnlocked(res.state, 'oilWell'), true);

  // Build Quarry, Oil Well, Mint, assign Geologist, toggle Mint on
  res = tick(res.state, [
    { type: 'BUY_BUILDING', buildingId: 'quarry' },
    { type: 'BUY_BUILDING', buildingId: 'oilWell' },
    { type: 'BUY_BUILDING', buildingId: 'mint' },
    { type: 'ASSIGN_JOB', jobId: 'geologist', delta: 1 },
    { type: 'SET_BUILDING_ACTIVE', buildingId: 'mint', delta: 1 },
  ]);
  assert.equal(res.state.buildings.quarry, 1);
  assert.equal(res.state.buildings.oilWell, 1);
  assert.equal(res.state.buildings.mint, 1);
  assert.equal(res.state.activeBuildings.mint, 1);
  assert.equal(res.state.jobs.geologist, 1);
  assert.equal(getResourceCaps(res.state).oil, 300); // 150 base + 150 oilWell

  // Research Electricity & Metallurgy -> Era VI, Steamworks, Calciner, Magneto, Alloy
  res = tick(res.state, [
    { type: 'RESEARCH_TECH', techId: 'electricity' },
    { type: 'RESEARCH_TECH', techId: 'metallurgy' },
  ]);
  assert.equal(getSettlementEra(res.state).id, 'era6');
  assert.equal(isBuildingUnlocked(res.state, 'steamworks'), true);
  assert.equal(isBuildingUnlocked(res.state, 'calciner'), true);
  assert.equal(isBuildingUnlocked(res.state, 'magneto'), true);
  assert.equal(isRecipeUnlocked(res.state, 'craftAlloy'), true);

  // Craft Alloy, build Steamworks, Calciner, Magneto
  res = tick(res.state, [
    { type: 'CRAFT_RECIPE', recipeId: 'craftAlloy', count: 35 },
    { type: 'BUY_BUILDING', buildingId: 'steamworks' },
    { type: 'BUY_BUILDING', buildingId: 'calciner' },
    { type: 'BUY_BUILDING', buildingId: 'magneto' },
  ]);
  assert.ok(res.state.resources.alloy >= 20);
  assert.equal(res.state.buildings.steamworks, 1);
  assert.equal(res.state.buildings.calciner, 1);
  assert.equal(res.state.buildings.magneto, 1);

  // Research Industrialization & Combustion -> Concrete, Factory, Kerosene, Biolab
  res = tick(
    { ...res.state, resources: { ...res.state.resources, oil: 300 } },
    [
      { type: 'RESEARCH_TECH', techId: 'industrialization' },
      { type: 'CRAFT_RECIPE', recipeId: 'craftConcrete', count: 50 },
    ],
  );
  res = tick(
    { ...res.state, resources: { ...res.state.resources, oil: 300 } },
    [
      { type: 'RESEARCH_TECH', techId: 'combustion' },
      { type: 'BUY_BUILDING', buildingId: 'factory' },
      { type: 'BUY_BUILDING', buildingId: 'biolab' },
    ],
  );
  assert.equal(res.state.technologies.industrialization, true);
  assert.equal(res.state.technologies.combustion, true);
  assert.equal(res.state.buildings.factory, 1);
  assert.equal(res.state.buildings.biolab, 1);

  // Craft kerosene for Pumpjack across bounded 300-cap batches (preserving 0W/partial/healthy brownout tests below)
  for (let i = 0; i < 3; i += 1) {
    res = tick(
      { ...res.state, resources: { ...res.state.resources, oil: 300 } },
      [{ type: 'CRAFT_RECIPE', recipeId: 'craftKerosene', count: 2 }],
    );
  }

  // Check Brownout: Steamworks=0, Magneto=0, Factory (-2W) + Biolab (-1W) = 3W demand, 0W supply -> min efficiency 0.25
  const brownoutEnergy = getEnergyContext(res.state);
  assert.equal(brownoutEnergy.supply, 0);
  assert.equal(brownoutEnergy.demand, 3);
  assert.equal(brownoutEnergy.brownout, true);
  assert.equal(brownoutEnergy.efficiency, 0.25);

  // Factory craftBonus (0.15) scaled by 0.25 -> 0.0375; 2 workshops (0.12) unaffected -> 1 + 0.12 + 0.0375 = 1.1575
  assert.equal(getCraftMultiplier(res.state), 1.1575);
  // Biolab food multiplier (0.1) scaled by 0.25 -> 1.025
  assert.equal(getResourceMultipliers(res.state).food, 1.025);
  // Biolab oil/s (0.04) scaled by 0.25 -> 0.01; Oil Well (0.08) unaffected -> (0.08 + 0.01) * 1 = 0.09
  assert.equal(getResourceRates(res.state).oil, 0.09);

  // Turn on 1 Steamworks (+2W): supply=2, demand=3 -> efficiency = roundResource(2/3) = 0.666667
  res = tick(res.state, [{ type: 'SET_BUILDING_ACTIVE', buildingId: 'steamworks', delta: 1 }]);
  const partialEnergy = getEnergyContext(res.state);
  assert.equal(partialEnergy.supply, 2);
  assert.equal(partialEnergy.demand, 3);
  assert.equal(partialEnergy.brownout, true);
  assert.equal(partialEnergy.efficiency, 0.666667);

  // Turn on 1 Magneto (+5W) + Calciner (-1W): supply=7, demand=4 -> net=+3W, efficiency=1, global prod=+7%
  res = tick(res.state, [
    { type: 'SET_BUILDING_ACTIVE', buildingId: 'magneto', delta: 1 },
    { type: 'SET_BUILDING_ACTIVE', buildingId: 'calciner', delta: 1 },
  ]);
  const healthyEnergy = getEnergyContext(res.state);
  assert.equal(healthyEnergy.supply, 7);
  assert.equal(healthyEnergy.demand, 4);
  assert.equal(healthyEnergy.brownout, false);
  assert.equal(healthyEnergy.efficiency, 1);
  // Global production bonus: +2% (steamworks) + +5% (magneto) = +7% -> food mult = 1 + 0.07 + 0.1 = 1.17
  assert.equal(getResourceMultipliers(res.state).food, 1.17);
  // Factory craftBonus now full: 1 + 0.12 + 0.15 = 1.27
  assert.equal(getCraftMultiplier(res.state), 1.27);

  // Buy all 5 Wave 3 upgrades and verify effects
  res = tick(
    {
      ...res.state,
      resources: {
        ...res.state.resources,
        science: 45000,
        alloy: 50,
        titanium: 300,
        oil: 300,
      },
    },
    [
      { type: 'BUY_UPGRADE', upgradeId: 'pneumaticDrills' },
      { type: 'BUY_UPGRADE', upgradeId: 'rotaryKilns' },
      { type: 'BUY_UPGRADE', upgradeId: 'bessemerProcess' },
      { type: 'BUY_UPGRADE', upgradeId: 'concreteFoundations' },
      { type: 'BUY_UPGRADE', upgradeId: 'pumpjack' },
    ],
  );
  for (const upId of ['pneumaticDrills', 'rotaryKilns', 'bessemerProcess', 'concreteFoundations', 'pumpjack']) {
    assert.equal(isUpgradePurchased(res.state, upId), true, `${upId} purchased`);
  }
  assert.equal(getJobMultipliers(res.state).geologist, 1.5);
  assert.equal(getBuildingEnergyProduction(res.state, 'steamworks'), 3); // 2 + 1 bessemerProcess
  assert.equal(getBuildingEnergyProduction(res.state, 'magneto'), 7); // 5 + 2 pumpjack
  assert.equal(getEnergyContext(res.state).supply, 10);
  // Concrete Foundations +50% Oil Well storage: 150 base + 150 * 1.5 = 375 oil cap
  assert.equal(getResourceCaps(res.state).oil, 375);
});

test('Wave 4 Astronomy, Acoustics, Physics, Nuclear Fission, Particle Physics, Robotics, Engineer, and Era VII work accurately', () => {
  let state = createInitialState();
  state.buildings.gardenPlot = 12;
  state.buildings.hut = 4; // 8 settlers
  state.buildings.library = 25;
  state.buildings.academy = 200; // 105000 science cap
  state.buildings.barn = 15;
  state.buildings.warehouse = 15;
  state.buildings.harbor = 15;
  state.buildings.workshop = 2; // 1.12 craft
  state.buildings.tradepost = 2;
  state.buildings.calciner = 1;
  state.buildings.factory = 1;
  state.buildings.steamworks = 2;
  state.activeBuildings.steamworks = 2;
  state.technologies = {
    ...state.technologies,
    agriculture: true,
    archery: true,
    animalHusbandry: true,
    mining: true,
    metalWorking: true,
    mathematics: true,
    construction: true,
    engineering: true,
    machinery: true,
    writing: true,
    currency: true,
    philosophy: true,
    theology: true,
    civilService: true,
    navigation: true,
    cartography: true,
    chemistry: true,
    electricity: true,
    metallurgy: true,
    industrialization: true,
    combustion: true,
  };
  state.resources = {
    ...state.resources,
    food: 3000,
    wood: 2000,
    minerals: 3000,
    iron: 2000,
    gold: 500,
    coal: 800,
    steel: 1000,
    gear: 300,
    slab: 2000,
    scaffold: 500,
    titanium: 1000,
    blueprint: 500,
    alloy: 400,
    concrete: 500,
    kerosene: 100,
    culture: 5000,
    science: 100000,
    starchart: 200,
    uranium: 150,
  };

  // 1. Astronomy & Acoustics -> Observatory, Star Chart, Sky Survey, Vault, +15% Culture & Faith
  let res = tick(state, [
    { type: 'RESEARCH_TECH', techId: 'astronomy' },
    { type: 'RESEARCH_TECH', techId: 'acoustics' },
  ]);
  assert.equal(res.state.technologies.astronomy, true);
  assert.equal(res.state.technologies.acoustics, true);
  assert.equal(isBuildingUnlocked(res.state, 'observatory'), true);
  assert.equal(isBuildingUnlocked(res.state, 'vault'), true);
  assert.equal(isExpeditionUnlocked(res.state, 'skySurvey'), false);
  assert.equal(getResourceMultipliers(res.state).culture, 1.19);
  assert.equal(getResourceMultipliers(res.state).faith, 1.19);

  res = tick(res.state, [
    { type: 'BUY_BUILDING', buildingId: 'observatory' },
    { type: 'BUY_BUILDING', buildingId: 'vault' },
  ]);
  assert.equal(res.state.buildings.observatory, 1);
  assert.equal(res.state.buildings.vault, 1);
  assert.equal(isExpeditionUnlocked(res.state, 'skySurvey'), true);
  assert.equal(getResourceCaps(res.state).uranium, 100); // 50 base + 50 vault

  res = tick(res.state, [
    { type: 'LAUNCH_EXPEDITION', expeditionId: 'skySurvey' },
  ]);
  assert.equal(res.state.resources.starchart, 202.0208); // 200 + 2 (survey) + 2 ticks * (0.05 * 1.04 / 5)

  // 2. Physics -> Accelerator; Nuclear Fission -> Era VII + Nuclear Reactor
  res = tick(res.state, [
    { type: 'RESEARCH_TECH', techId: 'physics' },
    { type: 'BUY_BUILDING', buildingId: 'accelerator' },
  ]);
  assert.equal(res.state.technologies.physics, true);
  assert.equal(res.state.buildings.accelerator, 1);

  res = tick(res.state, [
    { type: 'RESEARCH_TECH', techId: 'nuclearFission' },
    { type: 'BUY_BUILDING', buildingId: 'reactor' },
  ]);
  assert.equal(res.state.technologies.nuclearFission, true);
  assert.equal(res.state.buildings.reactor, 1);
  assert.equal(getSettlementEra(res.state).id, 'era7');

  // Uranium-cap continuity: Accelerator keeps output room while Nuclear Reactor is active
  const atCapWithReactor = {
    ...res.state,
    resources: { ...res.state.resources, uranium: getResourceCaps(res.state).uranium },
    activeBuildings: { ...res.state.activeBuildings, accelerator: 1, reactor: 1 },
  };
  assert.equal(hasActiveToggleableConsumer(atCapWithReactor, 'uranium', 'accelerator'), true);
  assert.equal(hasBuildingOutputRoom(atCapWithReactor, 'accelerator'), true);

  const atCapNoReactor = {
    ...atCapWithReactor,
    activeBuildings: { ...atCapWithReactor.activeBuildings, reactor: 0 },
  };
  assert.equal(hasActiveToggleableConsumer(atCapNoReactor, 'uranium', 'accelerator'), false);
  assert.equal(hasBuildingOutputRoom(atCapNoReactor, 'accelerator'), false);

  // 3. Particle Physics & Robotics -> Engineer (+4% craft each + assembly), all 5 Wave 4 upgrades
  res = tick(
    {
      ...res.state,
      resources: {
        ...res.state.resources,
        science: 100000,
        uranium: 125,
      },
    },
    [
      { type: 'RESEARCH_TECH', techId: 'particlePhysics' },
      { type: 'RESEARCH_TECH', techId: 'robotics' },
      { type: 'ASSIGN_JOB', jobId: 'engineer', delta: 2 },
    ]
  );
  assert.equal(res.state.technologies.particlePhysics, true);
  assert.equal(res.state.technologies.robotics, true);
  assert.equal(isJobUnlocked(res.state, 'engineer'), true);
  assert.equal(res.state.jobs.engineer, 2);
  // Craft mult before Automated Assembly: 1 + 2*0.06 (workshop) + 1*0.15 (factory) + 2*0.04 (engineer) = 1.35
  assert.equal(getCraftMultiplier(res.state), 1.35);

  res = tick(
    {
      ...res.state,
      resources: {
        ...res.state.resources,
        science: 200000,
        starchart: 200,
        uranium: 150,
        alloy: 200,
        gear: 200,
        concrete: 200,
        blueprint: 200,
      },
    },
    [
      { type: 'BUY_UPGRADE', upgradeId: 'lunarTelemetry' },
      { type: 'BUY_UPGRADE', upgradeId: 'thoriumEnrichment' },
      { type: 'BUY_UPGRADE', upgradeId: 'automatedAssembly' },
      { type: 'BUY_UPGRADE', upgradeId: 'synchrotronCoils' },
      { type: 'BUY_UPGRADE', upgradeId: 'reinforcedVaults' },
    ],
  );
  for (const upId of [
    'lunarTelemetry',
    'thoriumEnrichment',
    'automatedAssembly',
    'synchrotronCoils',
    'reinforcedVaults',
  ]) {
    assert.equal(isUpgradePurchased(res.state, upId), true, `${upId} purchased`);
  }
  // Automated Assembly: Engineer mult = 1.5 -> 2*0.04*1.5 = 0.12; Factory eff = 1.25 -> 0.15*1.25 = 0.1875 -> 1 + 0.12 + 0.1875 + 0.12 = 1.4275
  assert.equal(getCraftMultiplier(res.state), 1.4275);
  assert.equal(getBuildingEnergyProduction(res.state, 'reactor'), 16); // 12 + 4
  assert.deepEqual(getExpeditionYields(res.state, 'skySurvey'), { starchart: 4 });
  // Reinforced Vaults (+50% vault) + Synchrotron Coils (+50% accelerator):
  // 50 base + 50*1.5 (vault) + 25*1.5 (accelerator) + 50 (reactor) = 212.5 uranium cap
  assert.equal(getResourceCaps(res.state).uranium, 212.5);
});

test('Wave 5 Rocketry, Spaceport launch discount & soft cap, 4 Space Missions, Era VIII, Cryo Storage global caps, Solar Array, Orbital Refinery, Antimatter Containment, and Space upgrades work accurately', () => {
  const base = createInitialState();
  const readyForSpace = {
    ...base,
    resources: {
      ...base.resources,
      food: 5000,
      wood: 2000,
      minerals: 2000,
      iron: 1000,
      coal: 500,
      oil: 1500,
      titanium: 1500,
      uranium: 400,
      concrete: 1000,
      alloy: 2000,
      kerosene: 1000,
      blueprint: 500,
      starchart: 4000,
      science: 500000,
      helion: 400,
      exoticIsotope: 400,
      antimatter: 50,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 12,
      hut: 4,
      library: 20,
      academy: 15,
      observatory: 500,
      harbor: 30,
      workshop: 2,
      factory: 2,
      quarry: 4,
      oilWell: 4,
      calciner: 2,
      accelerator: 2,
      reactor: 6, // +72 W
    },
    activeBuildings: {
      ...base.activeBuildings,
      calciner: 2,
      accelerator: 2,
      reactor: 6,
    },
    jobs: {
      ...base.jobs,
      farmer: 2,
      scholar: 4,
      miner: 2,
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
      machinery: true,
      writing: true,
      currency: true,
      philosophy: true,
      theology: true,
      civilService: true,
      navigation: true,
      cartography: true,
      chemistry: true,
      electricity: true,
      metallurgy: true,
      industrialization: true,
      combustion: true,
      astronomy: true,
      acoustics: true,
      physics: true,
      nuclearFission: true,
      particlePhysics: true,
      robotics: true,
    },
  };

  // Before Rocketry, Space & Spaceport are locked and Era stays VII
  assert.equal(isBuildingUnlocked(readyForSpace, 'spaceport'), false);
  assert.equal(getSettlementEra(readyForSpace).id, 'era7');
  assert.equal(getLaunchCostReduction(readyForSpace), 0);
  assert.equal(getGlobalStorageMultiplier(readyForSpace), 1);

  // 1. Research Rocketry -> unlocks Spaceport and Orbital Survey, builds 4 Spaceports (20% discount)
  let res = tick(readyForSpace, [{ type: 'RESEARCH_TECH', techId: 'rocketry' }]);
  assert.equal(res.state.technologies.rocketry, true);
  assert.equal(isSpaceUnlocked(res.state), true);
  assert.equal(isBuildingUnlocked(res.state, 'spaceport'), true);
  assert.equal(isSpaceMissionUnlocked(res.state, 'lowOrbitMission'), false);

  for (let i = 0; i < 4; i += 1) {
    res = tick(res.state, [{ type: 'BUY_BUILDING', buildingId: 'spaceport' }]);
  }
  assert.equal(res.state.buildings.spaceport, 4);
  assert.equal(getLaunchCostReduction(res.state), 0.2);

  // Ground Spaceport cost is NOT launch-discounted, while off-world costs & missions ARE discounted
  assert.equal(getBuildingCost('spaceport', 4, res.state).kerosene, Math.ceil(15 * 1.35 ** 4));
  assert.deepEqual(getSpaceMissionCost(res.state, 'lowOrbitMission'), {
    kerosene: Math.ceil(20 * 0.8),
    starchart: Math.ceil(100 * 0.8),
    alloy: 25,
    science: 36000,
  });

  // Soft cap on Spaceport launch discount above 50% (12 spaceports -> raw 0.6 -> 0.5 + 0.5*0.1/0.6 = 0.5833)
  assert.equal(LAUNCH_COST_REDUCTION_SOFT_CAP, 0.5);
  assert.equal(
    getLaunchCostReduction({
      ...res.state,
      buildings: { ...res.state.buildings, spaceport: 12 },
    }),
    0.583333,
  );

  // 2. Launch Orbital Survey -> Era VIII & Low Orbit structures (with 20% discount on Kerosene & Star Chart only)
  assert.equal(canLaunchSpaceMission(res.state, 'lowOrbitMission'), true);
  res = tick(res.state, [{ type: 'LAUNCH_SPACE_MISSION', missionId: 'lowOrbitMission' }]);
  assert.equal(isSpaceMissionCompleted(res.state, 'lowOrbitMission'), true);
  assert.equal(getSettlementEra(res.state).id, 'era8');
  assert.equal(isBuildingUnlocked(res.state, 'satellite'), true);
  assert.deepEqual(getBuildingCost('satellite', 0, res.state), {
    alloy: 15,
    kerosene: Math.ceil(8 * 0.8),
    starchart: Math.ceil(40 * 0.8),
    titanium: 80,
  });

  // 3. Complete Orbital Engineering -> Lunar Landing -> Deep-Space Propulsion -> Red Planet -> Outer Giants -> Exotic Physics
  res = tick(res.state, [
    { type: 'BUY_BUILDING', buildingId: 'satellite' },
    { type: 'RESEARCH_TECH', techId: 'orbitalEngineering' },
  ]);
  res = tick(res.state, [{ type: 'LAUNCH_SPACE_MISSION', missionId: 'lunarMission' }]);
  assert.equal(isSpaceMissionCompleted(res.state, 'lunarMission'), true);
  assert.equal(isBuildingUnlocked(res.state, 'lunarOutpost'), true);
  assert.equal(isBuildingUnlocked(res.state, 'cryoStorage'), true);

  // Cryo Storage global multiplier + buildingMaxCount / timeToMaxBuilding consistency
  res = tick(res.state, [{ type: 'BUY_BUILDING', buildingId: 'lunarOutpost' }]);
  res = tick(
    { ...res.state, resources: { ...res.state.resources, helion: 70 } },
    [
      { type: 'BUY_BUILDING', buildingId: 'cryoStorage' },
      { type: 'BUY_BUILDING', buildingId: 'cryoStorage' },
    ],
  );
  assert.equal(getGlobalStorageMultiplier(res.state), 1.1);
  // Base uranium cap = 50 + 50 (accel) + 300 (reactor) + 100 (2 cryo) = 500 -> * 1.1 = 550
  assert.equal(getResourceCaps(res.state).uranium, 550);
  const satMax = getBuildingMaxCount(res.state, 'satellite');
  assert.ok(satMax >= 1);
  const satEta = getTimeToMaxBuilding(res.state, 'satellite');
  assert.equal(satEta.maxCount, satMax);
  assert.ok(['ready', 'waiting', 'stalled'].includes(satEta.status));

  // Complete remaining missions + buildings
  res = tick(
    { ...res.state, resources: { ...res.state.resources, helion: 190 } },
    [{ type: 'RESEARCH_TECH', techId: 'deepSpacePropulsion' }],
  );
  res = tick(res.state, [{ type: 'LAUNCH_SPACE_MISSION', missionId: 'redPlanetMission' }]);
  assert.equal(isBuildingUnlocked(res.state, 'dustExtractor'), true);
  assert.equal(isBuildingUnlocked(res.state, 'beltHarvester'), true);
  assert.equal(isBuildingUnlocked(res.state, 'orbitalRefinery'), true);

  res = tick(res.state, [
    { type: 'BUY_BUILDING', buildingId: 'dustExtractor' },
    { type: 'BUY_BUILDING', buildingId: 'beltHarvester' },
    { type: 'BUY_BUILDING', buildingId: 'orbitalRefinery' },
  ]);
  res = tick(
    { ...res.state, resources: { ...res.state.resources, helion: 190 } },
    [{ type: 'LAUNCH_SPACE_MISSION', missionId: 'outerGiantsMission' }],
  );
  assert.equal(isBuildingUnlocked(res.state, 'gasSkimmer'), true);
  assert.equal(isBuildingUnlocked(res.state, 'solarArray'), true);

  res = tick(
    {
      ...res.state,
      resources: { ...res.state.resources, oil: 600, titanium: 1200, helion: 190 },
    },
    [
      { type: 'BUY_BUILDING', buildingId: 'gasSkimmer' },
      { type: 'BUY_BUILDING', buildingId: 'solarArray' },
      { type: 'RESEARCH_TECH', techId: 'exoticPhysics' },
    ],
  );
  assert.equal(isBuildingUnlocked(res.state, 'antimatterContainment'), true);
  assert.equal(isBuildingUnlocked(res.state, 'deepSpaceBeacon'), true);
  for (const mId of Object.keys(SPACE_MISSIONS)) {
    assert.equal(isSpaceMissionCompleted(res.state, mId), true, `${mId} completed`);
  }

  // Buy Antimatter Containment & Deep-Space Beacon and activate both Space converters
  res = tick(
    { ...res.state, resources: { ...res.state.resources, helion: 190 } },
    [
      { type: 'BUY_BUILDING', buildingId: 'antimatterContainment' },
      { type: 'BUY_BUILDING', buildingId: 'deepSpaceBeacon' },
      { type: 'SET_BUILDING_ACTIVE', buildingId: 'orbitalRefinery', delta: 1 },
      { type: 'SET_BUILDING_ACTIVE', buildingId: 'antimatterContainment', delta: 1 },
    ],
  );
  assert.equal(res.state.activeBuildings.orbitalRefinery, 1);
  assert.equal(res.state.activeBuildings.antimatterContainment, 1);

  const ratesBeforeUpgrades = getResourceRates(res.state);
  assert.ok(ratesBeforeUpgrades.helion > 0);
  assert.ok(ratesBeforeUpgrades.exoticIsotope > 0);
  assert.ok(ratesBeforeUpgrades.antimatter > 0);

  // 4. Buy all 5 Space Workshop Upgrades & verify multipliers, Solar Array watts, Cryo multiplier, Antimatter output
  res = tick(
    {
      ...res.state,
      resources: {
        ...res.state.resources,
        science: 500000,
        starchart: 2000,
        alloy: 1000,
        concrete: 1000,
        kerosene: 1000,
        helion: 500,
        exoticIsotope: 500,
        antimatter: 50,
      },
    },
    [
      { type: 'BUY_UPGRADE', upgradeId: 'orbitalAssembly' },
      { type: 'BUY_UPGRADE', upgradeId: 'cryoInsulation' },
      { type: 'BUY_UPGRADE', upgradeId: 'fusionThrusters' },
      { type: 'BUY_UPGRADE', upgradeId: 'orbitalPhotovoltaics' },
      { type: 'BUY_UPGRADE', upgradeId: 'magneticBottles' },
    ],
  );
  for (const upId of [
    'orbitalAssembly',
    'cryoInsulation',
    'fusionThrusters',
    'orbitalPhotovoltaics',
    'magneticBottles',
  ]) {
    assert.equal(isUpgradePurchased(res.state, upId), true, `${upId} purchased`);
  }

  // Solar Array: 18 base + 6 (orbitalPhotovoltaics) = 24 W
  assert.equal(getBuildingEnergyProduction(res.state, 'solarArray'), 24);
  // Cryo Storage: 2 * 0.05 * 1.5 (cryoInsulation) = +15% global -> 1.15
  assert.equal(getGlobalStorageMultiplier(res.state), 1.15);
  // Spaceport: 4 * 0.05 * 1.6 (fusionThrusters) = 0.32 discount
  assert.equal(getLaunchCostReduction(res.state), 0.32);

  const ratesAfterUpgrades = getResourceRates(res.state);
  assert.ok(ratesAfterUpgrades.antimatter > ratesBeforeUpgrades.antimatter * 1.5);
  assert.ok(ratesAfterUpgrades.exoticIsotope > ratesBeforeUpgrades.exoticIsotope);
  assert.ok(ratesAfterUpgrades.helion > ratesBeforeUpgrades.helion);
});
