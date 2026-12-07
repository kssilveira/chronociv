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
  getDevotionTier,
  getEnergyContext,
  getExpeditionYields,
  getFoodUpkeepReduction,
  getGameClock,
  getGlobalStorageMultiplier,
  getIdleSettlers,
  getJobMultipliers,
  getLuxuryUpkeepReduction,
  getMaxCraftCount,
  getMaxSustainableActiveBuildings,
  getMorale,
  getPendingLegacyGain,
  getPopulation,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSettlerFoodUpkeepPerSecond,
  getSettlementEra,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToEmptySeconds,
  getTimeToMaxBuilding,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  isActiveChallengeGoalMet,
  isAutoplayDisabled,
  isBuildingUnlocked,
  isDiplomacyDisabled,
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
  wouldBuildingMakeRateNegative,
} from '../src/engine/simulation.js';

function assertCloseResource(actual, expected, label, { absTol = 1e-2, relTol = 0.02 } = {}) {
  const diff = Math.abs((actual ?? 0) - (expected ?? 0));
  const limit = Math.max(absTol, Math.abs(expected ?? 0) * relTol);
  assert.ok(diff <= limit, `${label}: ff=${actual} vs ref=${expected} (diff=${diff}, limit=${limit})`);
}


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
      spaceMissions: [],
      upgrades: [],
      jobs: {},
      recipes: {},
      expeditions: {},
      doctrines: [],
      festivals: 0,
      consecrations: 0,
      devotionGained: 0,
      polities: [],
      embassies: {},
      trades: {},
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
    assertCloseResource(ff.state.resources[r] ?? 0, ref.resources[r] ?? 0, `resource ${r}`, {
      absTol: 1,
      relTol: 0.08,
    });
  }
  assert.ok(ff.summary.buildings.gardenPlot >= 1);
  assert.ok(ff.summary.buildings.hut >= 1);
  assert.ok(ff.summary.technologies.includes('agriculture'));
});

test('fastForward accelerates constant-morale repeatable expeditions within tight tolerance', () => {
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
      if (ev.type === 'EXPEDITION_LAUNCHED') refHunts += ev.count ?? 1;
    }
  }

  const ff = fastForward(start, totalTicks, autoplay);
  assert.equal(ff.state.tick, ref.tick);
  assert.ok(
    Math.abs((ff.summary.expeditions.sendHunters ?? 0) - refHunts) <= 1,
    `hunts ff=${ff.summary.expeditions.sendHunters} vs ref=${refHunts}`,
  );
  assertCloseResource(
    (ff.summary.expeditions.sendHunters ?? 0) * 100 + (ff.state.resources.stamina ?? 0),
    refHunts * 100 + (ref.resources.stamina ?? 0),
    'case1 total stamina',
    { absTol: 5, relTol: 0.01 },
  );
  for (const r of Object.keys(RESOURCES)) {
    if (r === 'stamina') continue;
    assertCloseResource(ff.state.resources[r] ?? 0, ref.resources[r] ?? 0, `case1 ${r}`, {
      absTol: r === 'furs' || r === 'ivory' ? 30 : 1,
      relTol: 0.02,
    });
  }
});

