import {
  applyPendingFestivalReserve,
  buildRecipeThresholds,
  buildTradeThresholds,
  getAutoplayExpeditionThresholdCost,
  getAutoplayFestivalThresholdCost,
  getAutoplayRecipeInputReserves,
  getAutoplayUnlockReserves,
  hasOutputInReserves,
  isCraftedRecipeInConsumerDemand,
} from './autoplay.js';
import { BUILDINGS, EXPEDITIONS, RECIPES, TICKS_PER_SEASON } from './definitions.js';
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
  hasActiveToggleableConsumer,
  hasBuildingOutputRoom,
  isBuildingAtCapacity,
  isBuildingUnlocked,
  isConverterStarving,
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
  CAP_BONUS_RESOURCES,
  CRAFTED_INPUT_RECIPE_IDS,
  DOCTRINE_IDS,
  EXPEDITION_IDS,
  JOB_IDS,
  POLITY_IDS,
  RECIPE_IDS,
  RESOURCE_GATED_BUILDINGS,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_DOCTRINE_SET,
  RESOURCE_GATED_EXPEDITION_SET,
  RESOURCE_GATED_POLITY_SET,
  RESOURCE_GATED_RECIPE_SET,
  RESOURCE_GATED_TECH_SET,
  RESOURCE_GATED_UPGRADE_SET,
  RESOURCE_IDS,
  STATIC_PROD_BUILDINGS,
  TECH_IDS,
  TOGGLEABLE_BUILDING_IDS,
  UNCAPPED_POLITY_IDS,
  UNCAPPED_RECIPE_IDS,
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

