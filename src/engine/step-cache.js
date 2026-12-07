import {
  applyPendingFestivalReserve,
  buildRecipeThresholds,
  buildTradeThresholds,
  getAutoplayExpeditionThresholdCost,
  getAutoplayFestivalThresholdCost,
  getAutoplayRecipeInputReserves,
  getAutoplayUnlockReserves,
  isCraftedRecipeInConsumerDemand,
} from './autoplay.js';
import {
  DEVOTION_TIERS,
  EXPEDITIONS,
  BUILDINGS,
  RECIPES,
  RESOURCES,
  TICKS_PER_SEASON,
  TICKS_PER_SECOND,
} from './definitions.js';
import {
  applyConverterRates,
  getActiveLuxuryMask,
  getBaseResourceRates,
  getBuildingCost,
  getBuildingMoraleBonus,
  getBuildingProductionPerSecond,
  getCraftMultiplier,
  getDevotionTier,
  getDoctrineMoraleBonus,
  getEmbassyCost,
  getEnergyContext,
  getExpeditionYields,
  getFoodUpkeepReduction,
  getJobMultipliers,
  getLaunchCostReduction,
  getLuxuryUpkeepReduction,
  getMaxSustainableActiveBuildings,
  getMoralePenaltyReduction,
  getPolityTradeYields,
  getPopulation,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCapBonusDetails,
  getResourceCaps,
  getResourceMultipliers,
  getSeasonalFoodContext,
  hasActiveChallengeRule,
  hasActiveToggleableConsumer,
  hasBuildingOutputRoom,
  isAutoplayDisabled,
  isBuildingAtCapacity,
  isBuildingUnlocked,
  isConverterStarving,
  isDiplomacyDisabled,
  isDoctrineAdopted,
  isDoctrineUnlocked,
  isExpeditionUnlocked,
  isFaithUnlocked,
  isFestivalActive,
  isFestivalUnlocked,
  isJobUnlocked,
  isPolityDiscovered,
  isPolityUnlocked,
  isRecipeUnlocked,
  isSpaceMissionCompleted,
  isSpaceMissionUnlocked,
  isTechResearched,
  isTechUnlocked,
  isUpgradePurchased,
  isUpgradeUnlocked,
} from './derived.js';
import { EPSILON, clamp } from './math.js';
import {
  AUTOPLAY_POLITY_IDS,
  AUTOPLAY_RECIPE_IDS,
  BUILDING_CONSUMPTION_ENTRIES,
  BUILDING_IDS,
  BUILDING_MAX_REQUIRED_COUNT,
  CAP_AFFECTING_BUILDING_SET,
  CAP_BONUS_RESOURCES,
  CHALLENGE_IDS,
  CRAFT_BONUS_BUILDING_SET,
  CRAFT_BONUS_JOBS,
  CRAFTED_INPUT_RECIPE_IDS,
  DOCTRINE_IDS,
  ENERGY_BUILDING_SET,
  EPOCH_PERK_IDS,
  EXPEDITION_IDS,
  FOOD_UPKEEP_BUILDING_SET,
  HOUSING_BUILDING_SET,
  JOB_IDS,
  LUXURY_UPKEEP_BUILDING_SET,
  MORALE_BONUS_BUILDING_SET,
  MORALE_PENALTY_BUILDING_SET,
  MULT_AFFECTING_BUILDING_SET,
  POLITY_IDS,
  RECIPE_IDS,
  RESOURCE_GATED_BUILDINGS,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_DOCTRINE_SET,
  RESOURCE_GATED_EXPEDITION_SET,
  RESOURCE_GATED_POLITY_SET,
  RESOURCE_GATED_RECIPE_SET,
  RESOURCE_GATED_SPACE_MISSION_SET,
  RESOURCE_GATED_TECH_SET,
  RESOURCE_GATED_UPGRADE_SET,
  RESOURCE_IDS,
  RESOURCE_INDEX,
  SPACE_MISSION_IDS,
  STATIC_PROD_BUILDINGS,
  TECH_IDS,
  TOGGLEABLE_BUILDING_IDS,
  UPGRADE_IDS,
} from './registries.js';

/**
 * Return true when two resource rate maps match identically across all resources.
 */
export function ratesMatch(a, b) {
  if (!a || !b) return false;
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const id = RESOURCE_IDS[i];
    if ((a[id] ?? 0) !== (b[id] ?? 0)) return false;
  }
  return true;
}

function computeResourceGatedUnlockMask(state) {
  let mask = 0;
  for (let i = 0; i < RESOURCE_GATED_BUILDINGS.length; i += 1) {
    if (isBuildingUnlocked(state, RESOURCE_GATED_BUILDINGS[i])) {
      mask |= 1 << i;
    }
  }
  return mask;
}

function shallowEqualNumericMap(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  let countA = 0;
  for (const k in a) {
    countA += 1;
    if (a[k] !== b[k]) return false;
  }
  let countB = 0;
  for (const _ in b) {
    countB += 1;
  }
  return countA === countB;
}

function buildCraftedDemandWatch(reserves, unlockReserves = null) {
  const watch = [];
  if (reserves) {
    for (let i = 0; i < CRAFTED_INPUT_RECIPE_IDS.length; i += 1) {
      const outputs = RECIPES[CRAFTED_INPUT_RECIPE_IDS[i]]?.outputs;
      if (!outputs) continue;
      for (const rOut in outputs) {
        const needed = reserves[rOut] ?? 0;
        if (needed > 0) {
          watch.push([i, rOut, needed]);
        }
      }
    }
  }
  if (unlockReserves) {
    for (let i = 0; i < RECIPE_IDS.length; i += 1) {
      const outputs = RECIPES[RECIPE_IDS[i]]?.outputs;
      if (!outputs) continue;
      for (const rOut in outputs) {
        if (RESOURCES[rOut]?.crafted !== true) continue;
        const needed = unlockReserves[rOut] ?? 0;
        if (needed > 0) {
          watch.push([15 + i, rOut, needed]);
        }
      }
    }
    if ((unlockReserves.steel ?? 0) > 0) {
      watch.push([30, 'steel', unlockReserves.steel]);
    }
  }
  return watch;
}

function computeCraftedDemandMaskFromWatch(state, watch) {
  let mask = 0;
  const resources = state.resources;
  for (let i = 0; i < watch.length; i += 1) {
    const entry = watch[i];
    if ((resources?.[entry[1]] ?? 0) + EPSILON < entry[2]) {
      mask |= 1 << entry[0];
    }
  }
  return mask;
}

function buildActiveRateEntries(state, rates, caps) {
  const entries = [];
  const resources = state?.resources;
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const id = RESOURCE_IDS[i];
    const perSecond = rates[id] ?? 0;
    const cap = caps[id] ?? Infinity;
    const cur = resources?.[id] ?? 0;
    if (perSecond !== 0 || cur > cap || cur < 0) {
      entries.push([id, perSecond / TICKS_PER_SECOND, cap]);
    }
  }
  return entries;
}

function computeCapBonusMaxed(state, caps = null) {
  for (let i = 0; i < CAP_BONUS_RESOURCES.length; i += 1) {
    const entry = CAP_BONUS_RESOURCES[i];
    const baseCap = caps ? caps[entry.targetResource] : undefined;
    const details = getResourceCapBonusDetails(state, entry.id, baseCap);
    if (details.bonus < details.maxBonus - EPSILON) {
      return false;
    }
  }
  return true;
}

function canBuildingOrEmbassyFitCaps(state, cost, caps) {
  if (!cost || !caps) return true;
  for (const r in cost) {
    const req = cost[r];
    if (req <= 0) continue;
    const cap = caps[r];
    if (Number.isFinite(cap) && req > cap + EPSILON && (state.resources?.[r] ?? 0) + EPSILON < req) {
      return false;
    }
  }
  return true;
}