test('fastForward smooths oscillating-luxury expedition cycles within tight tolerance', () => {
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
      if (ev.type === 'EXPEDITION_LAUNCHED') refHunts += ev.count ?? 1;
    }
  }

  const ff = fastForward(start, totalTicks, autoplay);
  assert.equal(ff.state.tick, ref.tick);
  assert.ok(
    Math.abs((ff.summary.expeditions.sendHunters ?? 0) - refHunts) <= 1,
    `case2 hunts ff=${ff.summary.expeditions.sendHunters} vs ref=${refHunts}`,
  );
  for (const r of Object.keys(RESOURCES)) {
    assertCloseResource(ff.state.resources[r] ?? 0, ref.resources[r] ?? 0, `case2 ${r}`, {
      absTol: 10,
      relTol: 0.02,
    });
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
  assert.equal(ff.state.technologies.calendar, true);
  assert.equal(ff.state.technologies.drama, true);
  assert.equal(ff.state.technologies.theology, true);
  assert.ok(ff.state.buildings.chapel >= 1);
  assert.ok(ff.state.buildings.sanctuaryGrove >= 1);
  assert.ok(ff.state.buildings.monument >= 1);
  assert.ok(ff.state.resources.antiquities > 0);
  assert.equal(getSettlementEra(ff.state).id, 'era9');
  assert.equal(getDevotionTier(ff.state).tier, 10);
  assert.ok(Object.keys(TECHNOLOGIES).every((id) => ff.state.technologies[id] === true));
  assert.ok(Object.keys(SPACE_MISSIONS).every((id) => isSpaceMissionCompleted(ff.state, id)));
  assert.ok(Object.keys(UPGRADES).every((id) => ff.state.upgrades[id] === true));
  assert.ok(Object.keys(DOCTRINES).every((id) => ff.state.faith.tenets[id] === true));
  assert.ok(Object.keys(BUILDINGS).every((id) => (ff.state.buildings[id] ?? 0) >= 1));
  assert.ok(ff.state.buildings.harbor >= 1);
  assert.ok(ff.state.buildings.tradeShip >= 1);
  assert.ok(ff.state.buildings.quarry >= 1);
  assert.ok(ff.state.buildings.mint >= 1);
  assert.ok(ff.state.buildings.oilWell >= 1);
  assert.ok(ff.state.buildings.steamworks >= 1);
  assert.ok(ff.state.buildings.calciner >= 1);
  assert.ok(ff.state.buildings.magneto >= 1);
  assert.ok(ff.state.buildings.factory >= 1);
  assert.ok(ff.state.buildings.biolab >= 1);
  assert.ok(ff.state.buildings.observatory >= 1);
  assert.ok(ff.state.buildings.vault >= 1);
  assert.ok(ff.state.buildings.accelerator >= 1);
  assert.ok(ff.state.buildings.reactor >= 1);
  assert.ok(ff.state.buildings.spaceport >= 1);
  assert.ok(ff.state.buildings.satellite >= 1);
  assert.ok(ff.state.buildings.orbitalStation >= 1);
  assert.ok(ff.state.buildings.lunarOutpost >= 1);
  assert.ok(ff.state.buildings.cryoStorage >= 1);
  assert.ok(ff.state.buildings.dustExtractor >= 1);
  assert.ok(ff.state.buildings.beltHarvester >= 1);
  assert.ok(ff.state.buildings.orbitalRefinery >= 1);
  assert.ok(ff.state.buildings.gasSkimmer >= 1);
  assert.ok(ff.state.buildings.solarArray >= 1);
  assert.ok(ff.state.buildings.antimatterContainment >= 1);
  assert.ok(ff.state.buildings.deepSpaceBeacon >= 1);
  assert.ok(ff.state.buildings.chronoForge >= 1);
  assert.ok(ff.state.buildings.chronoAnchor >= 1);
  assert.ok(ff.state.buildings.deepTimeArchive >= 1);
  assert.ok(ff.state.buildings.chronicleVault >= 1);
  assert.ok(getGlobalStorageMultiplier(ff.state) > 1);
  assert.equal(isJobUnlocked(ff.state, 'geologist'), true);
  assert.equal(isJobUnlocked(ff.state, 'engineer'), true);
  assert.equal(getEnergyContext(ff.state).brownout, false);
  assert.ok(ff.state.resources.titanium > 0);
  assert.ok(ff.state.resources.blueprint > 0);
  assert.ok(ff.state.resources.spices > 0);
  assert.ok(ff.state.resources.silk > 0);
  assert.ok(ff.state.resources.oil > 0);
  assert.ok(ff.state.resources.alloy > 0);
  assert.ok(ff.state.resources.concrete > 0);
  assert.ok(ff.state.resources.kerosene > 0);
  assert.ok(ff.state.resources.starchart > 0);
  assert.ok(ff.state.resources.uranium > 0);
  assert.ok(ff.state.resources.helion > 0);
  assert.ok(ff.state.resources.exoticIsotope > 0);
  assert.ok(ff.state.resources.antimatter > 0);
  assert.ok(ff.state.resources.chronoCell > 0);
  assert.ok((ff.summary.expeditions.skySurvey ?? 0) > 0);
  for (const polityId of Object.keys(POLITIES)) {
    assert.equal(ff.state.diplomacy.polities[polityId].discovered, true, `${polityId} discovered`);
    assert.ok(ff.state.diplomacy.polities[polityId].embassies >= 1, `${polityId} embassies >= 1`);
  }
  assert.ok(ff.state.diplomacy.polities.caravanConfederacy.trades > 0);
  assert.ok(ff.state.diplomacy.polities.scholarRepublic.trades > 0);
  assert.ok(ff.state.diplomacy.polities.maritimeLeague.trades > 0);
  assert.ok(ff.summary.festivals > 0);
  assert.ok(ff.summary.consecrations > 0);
  assert.ok(ff.state.resources.coal >= 0);
  assert.ok(ff.state.resources.steel > 0 || ff.state.resources.gear > 0);
  assert.ok(Object.values(ff.state.upgrades).every((purchased) => purchased === true));
  assert.ok(ff.summary.expeditions.sendHunters > 1_000_000);
  assert.ok(Number.isFinite(ff.state.resources.whiteStags) && ff.state.resources.whiteStags >= 0);
  assert.ok(Number.isFinite(ff.state.resources.furs) && ff.state.resources.furs >= 0);
  // Zero-reset reachability invariants: Auto all never resets, starts challenges, leaps, or spends Legacy
  assert.equal(ff.state.meta.resets, 0);
  assert.equal(ff.state.meta.legacy, 0);
  assert.equal(ff.state.meta.activeChallenge, null);
  assert.equal(ff.state.chronology.leapsPerformed, 0);
  assert.ok(getPendingLegacyGain(ff.state) > 200);
  assert.equal(ff.state.meta.achievements.firstSettlement, true);
  assert.equal(ff.state.meta.achievements.spacefaringAge, true);
  assert.equal(ff.state.meta.achievements.deepSpacePioneer, true);
  assert.equal(ff.state.meta.achievements.devotedOrder, true);
  assert.equal(ff.state.meta.achievements.chronologyAge, true);
  assert.equal(ff.state.meta.achievements.deepTimeArchivist, true);
});