function computeCraftedDemandMask(state, reserves) {
  if (!reserves) return 0;
  let mask = 0;
  for (let i = 0; i < CRAFTED_INPUT_RECIPE_IDS.length; i += 1) {
    if (isCraftedRecipeInConsumerDemand(state, CRAFTED_INPUT_RECIPE_IDS[i], reserves)) {
      mask |= 1 << i;
    }
  }
  return mask;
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
  let uncappedUnlockDemandMask = 0;

  let pendingAutoTechs = [];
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
  let baseRates = null;
  let jobsBalanced = false;
  let activeBuildingsBalanced = false;
  let toggleableCappedOutputs = [];
  let toggleableOutputFullMask = -1;
  let cachedStepRates = null;
  let toggleableCanStarve = true;
  let negativeRateBlocked = {};
  let brownoutBlocked = {};
  let prevStepRates = null;

  let hasSyncedFlags = false;
  const prevUpgrades = new Uint8Array(UPGRADE_IDS.length);
  const prevTenets = new Uint8Array(DOCTRINE_IDS.length);
  const prevBuildingCounts = new Int32Array(BUILDING_IDS.length).fill(-1);
  const prevEmbassyCounts = new Int32Array(POLITY_IDS.length).fill(-1);
  let prevCraftMultiplier = null;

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

  function computeUncappedUnlockDemandMask(state) {
    if (!unlockReserves) return 0;
    let mask = 0;
    for (let i = 0; i < UNCAPPED_RECIPE_IDS.length; i += 1) {
      const rId = UNCAPPED_RECIPE_IDS[i];
      if (hasOutputInReserves(state, RECIPES[rId]?.outputs, unlockReserves)) {
        mask |= 1 << i;
      }
    }
    const offset = UNCAPPED_RECIPE_IDS.length;
    for (let i = 0; i < UNCAPPED_POLITY_IDS.length; i += 1) {
      const pId = UNCAPPED_POLITY_IDS[i];
      const yields = polityTradeYields?.[pId] ?? getPolityTradeYields(state, pId);
      if (hasOutputInReserves(state, yields, unlockReserves)) {
        mask |= 1 << (offset + i);
      }
    }
    return mask;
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

  function hasSameToggleableOutputFullMask(state) {
    return computeToggleableOutputFullMask(state) === toggleableOutputFullMask;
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

  function rebuildAutoplayLists(state) {
    pendingAutoTechs = [];
    if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
      for (let i = 0; i < TECH_IDS.length; i += 1) {
        const id = TECH_IDS[i];
        if (
          autoplay.technologies[id] === true &&
          !isTechResearched(state, id) &&
          (RESOURCE_GATED_TECH_SET.has(id) || isTechUnlocked(state, id))
        ) {
          pendingAutoTechs.push(id);
        }
      }
    }

    pendingAutoUpgrades = [];
    if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
      for (let i = 0; i < UPGRADE_IDS.length; i += 1) {
        const id = UPGRADE_IDS[i];
        if (
          autoplay.upgrades[id] === true &&
          !isUpgradePurchased(state, id) &&
          (RESOURCE_GATED_UPGRADE_SET.has(id) || isUpgradeUnlocked(state, id))
        ) {
          pendingAutoUpgrades.push(id);
        }
      }
    }

    pendingAutoDoctrines = [];
    if (autoplay?.doctrines && typeof autoplay.doctrines === 'object') {
      for (let i = 0; i < DOCTRINE_IDS.length; i += 1) {
        const id = DOCTRINE_IDS[i];
        if (
          autoplay.doctrines[id] === true &&
          !isDoctrineAdopted(state, id) &&
          (RESOURCE_GATED_DOCTRINE_SET.has(id) || isDoctrineUnlocked(state, id))
        ) {
          pendingAutoDoctrines.push(id);
        }
      }
    }

    pendingAutoPolities = [];
    if (autoplay?.diplomacy && typeof autoplay.diplomacy === 'object') {
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const id = POLITY_IDS[i];
        if (
          autoplay.diplomacy[id] === true &&
          !isPolityDiscovered(state, id) &&
          (RESOURCE_GATED_POLITY_SET.has(id) || isPolityUnlocked(state, id))
        ) {
          pendingAutoPolities.push(id);
        }
      }
    }

    enabledAutoBuildings = [];
    if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const id = BUILDING_IDS[i];
        if (
          autoplay.buildings[id] === true &&
          !isBuildingAtCapacity(state, id) &&
          (RESOURCE_GATED_BUILDING_SET.has(id) || isBuildingUnlocked(state, id))
        ) {
          enabledAutoBuildings.push(id);
        }
      }
    }

    enabledAutoEmbassies = [];
    if (autoplay?.embassies && typeof autoplay.embassies === 'object') {
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const id = POLITY_IDS[i];
        if (autoplay.embassies[id] === true && isPolityDiscovered(state, id)) {
          enabledAutoEmbassies.push(id);
        }
      }
    }

    enabledAutoTrades = [];
    if (autoplay?.trades && typeof autoplay.trades === 'object') {
      for (let i = 0; i < AUTOPLAY_POLITY_IDS.length; i += 1) {
        const id = AUTOPLAY_POLITY_IDS[i];
        if (autoplay.trades[id] === true && isPolityDiscovered(state, id)) {
          enabledAutoTrades.push(id);
        }
      }
    }

    enabledAutoRecipes = [];
    if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
      for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
        const id = AUTOPLAY_RECIPE_IDS[i];
        if (
          autoplay.recipes[id] === true &&
          (RESOURCE_GATED_RECIPE_SET.has(id) || isRecipeUnlocked(state, id))
        ) {
          enabledAutoRecipes.push(id);
        }
      }
    }

    enabledAutoExpeditions = [];
    if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
      for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
        const id = EXPEDITION_IDS[i];
        if (
          autoplay.expeditions[id] === true &&
          (RESOURCE_GATED_EXPEDITION_SET.has(id) || isExpeditionUnlocked(state, id))
        ) {
          enabledAutoExpeditions.push(id);
        }
      }
    }

    hasAutoJobs = false;
    if (autoplay?.jobs && typeof autoplay.jobs === 'object') {
      for (let i = 0; i < JOB_IDS.length; i += 1) {
        const id = JOB_IDS[i];
        if (autoplay.jobs[id] === true && isJobUnlocked(state, id)) {
          hasAutoJobs = true;
          break;
        }
      }
    }

    hasAutoActiveBuildings = false;
    if (autoplay?.activeBuildings && typeof autoplay.activeBuildings === 'object') {
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const id = TOGGLEABLE_BUILDING_IDS[i];
        if (
          autoplay.activeBuildings[id] === true &&
          (RESOURCE_GATED_BUILDING_SET.has(id) || isBuildingUnlocked(state, id))
        ) {
          hasAutoActiveBuildings = true;
          break;
        }
      }
    }

    hasAutoFestival = hasAutoFestivalConfig && isFestivalUnlocked(state) && !isFestivalActive(state);
    hasAutoConsecrateFaith =
      autoplay?.civic?.consecrateFaith === true && isFaithUnlocked(state);
  }

  function prepare(state) {
    const loopFestivalActive = isFestivalActive(state);
    const loopDevotionTier = getDevotionTier(state).tier;
    if (!structureDirty && loopDevotionTier !== devotionTier) {
      structureDirty = true;
    }
    if (!structureDirty && loopFestivalActive !== festivalActive) {
      festivalActive = loopFestivalActive;
      hasAutoFestival = hasAutoFestivalConfig && isFestivalUnlocked(state) && !festivalActive;
      baseRates = null;
    }

    if (structureDirty) {
      let upgradesChanged = !hasSyncedFlags;
      for (let i = 0; i < UPGRADE_IDS.length; i += 1) {
        const nextBit = state.upgrades?.[UPGRADE_IDS[i]] === true ? 1 : 0;
        if (nextBit !== prevUpgrades[i]) {
          prevUpgrades[i] = nextBit;
          upgradesChanged = true;
        }
      }
      let tenetsChanged = !hasSyncedFlags;
      for (let i = 0; i < DOCTRINE_IDS.length; i += 1) {
        const nextBit = state.faith?.tenets?.[DOCTRINE_IDS[i]] === true ? 1 : 0;
        if (nextBit !== prevTenets[i]) {
          prevTenets[i] = nextBit;
          tenetsChanged = true;
        }
      }
      hasSyncedFlags = true;

      caps = getResourceCaps(state);
      capBonusMaxed = computeCapBonusMaxed(state);
      energy = getEnergyContext(state);
      multipliers = getResourceMultipliers(state, { energy });
      population = getPopulation(state);
      if (jobMultipliers === null || upgradesChanged || tenetsChanged) {
        jobMultipliers = getJobMultipliers(state);
      }
      craftMultiplier = hasEnabledRecipes
        ? getCraftMultiplier(state, { energy, jobMultipliers })
        : 1;
      buildingMoraleBonus = getBuildingMoraleBonus(state);
      doctrineMoraleBonus = getDoctrineMoraleBonus(state);
      moralePenaltyReduction = getMoralePenaltyReduction(state);
      foodUpkeepReduction = getFoodUpkeepReduction(state);
      luxuryUpkeepReduction = getLuxuryUpkeepReduction(state);
      festivalActive = loopFestivalActive;
      devotionTier = loopDevotionTier;

      if (buildingCosts === null) {
        buildingCosts = {};
        buildingCostEntries = {};
      }
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const bId = BUILDING_IDS[i];
        const count = state.buildings?.[bId] ?? 0;
        if (upgradesChanged || count !== prevBuildingCounts[i]) {
          prevBuildingCounts[i] = count;
          const cost = getBuildingCost(bId, count, state);
          buildingCosts[bId] = cost;
          buildingCostEntries[bId] = Object.entries(cost);
        }
      }

      if (embassyCosts === null) {
        embassyCosts = {};
        embassyCostEntries = {};
        polityTradeYields = {};
      }
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const pId = POLITY_IDS[i];
        const embassies = Math.max(0, state.diplomacy?.polities?.[pId]?.embassies ?? 0);
        if (embassies !== prevEmbassyCounts[i]) {
          prevEmbassyCounts[i] = embassies;
          const embCost = getEmbassyCost(pId, embassies);
          embassyCosts[pId] = embCost;
          embassyCostEntries[pId] = Object.entries(embCost);
        }
        polityTradeYields[pId] = getPolityTradeYields(state, pId);
      }

      if (buildingProd === null || upgradesChanged) {
        buildingProd = {};
        for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
          const bId = TOGGLEABLE_BUILDING_IDS[i];
          buildingProd[bId] = getBuildingProductionPerSecond(state, bId);
        }
        for (let i = 0; i < STATIC_PROD_BUILDINGS.length; i += 1) {
          const [bId] = STATIC_PROD_BUILDINGS[i];
          buildingProd[bId] = getBuildingProductionPerSecond(state, bId);
        }
      }

      anyActiveToggleable = false;
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const bId = TOGGLEABLE_BUILDING_IDS[i];
        const owned = Math.max(0, state.buildings?.[bId] ?? 0);
        if (owned > 0 && (state.activeBuildings?.[bId] ?? 0) > 0) {
          anyActiveToggleable = true;
          break;
        }
      }

      rebuildToggleableCappedOutputs(state);
      toggleableOutputFullMask = -1;

      resourceGatedUnlockMask = computeResourceGatedUnlockMask(state);

      if (hasReserveConsumer || (hasAutoFestivalConfig && isFestivalUnlocked(state))) {
        unlockReserves = getAutoplayUnlockReserves(state, caps);
      } else {
        unlockReserves = null;
      }

      if (hasReserveConsumer) {
        reserves = getAutoplayRecipeInputReserves(state, caps, {
          buildingCosts,
          embassyCosts,
          unlockReserves,
        });
      } else {
        reserves = null;
      }

      if (hasAutoFestivalConfig && isFestivalUnlocked(state)) {
        festivalThreshold = getAutoplayFestivalThresholdCost(state, caps, unlockReserves, {
          buildingCosts,
        });
      } else {
        festivalThreshold = null;
      }

      if (hasReserveConsumer) {
        recipeReserves = applyPendingFestivalReserve(
          state,
          autoplay,
          caps,
          reserves,
          festivalThreshold,
        );
      } else {
        recipeReserves = null;
      }

      if (hasEnabledTrades) {
        tradeThresholds = buildTradeThresholds(
          state,
          caps,
          recipeReserves,
          unlockReserves,
          polityTradeYields,
        );
        tradeThresholdEntries = buildEntriesMap(tradeThresholds);
      } else {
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
        if (recipeOutputs === null || craftMultiplier !== prevCraftMultiplier) {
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
        craftedDemandMask = computeCraftedDemandMask(state, reserves);
        recipeThresholds = buildRecipeThresholds(
          state,
          caps,
          recipeReserves,
          unlockReserves,
          recipeInputs,
          reserves,
        );
        recipeThresholdEntries = buildEntriesMap(recipeThresholds);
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

      if (hasEnabledTrades || hasEnabledRecipes) {
        uncappedUnlockDemandMask = computeUncappedUnlockDemandMask(state);
      } else {
        uncappedUnlockDemandMask = 0;
      }

      if (expeditionYields === null || upgradesChanged) {
        expeditionYields = {};
        for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
          const expId = EXPEDITION_IDS[i];
          expeditionYields[expId] = getExpeditionYields(state, expId);
        }
      }
      rebuildExpeditionThresholds(state);

      rebuildAutoplayLists(state);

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
    } else if (hasReserveConsumer || hasAutoFestival) {
      const nextMask = computeResourceGatedUnlockMask(state);
      const nextDemandMask = hasEnabledRecipes ? computeCraftedDemandMask(state, reserves) : 0;
      const nextUncappedMask =
        hasEnabledTrades || hasEnabledRecipes ? computeUncappedUnlockDemandMask(state) : 0;
      if (nextMask !== resourceGatedUnlockMask) {
        resourceGatedUnlockMask = nextMask;
        unlockReserves = getAutoplayUnlockReserves(state, caps);
        if (hasReserveConsumer) {
          reserves = getAutoplayRecipeInputReserves(state, caps, {
            buildingCosts,
            embassyCosts,
            unlockReserves,
          });
        }
        if (hasAutoFestivalConfig && isFestivalUnlocked(state)) {
          festivalThreshold = getAutoplayFestivalThresholdCost(state, caps, unlockReserves, {
            buildingCosts,
          });
        }
        if (hasReserveConsumer) {
          recipeReserves = applyPendingFestivalReserve(
            state,
            autoplay,
            caps,
            reserves,
            festivalThreshold,
          );
        }
        if (hasEnabledTrades || hasEnabledRecipes) {
          uncappedUnlockDemandMask = computeUncappedUnlockDemandMask(state);
        }
        if (hasEnabledTrades) {
          tradeThresholds = buildTradeThresholds(
            state,
            caps,
            recipeReserves,
            unlockReserves,
            polityTradeYields,
          );
          tradeThresholdEntries = buildEntriesMap(tradeThresholds);
        }
        if (hasEnabledRecipes) {
          craftedDemandMask = computeCraftedDemandMask(state, reserves);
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
        rebuildExpeditionThresholds(state);
      } else if (nextUncappedMask !== uncappedUnlockDemandMask) {
        uncappedUnlockDemandMask = nextUncappedMask;
        if (hasEnabledTrades) {
          tradeThresholds = buildTradeThresholds(
            state,
            caps,
            recipeReserves,
            unlockReserves,
            polityTradeYields,
          );
          tradeThresholdEntries = buildEntriesMap(tradeThresholds);
        }
        if (hasEnabledRecipes) {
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
        }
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
      }
    }

    const loopLuxuryMask = getActiveLuxuryMask(state);
    const loopSeasonKey =
      state.technologies?.calendar === true ? Math.floor(state.tick / TICKS_PER_SEASON) : -1;
    if (baseRates === null || loopLuxuryMask !== luxuryMask || loopSeasonKey !== seasonKey) {
      luxuryMask = loopLuxuryMask;
      seasonKey = loopSeasonKey;
      seasonalFoodMultiplier =
        loopSeasonKey >= 0 ? getSeasonalFoodContext(state).foodMultiplier : 1;
      baseRates = getBaseResourceRates(state, {
        energy,
        multipliers,
        buildingProd,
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
    }

    const nextOutputFullMask = anyActiveToggleable ? computeToggleableOutputFullMask(state) : 0;
    if (nextOutputFullMask !== toggleableOutputFullMask) {
      toggleableOutputFullMask = nextOutputFullMask;
      cachedStepRates = null;
      activeBuildingsBalanced = false;
    }

    let stepRates;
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

    return {
      caps,
      capBonusMaxed,
      energy,
      multipliers,
      baseRates,
      rates: stepRates,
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
    };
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

  function refreshCaps(state) {
    caps = getResourceCaps(state);
    capBonusMaxed = computeCapBonusMaxed(state);
    rebuildToggleableCappedOutputs(state);
    toggleableOutputFullMask = -1;
    cachedStepRates = null;
    toggleableCanStarve = true;
    activeBuildingsBalanced = false;
    if (hasReserveConsumer || (hasAutoFestivalConfig && isFestivalUnlocked(state))) {
      unlockReserves = getAutoplayUnlockReserves(state, caps);
    }
    if (hasAutoFestivalConfig && isFestivalUnlocked(state)) {
      festivalThreshold = getAutoplayFestivalThresholdCost(state, caps, unlockReserves, {
        buildingCosts,
      });
    }
    if (hasReserveConsumer) {
      reserves = getAutoplayRecipeInputReserves(state, caps, {
        buildingCosts,
        embassyCosts,
        unlockReserves,
      });
      recipeReserves = applyPendingFestivalReserve(
        state,
        autoplay,
        caps,
        reserves,
        festivalThreshold,
      );
    }
    if (hasEnabledTrades || hasEnabledRecipes) {
      uncappedUnlockDemandMask = computeUncappedUnlockDemandMask(state);
    }
    if (hasEnabledTrades) {
      tradeThresholds = buildTradeThresholds(
        state,
        caps,
        recipeReserves,
        unlockReserves,
        polityTradeYields,
      );
      tradeThresholdEntries = buildEntriesMap(tradeThresholds);
    }
    if (hasEnabledRecipes) {
      craftedDemandMask = computeCraftedDemandMask(state, reserves);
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
    rebuildExpeditionThresholds(state);
  }

  return {
    prepare,
    markStructural,
    markJobsBalanced,
    markActiveBuildingsBalanced,
    refreshCaps,
  };
}
