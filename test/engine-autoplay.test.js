import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_MORALE,
  BUILDINGS,
  COMPENDIUM_SCIENCE_CAP_MAX_RATIO,
  COMPENDIUM_SCIENCE_CAP_PER_UNIT,
  DOCTRINES,
  EXPEDITIONS,
  FESTIVAL_COST,
  FOOD_UPKEEP_REDUCTION_SOFT_CAP,
  JOBS,
  LUXURY_UPKEEP_REDUCTION_SOFT_CAP,
  MIN_MORALE,
  MORALE_PENALTY_REDUCTION_SOFT_CAP,
  OVERPOPULATION_FREE_SETTLERS,
  POLITIES,
  RECIPES,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  SPACE_MISSIONS,
  TECHNOLOGIES,
  TICKS_PER_SEASON,
  TICKS_PER_SECOND,
  TRADE_LUXURY_AUTO_TARGET,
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
  getAutoplayExpeditionLaunchCount,
  getAutoplayExpeditionThresholdCost,
  getAutoplayRecipeInputReserve,
  getAutoplayRecipeThresholdCost,
  getAutoplaySummary,
  getAutoplayUnlockReserves,
  getAssignedWorkers,
  getBuildingCost,
  getBuildingMaxCount,
  getBuildingMaxProgress,
  getBuildingMoraleBonus,
  getCompendiumScienceCapDetails,
  getCostProgress,
  getCraftMultiplier,
  getEnergyContext,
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
  getSpaceMissionCost,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToEmptySeconds,
  getTimeToMaxBuilding,
  hasActiveToggleableConsumer,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  isBuildingUnlocked,
  isExpeditionUnlocked,
  isJobUnlocked,
  isRecipeUnlocked,
  isSpaceMissionCompleted,
  isTechResearched,
  isTechUnlocked,
  isToggleableBuilding,
  isUpgradePurchased,
  isUpgradeUnlocked,
  stepTicks,
  tick,
  wouldBuildingCauseBrownout,
  wouldBuildingMakeRateNegative,
} from '../src/engine/simulation.js';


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
      chapel: false,
      sanctuaryGrove: false,
      monument: false,
      harbor: false,
      tradeShip: false,
      quarry: false,
      mint: false,
      oilWell: false,
      steamworks: false,
      calciner: false,
      magneto: false,
      factory: false,
      biolab: false,
      observatory: false,
      vault: false,
      accelerator: false,
      reactor: false,
      spaceport: false,
      satellite: false,
      orbitalStation: false,
      lunarOutpost: false,
      cryoStorage: false,
      dustExtractor: false,
      beltHarvester: false,
      orbitalRefinery: false,
      gasSkimmer: false,
      solarArray: false,
      antimatterContainment: false,
      deepSpaceBeacon: false,
      chronoForge: false,
      chronoAnchor: false,
      deepTimeArchive: false,
      chronicleVault: false,
    },
    activeBuildings: {
      smelter: false,
      mint: false,
      steamworks: false,
      calciner: false,
      magneto: false,
      accelerator: false,
      reactor: false,
      orbitalRefinery: false,
      antimatterContainment: false,
      chronoForge: false,
    },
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
      craftBlueprint: false,
      craftAlloy: false,
      craftConcrete: false,
      craftKerosene: false,
    },
    jobs: {
      woodcutter: false,
      scholar: false,
      farmer: false,
      hunter: false,
      miner: false,
      priest: false,
      geologist: false,
      engineer: false,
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
    expeditions: { sendHunters: false, skySurvey: false },
    doctrines: {
      solarChant: false,
      harvestBlessing: false,
      civicHarmony: false,
      artisanGuilds: false,
      scholarlyVows: false,
      sanctuaryAccord: false,
    },
    civic: {
      holdFestival: false,
      consecrateFaith: false,
    },
    diplomacy: {
      riverlandAgrarians: false,
      mountainClans: false,
      caravanConfederacy: false,
      scholarRepublic: false,
      maritimeLeague: false,
    },
    embassies: {
      riverlandAgrarians: false,
      mountainClans: false,
      caravanConfederacy: false,
      scholarRepublic: false,
      maritimeLeague: false,
    },
    trades: {
      riverlandAgrarians: false,
      mountainClans: false,
      caravanConfederacy: false,
      scholarRepublic: false,
      maritimeLeague: false,
    },
    spaceMissions: {
      lowOrbitMission: false,
      lunarMission: false,
      redPlanetMission: false,
      outerGiantsMission: false,
    },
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
  assert.equal(firstTick.state.resources.food, Number((0.8 / TICKS_PER_SECOND).toFixed(4)));
  assert.deepEqual(firstTick.events, [
    {
      type: 'BUILDING_PURCHASED',
      buildingId: 'gardenPlot',
      count: 1,
      cost: { food: 12 },
      source: 'autoplay',
    },
  ]);

  // Over enough ticks with autoplay enabled, it buys both 1st (12) and 2nd (14) Garden Plot
  state = firstTick.state;
  const autoEvents = [...firstTick.events];
  const targetTicks = Math.ceil(14 / (0.8 / TICKS_PER_SECOND)) + 5;
  for (let i = 1; i < targetTicks; i += 1) {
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
  // 1 wood from refineFood + 1 tick from 2 woodcutters (0.4/s)
  assert.equal(res.state.resources.wood, Number((1 + 0.4 / TICKS_PER_SECOND).toFixed(4)));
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
    priest: 0,
    geologist: 0,
    engineer: 0,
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
    priest: 0,
    geologist: 0,
    engineer: 0,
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
  // 3 Huts (6 settlers) consume 6 * 0.02 / TICKS_PER_SECOND furs and 6 * 0.01 / TICKS_PER_SECOND ivory on the same tick
  assert.equal(
    hunted.state.resources.furs,
    Number((30 - (6 * 0.02) / TICKS_PER_SECOND).toFixed(4)),
  );
  assert.equal(
    hunted.state.resources.ivory,
    Number((10 - (6 * 0.01) / TICKS_PER_SECOND).toFixed(4)),
  );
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
    priest: 0,
    geologist: 0,
    engineer: 0,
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
    Object.keys(EXPEDITIONS).length +
    Object.keys(DOCTRINES).length +
    2 +
    Object.keys(POLITIES).length * 3 +
    Object.keys(SPACE_MISSIONS).length;

  for (const section of [
    allOn.buildings,
    allOn.activeBuildings,
    allOn.recipes,
    allOn.jobs,
    allOn.technologies,
    allOn.upgrades,
    allOn.expeditions,
    allOn.doctrines,
    allOn.civic,
    allOn.diplomacy,
    allOn.embassies,
    allOn.trades,
    allOn.spaceMissions,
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

  assert.deepEqual(computeAutoplayActiveBuildingTargets(state, autoplay), {
    smelter: 3,
    steamworks: 0,
    magneto: 0,
    calciner: 0,
    accelerator: 0,
    reactor: 0,
    mint: 0,
    orbitalRefinery: 0,
    antimatterContainment: 0,
    chronoForge: 0,
  });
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
  assert.deepEqual(computeAutoplayActiveBuildingTargets(fullIron, autoplay), {
    smelter: 3,
    steamworks: 0,
    magneto: 0,
    calciner: 0,
    accelerator: 0,
    reactor: 0,
    mint: 0,
    orbitalRefinery: 0,
    antimatterContainment: 0,
    chronoForge: 0,
  });
  const rFull = tick(fullIron, [], autoplay);
  assert.equal(rFull.state.activeBuildings.smelter, 3);
  assert.deepEqual(rFull.events, []);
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
  assert.equal(
    blocked.state.resources.furs,
    Number((100 - (2 * 0.02) / TICKS_PER_SECOND).toFixed(4)),
  ); // 2 settlers consume luxury per tick; reserve preserved!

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

test('autoplay rebalances extra Farmers during Harsh Winter when Calendar is active', () => {
  const base = createInitialState();
  const state = {
    ...base,
    tick: 3 * TICKS_PER_SEASON + 5, // Winter
    resources: { ...base.resources, food: 500 },
    buildings: { ...base.buildings, gardenPlot: 2, hut: 3, library: 1 }, // 6 settlers
    technologies: { ...base.technologies, agriculture: true, calendar: true },
  };
  const targets = computeAutoplayJobTargets(state, {
    jobs: { woodcutter: true, scholar: true, farmer: true },
  });
  // During winter with reduced gardenPlot output, farmer priority ensures non-negative food
  const post = { ...state, jobs: targets };
  assert.ok(getResourceRates(post).food >= 0);
  assert.ok(targets.farmer >= 2);
});

test('autoplay civic directives launch Festivals reserve-safely, consecrate Faith only at cap, and adopt Doctrines', () => {
  const base = createInitialState();
  const festState = {
    ...base,
    resources: {
      ...base.resources,
      food: FESTIVAL_COST.food + 250,
      culture: FESTIVAL_COST.culture + 10,
      parchment: FESTIVAL_COST.parchment + 1,
    },
    technologies: { ...base.technologies, drama: true },
  };
  const festRes = tick(festState, [], { civic: { holdFestival: true } });
  assert.ok(festRes.events.some((e) => e.type === 'FESTIVAL_STARTED' && e.source === 'autoplay'));
  assert.ok(festRes.state.buffs.festivalUntilTick > festRes.state.tick);

  // Consecrate Faith waits until cap and does not oscillate
  const subCapFaith = {
    ...base,
    resources: { ...base.resources, faith: 50 },
    buildings: { ...base.buildings, temple: 2 },
    technologies: { ...base.technologies, theology: true },
  };
  const waitFaith = tick(subCapFaith, [], { civic: { consecrateFaith: true } });
  assert.equal(waitFaith.events.length, 0);
  assert.equal(waitFaith.state.faith.devotion, 0);

  const faithCap = getResourceCaps(subCapFaith).faith;
  const atCapFaith = {
    ...subCapFaith,
    resources: { ...subCapFaith.resources, faith: faithCap },
  };
  const consecrated = tick(atCapFaith, [], { civic: { consecrateFaith: true } });
  assert.ok(
    consecrated.events.some((e) => e.type === 'FAITH_CONSECRATED' && e.source === 'autoplay'),
  );
  assert.equal(consecrated.state.faith.devotion, faithCap);
  assert.equal(consecrated.state.resources.faith, 0);

  // Doctrine autoplay adopts unlocked doctrine when affordable
  const docReady = {
    ...base,
    resources: {
      ...base.resources,
      faith: DOCTRINES.solarChant.cost.faith ?? 150,
      gold: DOCTRINES.solarChant.cost.gold ?? 15,
    },
    buildings: { ...base.buildings, barn: 2, temple: 5, chapel: 2, library: 5 },
    technologies: { ...base.technologies, theology: true },
    faith: { devotion: DOCTRINES.solarChant.requires.minDevotion + 10, tenets: {} },
  };
  const docRes = tick(docReady, [], { doctrines: { solarChant: true } });
  assert.equal(docRes.state.faith.tenets.solarChant, true);
  assert.ok(
    docRes.events.some(
      (e) => e.type === 'DOCTRINE_ADOPTED' && e.doctrineId === 'solarChant' && e.source === 'autoplay',
    ),
  );
});

test('consumer-aware auto-craft lets craftMegalith craft ahead of craftScaffold when Monument is unlocked and unlocked reserves want megalith', () => {
  const base = createInitialState();
  const state = {
    ...base,
    resources: {
      ...base.resources,
      beam: 30,
      slab: 70,
      plate: 25,
      scaffold: 10,
      culture: 1500,
      science: 15000,
    },
    buildings: { ...base.buildings, workshop: 3, barn: 5, warehouse: 1, temple: 2, sanctuaryGrove: 1 },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      construction: true,
      engineering: true,
      writing: true,
      philosophy: true,
      theology: true,
    },
  };
  // Monument unlocked with scaffold demand satisfied -> megalith stays in consumer demand (threshold 20 beam),
  // while craftScaffold falls back to full beam reserve (threshold 43 > 30), so craftMegalith runs first.
  const res = tick(state, [], { recipes: { craftScaffold: true, craftMegalith: true } });
  assert.ok(res.state.resources.megalith > 0);
  assert.equal(res.state.resources.scaffold, 10);
});

test('autoplay bulk crafts surplus above reserves and bulk launches expeditions without violating reserves or caps', () => {
  const base = createInitialState();
  // Workshop 0, Hut 0, Wood cap = 200 (Library cost 25? Locked? No, Woodcutter/Hut=1 cost 10 wood reserve)
  const bulkCraftState = {
    ...base,
    resources: {
      ...base.resources,
      food: 950,
      wood: 100,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 10, // reserve for next plot ~ 12*1.15^10 = 49
      hut: 0, // cost 5 wood
      barn: 1, // wood cap = 400
    },
  };
  // food surplus = 950 - 49 = 901 -> bulk refineFood crafts 9 times in 1 tick while keeping food >= 49
  const crafted = tick(bulkCraftState, [], { recipes: { refineFood: true } });
  assert.equal(crafted.events.length, 1);
  assert.equal(crafted.events[0].type, 'RECIPE_CRAFTED');
  assert.equal(crafted.events[0].count, 9);
  assert.equal(crafted.state.resources.wood, 109);
  assert.ok(crafted.state.resources.food >= 49);

  // Bulk expeditions: 350 stamina -> launches 3 times in 1 tick leaving 50 stamina
  const bulkHuntState = {
    ...base,
    buildings: { ...base.buildings, hut: 6 }, // stamina cap 400
    resources: { ...base.resources, food: 500, stamina: 350 },
    technologies: { ...base.technologies, archery: true },
  };
  const hunted = tick(bulkHuntState, [], { expeditions: { sendHunters: true } });
  assert.equal(hunted.events.length, 1);
  assert.equal(hunted.events[0].type, 'EXPEDITION_LAUNCHED');
  assert.equal(hunted.events[0].count, 3);
  assert.equal(hunted.state.resources.stamina, 50);
  assert.equal(hunted.state.resources.whiteStags, 0.15);
});

test('Wave 2 autoplay discovers polities, builds embassies, trades demand-safely with priority, and skips full tradeShip berths', () => {
  const base = createInitialState();
  // 1. Capacity-capped Trade Ship does not inflate scaffold/plate/gold reserves
  const capShipState = {
    ...base,
    resources: { ...base.resources, scaffold: 20, plate: 30, gold: 20, wood: 100 },
    buildings: { ...base.buildings, harbor: 1, tradeShip: 3, workshop: 1 }, // 3/3 ships full
    technologies: { ...base.technologies, navigation: true, currency: true },
  };
  // Only unlocked 2nd Harbor reserves plate (18); capacity-capped Trade Ship does not reserve plate (29)
  assert.equal(getAutoplayRecipeInputReserve(capShipState, 'plate'), 18);
  assert.equal(
    getAutoplayRecipeInputReserve(
      { ...capShipState, buildings: { ...capShipState.buildings, harbor: 2 } },
      'plate',
    ),
    29,
  );
  const shipBlocked = tick(capShipState, [], { buildings: { tradeShip: true } });
  assert.equal(shipBlocked.state.buildings.tradeShip, 3);
  assert.equal(shipBlocked.events.length, 0);

  // 2. Shared-input gold trade priority: Maritime League (priority 4) holds gold away from Riverland Agrarians (priority 1)
  // when Maritime League needs Titanium and has Iron+Coal ready
  const sharedGoldState = {
    ...base,
    resources: {
      ...base.resources,
      food: 1500,
      wood: 200,
      iron: 200,
      coal: 200,
      gold: 45, // above Maritime League threshold (25 + riverland embassy reserve 15 = 40)
      titanium: 0,
      spices: 0,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 5,
      barn: 4, // food 11000, wood 1000, minerals 1250, iron 250, coal 260
      tradepost: 2, // gold cap 60
      harbor: 1, // titanium cap 75
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      engineering: true,
      currency: true,
      navigation: true,
    },
    diplomacy: {
      polities: {
        ...base.diplomacy.polities,
        riverlandAgrarians: { discovered: true, embassies: 0, trades: 0 }, // embassy gold 15
        maritimeLeague: { discovered: true, embassies: 0, trades: 0 }, // embassy gold 45 (culture>cap)
      },
    },
  };
  // Maritime League threshold = 40 gold; Riverland threshold = 25 gold; at gold=26, Riverland yields to Maritime League!
  const waitGold = {
    ...sharedGoldState,
    resources: { ...sharedGoldState.resources, gold: 26 },
  };
  const afterYield = tick(waitGold, [], {
    trades: { riverlandAgrarians: true, maritimeLeague: true },
  });
  assert.equal(afterYield.state.diplomacy.polities.riverlandAgrarians.trades, 0);
  assert.equal(afterYield.state.diplomacy.polities.maritimeLeague.trades, 0);

  // At gold=45 (>= 40), Maritime League executes first
  const afterMaritime = tick(sharedGoldState, [], {
    trades: { riverlandAgrarians: true, maritimeLeague: true },
  });
  assert.equal(afterMaritime.state.diplomacy.polities.maritimeLeague.trades, 1);
  assert.ok(afterMaritime.state.resources.titanium > 0);

  // 3. Luxury target stops Caravan Confederacy once Spices & Silk >= TRADE_LUXURY_AUTO_TARGET and Gold cap is full
  const luxuryDoneState = {
    ...base,
    resources: {
      ...base.resources,
      ivory: 500,
      spices: TRADE_LUXURY_AUTO_TARGET,
      silk: TRADE_LUXURY_AUTO_TARGET,
      gold: 75, // gold cap = 10 + 4*10 (barn) + 25 (tradepost) = 75
    },
    buildings: { ...base.buildings, barn: 4, tradepost: 1 },
    technologies: { ...base.technologies, currency: true, philosophy: true, civilService: true },
    diplomacy: {
      polities: {
        ...base.diplomacy.polities,
        caravanConfederacy: { discovered: true, embassies: 0, trades: 0 },
      },
    },
  };
  const noExtraTrade = tick(luxuryDoneState, [], { trades: { caravanConfederacy: true } });
  assert.equal(noExtraTrade.state.diplomacy.polities.caravanConfederacy.trades, 0);

  // 4. Envoy discovery & Embassy autoplay
  const envoyState = {
    ...base,
    resources: { ...base.resources, food: 800, wood: 400, minerals: 400, gold: 50, culture: 150 },
    buildings: { ...base.buildings, barn: 2, tradepost: 1, amphitheatre: 2 },
    technologies: { ...base.technologies, currency: true, writing: true },
  };
  const afterEnvoy = tick(envoyState, [], {
    diplomacy: { riverlandAgrarians: true },
    embassies: { riverlandAgrarians: true },
  });
  assert.equal(afterEnvoy.state.diplomacy.polities.riverlandAgrarians.discovered, true);
  assert.equal(afterEnvoy.state.diplomacy.polities.riverlandAgrarians.embassies, 1);
});

test('Wave 3 autoplay enforces brownout safety, toggleable priority order, fuel margins, and Calciner power budget', () => {
  const base = createInitialState();

  // 1. wouldBuildingCauseBrownout blocks buying Factory into power deficit, and allows it once Steamworks covers demand
  const prePower = {
    ...base,
    resources: {
      ...base.resources,
      food: 1000,
      concrete: 30,
      alloy: 20,
      blueprint: 20,
      coal: 50,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 4,
      hut: 2,
      quarry: 2, // +0.12 coal/s
      steamworks: 0,
      factory: 0,
    },
    technologies: {
      ...base.technologies,
      chemistry: true,
      electricity: true,
      metallurgy: true,
      industrialization: true,
    },
  };
  const factoryAuto = {
    ...createDefaultAutoplay(false),
    buildings: { factory: true },
    activeBuildings: { steamworks: true },
  };
  assert.equal(wouldBuildingCauseBrownout(prePower, 'factory', factoryAuto), true);
  const blockedFactory = tick(prePower, [], factoryAuto);
  assert.equal(blockedFactory.state.buildings.factory, 0);

  // With 1 Steamworks (+2 W) and sufficient coal (+0.12/s >= 0.08/s), Factory (-2 W) becomes safe!
  const withSteamworks = {
    ...prePower,
    buildings: { ...prePower.buildings, steamworks: 1 },
  };
  assert.equal(wouldBuildingCauseBrownout(withSteamworks, 'factory', factoryAuto), false);
  const boughtFactory = tick(withSteamworks, [], factoryAuto);
  assert.equal(boughtFactory.state.buildings.factory, 1);
  assert.equal(boughtFactory.state.activeBuildings.steamworks, 1);

  // Buying a 2nd Factory would exceed 2 W supply -> blocked
  assert.equal(wouldBuildingCauseBrownout(boughtFactory.state, 'factory', factoryAuto), true);

  // 2. computeAutoplayActiveBuildingTargets respects priority (smelter -> steamworks -> magneto -> calciner -> mint),
  //    fuel reserve fractions, and Calciner power budget
  const toggleState = {
    ...base,
    resources: {
      ...base.resources,
      food: 1500,
      wood: 200,
      minerals: 500,
      coal: 100,
      oil: 100,
      gold: 50,
      stamina: 100,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 10,
      hut: 3, // 6 settlers
      tradepost: 1,
      quarry: 3, // +0.18 coal/s -> 0.18*0.75=0.135 -> 1 steamworks (0.08/s)
      oilWell: 2, // +0.16 oil/s -> 0.16*0.65=0.104 -> 2 magnetos (0.10/s)
      smelter: 2,
      steamworks: 2,
      magneto: 2,
      calciner: 4, // needs minerals + oil + 1 W each
      mint: 3, // needs gold + stamina
    },
    jobs: {
      ...base.jobs,
      woodcutter: 2, // +0.4 wood/s -> 2 smelters
      miner: 2, // +1.0 minerals/s
      hunter: 2, // +1.0 stamina/s -> 0.5 capFrac -> 1 mint (0.3/s)
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      archery: true,
      mining: true,
      metalWorking: true,
      currency: true,
      chemistry: true,
      electricity: true,
      metallurgy: true,
    },
    upgrades: {
      ...base.upgrades,
      goldOre: true, // 2 smelters * 0.005 = 0.01 gold/s -> 0.5 capFrac -> 1 mint (0.004/s)
    },
  };
  const toggleAuto = {
    ...createDefaultAutoplay(false),
    activeBuildings: {
      smelter: true,
      steamworks: true,
      magneto: true,
      calciner: true,
      mint: true,
    },
  };
  const targets = computeAutoplayActiveBuildingTargets(toggleState, toggleAuto);
  assert.equal(targets.smelter, 2);
  assert.equal(targets.steamworks, 1);
  assert.equal(targets.magneto, 2);
  // Calciner: remaining oil after 2 magnetos (0.10) is 0.06/s -> 0.6 frac = 0.036 -> 0, wait: 0.06 * 0.6 = 0.036 < 0.04, so 0; with 3 oilWells (+0.24 oil/s), remaining 0.14 * 0.6 = 0.084 -> 2 calciners
  const moreOilState = {
    ...toggleState,
    buildings: { ...toggleState.buildings, oilWell: 3 },
  };
  const moreOilTargets = computeAutoplayActiveBuildingTargets(moreOilState, toggleAuto);
  assert.equal(moreOilTargets.magneto, 2);
  assert.equal(moreOilTargets.calciner, 1);
  assert.equal(moreOilTargets.mint, 1);

  const afterToggle = tick(moreOilState, [], toggleAuto);
  const endRates = getResourceRates(afterToggle.state);
  assert.ok(endRates.coal > 0, `coal rate should stay positive, got ${endRates.coal}`);
  assert.ok(endRates.oil > 0, `oil rate should stay positive, got ${endRates.oil}`);
  assert.ok(endRates.gold > 0, `gold rate should stay positive, got ${endRates.gold}`);
  assert.ok(endRates.stamina > 0, `stamina rate should stay positive, got ${endRates.stamina}`);
});

test('Wave 4 autoplay supports 2-pass Reactor power budgeting, brownout safety, and reserve-safe Sky Survey', () => {
  const base = createInitialState();

  // 1. 2-pass power budget lets Nuclear Reactor (+12 W, priority 15) power Accelerator (-2 W, priority 18) & Calciner (-1 W, priority 20)
  const atomicPowerState = {
    ...base,
    resources: {
      ...base.resources,
      food: 1500,
      minerals: 500,
      oil: 200,
      titanium: 200,
      uranium: 50,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 8,
      hut: 2,
      library: 4,
      mine: 2,
      quarry: 3, // +1.05 minerals/s
      oilWell: 2, // +0.16 oil/s
      calciner: 2, // priority 20, -1 W each -> +0.03 titanium/s
      accelerator: 1, // priority 18, -2 W, -0.02 titanium/s -> +0.015 uranium/s
      reactor: 1, // priority 15, +12 W, -0.008 uranium/s (0.015 * 0.75 = 0.01125 >= 0.008)
    },
    jobs: {
      ...base.jobs,
      miner: 2, // +1.0 minerals/s
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: true,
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
    },
    upgrades: {
      ...base.upgrades,
      rotaryKilns: true,
    },
  };
  const atomicToggleAuto = {
    ...createDefaultAutoplay(false),
    activeBuildings: {
      calciner: true,
      accelerator: true,
      reactor: true,
    },
  };
  const targets = computeAutoplayActiveBuildingTargets(atomicPowerState, atomicToggleAuto);
  assert.equal(targets.calciner, 2);
  assert.equal(targets.accelerator, 1);
  assert.equal(targets.reactor, 1);

  const afterAtomic = tick(atomicPowerState, [], atomicToggleAuto);
  const atomicEnergy = getEnergyContext(afterAtomic.state);
  assert.equal(atomicEnergy.supply, 12);
  assert.equal(atomicEnergy.demand, 4);
  assert.equal(atomicEnergy.net, 8);
  assert.equal(atomicEnergy.brownout, false);

  // Buying Factories under Reactor power works until net power budget is exhausted, then brownout guard blocks
  const withFactories = {
    ...afterAtomic.state,
    buildings: { ...afterAtomic.state.buildings, factory: 4 }, // 4 * 2 W = 8 W -> net 0 W
  };
  assert.equal(wouldBuildingCauseBrownout(withFactories, 'factory', atomicToggleAuto), true);

  // 2. Sky Survey preserves Science reserves for unlocked technologies/upgrades and launches only above threshold
  const surveyState = {
    ...base,
    resources: {
      ...base.resources,
      food: 1000,
      science: 14500, // Physics unlocked (14000 Science) -> threshold = 16000
      blueprint: 30,
      starchart: 40,
      alloy: 20,
    },
    buildings: {
      ...base.buildings,
      library: 20,
      observatory: 15, // science cap = 4000 + 15000 = 19000
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: true,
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
      astronomy: true,
      acoustics: true,
    },
  };
  const surveyThreshold = getAutoplayExpeditionThresholdCost(surveyState, 'skySurvey');
  assert.equal(surveyThreshold.science, 16000);
  assert.equal(getAutoplayExpeditionLaunchCount(surveyState, 'skySurvey'), 0);

  const blockedSurvey = tick(surveyState, [], { expeditions: { skySurvey: true } });
  assert.equal(blockedSurvey.events.filter((e) => e.type === 'EXPEDITION_LAUNCHED').length, 0);
  assert.equal(blockedSurvey.state.resources.starchart, 40.15);

  const surplusSurvey = {
    ...surveyState,
    resources: { ...surveyState.resources, science: 18500 },
  };
  assert.equal(getAutoplayExpeditionLaunchCount(surplusSurvey, 'skySurvey'), 2);
  const launchedSurvey = tick(surplusSurvey, [], { expeditions: { skySurvey: true } });
  const launchedEvents = launchedSurvey.events.filter((e) => e.type === 'EXPEDITION_LAUNCHED');
  assert.equal(launchedEvents.length, 1);
  assert.equal(launchedEvents[0].count, 2);
  assert.equal(launchedSurvey.state.resources.starchart, 44.15);
  assert.ok(launchedSurvey.state.resources.science < 14600);
});

test('Wave 5 Space mission autoplay, unlock reserves, Spaceport cache invalidation, Solar Array headroom, and Space converter priorities work accurately', () => {
  const base = createInitialState();

  // 1. Space Missions reserve Kerosene/Star Chart/Alloy & auto-launch cleanly when affordable
  const missionState = {
    ...base,
    resources: {
      ...base.resources,
      food: 1000,
      kerosene: 19, // Discounted lowOrbitMission costs 19 with 1 Spaceport (5% off 20)
      starchart: 95,
      alloy: 25,
      science: 40000,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 6,
      hut: 2,
      library: 20,
      observatory: 40,
      spaceport: 1,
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
      rocketry: true,
    },
  };
  const missionReserves = getAutoplayUnlockReserves(missionState);
  assert.deepEqual(getSpaceMissionCost(missionState, 'lowOrbitMission'), {
    kerosene: 19,
    starchart: 95,
    alloy: 25,
    science: 36000,
  });
  assert.ok(missionReserves.kerosene >= 19);
  assert.ok(missionReserves.starchart >= 95);
  assert.ok(missionReserves.alloy >= 25);

  const afterMission = tick(missionState, [], {
    ...createDefaultAutoplay(false),
    spaceMissions: { lowOrbitMission: true },
  });
  assert.equal(isSpaceMissionCompleted(afterMission.state, 'lowOrbitMission'), true);
  assert.equal(
    afterMission.events.some(
      (ev) =>
        ev.type === 'SPACE_MISSION_COMPLETED' &&
        ev.missionId === 'lowOrbitMission' &&
        ev.source === 'autoplay',
    ),
    true,
  );

  // 2. Spaceport purchase invalidates cached off-world building costs inside stepTicks (step-cache.js)
  const costCacheState = {
    ...afterMission.state,
    resources: {
      ...afterMission.state.resources,
      concrete: 60,
      alloy: 60,
      titanium: 250,
      kerosene: 26, // 2nd spaceport costs ceil(15*1.35)=21 kerosene, leaving 5? Wait: give exact 21 + 7 = 28 so Satellite needs discount!
      starchart: 36, // Satellite base starchart 40 -> 5% (1 port) = 38 (unaffordable), 10% (2 ports) = 36 (affordable!)
    },
    buildings: {
      ...afterMission.state.buildings,
      vault: 4, // expands titanium/oil/uranium caps cleanly for Wave 5 builds
      spaceport: 1,
      solarArray: 1, // +18 W power so Satellite & later consumers never hit brownout
      satellite: 0,
    },
    technologies: {
      ...afterMission.state.technologies,
      orbitalEngineering: true,
      deepSpacePropulsion: true,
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
  // Set kerosene to 21 (2nd Spaceport) + 8 (Math.ceil(8 * 0.9) Satellite) = 29
  costCacheState.resources.kerosene = 29;
  const cacheStepAuto = {
    ...createDefaultAutoplay(false),
    buildings: { spaceport: true, satellite: true },
  };
  const stepResult = stepTicks(costCacheState, 5, [], cacheStepAuto);
  assert.equal(stepResult.state.buildings.spaceport, 2);
  assert.equal(stepResult.state.buildings.satellite, 1);

  // 3. Solar Array headroom allows Antimatter Containment (5 W) and Deep-Space Beacon (4 W) without brownout;
  //    Toggle priority runs Reactor (15) > Orbital Refinery (12) > Antimatter Containment (11);
  //    hasActiveToggleableConsumer recognizes Antimatter Containment on Uranium
  const spaceGridState = {
    ...costCacheState,
    resources: {
      ...costCacheState.resources,
      food: 1000,
      oil: 500,
      titanium: 400,
      uranium: 100,
      helion: 20,
      antimatter: 0,
    },
    buildings: {
      ...costCacheState.buildings,
      quarry: 2,
      oilWell: 4, // +0.32 oil/s (> 0.1/s needed by Orbital Refinery)
      dustExtractor: 2, // -4 W, +0.12 titanium/s (covers 2x Accelerator + 1x Orbital Refinery)
      calciner: 1,
      reactor: 1, // priority 15, consumes 0.015 uranium/s -> +12 W
      accelerator: 2, // priority 18, consumes 0.03 titanium/s + 4 W -> +0.07 uranium/s
      orbitalRefinery: 1, // priority 12, -2 W
      solarArray: 0,
      antimatterContainment: 1, // priority 11, consumes 0.01 uranium/s, -5 W
    },
    activeBuildings: {
      ...costCacheState.activeBuildings,
      reactor: 1,
      accelerator: 2,
      orbitalRefinery: 1,
      antimatterContainment: 0,
    },
    jobs: {
      ...base.jobs,
      farmer: 2,
      geologist: 2,
    },
    technologies: {
      ...costCacheState.technologies,
      exoticPhysics: true,
    },
  };
  assert.equal(hasActiveToggleableConsumer(spaceGridState, 'uranium', 'accelerator'), true);
  assert.equal(
    hasActiveToggleableConsumer(
      {
        ...spaceGridState,
        activeBuildings: { ...spaceGridState.activeBuildings, reactor: 0, antimatterContainment: 1 },
      },
      'uranium',
      'accelerator',
    ),
    true,
  );

  // Without Solar Array: Reactor (+12 W) covers Accelerator x2 (4 W) + Dust Extractor x2 (4 W) + Orbital Refinery (2 W) = 10 W (+2 W net),
  // blocking Deep-Space Beacon (-4 W brownout) and holding Antimatter Containment (-5 W) off while Reactor + Orbital Refinery run
  const spaceToggleAuto = {
    ...createDefaultAutoplay(false),
    activeBuildings: {
      calciner: true,
      accelerator: true,
      reactor: true,
      orbitalRefinery: true,
      antimatterContainment: true,
    },
  };
  assert.equal(wouldBuildingCauseBrownout(spaceGridState, 'deepSpaceBeacon', spaceToggleAuto), true);
  const limitedTargets = computeAutoplayActiveBuildingTargets(spaceGridState, spaceToggleAuto);
  assert.equal(limitedTargets.reactor, 1);
  assert.equal(limitedTargets.orbitalRefinery, 1);
  assert.equal(limitedTargets.antimatterContainment, 0);

  const withSolarHeadroom = {
    ...spaceGridState,
    buildings: { ...spaceGridState.buildings, solarArray: 1 }, // +18 W headroom
  };
  assert.equal(wouldBuildingCauseBrownout(withSolarHeadroom, 'deepSpaceBeacon', spaceToggleAuto), false);

  const spaceTargets = computeAutoplayActiveBuildingTargets(withSolarHeadroom, spaceToggleAuto);
  assert.equal(spaceTargets.reactor, 1);
  assert.equal(spaceTargets.orbitalRefinery, 1);
  assert.equal(spaceTargets.antimatterContainment, 1);
  assert.equal(spaceTargets.chronoForge, 0);
});
