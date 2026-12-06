import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_MORALE,
  BUILDINGS,
  CHALLENGES,
  COMPENDIUM_SCIENCE_CAP_MAX_RATIO,
  COMPENDIUM_SCIENCE_CAP_PER_UNIT,
  DOCTRINES,
  EPOCH_LEAPS,
  EPOCH_PERKS,
  EXPEDITIONS,
  FESTIVAL_COST,
  FESTIVAL_DURATION_TICKS,
  FESTIVAL_MORALE_BONUS,
  FOOD_UPKEEP_REDUCTION_SOFT_CAP,
  GAME_STATE_VERSION,
  JOBS,
  LUXURY_UPKEEP_REDUCTION_SOFT_CAP,
  MIN_MORALE,
  MORALE_PENALTY_REDUCTION_SOFT_CAP,
  OVERPOPULATION_FREE_SETTLERS,
  RECIPES,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  TECHNOLOGIES,
  TICKS_PER_GAME_DAY,
  TICKS_PER_SEASON,
  TICKS_PER_SECOND,
  TICKS_PER_YEAR,
  UPGRADES,
} from '../src/engine/definitions.js';
import {
  canAbandonChallenge,
  canAfford,
  canBuyEpochPerk,
  canBuyUpgrade,
  canCompleteChallenge,
  canCraftRecipe,
  canDiscoverPolity,
  canLaunchExpedition,
  canResearchTech,
  canResetTimeline,
  canStartChallenge,
  canTradePolity,
  canTriggerEpochLeap,
  computeAutoplayActiveBuildingTargets,
  computeAutoplayJobTargets,
  computeChronoAnchorCarryOver,
  createDefaultAutoplay,
  createInitialMeta,
  createInitialState,
  fastForward,
  getActiveChallenge,
  getActiveLuxuries,
  getAutoplayRecipeInputReserve,
  getAutoplayRecipeThresholdCost,
  getAutoplaySummary,
  getAssignedWorkers,
  getBuildingCost,
  getBuildingMaxCount,
  getBuildingMaxProgress,
  getBuildingMoraleBonus,
  getChronoAnchorCarryOverFraction,
  getChronoAnchorCarryOverPreview,
  getCompendiumScienceCapDetails,
  getCostProgress,
  getCraftMultiplier,
  getDeepTimeArchiveStats,
  getDevotionConversionMultiplier,
  getDevotionTier,
  getEpochLeapCooldownTicks,
  getEpochLeapCost,
  getEpochLeapRemainingCooldownTicks,
  getExpeditionYields,
  getFoodUpkeepReduction,
  getGameClock,
  getGlobalStorageMultiplier,
  getIdleSettlers,
  getJobMultipliers,
  getLegacyProductionBonus,
  getLifetimeStats,
  getLuxuryUpkeepReduction,
  getMaxCraftCount,
  getMaxSustainableActiveBuildings,
  getMorale,
  getPendingLegacyBreakdown,
  getPendingLegacyGain,
  getPopulation,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSeasonalFoodContext,
  getSettlerFoodUpkeepPerSecond,
  getSettlementEra,
  getTechCost,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToEmptySeconds,
  getTimeToMaxBuilding,
  getTradeYieldMultiplier,
  hasActiveToggleableConsumer,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  isAchievementUnlocked,
  isActiveChallengeGoalMet,
  isAutoplayDisabled,
  isBuildingUnlocked,
  isChallengeCompleted,
  isChronologyUnlocked,
  isCosmeticUnlocked,
  isDiplomacyDisabled,
  isEpochLeapUnlocked,
  isEpochPerkOwned,
  isEpochPerkUnlocked,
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
    version: GAME_STATE_VERSION,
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
      faith: 0,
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
      antiquities: 0,
      titanium: 0,
      blueprint: 0,
      spices: 0,
      silk: 0,
      oil: 0,
      concrete: 0,
      alloy: 0,
      kerosene: 0,
      starchart: 0,
      uranium: 0,
      helion: 0,
      exoticIsotope: 0,
      antimatter: 0,
      chronoCell: 0,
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
      chapel: 0,
      sanctuaryGrove: 0,
      monument: 0,
      harbor: 0,
      tradeShip: 0,
      quarry: 0,
      mint: 0,
      oilWell: 0,
      steamworks: 0,
      calciner: 0,
      magneto: 0,
      factory: 0,
      biolab: 0,
      observatory: 0,
      vault: 0,
      accelerator: 0,
      reactor: 0,
      spaceport: 0,
      satellite: 0,
      orbitalStation: 0,
      lunarOutpost: 0,
      cryoStorage: 0,
      dustExtractor: 0,
      beltHarvester: 0,
      orbitalRefinery: 0,
      gasSkimmer: 0,
      solarArray: 0,
      antimatterContainment: 0,
      deepSpaceBeacon: 0,
      chronoForge: 0,
      chronoAnchor: 0,
      deepTimeArchive: 0,
      chronicleVault: 0,
    },
    activeBuildings: {
      smelter: 0,
      mint: 0,
      steamworks: 0,
      calciner: 0,
      magneto: 0,
      accelerator: 0,
      reactor: 0,
      orbitalRefinery: 0,
      antimatterContainment: 0,
      chronoForge: 0,
    },
    jobs: {
      woodcutter: 0,
      scholar: 0,
      farmer: 0,
      hunter: 0,
      miner: 0,
      priest: 0,
      geologist: 0,
      engineer: 0,
    },
    technologies: {
      agriculture: false,
      archery: false,
      animalHusbandry: false,
      calendar: false,
      mining: false,
      metalWorking: false,
      mathematics: false,
      construction: false,
      engineering: false,
      machinery: false,
      writing: false,
      drama: false,
      currency: false,
      philosophy: false,
      theology: false,
      civilService: false,
      navigation: false,
      cartography: false,
      chemistry: false,
      electricity: false,
      metallurgy: false,
      industrialization: false,
      combustion: false,
      astronomy: false,
      acoustics: false,
      physics: false,
      nuclearFission: false,
      particlePhysics: false,
      robotics: false,
      rocketry: false,
      orbitalEngineering: false,
      deepSpacePropulsion: false,
      exoticPhysics: false,
      chronology: false,
      temporalAnchoring: false,
      deepTimeEngineering: false,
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
      winterGranaries: false,
      civicLiturgy: false,
      antiquaryArchives: false,
      sacredReliquary: false,
      merchantGuilds: false,
      cargoHolds: false,
      titaniumTools: false,
      alloyedAxes: false,
      pneumaticDrills: false,
      rotaryKilns: false,
      bessemerProcess: false,
      concreteFoundations: false,
      pumpjack: false,
      lunarTelemetry: false,
      thoriumEnrichment: false,
      automatedAssembly: false,
      synchrotronCoils: false,
      reinforcedVaults: false,
      orbitalAssembly: false,
      cryoInsulation: false,
      fusionThrusters: false,
      orbitalPhotovoltaics: false,
      magneticBottles: false,
      temporalCalibration: false,
      resonanceCoils: false,
      archiveIndexing: false,
    },
    faith: {
      devotion: 0,
      tenets: {
        solarChant: false,
        harvestBlessing: false,
        civicHarmony: false,
        artisanGuilds: false,
        scholarlyVows: false,
        sanctuaryAccord: false,
      },
    },
    buffs: {
      festivalUntilTick: 0,
    },
    diplomacy: {
      polities: {
        riverlandAgrarians: { discovered: false, embassies: 0, trades: 0 },
        mountainClans: { discovered: false, embassies: 0, trades: 0 },
        caravanConfederacy: { discovered: false, embassies: 0, trades: 0 },
        scholarRepublic: { discovered: false, embassies: 0, trades: 0 },
        maritimeLeague: { discovered: false, embassies: 0, trades: 0 },
      },
    },
    space: {
      missions: {
        lowOrbitMission: false,
        lunarMission: false,
        redPlanetMission: false,
        outerGiantsMission: false,
      },
    },
    chronology: {
      leapsPerformed: 0,
      leapCooldownUntilTick: 0,
    },
    meta: createInitialMeta(),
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

  const gardenTickFood = Number((0.8 / TICKS_PER_SECOND).toFixed(4));
  assert.equal(bought.state.buildings.gardenPlot, 1);
  // 12 paid, then 1 tick of production from 1 Garden Plot
  assert.equal(bought.state.resources.food, gardenTickFood);
  assert.deepEqual(bought.events, [
    {
      type: 'BUILDING_PURCHASED',
      buildingId: 'gardenPlot',
      count: 1,
      cost: { food: 12 },
      source: 'player',
    },
  ]);

  // Second Garden Plot costs 14
  const rejected = tick(bought.state, [{ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }]);
  assert.equal(rejected.state.buildings.gardenPlot, 1);
  assert.equal(rejected.state.resources.food, Number((gardenTickFood * 2).toFixed(4)));
  assert.deepEqual(rejected.events, []);
});