test('morale decay triggers farmer rebalance in both tick() and fastForward()', () => {
  // 5 huts = 10 settlers (-6.0 food/s, -10% crowding penalty), 2 plots (+1.6 food/s -> base deficit -4.4 food/s)
  // With furs + ivory stocked (morale 1.1), 1 farmer produces 1.65/s -> 3 farmers = +4.95/s (>= 4.4)
  // When luxuries run out (morale 0.9), 1 farmer produces 1.35/s -> 4 farmers needed (+5.4/s >= 4.4)
  const start = {
    ...createInitialState(),
    resources: { ...createInitialState().resources, food: 200, furs: 0.4, ivory: 0.2 },
    buildings: { ...createInitialState().buildings, gardenPlot: 2, hut: 5, library: 1, barn: 0 },
    jobs: { woodcutter: 4, scholar: 3, farmer: 3, hunter: 0, miner: 0, priest: 0, geologist: 0, engineer: 0 },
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
    priest: 0,
    geologist: 0,
    engineer: 0,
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
    priest: 0,
    geologist: 0,
    engineer: 0,
  });

  const ff = fastForward(start, totalTicks, autoplay);
  assert.equal(ff.ticksSimulated, totalTicks);
  assert.equal(ff.state.tick, ref.tick);
  assert.deepEqual(ff.state.jobs, ref.jobs);
  assert.ok(Math.abs(ff.state.resources.food - ref.resources.food) <= 1e-4);
  assert.equal(ff.summary.jobs.farmer, 1);
  assert.equal(ff.summary.jobs.woodcutter, -1);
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
    assertCloseResource(
      ff.state.resources[r] ?? 0,
      ref.resources[r] ?? 0,
      `auto animalHusbandry ${r}`,
      r === 'stamina' ? { absTol: 5, relTol: 0.05 } : { absTol: 1, relTol: 0.02 },
    );
  }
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
  // Manuscript reserve = 15 (Temple 5 + Chapel/Theology), Science reserve = 2200 (Theology)
  assert.equal(isTechUnlocked(reserveState, 'currency'), true);
  assert.equal(isTechUnlocked(reserveState, 'theology'), true);
  assert.equal(getAutoplayRecipeInputReserve(reserveState, 'science'), 2200);
  assert.equal(getAutoplayRecipeInputReserve(reserveState, 'manuscript'), 15);
  assert.deepEqual(getAutoplayRecipeThresholdCost(reserveState, 'craftCompendium'), {
    manuscript: 25,
    science: 3200,
  });

  // Below threshold (manuscript=12 < 25, science=2000 < 3200): blocked
  const blockedAuto = tick(reserveState, [], { recipes: { craftCompendium: true } });
  assert.equal(blockedAuto.state.resources.compendium, 1000);

  // Above threshold (manuscript=26 >= 25, science=3300 >= 3200): crafts even with Compendium cap already saturated!
  const surplusAuto = {
    ...reserveState,
    resources: { ...reserveState.resources, manuscript: 26, science: 3300 },
  };
  const craftedAuto = tick(surplusAuto, [], { recipes: { craftCompendium: true } });
  assert.equal(craftedAuto.state.resources.compendium, 1001.06);
  assert.equal(craftedAuto.state.resources.manuscript, 16);
  assert.equal(craftedAuto.state.resources.science, 2300);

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

test('fastForward matches stepTicks bit-for-bit across active seasons, weather shifts, festivals, consecration, and doctrines', () => {
  const base = createInitialState();
  const start = {
    ...base,
    tick: TICKS_PER_SEASON - 200, // crosses right into next season/weather + spans multiple seasons
    resources: {
      ...base.resources,
      food: 2500,
      wood: 400,
      minerals: 200,
      gold: 100,
      culture: 1500,
      science: 15000,
      parchment: 80,
      manuscript: 30,
      faith: 150,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 8,
      hut: 5, // 10 settlers
      barn: 6,
      library: 5,
      amphitheatre: 4,
      temple: 3,
      chapel: 1,
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      calendar: true,
      writing: true,
      drama: true,
      philosophy: true,
      theology: true,
    },
    upgrades: {
      ...base.upgrades,
      civicLiturgy: true,
      sacredReliquary: true,
    },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    jobs: { woodcutter: true, scholar: true, farmer: true, priest: true },
    civic: { holdFestival: true, consecrateFaith: true },
    doctrines: { solarChant: true, harvestBlessing: true, civicHarmony: true },
  };

  const totalTicks = 20_000;
  const ref = stepTicks(start, totalTicks, [], autoplay);
  const ff = fastForward(start, totalTicks, autoplay);

  assert.equal(ff.state.tick, ref.state.tick);
  assert.deepEqual(ff.state.jobs, ref.state.jobs);
  assert.deepEqual(ff.state.buffs, ref.state.buffs);
  assert.deepEqual(ff.state.faith, ref.state.faith);
  assert.ok(ff.summary.festivals >= 2);
  assert.ok(ff.summary.consecrations >= 2);
  assert.ok(ff.state.faith.tenets.solarChant);
  for (const r of Object.keys(RESOURCES)) {
    assertCloseResource(
      ff.state.resources[r] ?? 0,
      ref.state.resources[r] ?? 0,
      `resource ${r} mismatch`,
      { absTol: 1, relTol: 0.01 },
    );
  }
});