function buildEntriesMap(sourceMap) {
  const out = {};
  for (const key in sourceMap) {
    out[key] = Object.entries(sourceMap[key]);
  }
  return out;
}

/**
 * Create a per-run derived-table and pre-filtered autoplay cache shared by
 * `stepTicks` and `fastForward`.
 */
export function createStepCache(autoplay) {
  const hasEnabledRecipes = Boolean(
    autoplay?.recipes &&
      typeof autoplay.recipes === 'object' &&
      RECIPE_IDS.some((id) => autoplay.recipes[id] === true),
  );
  const hasEnabledTrades = Boolean(
    autoplay?.trades &&
      typeof autoplay.trades === 'object' &&
      POLITY_IDS.some((id) => autoplay.trades[id] === true),
  );
  const hasEnabledReserveSafeExpeditions = Boolean(
    autoplay?.expeditions &&
      typeof autoplay.expeditions === 'object' &&
      EXPEDITION_IDS.some(
        (id) => EXPEDITIONS[id].reserveSafe === true && autoplay.expeditions[id] === true,
      ),
  );
  const hasTradeOrRecipe = hasEnabledRecipes || hasEnabledTrades;
  const hasReserveConsumer = hasTradeOrRecipe || hasEnabledReserveSafeExpeditions;
  const hasAutoFestivalConfig = autoplay?.civic?.holdFestival === true;

  let structureDirty = true;
  let caps = null;
  let capBonusMaxed = false;
  let energy = null;
  let multipliers = null;
  let craftMultiplier = 1;
  let population = 0;
  let jobMultipliers = null;
  let buildingMoraleBonus = 0;
  let doctrineMoraleBonus = 0;
  let moralePenaltyReduction = 0;
  let foodUpkeepReduction = 0;
  let luxuryUpkeepReduction = 0;
  let reserves = null;
  let unlockReserves = null;
  let recipeReserves = null;
  let festivalThreshold = null;
  let buildingCosts = null;
  let buildingCostEntries = null;
  let embassyCosts = null;
  let embassyCostEntries = null;
  let polityTradeYields = null;
  let tradeThresholds = null;
  let tradeThresholdEntries = null;
  let buildingProd = null;
  let buildingProdIndexed = null;
  let recipeInputs = null;
  let recipeInputEntries = null;
  let recipeOutputs = null;
  let recipeOutputEntries = null;
  let recipeThresholds = null;
  let recipeThresholdEntries = null;
  let expeditionYields = null;
  let expeditionThresholds = null;
  let anyActiveToggleable = false;
  let resourceGatedUnlockMask = 0;
  let craftedDemandMask = 0;

  let pendingAutoTechs = [];
  let pendingAutoSpaceMissions = [];
  let pendingAutoUpgrades = [];
  let pendingAutoDoctrines = [];
  let pendingAutoPolities = [];
  let enabledAutoBuildings = [];
  let enabledAutoEmbassies = [];
  let enabledAutoTrades = [];
  let enabledAutoRecipes = [];
  let enabledAutoExpeditions = [];
  let hasAutoJobs = false;
  let hasAutoActiveBuildings = false;
  let hasAutoFestival = false;
  let hasAutoConsecrateFaith = false;

  let luxuryMask = null;
  let seasonKey = null;
  let seasonalFoodMultiplier = 1;
  let festivalActive = false;
  let devotionTier = 0;
  let prevDevotionMin = 0;
  let nextDevotionThreshold = DEVOTION_TIERS[1]?.minDevotion ?? Infinity;
  let craftedDemandWatch = [];
  let activeRateEntries = [];
  let hasReserveSafeAutoExpedition = false;
  let tradeDerived = null;
  let recipeDerived = null;
  let expDerived = null;
  let launchDerived = null;
  let jobDerived = null;
  let activeDerived = null;
  let baseRates = null;
  let stepRates = null;
  let jobsBalanced = false;
  let activeBuildingsBalanced = false;
  let toggleableCappedOutputs = [];
  let toggleableOutputFullMask = -1;
  let cachedStepRates = null;
  let cachedRatesForEntries = null;
  let cachedCapsForEntries = null;
  let toggleableCanStarve = true;
  let negativeRateBlocked = {};
  let brownoutBlocked = {};
  let prevStepRates = null;

  let hasSyncedFlags = false;
  const prevUpgrades = new Uint8Array(UPGRADE_IDS.length);
  const prevTenets = new Uint8Array(DOCTRINE_IDS.length);
  const prevTechs = new Uint8Array(TECH_IDS.length);
  const prevMissions = new Uint8Array(SPACE_MISSION_IDS.length);
  const prevPolityDiscovered = new Uint8Array(POLITY_IDS.length);
  const prevBuildingCounts = new Int32Array(BUILDING_IDS.length).fill(-1);
  const prevActiveBuildings = new Int32Array(TOGGLEABLE_BUILDING_IDS.length).fill(-1);
  const prevCraftJobCounts = new Int32Array(CRAFT_BONUS_JOBS.length).fill(-1);
  const prevEmbassyCounts = new Int32Array(POLITY_IDS.length).fill(-1);
  let prevEnergyEfficiency = null;
  let prevCompendiumWhole = -1;
  let unlockedBuildings = null;
  let allResourceGatesUnlocked = false;
  let prevTradeShipCount = -1;
  let prevCraftMultiplier = null;
  let prevLaunchCostReduction = null;
  let prevActiveChallenge = undefined;
  let prevTotalLegacyEarned = -1;
  const prevPerks = new Uint8Array(EPOCH_PERK_IDS.length);
  const prevCompletedChallenges = new Uint8Array(CHALLENGE_IDS.length);

  function computeAllResourceGatesUnlocked(state) {
    for (const id of RESOURCE_GATED_BUILDING_SET) {
      if (!isBuildingUnlocked(state, id)) return false;
    }
    for (const id of RESOURCE_GATED_TECH_SET) {
      if (!isTechUnlocked(state, id)) return false;
    }
    for (const id of RESOURCE_GATED_UPGRADE_SET) {
      if (!isUpgradeUnlocked(state, id)) return false;
    }
    for (const id of RESOURCE_GATED_DOCTRINE_SET) {
      if (!isDoctrineUnlocked(state, id)) return false;
    }
    for (const id of RESOURCE_GATED_RECIPE_SET) {
      if (!isRecipeUnlocked(state, id)) return false;
    }
    for (const id of RESOURCE_GATED_EXPEDITION_SET) {
      if (!isExpeditionUnlocked(state, id)) return false;
    }
    for (const id of RESOURCE_GATED_POLITY_SET) {
      if (!isPolityUnlocked(state, id)) return false;
    }
    for (const id of RESOURCE_GATED_SPACE_MISSION_SET) {
      if (!isSpaceMissionUnlocked(state, id)) return false;
    }
    return true;
  }

  function rebuildToggleableCappedOutputs(state) {
    const seen = new Set();
    const next = [];
    for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
      const bId = TOGGLEABLE_BUILDING_IDS[i];
      if ((state.buildings?.[bId] ?? 0) <= 0) continue;
      const prod = buildingProd?.[bId];
      if (!prod) continue;
      for (const resId in prod) {
        if (prod[resId] <= 0 || seen.has(resId)) continue;
        if (hasActiveToggleableConsumer(state, resId, bId)) continue;
        const cap = caps?.[resId];
        if (Number.isFinite(cap)) {
          seen.add(resId);
          next.push([resId, cap]);
        }
      }
    }
    toggleableCappedOutputs = next;
  }

  function hasSameToggleableOutputFullMask(state) {
    return computeToggleableOutputFullMask(state) === toggleableOutputFullMask;
  }

  function rebuildExpeditionThresholds(state) {
    if (!hasEnabledReserveSafeExpeditions) {
      expeditionThresholds = null;
      return;
    }
    expeditionThresholds = {};
    for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
      const expId = EXPEDITION_IDS[i];
      if (EXPEDITIONS[expId].reserveSafe === true) {
        expeditionThresholds[expId] = getAutoplayExpeditionThresholdCost(
          state,
          expId,
          caps,
          recipeReserves,
          { reserves: recipeReserves },
        );
      }
    }
  }

  function computeToggleableOutputFullMask(state) {
    let mask = 0;
    for (let i = 0; i < toggleableCappedOutputs.length; i += 1) {
      const [resId, cap] = toggleableCappedOutputs[i];
      if ((state.resources?.[resId] ?? 0) >= cap - EPSILON) {
        mask |= 1 << i;
      }
    }
    return mask;
  }

  function syncDerivedSubcontexts() {
    hasReserveSafeAutoExpedition = false;
    for (let i = 0; i < enabledAutoExpeditions.length; i += 1) {
      if (EXPEDITIONS[enabledAutoExpeditions[i]]?.reserveSafe === true) {
        hasReserveSafeAutoExpedition = true;
        break;
      }
    }
    tradeDerived = hasEnabledTrades
      ? {
          caps,
          reserves: recipeReserves,
          baseReserves: reserves,
          unlockReserves,
          autoplay,
          polityTradeYields,
          tradeThresholds,
          tradeThresholdEntries,
          prefilteredTrades: true,
          preValidated: true,
        }
      : null;
    recipeDerived = hasEnabledRecipes
      ? {
          caps,
          reserves: recipeReserves,
          baseReserves: reserves,
          unlockReserves,
          festivalThreshold,
          craftMultiplier,
          autoplay,
          polityTradeYields,
          tradeThresholds,
          recipeInputs,
          recipeInputEntries,
          recipeOutputs,
          recipeOutputEntries,
          recipeThresholds,
          recipeThresholdEntries,
          prefilteredRecipes: true,
          preValidated: true,
        }
      : null;
    expDerived = hasReserveSafeAutoExpedition
      ? {
          caps,
          reserves: recipeReserves,
          baseReserves: reserves,
          unlockReserves,
          festivalThreshold,
          expeditionThresholds,
          autoplay,
        }
      : { caps };
    launchDerived = { caps, expeditionYields };
    jobDerived = {
      caps,
      energy,
      multipliers,
      buildingProd,
      buildingProdIndexed,
      jobMultipliers,
      population,
      doctrineMoraleBonus,
      buildingMoraleBonus,
      moralePenaltyReduction,
      foodUpkeepReduction,
      luxuryUpkeepReduction,
      seasonalFoodMultiplier,
      festivalActive,
    };
    activeDerived = {
      caps,
      energy,
      multipliers,
      buildingProd,
      buildingProdIndexed,
      baseRates,
    };
  }

  function rebuildReservesAndThresholds(
    state,
    {
      unlockReservesDirty = true,
      forceThresholds = false,
      craftMultChanged = false,
      upgradesChanged = false,
    } = {},
  ) {
    const festUnlocked = hasAutoFestivalConfig && isFestivalUnlocked(state);
    if (hasReserveConsumer || festUnlocked) {
      if (unlockReservesDirty || unlockReserves === null) {
        unlockReserves = getAutoplayUnlockReserves(state, caps, {
          buildingCosts,
          unlockedBuildings,
        });
      }
    } else {
      unlockReserves = null;
    }

    const prevReserves = reserves;
    let reservesChanged = forceThresholds || reserves === null;
    if (hasReserveConsumer) {
      const nextReserves = getAutoplayRecipeInputReserves(state, caps, {
        buildingCosts,
        buildingCostEntries,
        embassyCosts,
        embassyCostEntries,
        unlockReserves,
        unlockedBuildings,
      });
      if (!shallowEqualNumericMap(prevReserves, nextReserves)) {
        reserves = nextReserves;
        reservesChanged = true;
      }
    } else {
      reserves = null;
    }

    const prevFestivalThreshold = festivalThreshold;
    let festivalThreshChanged = false;
    if (festUnlocked) {
      if (unlockReservesDirty || festivalThreshold === null) {
        const nextFestThresh = getAutoplayFestivalThresholdCost(state, caps, unlockReserves, {
          buildingCosts,
        });
        if (!shallowEqualNumericMap(prevFestivalThreshold, nextFestThresh)) {
          festivalThreshold = nextFestThresh;
          festivalThreshChanged = true;
        }
      }
    } else if (festivalThreshold !== null) {
      festivalThreshold = null;
      festivalThreshChanged = true;
    }

    const prevRecipeReserves = recipeReserves;
    let recipeReservesChanged = reservesChanged || festivalThreshChanged || recipeReserves === null;
    if (hasReserveConsumer) {
      if (reservesChanged || festivalThreshChanged || recipeReserves === null) {
        const nextRecipeReserves = applyPendingFestivalReserve(
          state,
          autoplay,
          caps,
          reserves,
          festivalThreshold,
        );
        if (shallowEqualNumericMap(prevRecipeReserves, nextRecipeReserves)) {
          recipeReservesChanged = false;
        } else {
          recipeReserves = nextRecipeReserves;
          recipeReservesChanged = true;
        }
      }
    } else {
      recipeReserves = null;
    }

    if (reservesChanged || unlockReservesDirty) {
      craftedDemandWatch = buildCraftedDemandWatch(reserves, unlockReserves);
    }

    if (hasEnabledTrades && (forceThresholds || recipeReservesChanged || tradeThresholds === null)) {
      tradeThresholds = buildTradeThresholds(state, caps, recipeReserves);
      tradeThresholdEntries = buildEntriesMap(tradeThresholds);
    } else if (!hasEnabledTrades) {
      tradeThresholds = null;
      tradeThresholdEntries = null;
    }

    if (hasEnabledRecipes) {
      if (recipeInputs === null || upgradesChanged) {
        recipeInputs = {};
        recipeInputEntries = {};
        for (let i = 0; i < RECIPE_IDS.length; i += 1) {
          const rId = RECIPE_IDS[i];
          const inMap = getRecipeInputs(state, rId);
          recipeInputs[rId] = inMap;
          recipeInputEntries[rId] = Object.entries(inMap);
        }
      }
      if (recipeOutputs === null || craftMultChanged || craftMultiplier !== prevCraftMultiplier) {
        prevCraftMultiplier = craftMultiplier;
        recipeOutputs = {};
        recipeOutputEntries = {};
        const craftDerived = { craftMultiplier };
        for (let i = 0; i < RECIPE_IDS.length; i += 1) {
          const rId = RECIPE_IDS[i];
          const outMap = getRecipeOutputs(state, rId, craftDerived);
          recipeOutputs[rId] = outMap;
          recipeOutputEntries[rId] = Object.entries(outMap);
        }
      }
      if (
        forceThresholds ||
        reservesChanged ||
        recipeReservesChanged ||
        unlockReservesDirty ||
        upgradesChanged ||
        recipeThresholds === null
      ) {
        craftedDemandMask = computeCraftedDemandMaskFromWatch(state, craftedDemandWatch);
        recipeThresholds = buildRecipeThresholds(
          state,
          caps,
          recipeReserves,
          unlockReserves,
          recipeInputs,
          reserves,
        );
        recipeThresholdEntries = buildEntriesMap(recipeThresholds);
      }
    } else {
      craftedDemandMask = 0;
      recipeInputs = null;
      recipeInputEntries = null;
      recipeOutputs = null;
      recipeOutputEntries = null;
      recipeThresholds = null;
      recipeThresholdEntries = null;
      prevCraftMultiplier = null;
    }

    if (forceThresholds || recipeReservesChanged || unlockReservesDirty || expeditionThresholds === null) {
      rebuildExpeditionThresholds(state);
    }
  }

  function computeStepRatesAndStarveFlag(state) {
    const rates = { ...baseRates };
    let canStarve = false;
    for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
      const buildingId = TOGGLEABLE_BUILDING_IDS[i];
      const def = BUILDINGS[buildingId];
      const owned = Math.max(0, state.buildings?.[buildingId] ?? 0);
      const active = clamp(state.activeBuildings?.[buildingId] ?? 0, 0, owned);
      if (active <= 0) continue;
      if (
        !hasBuildingOutputRoom(state, buildingId, {
          caps,
          baseRates: rates,
          buildingProd,
        })
      ) {
        continue;
      }
      const starving = isConverterStarving(state, def, active, rates);
      if (starving) {
        canStarve = true;
      }
      const effectiveActive = starving
        ? Math.min(active, getMaxSustainableActiveBuildings(state, buildingId, rates))
        : active;
      if (effectiveActive <= 0) continue;
      applyConverterRates(
        rates,
        def,
        effectiveActive,
        multipliers,
        buildingProd?.[buildingId],
        energy.efficiency,
      );
      const consEntries = BUILDING_CONSUMPTION_ENTRIES[buildingId];
      for (let j = 0; j < consEntries.length; j += 1) {
        const [rId, perUnit] = consEntries[j];
        if (perUnit > 0 && (rates[rId] ?? 0) < -EPSILON) {
          canStarve = true;
          break;
        }
      }
    }
    return { rates, canStarve };
  }

  function rebuildAutoplayCapFilteredLists(state, unlockedBuildings = null) {
    const effAuto = isAutoplayDisabled(state) ? null : autoplay;
    enabledAutoBuildings = [];
    if (effAuto?.buildings && typeof effAuto.buildings === 'object') {
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const id = BUILDING_IDS[i];
        const unlockedOrResourceGated =
          RESOURCE_GATED_BUILDING_SET.has(id) ||
          (unlockedBuildings ? unlockedBuildings[id] === true : isBuildingUnlocked(state, id));
        if (
          effAuto.buildings[id] === true &&
          !isBuildingAtCapacity(state, id) &&
          unlockedOrResourceGated &&
          canBuildingOrEmbassyFitCaps(state, buildingCosts?.[id], caps)
        ) {
          enabledAutoBuildings.push(id);
        }
      }
    }

    enabledAutoEmbassies = [];
    if (!isDiplomacyDisabled(state) && effAuto?.embassies && typeof effAuto.embassies === 'object') {
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const id = POLITY_IDS[i];
        if (
          effAuto.embassies[id] === true &&
          isPolityDiscovered(state, id) &&
          canBuildingOrEmbassyFitCaps(state, embassyCosts?.[id], caps)
        ) {
          enabledAutoEmbassies.push(id);
        }
      }
    }

    hasAutoFestival =
      Boolean(effAuto) && hasAutoFestivalConfig && isFestivalUnlocked(state) && !isFestivalActive(state);
    hasAutoConsecrateFaith =
      effAuto?.civic?.consecrateFaith === true && isFaithUnlocked(state);
  }

  function rebuildAutoplayLists(state, unlockedBuildings = null) {
    const effAuto = isAutoplayDisabled(state) ? null : autoplay;
    const diplomacyDisabled = isDiplomacyDisabled(state);

    pendingAutoTechs = [];
    if (effAuto?.technologies && typeof effAuto.technologies === 'object') {
      for (let i = 0; i < TECH_IDS.length; i += 1) {
        const id = TECH_IDS[i];
        if (
          effAuto.technologies[id] === true &&
          !isTechResearched(state, id) &&
          (RESOURCE_GATED_TECH_SET.has(id) || isTechUnlocked(state, id))
        ) {
          pendingAutoTechs.push(id);
        }
      }
    }

    pendingAutoSpaceMissions = [];
    if (effAuto?.spaceMissions && typeof effAuto.spaceMissions === 'object') {
      for (let i = 0; i < SPACE_MISSION_IDS.length; i += 1) {
        const id = SPACE_MISSION_IDS[i];
        if (
          effAuto.spaceMissions[id] === true &&
          !isSpaceMissionCompleted(state, id) &&
          (RESOURCE_GATED_SPACE_MISSION_SET.has(id) || isSpaceMissionUnlocked(state, id))
        ) {
          pendingAutoSpaceMissions.push(id);
        }
      }
    }

    pendingAutoUpgrades = [];
    if (effAuto?.upgrades && typeof effAuto.upgrades === 'object') {
      for (let i = 0; i < UPGRADE_IDS.length; i += 1) {
        const id = UPGRADE_IDS[i];
        if (
          effAuto.upgrades[id] === true &&
          !isUpgradePurchased(state, id) &&
          (RESOURCE_GATED_UPGRADE_SET.has(id) || isUpgradeUnlocked(state, id))
        ) {
          pendingAutoUpgrades.push(id);
        }
      }
    }

    pendingAutoDoctrines = [];
    if (effAuto?.doctrines && typeof effAuto.doctrines === 'object') {
      for (let i = 0; i < DOCTRINE_IDS.length; i += 1) {
        const id = DOCTRINE_IDS[i];
        if (
          effAuto.doctrines[id] === true &&
          !isDoctrineAdopted(state, id) &&
          (RESOURCE_GATED_DOCTRINE_SET.has(id) || isDoctrineUnlocked(state, id))
        ) {
          pendingAutoDoctrines.push(id);
        }
      }
    }

    pendingAutoPolities = [];
    if (!diplomacyDisabled && effAuto?.diplomacy && typeof effAuto.diplomacy === 'object') {
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const id = POLITY_IDS[i];
        if (
          effAuto.diplomacy[id] === true &&
          !isPolityDiscovered(state, id) &&
          (RESOURCE_GATED_POLITY_SET.has(id) || isPolityUnlocked(state, id))
        ) {
          pendingAutoPolities.push(id);
        }
      }
    }

    enabledAutoTrades = [];
    if (!diplomacyDisabled && effAuto?.trades && typeof effAuto.trades === 'object') {
      for (let i = 0; i < AUTOPLAY_POLITY_IDS.length; i += 1) {
        const id = AUTOPLAY_POLITY_IDS[i];
        if (effAuto.trades[id] === true && isPolityDiscovered(state, id)) {
          enabledAutoTrades.push(id);
        }
      }
    }

    enabledAutoRecipes = [];
    if (effAuto?.recipes && typeof effAuto.recipes === 'object') {
      for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
        const id = AUTOPLAY_RECIPE_IDS[i];
        if (
          effAuto.recipes[id] === true &&
          (RESOURCE_GATED_RECIPE_SET.has(id) || isRecipeUnlocked(state, id))
        ) {
          enabledAutoRecipes.push(id);
        }
      }
    }

    enabledAutoExpeditions = [];
    if (effAuto?.expeditions && typeof effAuto.expeditions === 'object') {
      for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
        const id = EXPEDITION_IDS[i];
        if (
          effAuto.expeditions[id] === true &&
          (RESOURCE_GATED_EXPEDITION_SET.has(id) || isExpeditionUnlocked(state, id))
        ) {
          enabledAutoExpeditions.push(id);
        }
      }
    }

    hasAutoJobs = false;
    if (effAuto?.jobs && typeof effAuto.jobs === 'object') {
      for (let i = 0; i < JOB_IDS.length; i += 1) {
        const id = JOB_IDS[i];
        if (effAuto.jobs[id] === true && isJobUnlocked(state, id)) {
          hasAutoJobs = true;
          break;
        }
      }
    }

    hasAutoActiveBuildings = false;
    if (effAuto?.activeBuildings && typeof effAuto.activeBuildings === 'object') {
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const id = TOGGLEABLE_BUILDING_IDS[i];
        const unlockedOrResourceGated =
          RESOURCE_GATED_BUILDING_SET.has(id) ||
          (unlockedBuildings ? unlockedBuildings[id] === true : isBuildingUnlocked(state, id));
        if (effAuto.activeBuildings[id] === true && unlockedOrResourceGated) {
          hasAutoActiveBuildings = true;
          break;
        }
      }
    }

    rebuildAutoplayCapFilteredLists(state, unlockedBuildings);
  }

  function prepare(state) {
    const curActiveChallenge = state.meta?.activeChallenge ?? null;
    const curTotalLegacyEarned = state.meta?.totalLegacyEarned ?? 0;
    if (!structureDirty && hasSyncedFlags) {
      if (
        curActiveChallenge !== prevActiveChallenge ||
        curTotalLegacyEarned !== prevTotalLegacyEarned
      ) {
        structureDirty = true;
      } else {
        for (let i = 0; i < EPOCH_PERK_IDS.length; i += 1) {
          const bit = state.meta?.perks?.[EPOCH_PERK_IDS[i]] === true ? 1 : 0;
          if (bit !== prevPerks[i]) {
            structureDirty = true;
            break;
          }
        }
        if (!structureDirty) {
          for (let i = 0; i < CHALLENGE_IDS.length; i += 1) {
            const bit = state.meta?.completedChallenges?.[CHALLENGE_IDS[i]] === true ? 1 : 0;
            if (bit !== prevCompletedChallenges[i]) {
              structureDirty = true;
              break;
            }
          }
        }
      }
    }
    const loopFestivalActive = isFestivalActive(state);
    const curDevotion = state.faith?.devotion ?? 0;
    let loopDevotionInfo = null;
    if (
      !structureDirty &&
      (curDevotion + EPSILON >= nextDevotionThreshold || curDevotion + EPSILON < prevDevotionMin)
    ) {
      loopDevotionInfo = getDevotionTier(state);
      if (loopDevotionInfo.tier !== devotionTier) {
        structureDirty = true;
      } else {
        prevDevotionMin = loopDevotionInfo.minDevotion;
        nextDevotionThreshold = loopDevotionInfo.nextTier?.minDevotion ?? Infinity;
      }
    }
    if (!structureDirty && loopFestivalActive !== festivalActive) {
      festivalActive = loopFestivalActive;
      hasAutoFestival = hasAutoFestivalConfig && isFestivalUnlocked(state) && !festivalActive;
      baseRates = null;
    }

    let derivedSubcontextsDirty = false;
    if (structureDirty) {
      if (!loopDevotionInfo) {
        loopDevotionInfo = getDevotionTier(state);
      }
      const loopDevotionTier = loopDevotionInfo.tier;
      prevDevotionMin = loopDevotionInfo.minDevotion;
      nextDevotionThreshold = loopDevotionInfo.nextTier?.minDevotion ?? Infinity;

      const wasSynced = hasSyncedFlags;
      const prevDevotionTier = devotionTier;
      let upgradesChanged = !wasSynced;
      for (let i = 0; i < UPGRADE_IDS.length; i += 1) {
        const nextBit = state.upgrades?.[UPGRADE_IDS[i]] === true ? 1 : 0;
        if (nextBit !== prevUpgrades[i]) {
          prevUpgrades[i] = nextBit;
          upgradesChanged = true;
        }
      }
      let tenetsChanged = !wasSynced;
      for (let i = 0; i < DOCTRINE_IDS.length; i += 1) {
        const nextBit = state.faith?.tenets?.[DOCTRINE_IDS[i]] === true ? 1 : 0;
        if (nextBit !== prevTenets[i]) {
          prevTenets[i] = nextBit;
          tenetsChanged = true;
        }
      }
      let techsChanged = !wasSynced;
      for (let i = 0; i < TECH_IDS.length; i += 1) {
        const nextBit = state.technologies?.[TECH_IDS[i]] === true ? 1 : 0;
        if (nextBit !== prevTechs[i]) {
          prevTechs[i] = nextBit;
          techsChanged = true;
        }
      }
      let missionsChanged = !wasSynced;
      for (let i = 0; i < SPACE_MISSION_IDS.length; i += 1) {
        const nextBit = state.space?.missions?.[SPACE_MISSION_IDS[i]] === true ? 1 : 0;
        if (nextBit !== prevMissions[i]) {
          prevMissions[i] = nextBit;
          missionsChanged = true;
        }
      }
      let politiesDiscoveredChanged = !wasSynced;
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const nextBit = state.diplomacy?.polities?.[POLITY_IDS[i]]?.discovered === true ? 1 : 0;
        if (nextBit !== prevPolityDiscovered[i]) {
          prevPolityDiscovered[i] = nextBit;
          politiesDiscoveredChanged = true;
        }
      }
      const challengeChanged = !wasSynced || curActiveChallenge !== prevActiveChallenge;
      prevActiveChallenge = curActiveChallenge;
      const legacyChanged = !wasSynced || curTotalLegacyEarned !== prevTotalLegacyEarned;
      prevTotalLegacyEarned = curTotalLegacyEarned;
      let perksChanged = !wasSynced;
      for (let i = 0; i < EPOCH_PERK_IDS.length; i += 1) {
        const nextBit = state.meta?.perks?.[EPOCH_PERK_IDS[i]] === true ? 1 : 0;
        if (nextBit !== prevPerks[i]) {
          prevPerks[i] = nextBit;
          perksChanged = true;
        }
      }
      let completedChallengesChanged = !wasSynced;
      for (let i = 0; i < CHALLENGE_IDS.length; i += 1) {
        const nextBit = state.meta?.completedChallenges?.[CHALLENGE_IDS[i]] === true ? 1 : 0;
        if (nextBit !== prevCompletedChallenges[i]) {
          prevCompletedChallenges[i] = nextBit;
          completedChallengesChanged = true;
        }
      }
      const metaChanged =
        challengeChanged || legacyChanged || perksChanged || completedChallengesChanged;
      hasSyncedFlags = true;

      const devotionTierChanged = !wasSynced || loopDevotionTier !== prevDevotionTier;
      const compendiumWhole = Math.floor(Math.max(0, state.resources?.compendium ?? 0) + EPSILON);
      const compendiumChanged = !wasSynced || compendiumWhole !== prevCompendiumWhole;
      prevCompendiumWhole = compendiumWhole;

      const launchCostReduction = getLaunchCostReduction(state);
      const launchDiscountChanged =
        prevLaunchCostReduction === null || launchCostReduction !== prevLaunchCostReduction;
      prevLaunchCostReduction = launchCostReduction;

      if (buildingCosts === null) {
        buildingCosts = {};
        buildingCostEntries = {};
      }
      let capsBuildingsChanged = false;
      let buildingUnlocksChanged = false;
      let energyBuildingsChanged = false;
      let multBuildingsChanged = false;
      let housingChanged = false;
      let craftBuildingsChanged = false;
      let moraleBonusBuildingsChanged = false;
      let moralePenaltyBuildingsChanged = false;
      let foodUpkeepBuildingsChanged = false;
      let luxuryUpkeepBuildingsChanged = false;
      const changedBuildingIds = [];
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const bId = BUILDING_IDS[i];
        const prevCount = prevBuildingCounts[i];
        const count = state.buildings?.[bId] ?? 0;
        if (count !== prevCount) {
          changedBuildingIds.push(bId);
          if (CAP_AFFECTING_BUILDING_SET.has(bId)) {
            capsBuildingsChanged = true;
          }
          if (ENERGY_BUILDING_SET.has(bId)) energyBuildingsChanged = true;
          if (MULT_AFFECTING_BUILDING_SET.has(bId)) multBuildingsChanged = true;
          if (HOUSING_BUILDING_SET.has(bId)) housingChanged = true;
          if (CRAFT_BONUS_BUILDING_SET.has(bId)) craftBuildingsChanged = true;
          if (MORALE_BONUS_BUILDING_SET.has(bId)) moraleBonusBuildingsChanged = true;
          if (MORALE_PENALTY_BUILDING_SET.has(bId)) moralePenaltyBuildingsChanged = true;
          if (FOOD_UPKEEP_BUILDING_SET.has(bId)) foodUpkeepBuildingsChanged = true;
          if (LUXURY_UPKEEP_BUILDING_SET.has(bId)) luxuryUpkeepBuildingsChanged = true;
          const maxReq = BUILDING_MAX_REQUIRED_COUNT[bId] ?? 0;
          if (prevCount <= 0 || count <= 0 || prevCount < maxReq || count < maxReq) {
            buildingUnlocksChanged = true;
          }
        }
        const isDiscountedSpace =
          launchDiscountChanged &&
          BUILDINGS[bId].domain === 'space' &&
          BUILDINGS[bId].zone !== 'ground';
        if (upgradesChanged || isDiscountedSpace || count !== prevCount) {
          prevBuildingCounts[i] = count;
          const cost = getBuildingCost(bId, count, state);
          buildingCosts[bId] = cost;
          buildingCostEntries[bId] = Object.entries(cost);
        }
      }

      let energyActiveChanged = false;
      let multActiveChanged = false;
      anyActiveToggleable = false;
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const bId = TOGGLEABLE_BUILDING_IDS[i];
        const owned = Math.max(0, state.buildings?.[bId] ?? 0);
        const active = owned > 0 ? clamp(state.activeBuildings?.[bId] ?? 0, 0, owned) : 0;
        if (active > 0) {
          anyActiveToggleable = true;
        }
        if (active !== prevActiveBuildings[i]) {
          prevActiveBuildings[i] = active;
          if (ENERGY_BUILDING_SET.has(bId)) energyActiveChanged = true;
          if (MULT_AFFECTING_BUILDING_SET.has(bId)) multActiveChanged = true;
        }
      }

      let craftJobsChanged = false;
      for (let i = 0; i < CRAFT_BONUS_JOBS.length; i += 1) {
        const jId = CRAFT_BONUS_JOBS[i][0];
        const count = state.jobs?.[jId] ?? 0;
        if (count !== prevCraftJobCounts[i]) {
          prevCraftJobCounts[i] = count;
          craftJobsChanged = true;
        }
      }

      if (
        !wasSynced ||
        energy === null ||
        upgradesChanged ||
        techsChanged ||
        energyBuildingsChanged ||
        energyActiveChanged
      ) {
        energy = getEnergyContext(state);
      }
      const energyEffChanged =
        prevEnergyEfficiency === null || energy.efficiency !== prevEnergyEfficiency;
      prevEnergyEfficiency = energy.efficiency;

      if (
        !wasSynced ||
        multipliers === null ||
        energyEffChanged ||
        upgradesChanged ||
        tenetsChanged ||
        techsChanged ||
        devotionTierChanged ||
        metaChanged ||
        multBuildingsChanged ||
        multActiveChanged
      ) {
        multipliers = getResourceMultipliers(state, { energy });
      }
      if (!wasSynced || housingChanged) {
        population = getPopulation(state);
      }
      if (jobMultipliers === null || upgradesChanged || tenetsChanged) {
        jobMultipliers = getJobMultipliers(state);
      }
      const nextCraftMultiplier = hasEnabledRecipes
        ? !wasSynced ||
          energyEffChanged ||
          upgradesChanged ||
          tenetsChanged ||
          craftBuildingsChanged ||
          craftJobsChanged ||
          metaChanged
          ? getCraftMultiplier(state, { energy, jobMultipliers })
          : craftMultiplier
        : 1;
      const craftMultChanged = nextCraftMultiplier !== craftMultiplier;
      craftMultiplier = nextCraftMultiplier;
      if (!wasSynced || moraleBonusBuildingsChanged) {
        buildingMoraleBonus = getBuildingMoraleBonus(state);
      }
      if (!wasSynced || tenetsChanged) {
        doctrineMoraleBonus = getDoctrineMoraleBonus(state);
      }
      if (!wasSynced || moralePenaltyBuildingsChanged) {
        moralePenaltyReduction = getMoralePenaltyReduction(state);
      }
      if (!wasSynced || foodUpkeepBuildingsChanged || tenetsChanged) {
        foodUpkeepReduction = getFoodUpkeepReduction(state);
      }
      if (!wasSynced || luxuryUpkeepBuildingsChanged) {
        luxuryUpkeepReduction = getLuxuryUpkeepReduction(state);
      }
      festivalActive = loopFestivalActive;
      devotionTier = loopDevotionTier;

      const capsChanged =
        !wasSynced ||
        upgradesChanged ||
        tenetsChanged ||
        challengeChanged ||
        capsBuildingsChanged ||
        compendiumChanged ||
        caps === null;
      if (capsChanged) {
        caps = getResourceCaps(state);
        capBonusMaxed = computeCapBonusMaxed(state);
      }

      const tradeShipCount = state.buildings?.tradeShip ?? 0;
      const tradeShipsChanged = !wasSynced || tradeShipCount !== prevTradeShipCount;
      prevTradeShipCount = tradeShipCount;

      const tradeYieldsNull = polityTradeYields === null;
      let anyEmbassyChanged = false;
      if (embassyCosts === null) {
        embassyCosts = {};
        embassyCostEntries = {};
        polityTradeYields = {};
      }
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const pId = POLITY_IDS[i];
        const embassies = Math.max(0, state.diplomacy?.polities?.[pId]?.embassies ?? 0);
        const embChanged = embassies !== prevEmbassyCounts[i];
        if (embChanged) {
          anyEmbassyChanged = true;
          prevEmbassyCounts[i] = embassies;
          const embCost = getEmbassyCost(pId, embassies);
          embassyCosts[pId] = embCost;
          embassyCostEntries[pId] = Object.entries(embCost);
        }
        if (
          tradeYieldsNull ||
          upgradesChanged ||
          techsChanged ||
          tradeShipsChanged ||
          embChanged ||
          perksChanged
        ) {
          polityTradeYields[pId] = getPolityTradeYields(state, pId);
        }
      }

      if (buildingProd === null || upgradesChanged) {
        buildingProd = {};
        buildingProdIndexed = {};
        for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
          const bId = TOGGLEABLE_BUILDING_IDS[i];
          buildingProd[bId] = getBuildingProductionPerSecond(state, bId);
        }
        for (let i = 0; i < STATIC_PROD_BUILDINGS.length; i += 1) {
          const [bId] = STATIC_PROD_BUILDINGS[i];
          const prod = getBuildingProductionPerSecond(state, bId);
          buildingProd[bId] = prod;
          const idxEntries = [];
          for (const resId in prod) {
            const idx = RESOURCE_INDEX[resId];
            if (idx !== undefined) {
              idxEntries.push([idx, prod[resId]]);
            }
          }
          buildingProdIndexed[bId] = idxEntries;
        }
      }

      rebuildToggleableCappedOutputs(state);
      toggleableOutputFullMask = -1;

      const nextResourceMask = allResourceGatesUnlocked
        ? resourceGatedUnlockMask
        : computeResourceGatedUnlockMask(state);
      const unlocksDirty =
        !wasSynced ||
        techsChanged ||
        upgradesChanged ||
        tenetsChanged ||
        missionsChanged ||
        politiesDiscoveredChanged ||
        metaChanged ||
        devotionTierChanged ||
        buildingUnlocksChanged ||
        nextResourceMask !== resourceGatedUnlockMask ||
        unlockedBuildings === null;
      resourceGatedUnlockMask = nextResourceMask;

      if (unlocksDirty) {
        unlockedBuildings = {};
        for (let i = 0; i < BUILDING_IDS.length; i += 1) {
          const bId = BUILDING_IDS[i];
          unlockedBuildings[bId] = isBuildingUnlocked(state, bId);
        }
        allResourceGatesUnlocked = computeAllResourceGatesUnlocked(state);
      } else if (!allResourceGatesUnlocked) {
        allResourceGatesUnlocked = computeAllResourceGatesUnlocked(state);
      }

      rebuildReservesAndThresholds(state, {
        unlockReservesDirty: unlocksDirty || capsChanged || launchDiscountChanged,
        forceThresholds: !wasSynced || capsChanged || upgradesChanged || anyEmbassyChanged || metaChanged,
        craftMultChanged,
        upgradesChanged,
      });

      if (expeditionYields === null || upgradesChanged || perksChanged) {
        expeditionYields = {};
        for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
          const expId = EXPEDITION_IDS[i];
          expeditionYields[expId] = getExpeditionYields(state, expId);
        }
      }

      if (unlocksDirty) {
        rebuildAutoplayLists(state, unlockedBuildings);
      } else if (capsChanged || launchDiscountChanged || anyEmbassyChanged || tradeShipsChanged) {
        rebuildAutoplayCapFilteredLists(state, unlockedBuildings);
      } else {
        if (changedBuildingIds.length > 0 && autoplay?.buildings && typeof autoplay.buildings === 'object') {
          const changedSet = new Set(changedBuildingIds);
          enabledAutoBuildings = enabledAutoBuildings.filter(
            (id) =>
              !changedSet.has(id) ||
              (!isBuildingAtCapacity(state, id) &&
                canBuildingOrEmbassyFitCaps(state, buildingCosts?.[id], caps)),
          );
        }
        hasAutoFestival = hasAutoFestivalConfig && isFestivalUnlocked(state) && !festivalActive;
        hasAutoConsecrateFaith = autoplay?.civic?.consecrateFaith === true && isFaithUnlocked(state);
      }

      baseRates = null;
      cachedStepRates = null;
      toggleableCanStarve = true;
      seasonKey = null;
      jobsBalanced = false;
      activeBuildingsBalanced = false;
      negativeRateBlocked = {};
      brownoutBlocked = {};
      prevStepRates = null;
      structureDirty = false;
      derivedSubcontextsDirty = true;
    } else if (hasReserveConsumer || hasAutoFestival) {
      const nextMask = allResourceGatesUnlocked
        ? resourceGatedUnlockMask
        : computeResourceGatedUnlockMask(state);
      const nextDemandMask = hasEnabledRecipes
        ? computeCraftedDemandMaskFromWatch(state, craftedDemandWatch)
        : 0;
      if (nextMask !== resourceGatedUnlockMask) {
        resourceGatedUnlockMask = nextMask;
        for (let i = 0; i < RESOURCE_GATED_BUILDINGS.length; i += 1) {
          const bId = RESOURCE_GATED_BUILDINGS[i];
          if (unlockedBuildings) {
            unlockedBuildings[bId] = isBuildingUnlocked(state, bId);
          }
        }
        allResourceGatesUnlocked = computeAllResourceGatesUnlocked(state);
        rebuildReservesAndThresholds(state, { unlockReservesDirty: true });
        derivedSubcontextsDirty = true;
      } else if (hasEnabledRecipes && nextDemandMask !== craftedDemandMask) {
        craftedDemandMask = nextDemandMask;
        recipeThresholds = buildRecipeThresholds(
          state,
          caps,
          recipeReserves,
          unlockReserves,
          recipeInputs,
          reserves,
        );
        recipeThresholdEntries = buildEntriesMap(recipeThresholds);
        derivedSubcontextsDirty = true;
      }
    }

    const loopLuxuryMask = getActiveLuxuryMask(state);
    const loopSeasonKey = hasActiveChallengeRule(state, 'permanentHarshWinter')
      ? -2
      : state.technologies?.calendar === true
        ? Math.floor(state.tick / TICKS_PER_SEASON)
        : -1;
    if (baseRates === null || loopLuxuryMask !== luxuryMask || loopSeasonKey !== seasonKey) {
      luxuryMask = loopLuxuryMask;
      seasonKey = loopSeasonKey;
      seasonalFoodMultiplier =
        loopSeasonKey !== -1 ? getSeasonalFoodContext(state).foodMultiplier : 1;
      baseRates = getBaseResourceRates(state, {
        energy,
        multipliers,
        buildingProd,
        buildingProdIndexed,
        seasonalFoodMultiplier,
        population,
        jobMultipliers,
        buildingMoraleBonus,
        doctrineMoraleBonus,
        moralePenaltyReduction,
        foodUpkeepReduction,
        luxuryUpkeepReduction,
        festivalActive,
      });
      jobsBalanced = false;
      activeBuildingsBalanced = false;
      cachedStepRates = null;
      toggleableCanStarve = true;
      toggleableOutputFullMask = -1;
      negativeRateBlocked = {};
      brownoutBlocked = {};
      prevStepRates = null;
      derivedSubcontextsDirty = true;
    }

    const nextOutputFullMask = anyActiveToggleable ? computeToggleableOutputFullMask(state) : 0;
    if (nextOutputFullMask !== toggleableOutputFullMask) {
      toggleableOutputFullMask = nextOutputFullMask;
      cachedStepRates = null;
      activeBuildingsBalanced = false;
    }

    if (!anyActiveToggleable) {
      stepRates = baseRates;
      cachedStepRates = baseRates;
      toggleableCanStarve = false;
    } else if (cachedStepRates !== null && !toggleableCanStarve) {
      stepRates = cachedStepRates;
    } else {
      const computed = computeStepRatesAndStarveFlag(state);
      stepRates = computed.rates;
      toggleableCanStarve = computed.canStarve;
      cachedStepRates = stepRates;
    }

    if (prevStepRates !== null && prevStepRates !== stepRates && !ratesMatch(prevStepRates, stepRates)) {
      negativeRateBlocked = {};
      brownoutBlocked = {};
      activeBuildingsBalanced = false;
    }
    prevStepRates = stepRates;

    if (stepRates !== cachedRatesForEntries || caps !== cachedCapsForEntries) {
      cachedRatesForEntries = stepRates;
      cachedCapsForEntries = caps;
      activeRateEntries = buildActiveRateEntries(state, stepRates, caps);
    }

    if (derivedSubcontextsDirty || !jobDerived) {
      syncDerivedSubcontexts();
    }

    return buildDerivedSnapshot();
  }

  function buildDerivedSnapshot() {
    return {
      caps,
      capBonusMaxed,
      energy,
      multipliers,
      baseRates,
      rates: stepRates,
      activeRateEntries,
      reserves,
      unlockReserves,
      recipeReserves,
      festivalThreshold,
      craftMultiplier,
      population,
      jobMultipliers,
      buildingMoraleBonus,
      doctrineMoraleBonus,
      moralePenaltyReduction,
      foodUpkeepReduction,
      luxuryUpkeepReduction,
      seasonalFoodMultiplier,
      festivalActive,
      devotionTier,
      buildingCosts,
      buildingCostEntries,
      embassyCosts,
      embassyCostEntries,
      polityTradeYields,
      tradeThresholds,
      tradeThresholdEntries,
      buildingProd,
      buildingProdIndexed,
      recipeInputs,
      recipeInputEntries,
      recipeOutputs,
      recipeOutputEntries,
      recipeThresholds,
      recipeThresholdEntries,
      expeditionYields,
      expeditionThresholds,
      jobsBalanced,
      activeBuildingsBalanced,
      toggleableCanStarve,
      hasSameToggleableOutputFullMask,
      negativeRateBlocked,
      brownoutBlocked,
      anyActiveToggleable,
      pendingAutoTechs,
      pendingAutoSpaceMissions,
      pendingAutoUpgrades,
      pendingAutoDoctrines,
      pendingAutoPolities,
      enabledAutoBuildings,
      enabledAutoEmbassies,
      enabledAutoTrades,
      enabledAutoRecipes,
      enabledAutoExpeditions,
      hasAutoJobs,
      hasAutoActiveBuildings,
      hasAutoFestival,
      hasAutoConsecrateFaith,
      unlockedBuildings,
      allResourceGatesUnlocked,
      hasReserveSafeAutoExpedition,
      tradeDerived,
      recipeDerived,
      expDerived,
      launchDerived,
      jobDerived,
      activeDerived,
    };
  }

  function syncStructural(state) {
    structureDirty = true;
    return prepare(state);
  }

  function markStructural() {
    structureDirty = true;
  }

  function markJobsBalanced() {
    jobsBalanced = true;
  }

  function markActiveBuildingsBalanced() {
    activeBuildingsBalanced = true;
  }

  function syncJobsChanged(state) {
    for (let i = 0; i < CRAFT_BONUS_JOBS.length; i += 1) {
      prevCraftJobCounts[i] = state.jobs?.[CRAFT_BONUS_JOBS[i][0]] ?? 0;
    }
    if (hasEnabledRecipes) {
      const nextCraftMultiplier = getCraftMultiplier(state, { energy, jobMultipliers });
      if (nextCraftMultiplier !== craftMultiplier) {
        craftMultiplier = nextCraftMultiplier;
        prevCraftMultiplier = craftMultiplier;
        recipeOutputs = {};
        recipeOutputEntries = {};
        const craftDerived = { craftMultiplier };
        for (let i = 0; i < RECIPE_IDS.length; i += 1) {
          const rId = RECIPE_IDS[i];
          const outMap = getRecipeOutputs(state, rId, craftDerived);
          recipeOutputs[rId] = outMap;
          recipeOutputEntries[rId] = Object.entries(outMap);
        }
        if (recipeDerived) {
          recipeDerived.craftMultiplier = craftMultiplier;
          recipeDerived.recipeOutputs = recipeOutputs;
          recipeDerived.recipeOutputEntries = recipeOutputEntries;
        }
      }
    }
    baseRates = getBaseResourceRates(state, jobDerived);
    luxuryMask = getActiveLuxuryMask(state);
    cachedStepRates = null;
    toggleableCanStarve = true;
    negativeRateBlocked = {};
    brownoutBlocked = {};
    if (!anyActiveToggleable) {
      stepRates = baseRates;
      cachedStepRates = baseRates;
      toggleableCanStarve = false;
    } else {
      const computed = computeStepRatesAndStarveFlag(state);
      stepRates = computed.rates;
      toggleableCanStarve = computed.canStarve;
      cachedStepRates = stepRates;
    }
    prevStepRates = stepRates;
    cachedRatesForEntries = stepRates;
    cachedCapsForEntries = caps;
    activeRateEntries = buildActiveRateEntries(state, stepRates, caps);
    activeDerived.baseRates = baseRates;
    jobsBalanced = true;
    return buildDerivedSnapshot();
  }

  function syncActiveBuildingsChanged(state, energyOrGlobalChanged) {
    anyActiveToggleable = false;
    for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
      const bId = TOGGLEABLE_BUILDING_IDS[i];
      const owned = Math.max(0, state.buildings?.[bId] ?? 0);
      const active = owned > 0 ? clamp(state.activeBuildings?.[bId] ?? 0, 0, owned) : 0;
      prevActiveBuildings[i] = active;
      if (active > 0) {
        anyActiveToggleable = true;
      }
    }
    if (energyOrGlobalChanged) {
      energy = getEnergyContext(state);
      prevEnergyEfficiency = energy.efficiency;
      multipliers = getResourceMultipliers(state, { energy });
      const nextCraftMultiplier = hasEnabledRecipes
        ? getCraftMultiplier(state, { energy, jobMultipliers })
        : 1;
      const craftMultChanged = nextCraftMultiplier !== craftMultiplier;
      craftMultiplier = nextCraftMultiplier;
      baseRates = getBaseResourceRates(state, {
        energy,
        multipliers,
        buildingProd,
        buildingProdIndexed,
        seasonalFoodMultiplier,
        population,
        jobMultipliers,
        buildingMoraleBonus,
        doctrineMoraleBonus,
        moralePenaltyReduction,
        foodUpkeepReduction,
        luxuryUpkeepReduction,
        festivalActive,
      });
      luxuryMask = getActiveLuxuryMask(state);
      if (craftMultChanged && hasEnabledRecipes) {
        prevCraftMultiplier = craftMultiplier;
        recipeOutputs = {};
        recipeOutputEntries = {};
        const craftDerived = { craftMultiplier };
        for (let i = 0; i < RECIPE_IDS.length; i += 1) {
          const rId = RECIPE_IDS[i];
          const outMap = getRecipeOutputs(state, rId, craftDerived);
          recipeOutputs[rId] = outMap;
          recipeOutputEntries[rId] = Object.entries(outMap);
        }
      }
      jobDerived.energy = energy;
      jobDerived.multipliers = multipliers;
      activeDerived.energy = energy;
      activeDerived.multipliers = multipliers;
      activeDerived.baseRates = baseRates;
      if (recipeDerived) {
        recipeDerived.craftMultiplier = craftMultiplier;
        recipeDerived.recipeOutputs = recipeOutputs;
        recipeDerived.recipeOutputEntries = recipeOutputEntries;
      }
    }
    rebuildToggleableCappedOutputs(state);
    toggleableOutputFullMask = anyActiveToggleable ? computeToggleableOutputFullMask(state) : 0;
    cachedStepRates = null;
    toggleableCanStarve = true;
    negativeRateBlocked = {};
    brownoutBlocked = {};
    if (!anyActiveToggleable) {
      stepRates = baseRates;
      cachedStepRates = baseRates;
      toggleableCanStarve = false;
    } else {
      const computed = computeStepRatesAndStarveFlag(state);
      stepRates = computed.rates;
      toggleableCanStarve = computed.canStarve;
      cachedStepRates = stepRates;
    }
    prevStepRates = stepRates;
    cachedRatesForEntries = stepRates;
    cachedCapsForEntries = caps;
    activeRateEntries = buildActiveRateEntries(state, stepRates, caps);
    activeBuildingsBalanced = true;
    return buildDerivedSnapshot();
  }

  function refreshCaps(state) {
    caps = getResourceCaps(state);
    capBonusMaxed = computeCapBonusMaxed(state);
    if (!allResourceGatesUnlocked) {
      allResourceGatesUnlocked = computeAllResourceGatesUnlocked(state);
    }
    rebuildToggleableCappedOutputs(state);
    toggleableOutputFullMask = anyActiveToggleable ? computeToggleableOutputFullMask(state) : 0;
    cachedStepRates = null;
    toggleableCanStarve = true;
    activeBuildingsBalanced = false;
    rebuildReservesAndThresholds(state, {
      unlockReservesDirty: true,
      forceThresholds: true,
    });
    rebuildAutoplayCapFilteredLists(state, unlockedBuildings);
    syncDerivedSubcontexts();
    if (stepRates) {
      cachedRatesForEntries = stepRates;
      cachedCapsForEntries = caps;
      activeRateEntries = buildActiveRateEntries(state, stepRates, caps);
    }
  }

  return {
    prepare,
    syncStructural,
    syncJobsChanged,
    syncActiveBuildingsChanged,
    markStructural,
    markJobsBalanced,
    markActiveBuildingsBalanced,
    refreshCaps,
  };
}