test('gardenPlot generates 0.8/sec across TICKS_PER_SECOND ticks and clamps at cap', () => {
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
    faith: 0,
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
    antiquities: 0,
    titanium: 0,
    blueprint: 0,
    spices: 0,
    silk: 0,
    oil: 0,
    concrete: 0,
    alloy: 0,
    kerosene: 0,
    starchart: 0,
    uranium: 0,
    helion: 0,
    exoticIsotope: 0,
    antimatter: 0,
    chronoCell: 0,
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

  state = tick(state).state;
  assert.equal(state.resources.food, Number((0.8 / TICKS_PER_SECOND).toFixed(4)));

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

test('enough ticks of 1 Garden Plot yield >= 14.0 food and permit buying the 2nd Garden Plot cleanly', () => {
  let state = {
    ...createInitialState(),
    resources: { food: 0 },
    buildings: { gardenPlot: 1 },
  };

  const perTick = 0.8 / TICKS_PER_SECOND;
  const ticksNeeded = Math.ceil(14 / perTick);
  for (let i = 0; i < ticksNeeded; i += 1) {
    state = tick(state).state;
  }

  const expectedBeforeBuy = Number((ticksNeeded * perTick).toFixed(4));
  assert.equal(state.resources.food, expectedBeforeBuy);
  assert.equal(canAfford(state, getBuildingCost('gardenPlot', 1)), true);

  const purchase = tick(state, [{ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }]);
  assert.equal(purchase.state.buildings.gardenPlot, 2);
  assert.equal(purchase.state.resources.food, Number((expectedBeforeBuy - 14 + 2 * perTick).toFixed(4)));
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

  // TICKS_PER_GAME_DAY = 2 seconds = 1 game day
  assert.equal(getGameClock({ tick: TICKS_PER_GAME_DAY - 1 }).dayOfSeason, 1);
  assert.equal(getGameClock({ tick: TICKS_PER_GAME_DAY }).dayOfSeason, 2);
  assert.equal(getGameClock({ tick: TICKS_PER_GAME_DAY }).elapsedSeconds, 2);

  // Season rollovers (90 days/season)
  assert.deepEqual(getGameClock({ tick: TICKS_PER_SEASON - 1 }), {
    tick: TICKS_PER_SEASON - 1,
    elapsedSeconds: (TICKS_PER_SEASON - 1) / TICKS_PER_SECOND,
    totalDays: 89,
    year: 1,
    seasonId: 'spring',
    seasonName: 'Spring',
    seasonShortName: 'Spr',
    dayOfSeason: 90,
    dayOfYear: 90,
  });

  assert.deepEqual(getGameClock({ tick: TICKS_PER_SEASON }), {
    tick: TICKS_PER_SEASON,
    elapsedSeconds: TICKS_PER_SEASON / TICKS_PER_SECOND,
    totalDays: 90,
    year: 1,
    seasonId: 'summer',
    seasonName: 'Summer',
    seasonShortName: 'Sum',
    dayOfSeason: 1,
    dayOfYear: 91,
  });

  assert.equal(getGameClock({ tick: 2 * TICKS_PER_SEASON }).seasonId, 'autumn');
  assert.equal(getGameClock({ tick: 3 * TICKS_PER_SEASON }).seasonId, 'winter');

  // Year rollover (360 days/year)
  assert.deepEqual(getGameClock({ tick: TICKS_PER_YEAR }), {
    tick: TICKS_PER_YEAR,
    elapsedSeconds: TICKS_PER_YEAR / TICKS_PER_SECOND,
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

test('getBuildingMaxCount and getTimeToMaxBuilding stay consistent across storage, rate-affecting, non-rate, and maxed buildings', () => {
  const base = createInitialState();
  const state = {
    ...base,
    resources: {
      ...base.resources,
      food: 400,
      wood: 200,
      minerals: 250,
      iron: 50,
      science: 800,
      furs: 0.4, // decays to 0 during longer waits
      ivory: 0.2,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 4,
      hut: 3,
      library: 5,
      barn: 2,
      workshop: 1,
      pasture: 1,
      mine: 2,
      smelter: 1,
      academy: 1,
      warehouse: 1,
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
      ...base.technologies,
      agriculture: true,
      animalHusbandry: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
    },
  };

  const caps = getResourceCaps(state);
  const rates = getResourceRates(state, { caps });
  const derived = { caps, rates };

  for (const buildingId of ['academy', 'barn', 'gardenPlot', 'hut', 'pasture', 'warehouse', 'workshop']) {
    const maxUncached = getBuildingMaxCount(state, buildingId);
    const maxCached = getBuildingMaxCount(state, buildingId, derived);
    assert.equal(maxCached, maxUncached, `${buildingId} maxCount mismatch`);

    const etaUncached = getTimeToMaxBuilding(state, buildingId);
    const etaCached = getTimeToMaxBuilding(state, buildingId, derived);
    assert.deepEqual(etaCached, etaUncached, `${buildingId} getTimeToMaxBuilding mismatch`);
  }

  // Already-maxed building short-circuits cleanly without error or mutation
  const hutMax = getBuildingMaxCount(state, 'hut');
  const maxedState = {
    ...state,
    buildings: { ...state.buildings, hut: hutMax },
  };
  const maxedBefore = structuredClone(maxedState);
  assert.deepEqual(getTimeToMaxBuilding(maxedState, 'hut'), {
    status: 'maxed',
    seconds: 0,
    maxCount: hutMax,
  });
  assert.deepEqual(maxedState, maxedBefore);
});

test('Calendar activates seasonal & weather food modifiers while Winter Granaries mitigates penalties', () => {
  const base = createInitialState();
  const preCalendar = {
    ...base,
    tick: 6 * TICKS_PER_SEASON + 50, // Season 6 = Autumn Harsh (-0.25) -> Winter Harsh on 7? Let's test both
    buildings: { ...base.buildings, gardenPlot: 1 },
  };
  assert.equal(getSeasonalFoodContext(preCalendar).active, false);
  assert.equal(getResourceRates(preCalendar).food, BUILDINGS.gardenPlot.productionPerSecond.food);

  // Season 0 (Spring +0.5, Normal 0 -> 1.5x)
  const springNormal = {
    ...base,
    tick: 10,
    buildings: { ...base.buildings, gardenPlot: 1 },
    technologies: { ...base.technologies, calendar: true },
  };
  assert.equal(getSeasonalFoodContext(springNormal).foodMultiplier, 1.5);
  assert.equal(getResourceRates(springNormal).food, Number((0.8 * 1.5).toFixed(6)));

  // Season 7 (Winter -0.45, Harsh -> < 1)
  const winterState = {
    ...springNormal,
    tick: 7 * TICKS_PER_SEASON + 10,
  };
  const winterCtx = getSeasonalFoodContext(winterState);
  assert.equal(winterCtx.seasonId, 'winter');
  assert.ok(winterCtx.foodMultiplier < 1);

  const mitigated = {
    ...winterState,
    upgrades: { ...winterState.upgrades, winterGranaries: true },
  };
  assert.ok(getSeasonalFoodContext(mitigated).foodMultiplier > winterCtx.foodMultiplier);
});

test('HOLD_FESTIVAL requires Drama, consumes Festival cost, boosts morale, and expires after 14400 ticks', () => {
  const base = createInitialState();
  const locked = {
    ...base,
    resources: { ...base.resources, food: 5000, culture: 1000, parchment: 50 },
  };
  const rejectedLocked = tick(locked, [{ type: 'HOLD_FESTIVAL' }]);
  assert.deepEqual(rejectedLocked.events, []);
  assert.equal(rejectedLocked.state.buffs.festivalUntilTick, 0);

  const unlocked = {
    ...locked,
    buildings: { ...locked.buildings, hut: 1, library: 1, amphitheatre: 10 },
    jobs: { ...locked.jobs, woodcutter: 2 },
    technologies: { ...locked.technologies, writing: true, drama: true },
  };
  const moraleBefore = getMorale(unlocked);
  const started = tick(unlocked, [{ type: 'HOLD_FESTIVAL' }]);
  assert.deepEqual(started.events, [
    {
      type: 'FESTIVAL_STARTED',
      untilTick: FESTIVAL_DURATION_TICKS,
      durationTicks: FESTIVAL_DURATION_TICKS,
      cost: FESTIVAL_COST,
      source: 'player',
    },
  ]);
  assert.equal(started.state.buffs.festivalUntilTick, FESTIVAL_DURATION_TICKS);
  // Amphitheatre produces culture on the same tick HOLD_FESTIVAL executes
  const tickCultureGain = Number((getResourceRates(started.state).culture / TICKS_PER_SECOND).toFixed(4));
  assert.equal(
    Number((started.state.resources.culture - tickCultureGain).toFixed(4)),
    1000 - FESTIVAL_COST.culture,
  );
  assert.equal(started.state.resources.parchment, 50 - FESTIVAL_COST.parchment);
  assert.equal(
    Number((getMorale(started.state) - moraleBefore).toFixed(4)),
    FESTIVAL_MORALE_BONUS,
  );

  // Duplicate while active is rejected
  const duplicate = tick(started.state, [{ type: 'HOLD_FESTIVAL' }]);
  assert.deepEqual(duplicate.events, []);
});

test('CONSECRATE_FAITH, Devotion Tiers, Doctrines, Sanctuaries, Priest, and Era V work accurately', () => {
  const base = createInitialState();
  const state = {
    ...base,
    resources: {
      ...base.resources,
      faith: 150,
      gold: 50,
      culture: 5000,
      science: 50000,
      parchment: 100,
      manuscript: 50,
      megalith: 20,
      antiquities: 50,
    },
    buildings: {
      ...base.buildings,
      hut: 2,
      barn: 2,
      library: 2,
      temple: 2,
      chapel: 1,
      sanctuaryGrove: 1,
      monument: 1,
    },
    jobs: { ...base.jobs, priest: 1, scholar: 1 },
    technologies: {
      ...base.technologies,
      writing: true,
      calendar: true,
      drama: true,
      philosophy: true,
      theology: true,
    },
  };

  assert.equal(isJobUnlocked(state, 'priest'), true);
  assert.equal(getSettlementEra(state).id, 'era5');
  assert.equal(getDevotionConversionMultiplier(state), 1);

  const upgraded = {
    ...state,
    upgrades: { ...state.upgrades, sacredReliquary: true },
  };
  assert.equal(getDevotionConversionMultiplier(upgraded), 1.25);

  const consecrated = tick(upgraded, [{ type: 'CONSECRATE_FAITH' }]);
  const consecrateEvent = consecrated.events.find((e) => e.type === 'FAITH_CONSECRATED');
  assert.ok(consecrateEvent);
  assert.ok(consecrateEvent.faithSpent >= 100);
  assert.ok(consecrated.state.faith.devotion >= 125);
  assert.ok(getDevotionTier(consecrated.state).tier >= 1);

  // Adopting first doctrine Solar Chant boosts priest production (+15% priest / +10% faith)
  assert.equal(Boolean(DOCTRINES.solarChant), true);
  const readyForDoctrine = {
    ...consecrated.state,
    resources: { ...consecrated.state.resources, faith: 200 },
  };
  const priestFaithBefore = getResourceRates(readyForDoctrine).faith;
  const adopted = tick(readyForDoctrine, [
    { type: 'ADOPT_DOCTRINE', doctrineId: 'solarChant' },
  ]);
  assert.equal(adopted.state.faith.tenets.solarChant, true);
  assert.ok(
    adopted.events.some(
      (e) => e.type === 'DOCTRINE_ADOPTED' && e.doctrineId === 'solarChant',
    ),
  );
  assert.ok(getResourceRates(adopted.state).faith > priestFaithBefore);

  // Monument consumes Antiquities? Check sanctuaryGrove produces antiquities
  assert.ok(getResourceRates(adopted.state).antiquities > 0);
});

test('Wave 6 Timeline Reset, Legacy curve, Epoch Perks, Challenges, Cosmetics, and Achievements work accurately', () => {
  const base = createInitialState();
  assert.equal(canResetTimeline(base), false);
  assert.equal(getPendingLegacyGain(base), 0);
  assert.equal(getLegacyProductionBonus(base), 0);

  // Build up an Era VIII run and verify Legacy breakdown
  const advanced = {
    ...base,
    tick: 1000,
    buildings: { ...base.buildings, hut: 10 }, // 20 pop -> +15 pop legacy
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      engineering: true,
      theology: true,
      electricity: true,
      nuclearFission: true,
      orbitalEngineering: true, // Era VIII -> +100 era legacy; 7 techs -> +2 tech legacy
    },
    faith: { ...base.faith, devotion: 1500 }, // Tier 3 -> +6 devotion legacy
    space: { missions: { ...base.space.missions, lowOrbitMission: true } }, // +15 mission legacy
  };
  const breakdown = getPendingLegacyBreakdown(advanced);
  assert.equal(breakdown.population, 15);
  assert.equal(breakdown.era, 100);
  assert.equal(breakdown.technologies, 2);
  assert.equal(breakdown.devotion, 6);
  assert.equal(breakdown.spaceMissions, 15);
  assert.equal(breakdown.total, 138);
  assert.equal(canResetTimeline(advanced), true);

  // Auto all never triggers reset, perk purchases, or challenge actions
  const autoAll = createDefaultAutoplay(true);
  const autoTicked = tick(advanced, [], autoAll);
  assert.equal(autoTicked.state.meta.resets, 0);
  assert.equal(autoTicked.state.meta.legacy, 0);

  // Manual RESET_TIMELINE banks Legacy, increments resets & priorTicks, latches achievements, resets run
  const resetRes = tick(advanced, [{ type: 'RESET_TIMELINE' }], autoAll);
  assert.equal(resetRes.state.meta.resets, 1);
  assert.equal(resetRes.state.meta.legacy, 138);
  assert.equal(resetRes.state.meta.totalLegacyEarned, 138);
  assert.equal(resetRes.state.meta.stats.priorTicks, 1000);
  assert.equal(resetRes.state.meta.stats.maxPopulation, 20);
  assert.equal(resetRes.state.meta.stats.highestEraId, 'era8');
  assert.equal(isAchievementUnlocked(resetRes.state, 'firstReset'), true);
  assert.equal(isAchievementUnlocked(resetRes.state, 'spacefaringAge'), true);
  assert.equal(isCosmeticUnlocked(resetRes.state, 'crest', 'epochWanderer'), true);
  assert.equal(isCosmeticUnlocked(resetRes.state, 'theme', 'astral'), true);
  assert.equal(isCosmeticUnlocked(resetRes.state, 'theme', 'verdant'), true);
  assert.equal(resetRes.state.tick, 1); // 0 on reset + 1 tick elapsed
  assert.ok(resetRes.events.some((ev) => ev.type === 'TIMELINE_RESET' && ev.legacyGained === 138));

  // Verify Legacy diminishing returns curve: 138 * 0.005 = 0.69 -> 0.5 + (1.5 * 0.19) / (1.5 + 0.19)
  const expectedBonus = Math.round((0.5 + (1.5 * 0.19) / (1.5 + 0.19)) * 1e6) / 1e6;
  assert.equal(getLegacyProductionBonus(resetRes.state), expectedBonus);

  // Epoch Perks: Head-Start Supplies -> Pioneer Charter, Accelerated Tempo -> Inherited Momentum, Scholarly Lineage, Master Artisans, Expedited Logistics, Chronicle Atelier
  assert.equal(isEpochPerkUnlocked(resetRes.state, 'pioneerCharter'), false);
  assert.equal(canBuyEpochPerk(resetRes.state, 'pioneerCharter'), false);
  let perkState = tick(resetRes.state, [{ type: 'BUY_EPOCH_PERK', perkId: 'headStartSupplies' }]).state;
  assert.equal(isEpochPerkOwned(perkState, 'headStartSupplies'), true);
  assert.equal(isEpochPerkUnlocked(perkState, 'pioneerCharter'), true);
  perkState = tick(perkState, [
    { type: 'BUY_EPOCH_PERK', perkId: 'pioneerCharter' },
    { type: 'BUY_EPOCH_PERK', perkId: 'acceleratedTempo' },
    { type: 'BUY_EPOCH_PERK', perkId: 'scholarlyLineage' },
    { type: 'BUY_EPOCH_PERK', perkId: 'masterArtisans' },
    { type: 'BUY_EPOCH_PERK', perkId: 'chronicleAtelier' },
  ]).state;
  assert.equal(isCosmeticUnlocked(perkState, 'crest', 'architectOfAges'), true);
  assert.equal(isCosmeticUnlocked(perkState, 'theme', 'crimson'), true);
  // 138 - (10 + 15 + 20 + 25 + 30 + 25) = 13 Legacy left
  assert.equal(perkState.meta.legacy, 13);
  // Verify Scholarly Lineage discounts Science tech cost by 10%
  assert.equal(getTechCost(perkState, 'mining').science, 360);
  // Verify Master Artisans adds +25% craft multiplier
  assert.equal(getCraftMultiplier(perkState), 1.25);

  // Select cosmetics
  const styled = tick(perkState, [
    { type: 'SELECT_COSMETIC', kind: 'crest', id: 'architectOfAges' },
    { type: 'SELECT_COSMETIC', kind: 'theme', id: 'crimson' },
  ]).state;
  assert.equal(styled.meta.cosmetics.crestId, 'architectOfAges');
  assert.equal(styled.meta.cosmetics.themeId, 'crimson');

  // Start Endless Winter challenge: head-start perks apply cleanly and Harsh Winter is active
  const winterRun = tick(styled, [{ type: 'START_CHALLENGE', challengeId: 'endlessWinter' }]).state;
  assert.equal(getActiveChallenge(winterRun).id, 'endlessWinter');
  assert.ok(winterRun.buildings.gardenPlot >= 2);
  assert.ok(winterRun.buildings.hut >= 1);
  assert.ok(winterRun.buildings.library >= 1);
  assert.ok(winterRun.buildings.barn >= 1);
  assert.equal(winterRun.technologies.agriculture, true);
  assert.equal(getSeasonalFoodContext(winterRun).forced, true);
  assert.equal(getSeasonalFoodContext(winterRun).foodMultiplier, 0.4);
  // Cannot start another challenge while active
  assert.equal(canStartChallenge(winterRun, 'autarky'), false);

  // Meeting goal allows COMPLETE_CHALLENGE and grants +35 Legacy + Frostbearer crest
  const winterGoalReady = {
    ...winterRun,
    technologies: { ...winterRun.technologies, engineering: true },
  };
  assert.equal(isActiveChallengeGoalMet(winterGoalReady), true);
  assert.equal(canCompleteChallenge(winterGoalReady), true);
  const completedWinter = tick(winterGoalReady, [{ type: 'COMPLETE_CHALLENGE' }]);
  assert.equal(getActiveChallenge(completedWinter.state), null);
  assert.equal(isChallengeCompleted(completedWinter.state, 'endlessWinter'), true);
  assert.equal(completedWinter.state.meta.legacy, 48); // 13 + 35
  assert.equal(isCosmeticUnlocked(completedWinter.state, 'crest', 'frostbearer'), true);
  assert.equal(isAchievementUnlocked(completedWinter.state, 'challengeVictor'), true);

  // Frugal Stores halves finite storage caps including getBuildingMaxCount
  const frugalStart = tick(completedWinter.state, [{ type: 'START_CHALLENGE', challengeId: 'frugalStores' }]).state;
  assert.equal(getGlobalStorageMultiplier(frugalStart), 0.5);
  assert.equal(getResourceCaps(frugalStart).food, 1750); // (1000 base + 2500 barn) * 0.5
  assert.equal(getResourceCaps(frugalStart).wood, 200); // (200 base + 200 barn) * 0.5
  assert.ok(getBuildingMaxCount(frugalStart, 'library') < getBuildingMaxCount(completedWinter.state, 'library'));

  // Abandon Frugal Stores and start Autarky -> diplomacy disabled
  const abandoned = tick(frugalStart, [{ type: 'ABANDON_CHALLENGE' }]).state;
  assert.equal(getActiveChallenge(abandoned), null);
  const autarkyStart = tick(abandoned, [{ type: 'START_CHALLENGE', challengeId: 'autarky' }]).state;
  assert.equal(isDiplomacyDisabled(autarkyStart), true);
  const autarkyRich = {
    ...autarkyStart,
    technologies: { ...autarkyStart.technologies, currency: true, civilService: true },
    resources: { ...autarkyStart.resources, gold: 500, culture: 500 },
  };
  assert.equal(canDiscoverPolity(autarkyRich, 'riverlandAgrarians'), false);
  const abandonedAutarky = tick(autarkyRich, [{ type: 'ABANDON_CHALLENGE' }]).state;

  // Ironman disables autoplay completely
  const ironmanStart = tick(abandonedAutarky, [{ type: 'START_CHALLENGE', challengeId: 'ironman' }], autoAll).state;
  assert.equal(isAutoplayDisabled(ironmanStart), true);
  const ironmanTick = tick(
    { ...ironmanStart, resources: { ...ironmanStart.resources, food: 500 } },
    [],
    autoAll,
  );
  assert.equal(ironmanTick.events.length, 0);
  assert.equal(ironmanTick.state.buildings.gardenPlot, 2); // unchanged by autoplay
  assert.equal(canAbandonChallenge(ironmanStart), true);
  assert.equal(getLifetimeStats(ironmanStart).challengesCompleted, 1);
  assert.ok(EPOCH_PERKS.acceleratedTempo && CHALLENGES.ironman);
});

test('Wave 7 Chronology, Chrono-Forge, Chrono-Anchor carry-over, Epoch Leaps, Deep-Time Archive, Era IX, and cosmetics work accurately', () => {
  const base = createInitialState();
  const preChronology = {
    ...base,
    resources: {
      ...base.resources,
      food: 5000,
      wood: 2000,
      minerals: 2000,
      iron: 500,
      coal: 200,
      gold: 100,
      titanium: 400,
      alloy: 500,
      concrete: 500,
      kerosene: 200,
      blueprint: 500,
      starchart: 2000,
      uranium: 200,
      helion: 500,
      exoticIsotope: 500,
      antimatter: 260,
      megalith: 200,
      compendium: 25000,
      science: 800000,
      stamina: 100,
      faith: 90,
      furs: 50,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 15,
      hut: 6, // 12 settlers
      barn: 6,
      library: 40,
      academy: 40,
      observatory: 60,
      workshop: 2,
      vault: 4,
      reactor: 6,
      lunarOutpost: 6,
      cryoStorage: 10,
      solarArray: 8, // plenty of power headroom
      antimatterContainment: 6,
      deepSpaceBeacon: 4,
    },
    activeBuildings: {
      ...base.activeBuildings,
      reactor: 6,
      antimatterContainment: 6,
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      rocketry: true,
      orbitalEngineering: true,
      deepSpacePropulsion: true,
      exoticPhysics: true,
    },
    space: {
      missions: {
        lowOrbitMission: true,
        lunarMission: true,
        redPlanetMission: true,
        outerGiantsMission: true,
      },
    },
  };

  assert.equal(isChronologyUnlocked(preChronology), true);
  assert.equal(getSettlementEra(preChronology).id, 'era8');

  // 1. Research Chronology -> Era IX, Chrono-Keeper crest, Deep-Time Violet theme, Chrono-Forge
  let res = tick(preChronology, [{ type: 'RESEARCH_TECH', techId: 'chronology' }]);
  assert.equal(res.state.technologies.chronology, true);
  assert.equal(getSettlementEra(res.state).id, 'era9');
  assert.equal(isAchievementUnlocked(res.state, 'chronologyAge'), true);
  assert.equal(isCosmeticUnlocked(res.state, 'crest', 'chronoKeeper'), true);
  assert.equal(isCosmeticUnlocked(res.state, 'theme', 'chronos'), true);
  assert.equal(getPendingLegacyBreakdown(res.state).era, 160);

  // 2. Build Chrono-Forge, activate it, verify cap continuity for Antimatter Containment & Chrono Cell production
  res = tick(res.state, [
    { type: 'BUY_BUILDING', buildingId: 'chronoForge' },
    { type: 'SET_BUILDING_ACTIVE', buildingId: 'chronoForge', delta: 1 },
  ]);
  assert.equal(res.state.buildings.chronoForge, 1);
  assert.equal(res.state.activeBuildings.chronoForge, 1);
  assert.equal(hasActiveToggleableConsumer(res.state, 'antimatter', 'antimatterContainment'), true);
  assert.ok(getResourceRates(res.state).chronoCell > 0);

  // 3. Temporal Calibration + Temporal Anchoring + Chrono-Anchor + Resonance Coils
  res = tick(
    {
      ...res.state,
      resources: {
        ...res.state.resources,
        chronoCell: 200,
        science: 420000,
        antimatter: 360,
        helion: 500,
        alloy: 1000,
        concrete: 1000,
        exoticIsotope: 1000,
      },
    },
    [
      { type: 'BUY_UPGRADE', upgradeId: 'temporalCalibration' },
      { type: 'RESEARCH_TECH', techId: 'temporalAnchoring' },
      { type: 'BUY_BUILDING', buildingId: 'chronoAnchor' },
      { type: 'BUY_BUILDING', buildingId: 'chronoAnchor' },
    ],
  );
  res = tick(
    {
      ...res.state,
      resources: {
        ...res.state.resources,
        science: 400000,
        antimatter: 200,
      },
    },
    [{ type: 'BUY_UPGRADE', upgradeId: 'resonanceCoils' }],
  );
  assert.equal(res.state.upgrades.temporalCalibration, true);
  assert.equal(res.state.technologies.temporalAnchoring, true);
  assert.equal(res.state.buildings.chronoAnchor, 2);
  assert.equal(res.state.upgrades.resonanceCoils, true);

  // Carry-over fraction with 2 Chrono-Anchors * 0.02 * 1.5 (Resonance Coils) = 0.06 (linear below 0.25 soft-cap)
  assert.equal(getChronoAnchorCarryOverFraction(res.state), 0.06);
  // Above 0.25 soft-cap (e.g. 10 Chrono-Anchors -> 0.30 raw -> soft-capped at 0.296875)
  const expectedSoftCapped = Math.round((0.25 + (0.75 * 0.05) / (0.75 + 0.05)) * 1e6) / 1e6;
  assert.equal(
    getChronoAnchorCarryOverFraction({
      ...res.state,
      buildings: { ...res.state.buildings, chronoAnchor: 10 },
    }),
    expectedSoftCapped,
  );
  const carrySnapshot = computeChronoAnchorCarryOver(res.state);
  assert.equal(carrySnapshot.resources.stamina, undefined);
  assert.equal(carrySnapshot.resources.faith, undefined);
  assert.ok(carrySnapshot.resources.chronoCell > 0);
  const preview = getChronoAnchorCarryOverPreview(res.state);
  assert.ok(preview.resources.food <= getResourceCaps(createInitialState()).food);

  // 4. Deep-Time Engineering + Deep-Time Archive + Chronicle Vault (unbounded) + Archive Indexing
  res = tick(
    {
      ...res.state,
      resources: {
        ...res.state.resources,
        science: 400000,
        antimatter: 400,
        chronoCell: 200,
        megalith: 500,
        compendium: 25000,
      },
    },
    [
      { type: 'RESEARCH_TECH', techId: 'deepTimeEngineering' },
      { type: 'BUY_BUILDING', buildingId: 'deepTimeArchive' },
      { type: 'BUY_BUILDING', buildingId: 'chronicleVault' },
    ],
  );
  res = tick(
    {
      ...res.state,
      resources: {
        ...res.state.resources,
        science: 400000,
        antimatter: 200,
      },
    },
    [{ type: 'BUY_UPGRADE', upgradeId: 'archiveIndexing' }],
  );
  assert.equal(res.state.technologies.deepTimeEngineering, true);
  assert.equal(res.state.buildings.deepTimeArchive, 1);
  assert.equal(res.state.buildings.chronicleVault, 1);
  assert.equal(res.state.upgrades.archiveIndexing, true);
  assert.equal(isAchievementUnlocked(res.state, 'deepTimeArchivist'), true);
  assert.equal(getBuildingMaxCount(res.state, 'chronicleVault'), null);
  const archiveStats = getDeepTimeArchiveStats(res.state);
  assert.equal(archiveStats.totalDepth, 2);
  assert.ok(archiveStats.globalProductionBonus > 0.25);

  // 5. Auto all NEVER triggers EPOCH_LEAP
  const autoAll = createDefaultAutoplay(true);
  const autoTicked = tick(res.state, [], autoAll);
  assert.equal(autoTicked.state.chronology.leapsPerformed, 0);
  assert.equal(autoTicked.events.some((ev) => ev.type === 'EPOCH_LEAPED'), false);

  // 6. Manual EPOCH_LEAP executes fastForward deterministically, escalates cost, and applies reduced cooldown
  assert.equal(isEpochLeapUnlocked(res.state, 'seasonLeap'), true);
  assert.equal(isEpochLeapUnlocked(res.state, 'decadeLeap'), true);
  assert.equal(canTriggerEpochLeap(res.state, 'seasonLeap'), true);
  assert.deepEqual(getEpochLeapCost(res.state, 'seasonLeap'), { chronoCell: 5 });
  assert.equal(getEpochLeapCooldownTicks(res.state, 'seasonLeap'), 240); // 300 * 0.8 (Resonance Coils)

  const preLeapState = {
    ...res.state,
    resources: { ...res.state.resources, chronoCell: 100 },
  };
  const leapRes = tick(preLeapState, [{ type: 'EPOCH_LEAP', leapId: 'seasonLeap' }], autoAll);
  assert.equal(leapRes.state.tick, preLeapState.tick + EPOCH_LEAPS.seasonLeap.leapTicks + 1);
  assert.equal(leapRes.state.chronology.leapsPerformed, 1);
  assert.equal(leapRes.state.meta.stats.totalEpochLeaps, 1);
  assert.equal(isAchievementUnlocked(leapRes.state, 'epochLeaper'), true);
  assert.equal(getEpochLeapRemainingCooldownTicks(leapRes.state), 240);
  assert.equal(canTriggerEpochLeap(leapRes.state, 'seasonLeap'), false);
  assert.deepEqual(getEpochLeapCost(leapRes.state, 'seasonLeap'), { chronoCell: 6 }); // ceil(5 * 1.15)
  assert.ok(leapRes.events.some((ev) => ev.type === 'EPOCH_LEAPED' && ev.leapId === 'seasonLeap'));

  // Ironman obeys null autoplay during EPOCH_LEAP
  const ironLeapStart = {
    ...preLeapState,
    meta: { ...preLeapState.meta, activeChallenge: 'ironman' },
  };
  const ironLeaped = tick(ironLeapStart, [{ type: 'EPOCH_LEAP', leapId: 'seasonLeap' }], autoAll).state;
  assert.equal(ironLeaped.buildings.gardenPlot, ironLeapStart.buildings.gardenPlot);

  // 7. Voluntary RESET_TIMELINE carries over resources (clamped to caps) while START_CHALLENGE does NOT
  const resetWithCarry = tick(
    {
      ...leapRes.state,
      resources: { ...leapRes.state.resources, chronoCell: 100, alloy: 500, food: 5000 },
    },
    [{ type: 'RESET_TIMELINE' }],
  );
  assert.ok(resetWithCarry.state.resources.chronoCell > 0);
  assert.ok(resetWithCarry.state.resources.alloy > 0);
  assert.equal(resetWithCarry.state.resources.stamina, 0);
  assert.equal(resetWithCarry.state.resources.faith, 0);
  assert.equal(resetWithCarry.state.chronology.leapsPerformed, 0);
  assert.ok(
    resetWithCarry.events.some(
      (ev) => ev.type === 'TIMELINE_RESET' && ev.carryOverFraction > 0 && ev.carriedResourceCount > 0,
    ),
  );

  // START_CHALLENGE with Chrono-Anchors must NOT carry over resources
  const challengeReset = tick(leapRes.state, [{ type: 'START_CHALLENGE', challengeId: 'endlessWinter' }]).state;
  assert.equal(challengeReset.resources.chronoCell, 0);
  assert.equal(challengeReset.resources.alloy, 0);
});