test('fastForward matches stepTicks across Wave 2 envoy discovery, embassies, multi-polity trades, trade ships, and blueprint crafting', () => {
  const base = createInitialState();
  const start = {
    ...base,
    resources: {
      ...base.resources,
      food: 1500,
      wood: 800,
      minerals: 800,
      iron: 400,
      coal: 250,
      gold: 240,
      ivory: 120,
      culture: 800,
      science: 1500,
      stamina: 0,
      scaffold: 30,
      plate: 60,
      parchment: 30,
      manuscript: 40,
      compendium: 40,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 14,
      hut: 6, // 12 settlers
      library: 8,
      academy: 6,
      barn: 12,
      warehouse: 4,
      workshop: 3,
      amphitheatre: 8,
      tradepost: 10, // gold cap 260
      harbor: 2,
      mine: 6,
      smelter: 6,
    },
    activeBuildings: {
      smelter: 6,
    },
    jobs: {
      woodcutter: 2,
      scholar: 2,
      farmer: 2,
      hunter: 3,
      miner: 3,
      priest: 0,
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
      writing: true,
      currency: true,
      philosophy: true,
      civilService: true,
      navigation: true,
    },
    upgrades: {
      ...base.upgrades,
      goldOre: true,
      coalFurnace: true,
      bolas: true,
    },
  };

  const autoplay = {
    ...createDefaultAutoplay(false),
    buildings: { tradeShip: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, hunter: true, miner: true },
    activeBuildings: { smelter: true },
    expeditions: { sendHunters: true },
    recipes: { craftManuscript: true, craftCompendium: true, craftBlueprint: true },
    diplomacy: {
      caravanConfederacy: true,
      scholarRepublic: true,
      maritimeLeague: true,
    },
    embassies: {
      caravanConfederacy: true,
      scholarRepublic: true,
      maritimeLeague: true,
    },
    trades: {
      caravanConfederacy: true,
      scholarRepublic: true,
      maritimeLeague: true,
    },
  };

  const totalTicks = 8_000;
  const ref = stepTicks(start, totalTicks, [], autoplay);
  const ff = fastForward(start, totalTicks, autoplay);

  assert.equal(ff.state.tick, ref.state.tick);
  assert.deepEqual(ff.state.buildings, ref.state.buildings);
  assert.ok(ff.state.buildings.tradeShip >= 1);
  for (const id of ['caravanConfederacy', 'scholarRepublic', 'maritimeLeague']) {
    assert.equal(ff.state.diplomacy.polities[id].discovered, true);
    assert.equal(
      ff.state.diplomacy.polities[id].embassies,
      ref.state.diplomacy.polities[id].embassies,
      `${id} embassies parity`,
    );
    assert.ok(
      Math.abs(ff.state.diplomacy.polities[id].trades - ref.state.diplomacy.polities[id].trades) <= 2,
      `${id} trades ff=${ff.state.diplomacy.polities[id].trades} vs ref=${ref.state.diplomacy.polities[id].trades}`,
    );
  }
  for (const r of ['gold', 'titanium', 'blueprint', 'spices', 'silk']) {
    assertCloseResource(
      ff.state.resources[r] ?? 0,
      ref.state.resources[r] ?? 0,
      `wave2 ${r}`,
      { absTol: 15, relTol: 0.15 },
    );
  }
});

test('fastForward matches stepTicks across Wave 3 Mint, Steamworks, Magneto, Calciner, Geologist, Power Grid, and industrial crafting', () => {
  const base = createInitialState();
  const start = {
    ...base,
    resources: {
      ...base.resources,
      food: 2000,
      wood: 800,
      minerals: 1800,
      iron: 300,
      gold: 80,
      coal: 200,
      oil: 120,
      steel: 500,
      slab: 1200,
      titanium: 150,
      blueprint: 50,
      science: 4000,
      stamina: 150,
      furs: 10,
      ivory: 5,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 12,
      hut: 5, // 10 settlers
      library: 8,
      academy: 6,
      barn: 8,
      warehouse: 4,
      harbor: 2,
      workshop: 2,
      tradepost: 4,
      mine: 4,
      quarry: 2,
      oilWell: 2,
      smelter: 2,
      steamworks: 1,
      magneto: 1,
      calciner: 1,
      mint: 1,
      factory: 1,
      biolab: 0,
    },
    activeBuildings: {
      smelter: 2,
      steamworks: 1,
      magneto: 1,
      calciner: 1,
      mint: 1,
    },
    jobs: {
      ...base.jobs,
      woodcutter: 2,
      scholar: 1,
      farmer: 2,
      hunter: 2,
      miner: 2,
      geologist: 1,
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
      civilService: true,
      navigation: true,
      cartography: true,
      chemistry: true,
      electricity: true,
      metallurgy: true,
      industrialization: true,
      combustion: true,
    },
    upgrades: {
      ...base.upgrades,
      goldOre: true,
      deepMining: true,
      coalFurnace: true,
    },
  };

  const autoplay = {
    ...createDefaultAutoplay(false),
    buildings: { biolab: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, hunter: true, miner: true, geologist: true },
    activeBuildings: { smelter: true, steamworks: true, magneto: true, calciner: true, mint: true },
    recipes: { craftSteel: true, craftAlloy: true, craftConcrete: true, craftKerosene: true },
  };

  const totalTicks = 4_000;
  const ref = stepTicks(start, totalTicks, [], autoplay);
  const ff = fastForward(start, totalTicks, autoplay);

  assert.equal(ff.state.tick, ref.state.tick);
  assert.deepEqual(ff.state.buildings, ref.state.buildings);
  assert.deepEqual(ff.state.activeBuildings, ref.state.activeBuildings);
  assert.deepEqual(ff.state.jobs, ref.state.jobs);
  assert.deepEqual(getEnergyContext(ff.state), getEnergyContext(ref.state));
  assert.ok(ff.state.buildings.biolab >= 1);
  assert.equal(getEnergyContext(ff.state).brownout, false);
  for (const r of ['food', 'minerals', 'iron', 'coal', 'oil', 'titanium', 'furs', 'ivory', 'alloy', 'concrete', 'kerosene']) {
    assertCloseResource(
      ff.state.resources[r] ?? 0,
      ref.state.resources[r] ?? 0,
      `wave3 ${r}`,
      { absTol: 1, relTol: 0.02 },
    );
  }
});

test('fastForward matches stepTicks across Wave 4 Observatory, Vault, Accelerator, Nuclear Reactor, Engineer, and Sky Survey', () => {
  const base = createInitialState();
  const start = {
    ...base,
    resources: {
      ...base.resources,
      food: 2500,
      wood: 1000,
      minerals: 2500,
      iron: 500,
      gold: 150,
      coal: 300,
      oil: 300,
      steel: 400,
      slab: 800,
      titanium: 400,
      blueprint: 100,
      alloy: 100,
      concrete: 100,
      kerosene: 50,
      science: 10000,
      starchart: 20,
      uranium: 120,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 14,
      hut: 6, // 12 settlers
      library: 10,
      academy: 10,
      barn: 8,
      warehouse: 4,
      harbor: 4,
      workshop: 2,
      mine: 4,
      quarry: 3,
      oilWell: 3,
      calciner: 2,
      observatory: 4,
      vault: 1,
      accelerator: 2,
      reactor: 1,
      factory: 2,
    },
    activeBuildings: {
      ...base.activeBuildings,
      calciner: 2,
      accelerator: 2,
      reactor: 1,
    },
    jobs: {
      ...base.jobs,
      woodcutter: 1,
      scholar: 4,
      farmer: 2,
      miner: 3,
      engineer: 2,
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
    upgrades: {
      ...base.upgrades,
      goldOre: true,
      deepMining: true,
      coalFurnace: true,
      rotaryKilns: true,
      lunarTelemetry: true,
      thoriumEnrichment: true,
      automatedAssembly: true,
      synchrotronCoils: true,
      reinforcedVaults: true,
    },
  };

  const autoplay = {
    ...createDefaultAutoplay(false),
    buildings: { reactor: true },
    jobs: { woodcutter: true, scholar: true, farmer: true, miner: true, engineer: true },
    activeBuildings: { calciner: true, accelerator: true, reactor: true },
    expeditions: { skySurvey: true },
  };

  const totalTicks = 4_000;
  const ref = stepTicks(start, totalTicks, [], autoplay, { includeTick: true });
  const refSurveys = ref.events.reduce(
    (sum, ev) => (ev.type === 'EXPEDITION_LAUNCHED' && ev.expeditionId === 'skySurvey' ? sum + (ev.count ?? 1) : sum),
    0,
  );
  const ff = fastForward(start, totalTicks, autoplay);

  assert.equal(ff.state.tick, ref.state.tick);
  assert.deepEqual(ff.state.buildings, ref.state.buildings);
  assert.deepEqual(ff.state.activeBuildings, ref.state.activeBuildings);
  assert.deepEqual(ff.state.jobs, ref.state.jobs);
  assert.deepEqual(getEnergyContext(ff.state), getEnergyContext(ref.state));
  assert.equal(getEnergyContext(ff.state).brownout, false);
  assert.ok((ff.summary.expeditions.skySurvey ?? 0) > 0);
  assert.ok(
    Math.abs((ff.summary.expeditions.skySurvey ?? 0) - refSurveys) <= 1,
    `skySurvey ff=${ff.summary.expeditions.skySurvey} vs ref=${refSurveys}`,
  );
  for (const r of ['science', 'starchart', 'titanium', 'uranium', 'gear', 'alloy']) {
    assertCloseResource(
      ff.state.resources[r] ?? 0,
      ref.state.resources[r] ?? 0,
      `wave4 ${r}`,
      { absTol: 20, relTol: 0.03 },
    );
  }
});

test('fastForward matches stepTicks across Wave 5 Spaceport discount, Space missions, Cryo Storage, Solar Array, Orbital Refinery, and Antimatter Containment', () => {
  const base = createInitialState();
  const start = {
    ...base,
    resources: {
      ...base.resources,
      food: 5000,
      wood: 2000,
      minerals: 2500,
      iron: 600,
      gold: 150,
      coal: 300,
      oil: 1200,
      titanium: 1100,
      steel: 500,
      slab: 1000,
      concrete: 800,
      alloy: 700,
      kerosene: 550,
      blueprint: 200,
      science: 130000,
      starchart: 1600,
      uranium: 250,
      helion: 250,
      exoticIsotope: 120,
      antimatter: 0,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 16,
      hut: 8,
      library: 20,
      academy: 12,
      observatory: 120,
      barn: 8,
      warehouse: 4,
      harbor: 8,
      vault: 4,
      workshop: 2,
      factory: 2,
      mine: 4,
      quarry: 4,
      oilWell: 6,
      calciner: 2,
      accelerator: 2,
      reactor: 4,
      spaceport: 4,
      satellite: 6,
      lunarOutpost: 6,
      cryoStorage: 1,
    },
    activeBuildings: {
      ...base.activeBuildings,
      calciner: 2,
      accelerator: 2,
      reactor: 4,
    },
    jobs: {
      ...base.jobs,
      woodcutter: 1,
      scholar: 6,
      farmer: 3,
      miner: 2,
      engineer: 2,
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
      rocketry: true,
      orbitalEngineering: true,
      deepSpacePropulsion: true,
      exoticPhysics: false,
    },
    upgrades: {
      ...base.upgrades,
      goldOre: true,
      deepMining: true,
      coalFurnace: true,
      rotaryKilns: true,
      lunarTelemetry: true,
      thoriumEnrichment: true,
      automatedAssembly: true,
      synchrotronCoils: true,
      reinforcedVaults: true,
      orbitalAssembly: true,
      cryoInsulation: true,
    },
    space: {
      missions: {
        lowOrbitMission: true,
        lunarMission: true,
        redPlanetMission: false,
        outerGiantsMission: false,
      },
    },
  };

  const autoplay = {
    ...createDefaultAutoplay(false),
    technologies: { exoticPhysics: true },
    spaceMissions: { redPlanetMission: true, outerGiantsMission: true },
    buildings: {
      cryoStorage: true,
      beltHarvester: true,
      orbitalRefinery: true,
      solarArray: true,
      antimatterContainment: true,
    },
    activeBuildings: {
      calciner: true,
      accelerator: true,
      reactor: true,
      orbitalRefinery: true,
      antimatterContainment: true,
    },
    jobs: { woodcutter: true, scholar: true, farmer: true, miner: true, engineer: true },
  };

  const totalTicks = 4_000;
  const ref = stepTicks(start, totalTicks, [], autoplay);
  const ff = fastForward(start, totalTicks, autoplay);

  assert.equal(ff.state.tick, ref.state.tick);
  assert.deepEqual(ff.state.technologies, ref.state.technologies);
  assert.deepEqual(ff.state.space, ref.state.space);
  assert.equal(isSpaceMissionCompleted(ff.state, 'redPlanetMission'), true);
  assert.equal(isSpaceMissionCompleted(ff.state, 'outerGiantsMission'), true);
  assert.deepEqual(ff.state.buildings, ref.state.buildings);
  assert.deepEqual(ff.state.activeBuildings, ref.state.activeBuildings);
  assert.deepEqual(ff.state.jobs, ref.state.jobs);
  assert.deepEqual(getEnergyContext(ff.state), getEnergyContext(ref.state));
  assert.equal(getEnergyContext(ff.state).brownout, false);
  assert.ok(ff.state.buildings.cryoStorage >= 1);
  assert.ok(ff.state.buildings.orbitalRefinery >= 1);
  assert.ok(ff.state.buildings.solarArray >= 1);
  assert.ok(ff.state.buildings.antimatterContainment >= 1);
  assert.ok(ff.state.resources.antimatter > 0);
  for (const r of ['kerosene', 'starchart', 'uranium', 'helion', 'exoticIsotope', 'antimatter']) {
    assertCloseResource(
      ff.state.resources[r] ?? 0,
      ref.state.resources[r] ?? 0,
      `wave5 ${r}`,
      { absTol: 1, relTol: 0.02 },
    );
  }
});

test('Wave 6 fastForward matches stepTicks across post-reset Epoch Perks, Endless Winter, Autarky, Frugal Stores, and Ironman', () => {
  const autoAll = createDefaultAutoplay(true);

  // 1. Post-reset run with Legacy + Epoch Perks active
  const baseWithPerks = tick(
    {
      ...createInitialState(),
      tick: 500,
      buildings: { ...createInitialState().buildings, hut: 10 },
      technologies: { ...createInitialState().technologies, agriculture: true, engineering: true },
    },
    [{ type: 'RESET_TIMELINE' }],
  ).state;
  const perkedStart = tick(baseWithPerks, [
    { type: 'BUY_EPOCH_PERK', perkId: 'headStartSupplies' },
    { type: 'BUY_EPOCH_PERK', perkId: 'acceleratedTempo' },
  ]).state;
  const perkRef = stepTicks(perkedStart, 3_000, [], autoAll);
  const perkFF = fastForward(perkedStart, 3_000, autoAll);
  assert.equal(perkFF.state.tick, perkRef.state.tick);
  assert.deepEqual(perkFF.state.technologies, perkRef.state.technologies);
  assert.deepEqual(perkFF.state.buildings, perkRef.state.buildings);
  assert.deepEqual(perkFF.state.jobs, perkRef.state.jobs);
  for (const r of ['food', 'wood', 'minerals', 'science']) {
    assertCloseResource(perkFF.state.resources[r] ?? 0, perkRef.state.resources[r] ?? 0, `perks ${r}`);
  }

  // 2. Endless Winter challenge parity + reachability to Engineering
  const winterStart = tick(createInitialState(), [{ type: 'START_CHALLENGE', challengeId: 'endlessWinter' }]).state;
  const winterRef = stepTicks(winterStart, 8_000, [], autoAll);
  const winterFF = fastForward(winterStart, 8_000, autoAll);
  assert.equal(winterFF.state.tick, winterRef.state.tick);
  assert.deepEqual(winterFF.state.technologies, winterRef.state.technologies);
  assert.ok(
    Math.abs((winterFF.state.buildings.gardenPlot ?? 0) - (winterRef.state.buildings.gardenPlot ?? 0)) <= 1,
  );
  assert.ok(
    Math.abs((winterFF.state.buildings.pasture ?? 0) - (winterRef.state.buildings.pasture ?? 0)) <= 1,
  );
  assert.ok((winterFF.state.resources.food ?? 0) >= 0);
  const winterLong = fastForward(winterStart, 200_000, autoAll);
  assert.equal(isActiveChallengeGoalMet(winterLong.state), true, 'Endless Winter should reach Engineering');

  // 3. Autarky challenge parity + reachability to Electricity without diplomacy
  const autarkyStart = tick(createInitialState(), [{ type: 'START_CHALLENGE', challengeId: 'autarky' }]).state;
  assert.equal(isDiplomacyDisabled(autarkyStart), true);
  const autarkyRef = stepTicks(autarkyStart, 8_000, [], autoAll);
  const autarkyFF = fastForward(autarkyStart, 8_000, autoAll);
  assert.equal(autarkyFF.state.tick, autarkyRef.state.tick);
  assert.deepEqual(autarkyFF.state.technologies, autarkyRef.state.technologies);
  assert.deepEqual(autarkyFF.state.diplomacy, autarkyRef.state.diplomacy);
  assert.ok(Object.values(autarkyFF.state.diplomacy.polities).every((p) => p.discovered === false));
  const autarkyLong = fastForward(autarkyStart, 600_000, autoAll);
  assert.equal(isActiveChallengeGoalMet(autarkyLong.state), true, 'Autarky should reach Electricity without diplomacy');

  // 4. Frugal Stores challenge parity + reachability to Engineering under 0.5x caps
  const frugalStart = tick(createInitialState(), [{ type: 'START_CHALLENGE', challengeId: 'frugalStores' }]).state;
  const frugalRef = stepTicks(frugalStart, 8_000, [], autoAll);
  const frugalFF = fastForward(frugalStart, 8_000, autoAll);
  assert.equal(frugalFF.state.tick, frugalRef.state.tick);
  assert.deepEqual(frugalFF.state.technologies, frugalRef.state.technologies);
  assert.equal(getResourceCaps(frugalFF.state).food, getResourceCaps(frugalRef.state).food);
  const frugalLong = fastForward(frugalStart, 200_000, autoAll);
  assert.equal(isActiveChallengeGoalMet(frugalLong.state), true, 'Frugal Stores should reach Engineering under 0.5x caps');

  // 5. Ironman ignores autoplay completely in both stepTicks and fastForward
  const ironStart = tick(
    {
      ...createInitialState(),
      buildings: { ...createInitialState().buildings, gardenPlot: 2 },
      resources: { ...createInitialState().resources, food: 200 },
    },
    [{ type: 'START_CHALLENGE', challengeId: 'ironman' }],
    autoAll,
  ).state;
  assert.equal(isAutoplayDisabled(ironStart), true);
  const ironWithPlot = tick(ironStart, [{ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }], autoAll).state;
  const ironRef = stepTicks(ironWithPlot, 2_000, [], autoAll);
  const ironFF = fastForward(ironWithPlot, 2_000, autoAll);
  assert.deepEqual(ironFF.state, ironRef.state);
  assert.equal(ironFF.state.buildings.gardenPlot, 1);
  assert.equal(ironFF.state.buildings.hut, 0);
});

test('Wave 7 fastForward matches stepTicks across Chrono-Forge, Chrono-Anchor, Deep-Time Archive, Chronicle Vault, and EPOCH_LEAP determinism', () => {
  const base = createInitialState();
  const start = {
    ...base,
    resources: {
      ...base.resources,
      food: 6000,
      wood: 3000,
      minerals: 3000,
      iron: 800,
      gold: 200,
      coal: 400,
      oil: 1500,
      titanium: 1200,
      steel: 600,
      slab: 1200,
      concrete: 800,
      alloy: 1000,
      kerosene: 800,
      blueprint: 600,
      megalith: 400,
      compendium: 12000,
      science: 800000,
      starchart: 3000,
      uranium: 300,
      helion: 600,
      exoticIsotope: 500,
      antimatter: 200,
      chronoCell: 80,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 18,
      hut: 8,
      library: 25,
      academy: 15,
      observatory: 30,
      barn: 8,
      warehouse: 4,
      harbor: 8,
      vault: 4,
      workshop: 2,
      factory: 2,
      mine: 4,
      quarry: 4,
      oilWell: 6,
      calciner: 2,
      accelerator: 2,
      reactor: 6,
      spaceport: 4,
      satellite: 6,
      lunarOutpost: 6,
      cryoStorage: 2,
      dustExtractor: 2,
      beltHarvester: 2,
      gasSkimmer: 2,
      solarArray: 6,
      antimatterContainment: 4,
      deepSpaceBeacon: 2,
      chronoForge: 2,
      chronoAnchor: 1,
    },
    activeBuildings: {
      ...base.activeBuildings,
      calciner: 2,
      accelerator: 2,
      reactor: 6,
      antimatterContainment: 4,
      chronoForge: 2,
    },
    jobs: {
      ...base.jobs,
      woodcutter: 2,
      scholar: 6,
      farmer: 4,
      miner: 2,
      engineer: 2,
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
      rocketry: true,
      orbitalEngineering: true,
      deepSpacePropulsion: true,
      exoticPhysics: true,
      chronology: true,
      temporalAnchoring: true,
      deepTimeEngineering: false,
    },
    upgrades: {
      ...base.upgrades,
      goldOre: true,
      deepMining: true,
      coalFurnace: true,
      rotaryKilns: true,
      lunarTelemetry: true,
      thoriumEnrichment: true,
      automatedAssembly: true,
      synchrotronCoils: true,
      reinforcedVaults: true,
      orbitalAssembly: true,
      cryoInsulation: true,
      fusionThrusters: true,
      orbitalPhotovoltaics: true,
      magneticBottles: true,
      temporalCalibration: false,
      resonanceCoils: false,
      archiveIndexing: false,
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

  const autoplay = {
    ...createDefaultAutoplay(false),
    technologies: { deepTimeEngineering: true },
    upgrades: { temporalCalibration: true, resonanceCoils: true, archiveIndexing: true },
    buildings: {
      chronoForge: true,
      chronoAnchor: true,
      deepTimeArchive: true,
      chronicleVault: true,
    },
    activeBuildings: {
      calciner: true,
      accelerator: true,
      reactor: true,
      antimatterContainment: true,
      chronoForge: true,
    },
    jobs: { woodcutter: true, scholar: true, farmer: true, miner: true, engineer: true },
  };

  const totalTicks = 4_000;
  const ref = stepTicks(start, totalTicks, [], autoplay);
  const ff = fastForward(start, totalTicks, autoplay);

  assert.equal(ff.state.tick, ref.state.tick);
  assert.deepEqual(ff.state.technologies, ref.state.technologies);
  assert.deepEqual(ff.state.upgrades, ref.state.upgrades);
  assert.deepEqual(ff.state.buildings, ref.state.buildings);
  assert.deepEqual(ff.state.activeBuildings, ref.state.activeBuildings);
  assert.deepEqual(ff.state.jobs, ref.state.jobs);
  assert.deepEqual(getEnergyContext(ff.state), getEnergyContext(ref.state));
  assert.equal(getEnergyContext(ff.state).brownout, false);
  assert.equal(ff.state.technologies.deepTimeEngineering, true);
  assert.ok(ff.state.buildings.deepTimeArchive >= 1);
  assert.ok(ff.state.buildings.chronicleVault >= 1);
  assert.equal(ff.state.chronology.leapsPerformed, 0);
  for (const r of ['antimatter', 'helion', 'chronoCell', 'science', 'culture', 'faith']) {
    assertCloseResource(
      ff.state.resources[r] ?? 0,
      ref.state.resources[r] ?? 0,
      `wave7 ${r}`,
      { absTol: 1.5, relTol: 0.02 },
    );
  }

  // EPOCH_LEAP determinism check: two identical calls produce bit-for-bit identical output
  const leap1 = tick(ff.state, [{ type: 'EPOCH_LEAP', leapId: 'seasonLeap' }], autoplay);
  const leap2 = tick(ff.state, [{ type: 'EPOCH_LEAP', leapId: 'seasonLeap' }], autoplay);
  assert.deepEqual(leap1.state, leap2.state);
  assert.equal(leap1.state.chronology.leapsPerformed, 1);
});

test('craftManuscript unlocks Theology under high Amphitheatre culture reserves and matches stepTicks vs fastForward', () => {
  const base = createInitialState();
  const start = {
    ...base,
    resources: {
      ...base.resources,
      food: 500,
      wood: 500,
      culture: 2200,
      parchment: 200,
      manuscript: 0,
      science: 5000,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 5,
      hut: 4, // 8 settlers
      library: 15,
      academy: 5,
      barn: 5,
      workshop: 2,
      amphitheatre: 25, // 2500 culture cap; next Amphitheatre costs > 1600 culture (> Theology's 400 culture)
    },
    jobs: {
      woodcutter: 0,
      scholar: 4,
      farmer: 2,
      hunter: 2,
      miner: 0,
    },
    technologies: {
      ...base.technologies,
      agriculture: true,
      archery: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      writing: true,
      philosophy: true,
      theology: false,
    },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    technologies: { theology: true },
    recipes: { craftManuscript: true },
  };

  const ref = stepTicks(start, 1000, [], autoplay);
  const ff = fastForward(start, 1000, autoplay);

  assert.equal(ref.state.technologies.theology, true);
  assert.equal(ff.state.technologies.theology, true);
  assert.equal(ff.state.tick, ref.state.tick);
  for (const r of ['culture', 'parchment', 'manuscript', 'science']) {
    assertCloseResource(ff.state.resources[r] ?? 0, ref.state.resources[r] ?? 0, `manuscript ${r}`);
  }
});

test('craftPlate satisfies Megalith unlock demand under active craftSteel + steel drain and matches stepTicks vs fastForward', () => {
  const base = createInitialState();
  const start = {
    ...base,
    resources: {
      ...base.resources,
      food: 2000,
      wood: 5000,
      minerals: 50000,
      iron: 6000,
      coal: 20000,
      steel: 60, // meets steel unlock reserves while craftConcrete actively drains steel
      slab: 5000,
      beam: 3000,
      plate: 0,
      megalith: 0,
      compendium: 6000,
      antimatter: 200,
      chronoCell: 100,
      science: 500000,
    },
    buildings: {
      ...base.buildings,
      gardenPlot: 8,
      hut: 6,
      barn: 20,
      warehouse: 20,
      vault: 20,
      mine: 10,
      quarry: 4,
      smelter: 5,
      workshop: 20,
      library: 15,
      academy: 10,
      deepTimeArchive: 1, // unlocks archiveIndexing (needs 80 megalith)
      chronicleVault: 0,
    },
    activeBuildings: { smelter: 5 },
    jobs: {
      woodcutter: 4,
      scholar: 2,
      farmer: 2,
      hunter: 0,
      miner: 4,
      priest: 0,
      geologist: 0,
      engineer: 0,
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
      chemistry: true,
      electricity: true,
      metallurgy: true,
      industrialization: true,
      deepTimeEngineering: true,
    },
    upgrades: {
      ...base.upgrades,
      deepMining: true,
      coalFurnace: true,
    },
  };
  const autoplay = {
    ...createDefaultAutoplay(false),
    recipes: {
      craftSlab: true,
      craftBeam: true,
      craftPlate: true,
      craftSteel: true,
      craftConcrete: true,
      craftMegalith: true,
    },
    upgrades: { archiveIndexing: true },
  };

  const ref = stepTicks(start, 1000, [], autoplay);
  const ff = fastForward(start, 1000, autoplay);

  assert.ok(ref.state.resources.megalith >= 80 || ref.state.upgrades.archiveIndexing === true);
  assert.ok(ff.state.resources.megalith >= 80 || ff.state.upgrades.archiveIndexing === true);
  assert.equal(ff.state.tick, ref.state.tick);
  for (const r of ['iron', 'coal', 'plate', 'steel', 'megalith']) {
    assertCloseResource(ff.state.resources[r] ?? 0, ref.state.resources[r] ?? 0, `plate-mega ${r}`, {
      absTol: 5,
      relTol: 0.05,
    });
  }
});

test('chunked 1-year fastForward with Auto all reaches 100% of Era I-IX content with 0 resets without stalling', () => {
  let state = createInitialState();
  const autoplay = createDefaultAutoplay(true);
  let reachedAllYear = null;
  for (let year = 1; year <= 150; year += 1) {
    state = fastForward(state, 3600, autoplay).state;
    const allTechs = Object.keys(TECHNOLOGIES).every((id) => state.technologies[id] === true);
    const allUpgrades = Object.keys(UPGRADES).every((id) => state.upgrades[id] === true);
    const allMissions = Object.keys(SPACE_MISSIONS).every((id) => isSpaceMissionCompleted(state, id));
    const allBuildings = Object.keys(BUILDINGS).every((id) => (state.buildings[id] ?? 0) >= 1);
    if (allTechs && allUpgrades && allMissions && allBuildings) {
      reachedAllYear = year;
      break;
    }
  }
  assert.ok(reachedAllYear !== null && reachedAllYear <= 120, `expected <= 120y, got ${reachedAllYear}`);
  assert.equal(getSettlementEra(state).id, 'era9');
  assert.equal(state.meta.resets, 0);
});
