import {
  BROWNOUT_MIN_EFFICIENCY,
  BUILDINGS,
  DOCTRINES,
  EXPEDITIONS,
  FESTIVAL_COST,
  FESTIVAL_FOOD_SAFETY_RESERVE,
  JOBS,
  POLITIES,
  RECIPES,
  RESOURCES,
  SPACE_MISSIONS,
  TECHNOLOGIES,
  TRADE_LUXURY_AUTO_TARGET,
  UPGRADES,
} from './definitions.js';
import {
  applyConverterRates,
  canAdoptDoctrine,
  canAfford,
  canAffordEntries,
  canBuildEmbassy,
  canBuyUpgrade,
  canDiscoverPolity,
  canLaunchSpaceMission,
  canResearchTech,
  getBaseResourceRates,
  getBuildingCost,
  getBuildingEnergyProduction,
  getBuildingMoraleBonus,
  getBuildingProductionPerSecond,
  getCraftMultiplier,
  getDoctrineMoraleBonus,
  getEmbassyCost,
  getEnergyContext,
  getFoodUpkeepReduction,
  getJobMultipliers,
  getLuxuryUpkeepReduction,
  getMaxCraftCount,
  getMaxSustainableActiveBuildings,
  getMaxTradeCount,
  getMorale,
  getMoralePenaltyReduction,
  getPolityTradeYields,
  getPopulation,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSeasonalFoodContext,
  getSettlerFoodUpkeepPerSecond,
  getSpaceMissionCost,
  getTechCost,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  hasTradeOutputRoom,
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
import { EPSILON, clamp, roundResource } from './math.js';
import {
  AUTOPLAY_POLITY_IDS,
  AUTOPLAY_RECIPE_IDS,
  BUILDING_IDS,
  CIVIC_AUTOPLAY_IDS,
  CRAFTED_INPUT_RECIPE_SET,
  DOCTRINE_COST_ENTRIES,
  DOCTRINE_ENTRIES,
  DOCTRINE_IDS,
  ENERGY_BUILDINGS,
  EXPEDITION_COST_ENTRIES,
  EXPEDITION_IDS,
  HIGHER_PRIORITY_SHARED_INPUT_RECIPES,
  HIGHER_PRIORITY_SHARED_INPUT_TRADES,
  JOB_ENTRIES,
  JOB_IDS,
  LUXURY_RESOURCES,
  POLITY_DISCOVERY_COST_ENTRIES,
  POLITY_ENTRIES,
  POLITY_IDS,
  POLITY_TRADE_COST_ENTRIES,
  RECIPE_IDS,
  RESOURCE_ENTRIES,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_EXPEDITION_SET,
  RESOURCE_GATED_RECIPE_SET,
  SHARED_INPUT_POLITIES_BY_RECIPE,
  SPACE_MISSION_IDS,
  STATIC_FOOD_PROD_BUILDINGS,
  TECH_ENTRIES,
  TECH_IDS,
  TOGGLEABLE_AFFECTS_FOOD,
  TOGGLEABLE_BUILDING_IDS,
  TOGGLEABLE_BUILDINGS,
  UPGRADE_COST_ENTRIES,
  UPGRADE_ENTRIES,
  UPGRADE_IDS,
} from './registries.js';

/**
 * Clamp a reserve so an input required for an atomic craft or trade never deadlocks under its finite cap.
 */
export function computeEffectiveReserve(cap, reserve, unitCost) {
  return Number.isFinite(cap) && reserve + unitCost > cap + EPSILON
    ? Math.max(0, cap - unitCost)
    : reserve;
}

function reserveCostIfFitsCaps(reserves, cost, caps) {
  for (const resourceId in cost) {
    const required = cost[resourceId];
    const cap = caps[resourceId] ?? Infinity;
    if (
      required > (reserves[resourceId] ?? 0) &&
      (!Number.isFinite(cap) || required <= cap + EPSILON)
    ) {
      reserves[resourceId] = required;
    }
  }
}

function allCostResourcesFitCaps(cost, caps) {
  for (const resourceId in cost) {
    const required = cost[resourceId];
    const cap = caps[resourceId] ?? Infinity;
    if (Number.isFinite(cap) && required > cap + EPSILON) {
      return false;
    }
  }
  return true;
}

/**
 * Compute all autoplay input reserves in a single pass across unlocked buildings,
 * technologies, upgrades, doctrines, polities, and active luxuries so auto-crafting
 * and auto-trading never starve consumers.
 */
export function getAutoplayRecipeInputReserves(state, caps = null, derived = null) {
  const resolvedCaps = caps ?? derived?.caps ?? getResourceCaps(state);
  const reserves = derived?.unlockReserves
    ? { ...derived.unlockReserves }
    : getAutoplayUnlockReserves(state, resolvedCaps, derived);

  const unlockedBuildings = derived?.unlockedBuildings ?? null;
  const buildingCostEntries = derived?.buildingCostEntries ?? null;
  const embassyCostEntries = derived?.embassyCostEntries ?? null;

  for (let i = 0; i < BUILDING_IDS.length; i += 1) {
    const buildingId = BUILDING_IDS[i];
    const owned = state.buildings?.[buildingId] ?? 0;
    if (owned <= 0) continue;
    const isUnlocked = unlockedBuildings
      ? unlockedBuildings[buildingId] === true
      : isBuildingUnlocked(state, buildingId);
    if (!isUnlocked || isBuildingAtCapacity(state, buildingId)) {
      continue;
    }
    const costEntries = buildingCostEntries?.[buildingId];
    if (costEntries) {
      for (let j = 0; j < costEntries.length; j += 1) {
        const [resourceId, required] = costEntries[j];
        const cap = resolvedCaps[resourceId] ?? Infinity;
        if (
          required > (reserves[resourceId] ?? 0) &&
          (!Number.isFinite(cap) || required <= cap + EPSILON)
        ) {
          reserves[resourceId] = required;
        }
      }
    } else {
      const cost =
        derived?.buildingCosts?.[buildingId] ?? getBuildingCost(buildingId, owned, state);
      reserveCostIfFitsCaps(reserves, cost, resolvedCaps);
    }
  }

  if (!isDiplomacyDisabled(state)) {
    for (let i = 0; i < POLITY_ENTRIES.length; i += 1) {
      const [polityId] = POLITY_ENTRIES[i];
      if (!isPolityDiscovered(state, polityId)) continue;
      const embEntries = embassyCostEntries?.[polityId];
      if (embEntries) {
        let fits = true;
        for (let j = 0; j < embEntries.length; j += 1) {
          const [resourceId, required] = embEntries[j];
          const cap = resolvedCaps[resourceId] ?? Infinity;
          if (Number.isFinite(cap) && required > cap + EPSILON) {
            fits = false;
            break;
          }
        }
        if (fits) {
          for (let j = 0; j < embEntries.length; j += 1) {
            const [resourceId, required] = embEntries[j];
            const cap = resolvedCaps[resourceId] ?? Infinity;
            if (
              required > (reserves[resourceId] ?? 0) &&
              (!Number.isFinite(cap) || required <= cap + EPSILON)
            ) {
              reserves[resourceId] = required;
            }
          }
        }
      } else {
        const embassies = Math.max(0, state.diplomacy?.polities?.[polityId]?.embassies ?? 0);
        const embassyCost =
          derived?.embassyCosts?.[polityId] ?? getEmbassyCost(polityId, embassies);
        if (allCostResourcesFitCaps(embassyCost, resolvedCaps)) {
          reserveCostIfFitsCaps(reserves, embassyCost, resolvedCaps);
        }
      }
    }
  }

  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    if ((reserves[id] ?? 0) < 1) {
      reserves[id] = 1;
    }
  }

  return reserves;
}

/**
 * Compute input reserves strictly across unlocked one-time unlocks (technologies, upgrades,
 * doctrines, and polity envoys) so Festival renewal and crafted-input demand are not blocked
 * by exponentially scaling building or embassy costs.
 */
export function getAutoplayUnlockReserves(state, caps = null, derived = null) {
  const resolvedCaps = caps ?? derived?.caps ?? getResourceCaps(state);
  const reserves = {};
  const unlockedBuildings = derived?.unlockedBuildings ?? null;

  for (let i = 0; i < BUILDING_IDS.length; i += 1) {
    const buildingId = BUILDING_IDS[i];
    if ((state.buildings?.[buildingId] ?? 0) > 0) continue;
    const isUnlocked = unlockedBuildings
      ? unlockedBuildings[buildingId] === true
      : isBuildingUnlocked(state, buildingId);
    if (!isUnlocked || isBuildingAtCapacity(state, buildingId)) {
      continue;
    }
    const cost =
      derived?.buildingCosts?.[buildingId] ?? getBuildingCost(buildingId, 0, state);
    reserveCostIfFitsCaps(reserves, cost, resolvedCaps);
  }

  for (let i = 0; i < TECH_ENTRIES.length; i += 1) {
    const [techId] = TECH_ENTRIES[i];
    if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
    reserveCostIfFitsCaps(reserves, getTechCost(state, techId), resolvedCaps);
  }

  for (let i = 0; i < SPACE_MISSION_IDS.length; i += 1) {
    const missionId = SPACE_MISSION_IDS[i];
    if (isSpaceMissionCompleted(state, missionId) || !isSpaceMissionUnlocked(state, missionId)) {
      continue;
    }
    reserveCostIfFitsCaps(reserves, getSpaceMissionCost(state, missionId), resolvedCaps);
  }

  for (let i = 0; i < UPGRADE_ENTRIES.length; i += 1) {
    const [upgradeId] = UPGRADE_ENTRIES[i];
    if (isUpgradePurchased(state, upgradeId) || !isUpgradeUnlocked(state, upgradeId)) continue;
    const costEntries = UPGRADE_COST_ENTRIES[upgradeId];
    for (let j = 0; j < costEntries.length; j += 1) {
      const [resourceId, required] = costEntries[j];
      const cap = resolvedCaps[resourceId] ?? Infinity;
      if (
        required > (reserves[resourceId] ?? 0) &&
        (!Number.isFinite(cap) || required <= cap + EPSILON)
      ) {
        reserves[resourceId] = required;
      }
    }
  }

  for (let i = 0; i < DOCTRINE_ENTRIES.length; i += 1) {
    const [doctrineId] = DOCTRINE_ENTRIES[i];
    if (isDoctrineAdopted(state, doctrineId) || !isDoctrineUnlocked(state, doctrineId)) continue;
    const costEntries = DOCTRINE_COST_ENTRIES[doctrineId];
    for (let j = 0; j < costEntries.length; j += 1) {
      const [resourceId, required] = costEntries[j];
      const cap = resolvedCaps[resourceId] ?? Infinity;
      if (
        required > (reserves[resourceId] ?? 0) &&
        (!Number.isFinite(cap) || required <= cap + EPSILON)
      ) {
        reserves[resourceId] = required;
      }
    }
  }

  if (!isDiplomacyDisabled(state)) {
    for (let i = 0; i < POLITY_ENTRIES.length; i += 1) {
      const [polityId] = POLITY_ENTRIES[i];
      if (isPolityDiscovered(state, polityId) || !isPolityUnlocked(state, polityId)) continue;
      const discEntries = POLITY_DISCOVERY_COST_ENTRIES[polityId];
      for (let j = 0; j < discEntries.length; j += 1) {
        const [resourceId, required] = discEntries[j];
        const cap = resolvedCaps[resourceId] ?? Infinity;
        if (
          required > (reserves[resourceId] ?? 0) &&
          (!Number.isFinite(cap) || required <= cap + EPSILON)
        ) {
          reserves[resourceId] = required;
        }
      }
    }
  }

  return reserves;
}

/**
 * Extend recipe input reserves with pending Festival costs while Festivals are unlocked
 * and automated so auto-crafting does not starve festival launches or renewals.
 */
export function applyPendingFestivalReserve(
  state,
  autoplay,
  caps,
  baseReserves,
  festivalThreshold = null,
) {
  if (autoplay?.civic?.holdFestival !== true || !isFestivalUnlocked(state)) {
    return baseReserves;
  }
  const thresh =
    festivalThreshold ?? getAutoplayFestivalThresholdCost(state, caps, null, null);
  const merged = { ...baseReserves };
  for (const resourceId in FESTIVAL_COST) {
    const required = thresh[resourceId] ?? FESTIVAL_COST[resourceId];
    const cap = caps[resourceId] ?? Infinity;
    if (
      required > (merged[resourceId] ?? 0) &&
      (!Number.isFinite(cap) || required <= cap + EPSILON)
    ) {
      merged[resourceId] = required;
    }
  }
  return merged;
}

/**
 * Return true when `recipeId` crafts purely from crafted inputs and at least one output
 * is currently needed by an unlocked consumer reserve (e.g. Megalith for Sanctuary Grove).
 */
export function isCraftedRecipeInConsumerDemand(state, recipeId, reserves) {
  if (!CRAFTED_INPUT_RECIPE_SET.has(recipeId) || !reserves) {
    return false;
  }
  const outputs = RECIPES[recipeId]?.outputs;
  if (!outputs) return false;
  for (const rOut in outputs) {
    if ((reserves[rOut] ?? 0) > (state.resources?.[rOut] ?? 0) + EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Return true when `recipeId` produces a crafted resource directly needed by an unmet
 * one-time unlock reserve (technology, upgrade, doctrine, polity envoy, Space Mission, or first building).
 */
export function isRecipeInUnlockDemand(state, recipeId, unlockReserves) {
  if (!unlockReserves) {
    return false;
  }
  const outputs = RECIPES[recipeId]?.outputs;
  if (!outputs) return false;
  for (const rOut in outputs) {
    if (
      RESOURCES[rOut]?.crafted === true &&
      (unlockReserves[rOut] ?? 0) > (state.resources?.[rOut] ?? 0) + EPSILON
    ) {
      return true;
    }
  }
  return false;
}

function getUnlockDemandInputReserve(resourceId, unlockReserves) {
  const base = unlockReserves?.[resourceId] ?? 0;
  return RESOURCES[resourceId]?.luxury === true ? Math.max(1, base) : base;
}

/**
 * Return the number of `craftPlate` crafts needed ahead of `craftSteel` once Steel's
 * one-time unlock reserves are met, so Plate consumers and Megalith unlocks do not starve.
 */
export function getPreSteelPlateCraftNeed(state, autoplay, derived = null) {
  if (autoplay?.recipes?.craftPlate !== true || !isRecipeUnlocked(state, 'craftPlate')) {
    return 0;
  }
  const caps = derived?.caps ?? getResourceCaps(state);
  const unlockReserves =
    derived?.unlockReserves ?? getAutoplayUnlockReserves(state, caps, derived);
  if ((unlockReserves?.steel ?? 0) > (state.resources?.steel ?? 0) + EPSILON) {
    return 0;
  }
  const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
  let plateTarget = unlockReserves?.plate ?? 0;

  if (autoplay?.recipes?.craftMegalith === true && isRecipeUnlocked(state, 'craftMegalith')) {
    const megaUnlockNeed = unlockReserves?.megalith ?? 0;
    const curMega = state.resources?.megalith ?? 0;
    if (megaUnlockNeed > curMega + EPSILON) {
      const megaInputs =
        derived?.recipeInputs?.craftMegalith ?? getRecipeInputs(state, 'craftMegalith');
      const megaOutputs =
        derived?.recipeOutputs?.craftMegalith ??
        getRecipeOutputs(state, 'craftMegalith', { craftMultiplier });
      const unitMegaOut = megaOutputs.megalith ?? 1;
      const megaCraftsNeeded = Math.ceil((megaUnlockNeed - curMega - EPSILON) / unitMegaOut);
      plateTarget = Math.max(
        plateTarget,
        (unlockReserves?.plate ?? 0) + megaCraftsNeeded * (megaInputs.plate ?? 0),
      );
    }
  }

  const curPlate = state.resources?.plate ?? 0;
  if (plateTarget <= curPlate + EPSILON) {
    return 0;
  }
  const plateOutputs =
    derived?.recipeOutputs?.craftPlate ??
    getRecipeOutputs(state, 'craftPlate', { craftMultiplier });
  const unitPlateOut = plateOutputs.plate ?? 1;
  return Math.max(1, Math.ceil((plateTarget - curPlate - EPSILON) / unitPlateOut));
}

/**
 * Compute threshold costs required for autoplay to launch a settlement Festival
 * without starving one-time unlock reserves or basic food safety margin.
 */
export function getAutoplayFestivalThresholdCost(
  state,
  caps = null,
  unlockReserves = null,
  derived = null,
) {
  const resolvedCaps = caps ?? derived?.caps ?? getResourceCaps(state);
  const resolvedUnlockReserves =
    unlockReserves ?? derived?.unlockReserves ?? getAutoplayUnlockReserves(state, resolvedCaps);
  const thresholds = {};
  for (const resourceId in FESTIVAL_COST) {
    const costAmt = FESTIVAL_COST[resourceId];
    const extraSafety = resourceId === 'food' ? FESTIVAL_FOOD_SAFETY_RESERVE : 0;
    const reserve = (resolvedUnlockReserves[resourceId] ?? 0) + extraSafety;
    const cap = resolvedCaps[resourceId] ?? Infinity;
    const raw = roundResource(costAmt + reserve);
    thresholds[resourceId] = Number.isFinite(cap) ? Math.min(cap, raw) : raw;
  }
  return thresholds;
}

/**
 * Return true when Festival autoplay should fire on the current tick.
 */
export function canAutoplayHoldFestival(state, derived = null) {
  if (!isFestivalUnlocked(state) || isFestivalActive(state)) return false;
  if (!canAfford(state, FESTIVAL_COST)) return false;
  const caps = derived?.caps ?? getResourceCaps(state);
  const threshold =
    derived?.festivalThreshold ??
    getAutoplayFestivalThresholdCost(state, caps, derived?.unlockReserves, derived);
  return canAfford(state, threshold);
}

/**
 * Return true when Theology is unlocked and Faith has reached its storage cap
 * for non-oscillating automatic consecration.
 */
export function canAutoplayConsecrateFaith(state, derived = null) {
  if (!isFaithUnlocked(state)) return false;
  const caps = derived?.caps ?? getResourceCaps(state);
  const faithCap = caps.faith ?? 0;
  if (!Number.isFinite(faithCap) || faithCap <= 0) return false;
  return (state.resources?.faith ?? 0) >= faithCap - EPSILON;
}

/**
 * Compute the autoplay reserve required for `resourceId` so auto-crafting does not starve
 * unlocked buildings, technologies, upgrades, or active luxury morale.
 */
export function getAutoplayRecipeInputReserve(state, resourceId, caps = null) {
  return getAutoplayRecipeInputReserves(state, caps)[resourceId] ?? 0;
}

/**
 * Compute the effective input thresholds required for autoplay to craft `recipeId`,
 * ensuring each input is either at storage cap or has enough surplus above consumer reserves.
 */
export function getAutoplayRecipeThresholdCost(state, recipeId, caps = null, reserves = null, derived = null) {
  const resolvedCaps = caps ?? derived?.caps ?? getResourceCaps(state);
  const baseReserves =
    derived?.baseReserves ?? reserves ?? derived?.reserves ?? getAutoplayRecipeInputReserves(state, resolvedCaps);
  const unlockReserves = derived?.unlockReserves ?? getAutoplayUnlockReserves(state, resolvedCaps, derived);
  const inCraftedDemand = isCraftedRecipeInConsumerDemand(state, recipeId, baseReserves);
  const inUnlockDemand = isRecipeInUnlockDemand(state, recipeId, unlockReserves);
  const inDemand = inCraftedDemand || inUnlockDemand;
  const fallbackReserves = reserves ?? derived?.reserves ?? baseReserves;
  const inputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
  const thresholds = {};
  for (const resourceId in inputs) {
    const inputCost = inputs[resourceId];
    const cap = resolvedCaps[resourceId] ?? Infinity;
    const reserve = inUnlockDemand
      ? getUnlockDemandInputReserve(resourceId, unlockReserves)
      : inCraftedDemand
        ? (unlockReserves?.[resourceId] ?? 0)
        : (fallbackReserves?.[resourceId] ?? 0);
    const rawThreshold = roundResource(inputCost + reserve);
    thresholds[resourceId] = Number.isFinite(cap) ? Math.min(cap, rawThreshold) : rawThreshold;
  }
  return thresholds;
}

export function buildRecipeThresholds(
  state,
  caps,
  recipeReserves,
  unlockReserves,
  recipeInputs,
  baseReserves,
) {
  const thresholds = {};
  for (let i = 0; i < RECIPE_IDS.length; i += 1) {
    const recipeId = RECIPE_IDS[i];
    const inputs = recipeInputs[recipeId];
    const inCraftedDemand = isCraftedRecipeInConsumerDemand(state, recipeId, baseReserves);
    const inUnlockDemand = isRecipeInUnlockDemand(state, recipeId, unlockReserves);
    const map = {};
    for (const resourceId in inputs) {
      const inputCost = inputs[resourceId];
      const cap = caps[resourceId] ?? Infinity;
      const reserve = inUnlockDemand
        ? getUnlockDemandInputReserve(resourceId, unlockReserves)
        : inCraftedDemand
          ? (unlockReserves?.[resourceId] ?? 0)
          : (recipeReserves?.[resourceId] ?? 0);
      const rawThreshold = roundResource(inputCost + reserve);
      map[resourceId] = Number.isFinite(cap) ? Math.min(cap, rawThreshold) : rawThreshold;
    }
    thresholds[recipeId] = map;
  }
  return thresholds;
}

/**
 * Return true if `recipeId` shares an input with a higher-priority enabled recipe whose
 * non-shared inputs are already at threshold and whose shared-input threshold is higher
 * (e.g. preventing auto-crafted `craftPlate` from starving `craftSteel` when Coal is ready).
 */
export function isInputReservedForHigherPriorityRecipe(
  state,
  recipeId,
  autoplay,
  caps,
  reserves,
  craftMultiplier,
  derived = null,
) {
  if (!autoplay?.recipes || typeof autoplay.recipes !== 'object') {
    return false;
  }
  const baseReserves = derived?.baseReserves ?? reserves;
  if (isCraftedRecipeInConsumerDemand(state, recipeId, baseReserves)) {
    return false;
  }
  const higherIds = HIGHER_PRIORITY_SHARED_INPUT_RECIPES[recipeId];
  const sharedPolities =
    autoplay?.trades && typeof autoplay.trades === 'object'
      ? SHARED_INPUT_POLITIES_BY_RECIPE[recipeId]
      : null;
  if ((!higherIds || higherIds.length === 0) && (!sharedPolities || sharedPolities.length === 0)) {
    return false;
  }

  const unlockReserves = derived?.unlockReserves ?? null;
  const outputs = RECIPES[recipeId]?.outputs;
  let thisInConsumerDemand = false;
  if (outputs && baseReserves) {
    for (const rOut in outputs) {
      if ((baseReserves[rOut] ?? 0) > (state.resources?.[rOut] ?? 0) + EPSILON) {
        thisInConsumerDemand = true;
        break;
      }
    }
  }
  if (
    !thisInConsumerDemand &&
    recipeId === 'craftPlate' &&
    getPreSteelPlateCraftNeed(state, autoplay, {
      ...(derived ?? {}),
      caps,
      baseReserves,
      unlockReserves,
      craftMultiplier,
    }) > 0
  ) {
    thisInConsumerDemand = true;
  }

  const thisThreshold =
    derived?.recipeThresholds?.[recipeId] ??
    getAutoplayRecipeThresholdCost(state, recipeId, caps, reserves, derived);
  let hasAnyInput = false;
  for (const _ in thisThreshold) {
    hasAnyInput = true;
    break;
  }
  if (!hasAnyInput) {
    return false;
  }

  const recipeInputsCache = derived?.recipeInputs ?? null;
  const recipeOutputsCache = derived?.recipeOutputs ?? null;
  const recipeThresholdsCache = derived?.recipeThresholds ?? null;

  if (higherIds && higherIds.length > 0) {
    for (let i = 0; i < higherIds.length; i += 1) {
      const otherId = higherIds[i];
      if (autoplay.recipes[otherId] !== true || !isRecipeUnlocked(state, otherId)) continue;
      if (
        !hasRecipeOutputRoom(state, otherId, {
          caps,
          craftMultiplier,
          recipeOutputs: recipeOutputsCache,
        })
      ) {
        continue;
      }

      const otherRawInputs = recipeInputsCache?.[otherId] ?? getRecipeInputs(state, otherId);
      let fitsCap = true;
      for (const r in otherRawInputs) {
        const amt = otherRawInputs[r];
        const cap = caps[r] ?? Infinity;
        if (Number.isFinite(cap) && amt > cap + EPSILON) {
          fitsCap = false;
          break;
        }
      }
      if (!fitsCap) continue;

      const otherThreshold =
        recipeThresholdsCache?.[otherId] ??
        getAutoplayRecipeThresholdCost(state, otherId, caps, reserves, derived);
      let hasHigherShared = false;
      let nonSharedReady = true;
      for (const r in otherThreshold) {
        const otherNeed = otherThreshold[r];
        if (Object.hasOwn(thisThreshold, r)) {
          const cap = caps[r] ?? Infinity;
          if (
            otherNeed > thisThreshold[r] + EPSILON &&
            (!Number.isFinite(cap) || otherNeed <= cap + EPSILON)
          ) {
            hasHigherShared = true;
          }
        } else if ((state.resources?.[r] ?? 0) + EPSILON < otherNeed) {
          nonSharedReady = false;
          break;
        }
      }

      if (hasHigherShared && nonSharedReady) {
        if (thisInConsumerDemand) {
          const otherOutputs = RECIPES[otherId]?.outputs;
          let otherUnlockSatisfied = true;
          if (otherOutputs) {
            for (const rOut in otherOutputs) {
              const minUnlock = unlockReserves?.[rOut] ?? 0;
              if ((state.resources?.[rOut] ?? 0) + EPSILON < minUnlock) {
                otherUnlockSatisfied = false;
                break;
              }
            }
          }
          if (otherUnlockSatisfied) {
            continue;
          }
        }
        return true;
      }
    }
  }

  if (!thisInConsumerDemand && sharedPolities && sharedPolities.length > 0) {
    for (let i = 0; i < sharedPolities.length; i += 1) {
      const polityId = sharedPolities[i];
      if (autoplay.trades[polityId] !== true || !isPolityDiscovered(state, polityId)) continue;
      const yields =
        derived?.polityTradeYields?.[polityId] ?? getPolityTradeYields(state, polityId);
      if (
        !hasTradeOutputRoom(
          state,
          polityId,
          derived?.polityTradeYields ? derived : { caps, polityTradeYields: { [polityId]: yields } },
        ) ||
        !hasAutoplayTradeNeed(state, polityId, caps, baseReserves, yields)
      ) {
        continue;
      }

      let fitsCap = true;
      const polityCostEntries = POLITY_TRADE_COST_ENTRIES[polityId];
      for (let j = 0; j < polityCostEntries.length; j += 1) {
        const [r, amt] = polityCostEntries[j];
        const cap = caps[r] ?? Infinity;
        if (Number.isFinite(cap) && amt > cap + EPSILON) {
          fitsCap = false;
          break;
        }
      }
      if (!fitsCap) continue;

      const otherThreshold =
        derived?.tradeThresholds?.[polityId] ??
        getAutoplayTradeThresholdCost(state, polityId, caps, reserves, derived);
      let hasHigherShared = false;
      let nonSharedReady = true;
      for (const r in otherThreshold) {
        const otherNeed = otherThreshold[r];
        if (Object.hasOwn(thisThreshold, r)) {
          const cap = caps[r] ?? Infinity;
          if (
            otherNeed > thisThreshold[r] + EPSILON &&
            (!Number.isFinite(cap) || otherNeed <= cap + EPSILON)
          ) {
            hasHigherShared = true;
          }
        } else if ((state.resources?.[r] ?? 0) + EPSILON < otherNeed) {
          nonSharedReady = false;
          break;
        }
      }

      if (hasHigherShared && nonSharedReady) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Check whether `recipeId` is eligible to craft under autoplay's consumer-aware reserve policy.
 */
export function canAutoplayCraftRecipe(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;
  const threshEntries = derived?.recipeThresholdEntries?.[recipeId];
  if (threshEntries && !canAffordEntries(state, threshEntries)) {
    return false;
  }
  const rawInputEntries = derived?.recipeInputEntries?.[recipeId];
  if (rawInputEntries && !canAffordEntries(state, rawInputEntries)) {
    return false;
  }
  if (
    (derived?.prefilteredRecipes !== true || RESOURCE_GATED_RECIPE_SET.has(recipeId)) &&
    !isRecipeUnlocked(state, recipeId)
  ) {
    return false;
  }
  const caps = derived?.caps ?? getResourceCaps(state);
  if (!hasRecipeOutputRoom(state, recipeId, derived ?? { caps })) return false;
  if (!threshEntries) {
    const rawInputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
    if (!canAfford(state, rawInputs)) return false;
    let threshold = derived?.recipeThresholds?.[recipeId];
    if (!threshold) {
      const baseReserves =
        derived?.baseReserves ??
        derived?.reserves ??
        getAutoplayRecipeInputReserves(state, caps, derived);
      const unlockReserves = derived?.unlockReserves ?? getAutoplayUnlockReserves(state, caps);
      const festivalThreshold = derived?.festivalThreshold ?? null;
      const effectiveReserves = derived?.autoplay
        ? applyPendingFestivalReserve(state, derived.autoplay, caps, baseReserves, festivalThreshold)
        : baseReserves;
      threshold = getAutoplayRecipeThresholdCost(state, recipeId, caps, effectiveReserves, {
        ...derived,
        baseReserves,
        unlockReserves,
      });
    }
    if (!canAfford(state, threshold)) {
      return false;
    }
  }
  if (
    derived?.autoplay &&
    isInputReservedForHigherPriorityRecipe(
      state,
      recipeId,
      derived.autoplay,
      caps,
      derived.reserves,
      derived.craftMultiplier,
      derived,
    )
  ) {
    return false;
  }
  return true;
}

function computeSafeCraftCountForReserves(
  state,
  inputs,
  caps,
  reserves,
  maxPhysical,
  inputEntries = null,
  luxuryFloor = false,
) {
  let safeCount = maxPhysical;
  const resources = state.resources;
  if (inputEntries) {
    for (let i = 0; i < inputEntries.length; i += 1) {
      const entry = inputEntries[i];
      const r = entry[0];
      const unitCost = entry[1];
      if (unitCost <= 0) continue;
      const cap = caps[r] ?? Infinity;
      const rawReserve = reserves?.[r] ?? 0;
      const reserve = luxuryFloor && RESOURCES[r]?.luxury === true ? Math.max(1, rawReserve) : rawReserve;
      const effectiveReserve = computeEffectiveReserve(cap, reserve, unitCost);
      const current = resources?.[r] ?? 0;
      const countForInput = Math.floor((current - effectiveReserve + EPSILON) / unitCost);
      safeCount = Math.min(safeCount, countForInput);
      if (safeCount <= 0) {
        return 0;
      }
    }
    return Math.max(0, safeCount);
  }
  for (const r in inputs) {
    const unitCost = inputs[r];
    if (unitCost <= 0) continue;
    const cap = caps[r] ?? Infinity;
    const rawReserve = reserves?.[r] ?? 0;
    const reserve = luxuryFloor && RESOURCES[r]?.luxury === true ? Math.max(1, rawReserve) : rawReserve;
    const effectiveReserve = computeEffectiveReserve(cap, reserve, unitCost);
    const current = resources?.[r] ?? 0;
    const countForInput = Math.floor((current - effectiveReserve + EPSILON) / unitCost);
    safeCount = Math.min(safeCount, countForInput);
    if (safeCount <= 0) {
      return 0;
    }
  }
  return Math.max(0, safeCount);
}

/**
 * Compute how many units of `recipeId` autoplay should craft in one tick above reserves
 * without exceeding finite output caps. Returns 0 when not eligible.
 */
export function getAutoplayRecipeCraftCount(state, recipeId, derived = null) {
  if (!canAutoplayCraftRecipe(state, recipeId, derived)) {
    return 0;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
  const craftDerived =
    derived?.caps && derived?.craftMultiplier != null && derived?.preValidated === true
      ? derived
      : {
          caps,
          craftMultiplier,
          recipeInputs: derived?.recipeInputs ?? null,
          recipeInputEntries: derived?.recipeInputEntries ?? null,
          recipeOutputs: derived?.recipeOutputs ?? null,
          recipeOutputEntries: derived?.recipeOutputEntries ?? null,
          preValidated: true,
        };
  const maxPhysical = getMaxCraftCount(state, recipeId, craftDerived);
  if (maxPhysical <= 0) {
    return 0;
  }

  const baseReserves =
    derived?.baseReserves ??
    derived?.reserves ??
    getAutoplayRecipeInputReserves(state, caps, derived);
  const unlockReserves = derived?.unlockReserves ?? getAutoplayUnlockReserves(state, caps);
  const festivalThreshold = derived?.festivalThreshold ?? null;
  const recipeReserves =
    derived?.reserves ??
    (derived?.autoplay
      ? applyPendingFestivalReserve(state, derived.autoplay, caps, baseReserves, festivalThreshold)
      : baseReserves);
  const inputEntries = derived?.recipeInputEntries?.[recipeId] ?? null;
  const rawInputs = inputEntries ? null : (derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId));
  const unitOutputs =
    derived?.recipeOutputs?.[recipeId] ?? getRecipeOutputs(state, recipeId, craftDerived);

  let count;
  const inCraftedDemand = isCraftedRecipeInConsumerDemand(state, recipeId, baseReserves);
  const inUnlockDemand = isRecipeInUnlockDemand(state, recipeId, unlockReserves);
  if (inCraftedDemand || inUnlockDemand) {
    let demandCrafts = 1;
    for (const rOut in unitOutputs) {
      const needed = Math.max(
        inCraftedDemand ? (baseReserves[rOut] ?? 0) : 0,
        inUnlockDemand ? (unlockReserves[rOut] ?? 0) : 0,
      );
      const currentOut = state.resources?.[rOut] ?? 0;
      const unitOut = unitOutputs[rOut] ?? 0;
      if (needed > currentOut + EPSILON && unitOut > EPSILON) {
        demandCrafts = Math.max(
          demandCrafts,
          Math.ceil((needed - currentOut - EPSILON) / unitOut),
        );
      }
    }
    const unlockCount = Math.min(
      computeSafeCraftCountForReserves(
        state,
        rawInputs,
        caps,
        unlockReserves,
        maxPhysical,
        inputEntries,
        inUnlockDemand,
      ),
      Math.max(1, demandCrafts),
    );
    let meetsBaseThreshold = true;
    if (inputEntries) {
      for (let i = 0; i < inputEntries.length; i += 1) {
        const entry = inputEntries[i];
        const r = entry[0];
        const cap = caps[r] ?? Infinity;
        const rawThresh = roundResource(entry[1] + (recipeReserves[r] ?? 0));
        const threshR = Number.isFinite(cap) ? Math.min(cap, rawThresh) : rawThresh;
        if ((state.resources?.[r] ?? 0) + EPSILON < threshR) {
          meetsBaseThreshold = false;
          break;
        }
      }
    } else {
      for (const r in rawInputs) {
        const cap = caps[r] ?? Infinity;
        const rawThresh = roundResource(rawInputs[r] + (recipeReserves[r] ?? 0));
        const threshR = Number.isFinite(cap) ? Math.min(cap, rawThresh) : rawThresh;
        if ((state.resources?.[r] ?? 0) + EPSILON < threshR) {
          meetsBaseThreshold = false;
          break;
        }
      }
    }
    const baseCount = meetsBaseThreshold
      ? computeSafeCraftCountForReserves(
          state,
          rawInputs,
          caps,
          recipeReserves,
          maxPhysical,
          inputEntries,
        )
      : 0;
    count = Math.max(1, unlockCount, baseCount);
  } else {
    count = Math.max(
      1,
      computeSafeCraftCountForReserves(
        state,
        rawInputs,
        caps,
        recipeReserves,
        maxPhysical,
        inputEntries,
      ),
    );
  }

  let allFiniteCaps = true;
  let maxRoomCrafts = 1;
  for (const rOut in unitOutputs) {
    const unitOut = unitOutputs[rOut];
    if (unitOut <= 0) continue;
    const cap = caps[rOut] ?? Infinity;
    if (!Number.isFinite(cap)) {
      allFiniteCaps = false;
      break;
    }
    const room = Math.max(0, cap - (state.resources?.[rOut] ?? 0) - EPSILON);
    maxRoomCrafts = Math.max(maxRoomCrafts, Math.ceil(room / unitOut));
  }
  if (allFiniteCaps) {
    count = Math.min(count, Math.max(1, maxRoomCrafts));
  }

  return Math.min(maxPhysical, count);
}

/**
 * Compute input thresholds required for autoplay to launch `expeditionId` without starving reserves
 * when `reserveSafe === true`, or return `expedition.cost` otherwise.
 */
export function getAutoplayExpeditionThresholdCost(
  state,
  expeditionId,
  caps = null,
  reserves = null,
  derived = null,
) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return {};
  if (expedition.reserveSafe !== true) {
    return expedition.cost ?? {};
  }
  const resolvedCaps = caps ?? derived?.caps ?? getResourceCaps(state);
  const resolvedReserves =
    reserves ??
    derived?.reserves ??
    getAutoplayRecipeInputReserves(state, resolvedCaps, derived);
  const thresholds = {};
  for (const resourceId in expedition.cost) {
    const unitCost = expedition.cost[resourceId];
    const cap = resolvedCaps[resourceId] ?? Infinity;
    const reserve = resolvedReserves[resourceId] ?? 0;
    const raw = roundResource(unitCost + reserve);
    thresholds[resourceId] = Number.isFinite(cap) ? Math.min(cap, raw) : raw;
  }
  return thresholds;
}

/**
 * Compute how many times autoplay can launch `expeditionId` in one tick while output has room
 * (and preserving consumer reserves for `reserveSafe` expeditions).
 */
export function getAutoplayExpeditionLaunchCount(state, expeditionId, derived = null) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition || !isExpeditionUnlocked(state, expeditionId)) {
    return 0;
  }
  const caps = derived?.caps ?? getResourceCaps(state);
  if (!hasExpeditionOutputRoom(state, expeditionId, { caps })) {
    return 0;
  }
  let maxAffordable = Infinity;
  for (const resourceId in expedition.cost) {
    const unitCost = expedition.cost[resourceId];
    if (unitCost <= 0) continue;
    const available = (state.resources?.[resourceId] ?? 0) + EPSILON;
    maxAffordable = Math.min(maxAffordable, Math.floor(available / unitCost));
  }
  if (!Number.isFinite(maxAffordable) || maxAffordable <= 0) {
    return 0;
  }
  if (expedition.reserveSafe !== true) {
    return maxAffordable;
  }

  const baseReserves =
    derived?.baseReserves ??
    derived?.reserves ??
    getAutoplayRecipeInputReserves(state, caps, derived);
  const unlockReserves = derived?.unlockReserves ?? getAutoplayUnlockReserves(state, caps);
  const festivalThreshold = derived?.festivalThreshold ?? null;
  const recipeReserves =
    derived?.reserves ??
    (derived?.autoplay
      ? applyPendingFestivalReserve(state, derived.autoplay, caps, baseReserves, festivalThreshold)
      : baseReserves);

  const threshold =
    derived?.expeditionThresholds?.[expeditionId] ??
    getAutoplayExpeditionThresholdCost(state, expeditionId, caps, recipeReserves, {
      ...derived,
      baseReserves,
      unlockReserves,
    });
  if (!canAfford(state, threshold)) {
    return 0;
  }

  let safeCount = maxAffordable;
  for (const resourceId in expedition.cost) {
    const unitCost = expedition.cost[resourceId];
    if (unitCost <= 0) continue;
    const cap = caps[resourceId] ?? Infinity;
    const reserve = recipeReserves?.[resourceId] ?? 0;
    const effectiveReserve = computeEffectiveReserve(cap, reserve, unitCost);
    const current = state.resources?.[resourceId] ?? 0;
    safeCount = Math.min(safeCount, Math.floor((current - effectiveReserve + EPSILON) / unitCost));
    if (safeCount <= 0) {
      return 0;
    }
  }
  return Math.min(maxAffordable, Math.max(1, safeCount));
}

/**
 * Return true when at least one output of `polityId` is currently needed under caps,
 * luxury stock target (`TRADE_LUXURY_AUTO_TARGET`), or consumer reserves.
 */
export function hasAutoplayTradeNeed(state, polityId, caps = null, reserves = null, yields = null) {
  const polity = POLITIES[polityId];
  if (!polity || !isPolityDiscovered(state, polityId)) return false;
  const resolvedCaps = caps ?? getResourceCaps(state);
  const resolvedYields = yields ?? getPolityTradeYields(state, polityId);
  for (const rOut in resolvedYields) {
    const gain = resolvedYields[rOut];
    if (gain <= 0) continue;
    const current = state.resources?.[rOut] ?? 0;
    const cap = resolvedCaps[rOut] ?? Infinity;
    if (Number.isFinite(cap)) {
      if (current < cap - EPSILON) return true;
    } else if (RESOURCES[rOut]?.luxury === true) {
      if (current < TRADE_LUXURY_AUTO_TARGET - EPSILON) return true;
    } else if (reserves && (reserves[rOut] ?? 0) > current + EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Compute input thresholds required for autoplay to trade with `polityId` without starving reserves.
 */
export function getAutoplayTradeThresholdCost(
  state,
  polityId,
  caps = null,
  reserves = null,
  derived = null,
) {
  const polity = POLITIES[polityId];
  if (!polity) return {};
  const resolvedCaps = caps ?? derived?.caps ?? getResourceCaps(state);
  const resolvedReserves =
    reserves ??
    derived?.reserves ??
    getAutoplayRecipeInputReserves(state, resolvedCaps, derived);
  const thresholds = {};
  const entries = POLITY_TRADE_COST_ENTRIES[polityId];
  for (let i = 0; i < entries.length; i += 1) {
    const [resourceId, unitCost] = entries[i];
    const cap = resolvedCaps[resourceId] ?? Infinity;
    const extraSafety = resourceId === 'food' ? FESTIVAL_FOOD_SAFETY_RESERVE : 0;
    const reserve = (resolvedReserves[resourceId] ?? 0) + extraSafety;
    const raw = roundResource(unitCost + reserve);
    thresholds[resourceId] = Number.isFinite(cap) ? Math.min(cap, raw) : raw;
  }
  return thresholds;
}

export function buildTradeThresholds(state, caps, tradeReserves) {
  const thresholds = {};
  for (let i = 0; i < POLITY_IDS.length; i += 1) {
    const polityId = POLITY_IDS[i];
    const map = {};
    const entries = POLITY_TRADE_COST_ENTRIES[polityId];
    for (let j = 0; j < entries.length; j += 1) {
      const [resourceId, unitCost] = entries[j];
      const cap = caps[resourceId] ?? Infinity;
      const extraSafety = resourceId === 'food' ? FESTIVAL_FOOD_SAFETY_RESERVE : 0;
      const reserve = (tradeReserves?.[resourceId] ?? 0) + extraSafety;
      const raw = roundResource(unitCost + reserve);
      map[resourceId] = Number.isFinite(cap) ? Math.min(cap, raw) : raw;
    }
    thresholds[polityId] = map;
  }
  return thresholds;
}

/**
 * Return true if `polityId` shares a trade input with a higher-priority needed trade
 * whose non-shared inputs are ready and whose shared-input threshold is higher.
 */
export function isInputReservedForHigherPriorityTrade(
  state,
  polityId,
  autoplay,
  caps,
  reserves,
  derived = null,
) {
  if (!autoplay?.trades || typeof autoplay.trades !== 'object') {
    return false;
  }
  const higherIds = HIGHER_PRIORITY_SHARED_INPUT_TRADES[polityId];
  if (!higherIds || higherIds.length === 0) {
    return false;
  }
  const thisThreshold =
    derived?.tradeThresholds?.[polityId] ??
    getAutoplayTradeThresholdCost(state, polityId, caps, reserves, derived);
  const baseReserves = derived?.baseReserves ?? reserves;
  const tradeThresholdsCache = derived?.tradeThresholds ?? null;
  const yieldsCache = derived?.polityTradeYields ?? null;

  for (let i = 0; i < higherIds.length; i += 1) {
    const otherId = higherIds[i];
    if (autoplay.trades[otherId] !== true || !isPolityDiscovered(state, otherId)) continue;
    const otherYields = yieldsCache?.[otherId] ?? getPolityTradeYields(state, otherId);
    if (!hasAutoplayTradeNeed(state, otherId, caps, baseReserves, otherYields)) {
      continue;
    }

    let fitsCap = true;
    const otherCostEntries = POLITY_TRADE_COST_ENTRIES[otherId];
    for (let j = 0; j < otherCostEntries.length; j += 1) {
      const [r, amt] = otherCostEntries[j];
      const cap = caps[r] ?? Infinity;
      if (Number.isFinite(cap) && amt > cap + EPSILON) {
        fitsCap = false;
        break;
      }
    }
    if (!fitsCap) continue;

    const otherThreshold =
      tradeThresholdsCache?.[otherId] ??
      getAutoplayTradeThresholdCost(state, otherId, caps, reserves, derived);
    let hasHigherShared = false;
    let nonSharedReady = true;
    for (const r in otherThreshold) {
      const otherNeed = otherThreshold[r];
      if (Object.hasOwn(thisThreshold, r)) {
        const cap = caps[r] ?? Infinity;
        if (
          otherNeed > thisThreshold[r] + EPSILON &&
          (!Number.isFinite(cap) || otherNeed <= cap + EPSILON)
        ) {
          hasHigherShared = true;
        }
      } else if ((state.resources?.[r] ?? 0) + EPSILON < otherNeed) {
        nonSharedReady = false;
        break;
      }
    }

    if (hasHigherShared && nonSharedReady) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether `polityId` is eligible to trade under autoplay's demand-gated reserve policy.
 */
export function canAutoplayTradePolity(state, polityId, derived = null) {
  const polity = POLITIES[polityId];
  if (!polity) return false;
  const threshEntries = derived?.tradeThresholdEntries?.[polityId];
  if (threshEntries && !canAffordEntries(state, threshEntries)) {
    return false;
  }
  if (!canAffordEntries(state, POLITY_TRADE_COST_ENTRIES[polityId])) {
    return false;
  }
  if (derived?.prefilteredTrades !== true && !isPolityDiscovered(state, polityId)) {
    return false;
  }
  const caps = derived?.caps ?? getResourceCaps(state);
  const yields = derived?.polityTradeYields?.[polityId] ?? getPolityTradeYields(state, polityId);
  if (!hasTradeOutputRoom(state, polityId, { caps, polityTradeYields: { [polityId]: yields } })) {
    return false;
  }
  const baseReserves =
    derived?.baseReserves ??
    derived?.reserves ??
    getAutoplayRecipeInputReserves(state, caps, derived);
  if (!hasAutoplayTradeNeed(state, polityId, caps, baseReserves, yields)) {
    return false;
  }
  if (!threshEntries) {
    let threshold = derived?.tradeThresholds?.[polityId];
    if (!threshold) {
      const unlockReserves = derived?.unlockReserves ?? getAutoplayUnlockReserves(state, caps);
      const festivalThreshold = derived?.festivalThreshold ?? null;
      const effectiveReserves = derived?.autoplay
        ? applyPendingFestivalReserve(state, derived.autoplay, caps, baseReserves, festivalThreshold)
        : baseReserves;
      threshold = getAutoplayTradeThresholdCost(state, polityId, caps, effectiveReserves, {
        ...derived,
        baseReserves,
        unlockReserves,
      });
    }
    if (!canAfford(state, threshold)) {
      return false;
    }
  }
  if (
    derived?.autoplay &&
    isInputReservedForHigherPriorityTrade(
      state,
      polityId,
      derived.autoplay,
      caps,
      derived.reserves,
      derived,
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Compute how many bulk trades autoplay should execute with `polityId` on one tick
 * above reserves while satisfying active yield needs.
 */
export function getAutoplayTradeCount(state, polityId, derived = null) {
  if (!canAutoplayTradePolity(state, polityId, derived)) {
    return 0;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const yields = derived?.polityTradeYields?.[polityId] ?? getPolityTradeYields(state, polityId);
  const maxPhysical = getMaxTradeCount(state, polityId, {
    caps,
    polityTradeYields: { [polityId]: yields },
  });
  if (maxPhysical <= 0) {
    return 0;
  }

  const baseReserves =
    derived?.baseReserves ??
    derived?.reserves ??
    getAutoplayRecipeInputReserves(state, caps, derived);
  const tradeReserves =
    derived?.reserves ??
    (derived?.autoplay
      ? applyPendingFestivalReserve(
          state,
          derived.autoplay,
          caps,
          baseReserves,
          derived?.festivalThreshold ?? null,
        )
      : baseReserves);

  let safeCount = maxPhysical;
  const costEntries = POLITY_TRADE_COST_ENTRIES[polityId];
  for (let i = 0; i < costEntries.length; i += 1) {
    const [r, unitCost] = costEntries[i];
    if (unitCost <= 0) continue;
    const cap = caps[r] ?? Infinity;
    const extraSafety = r === 'food' ? FESTIVAL_FOOD_SAFETY_RESERVE : 0;
    const reserve = (tradeReserves?.[r] ?? 0) + extraSafety;
    const effectiveReserve = computeEffectiveReserve(cap, reserve, unitCost);
    const current = state.resources?.[r] ?? 0;
    safeCount = Math.min(safeCount, Math.floor((current - effectiveReserve + EPSILON) / unitCost));
    if (safeCount <= 0) {
      return 0;
    }
  }

  let maxNeedCount = 1;
  for (const rOut in yields) {
    const unitOut = yields[rOut];
    if (unitOut <= 0) continue;
    const current = state.resources?.[rOut] ?? 0;
    const cap = caps[rOut] ?? Infinity;
    if (Number.isFinite(cap)) {
      if (current < cap - EPSILON) {
        maxNeedCount = Math.max(maxNeedCount, Math.ceil((cap - current - EPSILON) / unitOut));
      }
    } else if (RESOURCES[rOut]?.luxury === true) {
      if (current < TRADE_LUXURY_AUTO_TARGET - EPSILON) {
        maxNeedCount = Math.max(
          maxNeedCount,
          Math.ceil((TRADE_LUXURY_AUTO_TARGET - current - EPSILON) / unitOut),
        );
      }
    } else if ((baseReserves?.[rOut] ?? 0) > current + EPSILON) {
      maxNeedCount = Math.max(
        maxNeedCount,
        Math.ceil(((baseReserves[rOut] ?? 0) - current - EPSILON) / unitOut),
      );
    }
  }

  return Math.min(maxPhysical, Math.max(1, safeCount), maxNeedCount);
}

/**
 * Create a default, JSON-serializable AutoplayConfig.
 */
export function createDefaultAutoplay(defaultEnabled = false) {
  const value = Boolean(defaultEnabled);
  const buildings = {};
  const activeBuildings = {};
  for (let i = 0; i < BUILDING_IDS.length; i += 1) {
    const id = BUILDING_IDS[i];
    buildings[id] = value;
    if (BUILDINGS[id].toggleable === true) {
      activeBuildings[id] = value;
    }
  }
  const recipes = {};
  for (let i = 0; i < RECIPE_IDS.length; i += 1) {
    recipes[RECIPE_IDS[i]] = value;
  }
  const jobs = {};
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    jobs[JOB_IDS[i]] = value;
  }
  const technologies = {};
  for (let i = 0; i < TECH_IDS.length; i += 1) {
    technologies[TECH_IDS[i]] = value;
  }
  const upgrades = {};
  for (let i = 0; i < UPGRADE_IDS.length; i += 1) {
    upgrades[UPGRADE_IDS[i]] = value;
  }
  const expeditions = {};
  for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
    expeditions[EXPEDITION_IDS[i]] = value;
  }
  const doctrines = {};
  for (let i = 0; i < DOCTRINE_IDS.length; i += 1) {
    doctrines[DOCTRINE_IDS[i]] = value;
  }
  const civic = {};
  for (let i = 0; i < CIVIC_AUTOPLAY_IDS.length; i += 1) {
    civic[CIVIC_AUTOPLAY_IDS[i]] = value;
  }
  const diplomacy = {};
  const embassies = {};
  const trades = {};
  for (let i = 0; i < POLITY_IDS.length; i += 1) {
    const id = POLITY_IDS[i];
    diplomacy[id] = value;
    embassies[id] = value;
    trades[id] = value;
  }
  const spaceMissions = {};
  for (let i = 0; i < SPACE_MISSION_IDS.length; i += 1) {
    spaceMissions[SPACE_MISSION_IDS[i]] = value;
  }
  return {
    buildings,
    activeBuildings,
    recipes,
    jobs,
    technologies,
    upgrades,
    expeditions,
    doctrines,
    civic,
    diplomacy,
    embassies,
    trades,
    spaceMissions,
  };
}

/**
 * Summarize enabled autoplay flags across all buildings, active buildings,
 * recipes, jobs, technologies, upgrades, expeditions, doctrines, civic directives,
 * diplomacy, embassies, trades, and space missions.
 */
export function getAutoplaySummary(autoplay) {
  const sections = [
    [BUILDINGS, autoplay?.buildings],
    [TOGGLEABLE_BUILDINGS, autoplay?.activeBuildings],
    [RECIPES, autoplay?.recipes],
    [JOBS, autoplay?.jobs],
    [TECHNOLOGIES, autoplay?.technologies],
    [UPGRADES, autoplay?.upgrades],
    [EXPEDITIONS, autoplay?.expeditions],
    [DOCTRINES, autoplay?.doctrines],
    [POLITIES, autoplay?.diplomacy],
    [POLITIES, autoplay?.embassies],
    [POLITIES, autoplay?.trades],
    [SPACE_MISSIONS, autoplay?.spaceMissions],
  ];

  let total = 0;
  let enabled = 0;
  for (let s = 0; s < sections.length; s += 1) {
    const [defs, flags] = sections[s];
    for (const id in defs) {
      total += 1;
      if (flags?.[id] === true) {
        enabled += 1;
      }
    }
  }
  for (let i = 0; i < CIVIC_AUTOPLAY_IDS.length; i += 1) {
    total += 1;
    if (autoplay?.civic?.[CIVIC_AUTOPLAY_IDS[i]] === true) {
      enabled += 1;
    }
  }

  return {
    total,
    enabled,
    anyEnabled: enabled > 0,
    allEnabled: total > 0 && enabled === total,
    partial: enabled > 0 && enabled < total,
  };
}

/**
 * Return true if buying one more `buildingId` would put the Power Grid into a brownout
 * or deepen an existing power deficit (accounting for toggleable generators when enabled).
 */
export function wouldBuildingCauseBrownout(
  state,
  buildingId,
  autoplay = null,
  derived = null,
) {
  const building = BUILDINGS[buildingId];
  if (!building || building.toggleable === true || (building.energyConsumption ?? 0) <= 0) {
    return false;
  }

  if (derived?.brownoutBlocked && derived.brownoutBlocked[buildingId] !== undefined) {
    return derived.brownoutBlocked[buildingId];
  }

  const beforeEnergy = derived?.energy ?? getEnergyContext(state);
  const owned = state.buildings?.[building.id] ?? 0;

  let reservedEnergy = 0;
  if (owned > 0 && autoplay?.buildings && typeof autoplay.buildings === 'object') {
    for (let i = 0; i < ENERGY_BUILDINGS.length; i += 1) {
      const [otherId, other] = ENERGY_BUILDINGS[i];
      if (
        otherId === building.id ||
        other.toggleable === true ||
        (other.energyConsumption ?? 0) <= 0
      ) {
        continue;
      }
      if (
        (state.buildings?.[otherId] ?? 0) === 0 &&
        autoplay.buildings[otherId] === true &&
        isBuildingUnlocked(state, otherId) &&
        !isBuildingAtCapacity(state, otherId)
      ) {
        reservedEnergy += other.energyConsumption;
      }
    }
  }

  let floorExtraDemand = 0;
  let maxExtraGenSupply = 0;
  for (let i = 0; i < ENERGY_BUILDINGS.length; i += 1) {
    const [otherId, other] = ENERGY_BUILDINGS[i];
    if (other.toggleable !== true) continue;
    const otherOwned = state.buildings?.[otherId] ?? 0;
    if (otherOwned <= 0) continue;
    const otherActive = clamp(state.activeBuildings?.[otherId] ?? 0, 0, otherOwned);
    if (
      owned > 0 &&
      (other.energyConsumption ?? 0) > 0 &&
      autoplay?.activeBuildings?.[otherId] === true &&
      otherActive < 1
    ) {
      floorExtraDemand = roundResource(floorExtraDemand + other.energyConsumption);
    }
    if (
      autoplay?.activeBuildings?.[otherId] === true &&
      isBuildingUnlocked(state, otherId) &&
      otherOwned > otherActive
    ) {
      const perUnitPower = getBuildingEnergyProduction(state, otherId);
      if (perUnitPower > 0) {
        maxExtraGenSupply = roundResource(
          maxExtraGenSupply + (otherOwned - otherActive) * perUnitPower,
        );
      }
    }
  }

  if (!building.consumptionPerSecond && !(building.housing > 0)) {
    const newNet = roundResource(beforeEnergy.net - building.energyConsumption - floorExtraDemand);
    if (newNet >= reservedEnergy - EPSILON) {
      if (derived?.brownoutBlocked) {
        derived.brownoutBlocked[buildingId] = false;
      }
      return false;
    }
    if (newNet + maxExtraGenSupply < reservedEnergy - EPSILON) {
      if (derived?.brownoutBlocked) {
        derived.brownoutBlocked[buildingId] = true;
      }
      return true;
    }
  }

  const afterState = {
    ...state,
    buildings: {
      ...state.buildings,
      [building.id]: owned + 1,
    },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
    upgrades: { ...state.upgrades },
  };

  if (building.housing > 0) {
    const targetJobs = computeAutoplayJobTargets(afterState, autoplay, {
      caps: derived?.caps,
      buildingProd: derived?.buildingProd,
      jobMultipliers: derived?.jobMultipliers,
      seasonalFoodMultiplier: derived?.seasonalFoodMultiplier,
      buildingMoraleBonus: derived?.buildingMoraleBonus,
      doctrineMoraleBonus: derived?.doctrineMoraleBonus,
      moralePenaltyReduction: derived?.moralePenaltyReduction,
      foodUpkeepReduction: derived?.foodUpkeepReduction,
      luxuryUpkeepReduction: derived?.luxuryUpkeepReduction,
      festivalActive: derived?.festivalActive,
    });
    if (targetJobs) {
      afterState.jobs = targetJobs;
    }
  }
  const targetActive = computeAutoplayActiveBuildingTargets(afterState, autoplay, {
    caps: derived?.caps,
    multipliers: derived?.multipliers,
    buildingProd: derived?.buildingProd,
  });
  if (targetActive) {
    afterState.activeBuildings = targetActive;
  }

  for (let i = 0; i < ENERGY_BUILDINGS.length; i += 1) {
    const [otherId, other] = ENERGY_BUILDINGS[i];
    if (other.toggleable !== true || (other.energyConsumption ?? 0) <= 0) continue;
    const otherOwned = state.buildings?.[otherId] ?? 0;
    if (otherOwned <= 0) continue;
    const beforeActive = state.activeBuildings?.[otherId] ?? 0;
    const floorActive =
      owned > 0 && autoplay?.activeBuildings?.[otherId] === true
        ? Math.max(beforeActive, 1)
        : beforeActive;
    if ((afterState.activeBuildings[otherId] ?? 0) < floorActive) {
      afterState.activeBuildings[otherId] = floorActive;
    }
  }

  const afterEnergy = getEnergyContext(afterState);
  const blocked = afterEnergy.net < reservedEnergy - EPSILON;

  if (derived?.brownoutBlocked) {
    derived.brownoutBlocked[buildingId] = blocked;
  }
  return blocked;
}

/**
 * Return true if buying one more `buildingId` would make any non-luxury resource's net rate
 * negative or worsen an already-negative net rate (accounting for auto-assigned
 * Farmers when enabled and unlocked).
 */
export function wouldBuildingMakeRateNegative(
  state,
  buildingId,
  autoplay = null,
  derived = null,
) {
  const building = BUILDINGS[buildingId];
  if (!building) return false;
  if (!(building.housing > 0) && (building.toggleable === true || !building.consumptionPerSecond)) {
    return false;
  }

  if (derived?.negativeRateBlocked && derived.negativeRateBlocked[buildingId] !== undefined) {
    return derived.negativeRateBlocked[buildingId];
  }

  const isPureHousing =
    building.housing > 0 &&
    !building.consumptionPerSecond &&
    !(building.energyProduction > 0) &&
    !(building.energyConsumption > 0) &&
    !building.productionPerSecond &&
    !building.productionMultiplier &&
    !(building.globalProductionBonus > 0) &&
    !(building.moraleBonus > 0) &&
    !(building.moralePenaltyReduction > 0) &&
    !(building.foodUpkeepReduction > 0) &&
    !(building.luxuryUpkeepReduction > 0);

  if (isPureHousing && !TOGGLEABLE_AFFECTS_FOOD) {
    let anyUnmanagedActiveToggleable = false;
    if (derived?.anyActiveToggleable !== false) {
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const tId = TOGGLEABLE_BUILDING_IDS[i];
        const tOwned = Math.max(0, state.buildings?.[tId] ?? 0);
        const tActive = clamp(state.activeBuildings?.[tId] ?? 0, 0, tOwned);
        if (tActive > 0 && autoplay?.activeBuildings?.[tId] !== true) {
          anyUnmanagedActiveToggleable = true;
          break;
        }
      }
    }

    if (!anyUnmanagedActiveToggleable) {
      const beforeRates = derived?.rates ?? getResourceRates(state, derived);
      const beforeFood = beforeRates.food ?? 0;
      const popAfter = (derived?.population ?? getPopulation(state)) + building.housing;
      const energy = derived?.energy ?? getEnergyContext(state);
      const multipliers =
        derived?.multipliers ?? getResourceMultipliers(state, { energy });
      const jobMultipliers = derived?.jobMultipliers ?? getJobMultipliers(state);
      const seasonalFoodMultiplier =
        derived?.seasonalFoodMultiplier ?? getSeasonalFoodContext(state).foodMultiplier;
      const foodUpkeepPerSettler = getSettlerFoodUpkeepPerSecond(state, derived);
      const moraleAfter = getMorale(state, { ...(derived ?? {}), population: popAfter });

      let buildingFoodProd = 0;
      for (let i = 0; i < STATIC_FOOD_PROD_BUILDINGS.length; i += 1) {
        const [bId] = STATIC_FOOD_PROD_BUILDINGS[i];
        const count = state.buildings?.[bId] ?? 0;
        if (count <= 0) continue;
        const powerEff = (BUILDINGS[bId]?.energyConsumption ?? 0) > 0 ? energy.efficiency : 1;
        const prodMap =
          derived?.buildingProd?.[bId] ?? getBuildingProductionPerSecond(state, bId);
        const foodPerSec = prodMap.food ?? 0;
        if (foodPerSec !== 0) {
          buildingFoodProd = roundResource(buildingFoodProd + count * foodPerSec * powerEff);
        }
      }

      let maxFarmers;
      if (autoplay?.jobs?.farmer === true && isJobUnlocked(state, 'farmer')) {
        let locked = 0;
        for (let i = 0; i < JOB_IDS.length; i += 1) {
          const jobId = JOB_IDS[i];
          if (autoplay?.jobs?.[jobId] !== true || !isJobUnlocked(state, jobId)) {
            locked += state.jobs?.[jobId] ?? 0;
          }
        }
        maxFarmers = Math.max(0, popAfter - locked);
      } else {
        maxFarmers = state.jobs?.farmer ?? 0;
      }

      const jobFoodProd =
        maxFarmers > 0
          ? roundResource(
              maxFarmers *
                (JOBS.farmer.productionPerSecond.food ?? 0) *
                (jobMultipliers.farmer ?? 1),
            )
          : 0;
      const combined = buildingFoodProd + jobFoodProd * moraleAfter;
      const grossFood =
        combined === 0 ? 0 : roundResource(combined * (multipliers.food ?? 1));
      const seasonalFood =
        seasonalFoodMultiplier !== 1
          ? roundResource(grossFood * seasonalFoodMultiplier)
          : grossFood;
      const afterFoodRate = roundResource(seasonalFood - popAfter * foodUpkeepPerSettler);
      const blocked = afterFoodRate < -EPSILON && afterFoodRate < beforeFood - EPSILON;

      if (derived?.negativeRateBlocked) {
        derived.negativeRateBlocked[buildingId] = blocked;
      }
      return blocked;
    }
  }

  const beforeRates = derived?.rates ?? getResourceRates(state, derived);
  const afterState = {
    ...state,
    buildings: {
      ...state.buildings,
      [building.id]: (state.buildings?.[building.id] ?? 0) + 1,
    },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
    upgrades: { ...state.upgrades },
  };

  const energyImpact =
    (building.energyProduction ?? 0) !== 0 || (building.energyConsumption ?? 0) !== 0;
  const afterEnergy =
    !energyImpact && derived?.energy ? derived.energy : getEnergyContext(afterState);
  const multImpact =
    energyImpact ||
    Boolean(building.productionMultiplier) ||
    (building.globalProductionBonus ?? 0) !== 0;
  const afterMultipliers =
    !multImpact && derived?.multipliers
      ? derived.multipliers
      : getResourceMultipliers(afterState, { energy: afterEnergy });

  const afterDerivedBase = {
    energy: afterEnergy,
    multipliers: afterMultipliers,
    buildingProd: derived?.buildingProd,
    seasonalFoodMultiplier: derived?.seasonalFoodMultiplier,
    jobMultipliers: derived?.jobMultipliers,
    buildingMoraleBonus: !(building.moraleBonus > 0) ? derived?.buildingMoraleBonus : undefined,
    doctrineMoraleBonus: derived?.doctrineMoraleBonus,
    festivalActive: derived?.festivalActive,
    moralePenaltyReduction: !(building.moralePenaltyReduction > 0)
      ? derived?.moralePenaltyReduction
      : undefined,
    foodUpkeepReduction: !(building.foodUpkeepReduction > 0)
      ? derived?.foodUpkeepReduction
      : undefined,
    luxuryUpkeepReduction: !(building.luxuryUpkeepReduction > 0)
      ? derived?.luxuryUpkeepReduction
      : undefined,
    population: !(building.housing > 0) ? derived?.population : undefined,
  };

  const targetJobs =
    !(building.housing > 0) && derived?.jobsBalanced === true
      ? null
      : computeAutoplayJobTargets(afterState, autoplay, {
          ...afterDerivedBase,
          caps: derived?.caps,
        });
  if (targetJobs) {
    afterState.jobs = targetJobs;
  }

  const afterBaseRates = getBaseResourceRates(afterState, afterDerivedBase);

  const targetActive = computeAutoplayActiveBuildingTargets(afterState, autoplay, {
    caps: derived?.caps,
    energy: afterEnergy,
    multipliers: afterMultipliers,
    buildingProd: derived?.buildingProd,
    baseRates: afterBaseRates,
  });
  if (targetActive) {
    afterState.activeBuildings = targetActive;
  }

  const afterRates = getResourceRates(afterState, {
    caps: derived?.caps,
    multipliers: afterMultipliers,
    energy: afterEnergy,
    buildingProd: derived?.buildingProd,
    baseRates: afterBaseRates,
  });

  let blocked = false;
  for (let i = 0; i < RESOURCE_ENTRIES.length; i += 1) {
    const [resourceId, def] = RESOURCE_ENTRIES[i];
    if (def.luxury === true) continue;
    const before = beforeRates[resourceId] ?? 0;
    const after = afterRates[resourceId] ?? 0;
    if (after < -EPSILON && after < before - EPSILON) {
      blocked = true;
      break;
    }
  }
  if (derived?.negativeRateBlocked) {
    derived.negativeRateBlocked[buildingId] = blocked;
  }
  return blocked;
}

/**
 * Compute target job assignments when rebalancing idle settlers and workers
 * in enabled, unlocked jobs equally, prioritizing extra Farmers if needed to
 * avoid a net food deficit. Returns null if no enabled jobs are unlocked.
 */
export function computeAutoplayJobTargets(state, autoplay, derived = null) {
  if (!autoplay?.jobs || typeof autoplay.jobs !== 'object') {
    return null;
  }

  const enabledJobs = [];
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    const jobId = JOB_IDS[i];
    if (autoplay.jobs[jobId] === true && isJobUnlocked(state, jobId)) {
      enabledJobs.push(jobId);
    }
  }
  if (enabledJobs.length === 0) {
    return null;
  }

  const targetJobs = {};
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    const jobId = JOB_IDS[i];
    targetJobs[jobId] = state.jobs?.[jobId] ?? 0;
  }

  const totalPop = derived?.population ?? getPopulation(state);
  let assigned = 0;
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    assigned += targetJobs[JOB_IDS[i]];
  }
  let totalPool = Math.max(0, totalPop - assigned);

  for (let i = 0; i < enabledJobs.length; i += 1) {
    const jobId = enabledJobs[i];
    totalPool += targetJobs[jobId];
    targetJobs[jobId] = 0;
  }

  if (totalPool <= 0) {
    return targetJobs;
  }

  const farmerIdx = enabledJobs.indexOf('farmer');
  const farmerEnabled = farmerIdx !== -1;
  let minFarmers = 0;

  if (farmerEnabled) {
    const draft = { ...state, jobs: targetJobs };
    const energy = derived?.energy ?? getEnergyContext(state);
    const multipliers = derived?.multipliers ?? getResourceMultipliers(state, { energy });
    const jobMultipliers = derived?.jobMultipliers ?? getJobMultipliers(state);
    const seasonalFoodMultiplier =
      derived?.seasonalFoodMultiplier ?? getSeasonalFoodContext(state).foodMultiplier;
    const foodUpkeepReduction = derived?.foodUpkeepReduction ?? getFoodUpkeepReduction(state);
    const draftDerived = {
      energy,
      multipliers,
      buildingProd: derived?.buildingProd,
      jobMultipliers,
      seasonalFoodMultiplier,
      foodUpkeepReduction,
      luxuryUpkeepReduction: derived?.luxuryUpkeepReduction ?? getLuxuryUpkeepReduction(state),
      buildingMoraleBonus: derived?.buildingMoraleBonus ?? getBuildingMoraleBonus(state),
      doctrineMoraleBonus: derived?.doctrineMoraleBonus ?? getDoctrineMoraleBonus(state),
      moralePenaltyReduction: derived?.moralePenaltyReduction ?? getMoralePenaltyReduction(state),
      festivalActive: derived?.festivalActive ?? isFestivalActive(state),
      population: totalPop,
    };
    const morale = getMorale(draft, draftDerived);
    draftDerived.morale = morale;

    const farmerMult = jobMultipliers.farmer ?? 1;
    const farmerBaseProd = JOBS.farmer.productionPerSecond.food ?? 0;
    const farmerOutput =
      farmerBaseProd *
      farmerMult *
      morale *
      (multipliers.food ?? 1) *
      seasonalFoodMultiplier;

    if (!TOGGLEABLE_AFFECTS_FOOD) {
      let buildingFoodProd = 0;
      for (let i = 0; i < STATIC_FOOD_PROD_BUILDINGS.length; i += 1) {
        const [bId] = STATIC_FOOD_PROD_BUILDINGS[i];
        const count = state.buildings?.[bId] ?? 0;
        if (count <= 0) continue;
        const powerEff = (BUILDINGS[bId]?.energyConsumption ?? 0) > 0 ? energy.efficiency : 1;
        const prodMap =
          derived?.buildingProd?.[bId] ?? getBuildingProductionPerSecond(state, bId);
        const foodPerSec = prodMap.food ?? 0;
        if (foodPerSec !== 0) {
          buildingFoodProd = roundResource(buildingFoodProd + count * foodPerSec * powerEff);
        }
      }

      let nonFarmerJobFoodProd = 0;
      for (let i = 0; i < JOB_ENTRIES.length; i += 1) {
        const [jobId, prodEntries] = JOB_ENTRIES[i];
        if (jobId === 'farmer') continue;
        const count = targetJobs[jobId] ?? 0;
        if (count <= 0) continue;
        const jMult = jobMultipliers[jobId] ?? 1;
        for (let j = 0; j < prodEntries.length; j += 1) {
          if (prodEntries[j][0] === 'food') {
            nonFarmerJobFoodProd = roundResource(
              nonFarmerJobFoodProd + count * prodEntries[j][1] * jMult,
            );
          }
        }
      }

      const foodMult = multipliers.food ?? 1;
      const foodUpkeepPerSettler = getSettlerFoodUpkeepPerSecond(state, draftDerived);
      const computeFoodRate = (farmers) => {
        const jobFoodProd =
          farmers > 0
            ? roundResource(nonFarmerJobFoodProd + farmers * farmerBaseProd * farmerMult)
            : nonFarmerJobFoodProd;
        const combined = buildingFoodProd + jobFoodProd * morale;
        const gross = combined === 0 ? 0 : roundResource(combined * foodMult);
        const seasonal =
          seasonalFoodMultiplier !== 1 ? roundResource(gross * seasonalFoodMultiplier) : gross;
        return totalPop > 0 ? roundResource(seasonal - totalPop * foodUpkeepPerSettler) : seasonal;
      };

      const baseFoodRate = computeFoodRate(0);
      if (baseFoodRate < -EPSILON && farmerOutput > EPSILON) {
        minFarmers = Math.min(totalPool, Math.max(0, Math.ceil((-baseFoodRate - EPSILON) / farmerOutput)));
        while (minFarmers < totalPool && computeFoodRate(minFarmers) < -EPSILON) {
          minFarmers += 1;
        }
        while (minFarmers > 0 && computeFoodRate(minFarmers - 1) >= -EPSILON) {
          minFarmers -= 1;
        }
        targetJobs.farmer = minFarmers;
      }
    } else {
      draftDerived.caps = derived?.caps ?? getResourceCaps(state);
      const baseFoodRate = getResourceRates(draft, draftDerived).food ?? 0;
      if (baseFoodRate < -EPSILON && farmerOutput > EPSILON) {
        minFarmers = Math.min(totalPool, Math.max(0, Math.ceil((-baseFoodRate - EPSILON) / farmerOutput)));
        targetJobs.farmer = minFarmers;
        while (minFarmers < totalPool && (getResourceRates(draft, draftDerived).food ?? 0) < -EPSILON) {
          minFarmers += 1;
          targetJobs.farmer = minFarmers;
        }
        while (minFarmers > 0) {
          targetJobs.farmer = minFarmers - 1;
          if ((getResourceRates(draft, draftDerived).food ?? 0) >= -EPSILON) {
            minFarmers -= 1;
          } else {
            targetJobs.farmer = minFarmers;
            break;
          }
        }
      }
    }
  }

  const count = enabledJobs.length;
  const baseShare = Math.floor(totalPool / count);
  const remainder = totalPool % count;
  const equalFarmerShare = farmerEnabled ? baseShare + (farmerIdx < remainder ? 1 : 0) : 0;

  if (!farmerEnabled || minFarmers <= equalFarmerShare) {
    for (let i = 0; i < count; i += 1) {
      targetJobs[enabledJobs[i]] = baseShare + (i < remainder ? 1 : 0);
    }
  } else {
    targetJobs.farmer = minFarmers;
    const otherJobs = enabledJobs.filter((jobId) => jobId !== 'farmer');
    const remainingPool = totalPool - minFarmers;
    if (otherJobs.length > 0 && remainingPool > 0) {
      const otherBase = Math.floor(remainingPool / otherJobs.length);
      const otherRem = remainingPool % otherJobs.length;
      for (let i = 0; i < otherJobs.length; i += 1) {
        targetJobs[otherJobs[i]] = otherBase + (i < otherRem ? 1 : 0);
      }
    }
  }

  return targetJobs;
}

export function needsAutoplayJobRebalance(state, autoplay, derived = null) {
  const targetJobs = computeAutoplayJobTargets(state, autoplay, derived);
  if (!targetJobs) return false;

  for (let i = 0; i < JOB_IDS.length; i += 1) {
    const jobId = JOB_IDS[i];
    if ((state.jobs?.[jobId] ?? 0) !== (targetJobs[jobId] ?? 0)) {
      return true;
    }
  }
  return false;
}

export function runAutoplayJobs(next, autoplay, events, derived = null) {
  const targetJobs = computeAutoplayJobTargets(next, autoplay, derived);
  if (!targetJobs) {
    return false;
  }

  let changed = false;
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    const jobId = JOB_IDS[i];
    const before = next.jobs[jobId] ?? 0;
    const after = targetJobs[jobId] ?? 0;
    const delta = after - before;
    if (delta !== 0) {
      next.jobs[jobId] = after;
      changed = true;
      events.push({
        type: 'JOB_ASSIGNED',
        jobId,
        delta,
        assigned: after,
        source: 'autoplay',
      });
    }
  }
  return changed;
}

/**
 * Compute target active counts for toggleable buildings enabled in `autoplay.activeBuildings`,
 * preserving current active counts while output storage is full.
 */
export function computeAutoplayActiveBuildingTargets(state, autoplay, derived = null) {
  if (!autoplay?.activeBuildings || typeof autoplay.activeBuildings !== 'object') {
    return null;
  }

  let hasEnabled = false;
  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    if (autoplay.activeBuildings[id] === true && isBuildingUnlocked(state, id)) {
      hasEnabled = true;
      break;
    }
  }
  if (!hasEnabled) {
    return null;
  }

  let anyOwned = false;
  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    if ((state.buildings?.[TOGGLEABLE_BUILDING_IDS[i]] ?? 0) > 0) {
      anyOwned = true;
      break;
    }
  }
  if (!anyOwned) {
    const emptyTargets = {};
    for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
      emptyTargets[TOGGLEABLE_BUILDING_IDS[i]] = 0;
    }
    return emptyTargets;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const baseRatesSource = derived?.baseRates ?? getBaseResourceRates(state, { multipliers });
  const buildingProdCache = derived?.buildingProd ?? null;

  let baseEnergySupply = 0;
  let baseEnergyDemand = 0;
  for (let i = 0; i < ENERGY_BUILDINGS.length; i += 1) {
    const [eId, eDef] = ENERGY_BUILDINGS[i];
    if (eDef.toggleable === true) continue;
    const eOwned = Math.max(0, state.buildings?.[eId] ?? 0);
    if (eOwned <= 0) continue;
    if ((eDef.energyProduction ?? 0) > 0) {
      baseEnergySupply += eOwned * getBuildingEnergyProduction(state, eId);
    }
    if ((eDef.energyConsumption ?? 0) > 0) {
      baseEnergyDemand += eOwned * (eDef.energyConsumption ?? 0);
    }
  }

  let firstConsumerIdx = Infinity;
  let lastLowerGenIdx = -1;
  let potentialLowerGenPower = 0;
  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    if (owned <= 0 || autoplay.activeBuildings[id] !== true || !isBuildingUnlocked(state, id)) {
      continue;
    }
    if ((def.energyConsumption ?? 0) > 0 && firstConsumerIdx === Infinity) {
      firstConsumerIdx = i;
    }
    const perUnitPower = getBuildingEnergyProduction(state, id);
    if (perUnitPower > 0 && i > firstConsumerIdx) {
      lastLowerGenIdx = i;
      potentialLowerGenPower = roundResource(potentialLowerGenPower + owned * perUnitPower);
    }
  }

  const runToggleablePass = (extraPowerCredit) => {
    const runningRates = { ...baseRatesSource };
    const targets = {};
    let runningEnergySupply = baseEnergySupply;
    let runningEnergyDemand = baseEnergyDemand;
    let runningEnergyNet = roundResource(runningEnergySupply - runningEnergyDemand);
    let actualLowerGenSupply = 0;

    for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
      const id = TOGGLEABLE_BUILDING_IDS[i];
      const def = BUILDINGS[id];
      const owned = Math.max(0, state.buildings?.[id] ?? 0);
      if (owned <= 0) {
        targets[id] = 0;
        continue;
      }
      const current = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
      let nextActive = current;
      const perUnitPower = getBuildingEnergyProduction(state, id);
      let roomChecked = false;
      let hasRoom = false;

      if (autoplay.activeBuildings[id] === true && isBuildingUnlocked(state, id)) {
        hasRoom = hasBuildingOutputRoom(state, id, {
          caps,
          baseRates: runningRates,
          buildingProd: buildingProdCache,
        });
        roomChecked = true;
        if (hasRoom) {
          const capFrac = def.autoplayInputCapFraction ?? 1;
          let safeUnits = getMaxSustainableActiveBuildings(state, id, runningRates, capFrac);
          if (perUnitPower > 0) {
            if (runningEnergyNet < -EPSILON) {
              const maxUnits = getMaxSustainableActiveBuildings(state, id, runningRates, 1);
              const neededUnits = Math.ceil((-runningEnergyNet - EPSILON) / perUnitPower);
              safeUnits = Math.min(maxUnits, Math.max(safeUnits, neededUnits));
            }
          } else if ((def.energyConsumption ?? 0) > 0) {
            const effectiveEnergyBudget =
              i < lastLowerGenIdx
                ? roundResource(runningEnergyNet + extraPowerCredit)
                : runningEnergyNet;
            const maxByPower =
              effectiveEnergyBudget < -EPSILON
                ? 0
                : Math.floor((effectiveEnergyBudget + EPSILON) / def.energyConsumption);
            safeUnits = Math.min(safeUnits, maxByPower);
          }
          nextActive = safeUnits;
        }
      }

      targets[id] = nextActive;
      if (nextActive > 0) {
        if (perUnitPower > 0) {
          const addedPower = nextActive * perUnitPower;
          runningEnergySupply = roundResource(runningEnergySupply + addedPower);
          if (i > firstConsumerIdx) {
            actualLowerGenSupply = roundResource(actualLowerGenSupply + addedPower);
          }
        }
        if ((def.energyConsumption ?? 0) > 0) {
          runningEnergyDemand = roundResource(
            runningEnergyDemand + nextActive * def.energyConsumption,
          );
        }
        runningEnergyNet = roundResource(runningEnergySupply - runningEnergyDemand);
      }
      const effectiveSupply =
        i < lastLowerGenIdx
          ? roundResource(runningEnergySupply + extraPowerCredit)
          : runningEnergySupply;
      const energyEfficiency =
        runningEnergyDemand > 0 && effectiveSupply < runningEnergyDemand - EPSILON
          ? roundResource(clamp(effectiveSupply / runningEnergyDemand, BROWNOUT_MIN_EFFICIENCY, 1))
          : 1;
      if (
        nextActive > 0 &&
        (roomChecked
          ? hasRoom
          : hasBuildingOutputRoom(state, id, {
              caps,
              baseRates: runningRates,
              buildingProd: buildingProdCache,
            }))
      ) {
        const effectiveActive = isConverterStarving(state, def, nextActive, runningRates)
          ? Math.min(nextActive, getMaxSustainableActiveBuildings(state, id, runningRates))
          : nextActive;
        if (effectiveActive > 0) {
          applyConverterRates(
            runningRates,
            def,
            effectiveActive,
            multipliers,
            buildingProdCache?.[id] ?? getBuildingProductionPerSecond(state, id),
            energyEfficiency,
          );
        }
      }
    }

    return { targets, actualLowerGenSupply, finalEnergyNet: runningEnergyNet };
  };

  if (potentialLowerGenPower <= EPSILON) {
    return runToggleablePass(0).targets;
  }

  const pass1 = runToggleablePass(potentialLowerGenPower);
  if (
    pass1.actualLowerGenSupply < potentialLowerGenPower - EPSILON ||
    pass1.finalEnergyNet < -EPSILON
  ) {
    const pass2 = runToggleablePass(pass1.actualLowerGenSupply);
    if (pass2.actualLowerGenSupply < pass1.actualLowerGenSupply - EPSILON) {
      return runToggleablePass(pass2.actualLowerGenSupply).targets;
    }
    return pass2.targets;
  }
  return pass1.targets;
}

export function needsAutoplayActiveBuildingRebalance(state, autoplay, derived = null) {
  const targets = computeAutoplayActiveBuildingTargets(state, autoplay, derived);
  if (!targets) return false;

  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const current = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (current !== (targets[id] ?? 0)) {
      return true;
    }
  }
  return false;
}

export function runAutoplayActiveBuildings(next, autoplay, events, derived = null) {
  const targets = computeAutoplayActiveBuildingTargets(next, autoplay, derived);
  if (!targets) {
    return false;
  }

  let changed = false;
  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const owned = Math.max(0, next.buildings?.[id] ?? 0);
    const before = clamp(next.activeBuildings?.[id] ?? 0, 0, owned);
    const after = targets[id] ?? 0;
    const delta = after - before;
    if (delta !== 0) {
      next.activeBuildings[id] = after;
      changed = true;
      events.push({
        type: 'BUILDING_TOGGLED',
        buildingId: id,
        delta,
        active: after,
        owned,
        source: 'autoplay',
      });
    }
  }
  return changed;
}

function hasAnyActiveToggleableBuilding(state) {
  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    if (owned > 0 && (state.activeBuildings?.[id] ?? 0) > 0) {
      return true;
    }
  }
  return false;
}

export function hasStarvingActiveBuilding(state, derived = null) {
  if (
    TOGGLEABLE_BUILDING_IDS.length === 0 ||
    derived?.anyActiveToggleable === false ||
    !hasAnyActiveToggleableBuilding(state)
  ) {
    return false;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const energy = derived?.energy ?? getEnergyContext(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state, { energy });
  const baseRatesSource =
    derived?.baseRates ?? getBaseResourceRates(state, { energy, multipliers });
  const buildingProdCache = derived?.buildingProd ?? null;
  const runningRates = { ...baseRatesSource };

  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (
      !hasBuildingOutputRoom(state, id, {
        caps,
        baseRates: runningRates,
        buildingProd: buildingProdCache,
      })
    ) {
      continue;
    }

    if (isConverterStarving(state, def, active, runningRates)) {
      return true;
    }
    applyConverterRates(
      runningRates,
      def,
      active,
      multipliers,
      buildingProdCache?.[id] ?? getBuildingProductionPerSecond(state, id),
      energy.efficiency,
    );
  }

  return false;
}

export function resolveStarvingBuildings(next, events, derived = null) {
  if (
    TOGGLEABLE_BUILDING_IDS.length === 0 ||
    derived?.anyActiveToggleable === false ||
    !hasAnyActiveToggleableBuilding(next)
  ) {
    return false;
  }

  const caps = derived?.caps ?? getResourceCaps(next);
  const energy = derived?.energy ?? getEnergyContext(next);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(next, { energy });
  const buildingProdCache = derived?.buildingProd ?? null;
  const runningRates = derived?.baseRates
    ? { ...derived.baseRates }
    : getBaseResourceRates(next, { energy, multipliers });
  let starved = false;

  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const def = BUILDINGS[id];
    const owned = Math.max(0, next.buildings?.[id] ?? 0);
    const active = clamp(next.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (
      !hasBuildingOutputRoom(next, id, {
        caps,
        baseRates: runningRates,
        buildingProd: buildingProdCache,
      })
    ) {
      continue;
    }

    let nextActive = active;
    if (isConverterStarving(next, def, active, runningRates)) {
      nextActive = Math.min(active, getMaxSustainableActiveBuildings(next, id, runningRates));
      next.activeBuildings[id] = nextActive;
      starved = true;
      events.push({
        type: 'BUILDING_TOGGLED',
        buildingId: id,
        delta: nextActive - active,
        active: nextActive,
        owned,
        reason: 'starved',
        source: 'player',
      });
    }

    if (nextActive > 0) {
      applyConverterRates(
        runningRates,
        def,
        nextActive,
        multipliers,
        buildingProdCache?.[id] ?? getBuildingProductionPerSecond(next, id),
        energy.efficiency,
      );
    }
  }

  return starved;
}

export function hasImmediateAutoplayAction(state, autoplay, derived = null) {
  if (derived?.anyActiveToggleable !== false && hasStarvingActiveBuilding(state, derived)) {
    return true;
  }

  if (!autoplay || typeof autoplay !== 'object') {
    return false;
  }

  if (autoplay.technologies && typeof autoplay.technologies === 'object') {
    const techList = derived?.pendingAutoTechs ?? TECH_IDS;
    for (let i = 0; i < techList.length; i += 1) {
      const techId = techList[i];
      if (autoplay.technologies[techId] === true && canResearchTech(state, techId)) {
        return true;
      }
    }
  }

  if (autoplay.spaceMissions && typeof autoplay.spaceMissions === 'object') {
    const missionList = derived?.pendingAutoSpaceMissions ?? SPACE_MISSION_IDS;
    for (let i = 0; i < missionList.length; i += 1) {
      const missionId = missionList[i];
      if (autoplay.spaceMissions[missionId] === true && canLaunchSpaceMission(state, missionId)) {
        return true;
      }
    }
  }

  if (autoplay.upgrades && typeof autoplay.upgrades === 'object') {
    const upgradeList = derived?.pendingAutoUpgrades ?? UPGRADE_IDS;
    for (let i = 0; i < upgradeList.length; i += 1) {
      const upgradeId = upgradeList[i];
      if (autoplay.upgrades[upgradeId] === true && canBuyUpgrade(state, upgradeId)) {
        return true;
      }
    }
  }

  if (autoplay.doctrines && typeof autoplay.doctrines === 'object') {
    const doctrineList = derived?.pendingAutoDoctrines ?? DOCTRINE_IDS;
    for (let i = 0; i < doctrineList.length; i += 1) {
      const doctrineId = doctrineList[i];
      if (autoplay.doctrines[doctrineId] === true && canAdoptDoctrine(state, doctrineId)) {
        return true;
      }
    }
  }

  if (autoplay.diplomacy && typeof autoplay.diplomacy === 'object') {
    const polityList = derived?.pendingAutoPolities ?? POLITY_IDS;
    for (let i = 0; i < polityList.length; i += 1) {
      const polityId = polityList[i];
      if (autoplay.diplomacy[polityId] === true && canDiscoverPolity(state, polityId)) {
        return true;
      }
    }
  }

  if (autoplay.buildings && typeof autoplay.buildings === 'object') {
    const buildingList = derived?.enabledAutoBuildings ?? BUILDING_IDS;
    const prefilteredBuildings = derived?.enabledAutoBuildings != null;
    const costEntriesMap = derived?.buildingCostEntries ?? null;
    for (let i = 0; i < buildingList.length; i += 1) {
      const buildingId = buildingList[i];
      if (!prefilteredBuildings && autoplay.buildings[buildingId] !== true) continue;
      if (!prefilteredBuildings && isBuildingAtCapacity(state, buildingId)) continue;
      if (
        (!prefilteredBuildings || RESOURCE_GATED_BUILDING_SET.has(buildingId)) &&
        !isBuildingUnlocked(state, buildingId)
      ) {
        continue;
      }
      const affordable = costEntriesMap
        ? canAffordEntries(state, costEntriesMap[buildingId])
        : canAfford(
            state,
            derived?.buildingCosts?.[buildingId] ??
              getBuildingCost(buildingId, state.buildings?.[buildingId] ?? 0, state),
          );
      if (
        affordable &&
        !wouldBuildingMakeRateNegative(state, buildingId, autoplay, derived) &&
        !wouldBuildingCauseBrownout(state, buildingId, autoplay, derived)
      ) {
        return true;
      }
    }
  }

  if (autoplay.embassies && typeof autoplay.embassies === 'object') {
    const embassyList = derived?.enabledAutoEmbassies ?? POLITY_IDS;
    const prefilteredEmbassies = derived?.enabledAutoEmbassies != null;
    const embassyEntriesMap = derived?.embassyCostEntries ?? null;
    for (let i = 0; i < embassyList.length; i += 1) {
      const polityId = embassyList[i];
      if (!prefilteredEmbassies && autoplay.embassies[polityId] !== true) continue;
      if (prefilteredEmbassies && embassyEntriesMap) {
        if (canAffordEntries(state, embassyEntriesMap[polityId])) {
          return true;
        }
      } else if (canBuildEmbassy(state, polityId)) {
        return true;
      }
    }
  }

  if (
    derived?.hasAutoJobs !== false &&
    derived?.jobsBalanced !== true &&
    needsAutoplayJobRebalance(state, autoplay, derived)
  ) {
    return true;
  }

  if (
    derived?.hasAutoActiveBuildings !== false &&
    derived?.activeBuildingsBalanced !== true &&
    needsAutoplayActiveBuildingRebalance(state, autoplay, derived)
  ) {
    return true;
  }

  if (autoplay.trades && typeof autoplay.trades === 'object') {
    const tradeList = derived?.enabledAutoTrades ?? AUTOPLAY_POLITY_IDS;
    if (tradeList.length > 0) {
      let tradeCheckDerived = derived?.tradeDerived ?? null;
      if (!tradeCheckDerived) {
        const tradeCaps = derived?.caps ?? getResourceCaps(state);
        const baseReserves =
          derived?.baseReserves ??
          derived?.reserves ??
          getAutoplayRecipeInputReserves(state, tradeCaps, derived);
        const tradeReserves = derived?.recipeReserves ?? derived?.reserves ?? baseReserves;
        tradeCheckDerived = {
          caps: tradeCaps,
          reserves: tradeReserves,
          baseReserves,
          autoplay,
          polityTradeYields: derived?.polityTradeYields ?? null,
          tradeThresholds: derived?.tradeThresholds ?? null,
          tradeThresholdEntries: derived?.tradeThresholdEntries ?? null,
          prefilteredTrades: derived?.enabledAutoTrades != null,
        };
      }
      for (let i = 0; i < tradeList.length; i += 1) {
        const polityId = tradeList[i];
        if (autoplay.trades[polityId] === true && canAutoplayTradePolity(state, polityId, tradeCheckDerived)) {
          return true;
        }
      }
    }
  }

  if (autoplay.recipes && typeof autoplay.recipes === 'object') {
    const recipeList = derived?.enabledAutoRecipes ?? AUTOPLAY_RECIPE_IDS;
    if (recipeList.length > 0) {
      let recipeCheckDerived = derived?.recipeDerived ?? null;
      if (!recipeCheckDerived) {
        const recipeCaps = derived?.caps ?? getResourceCaps(state);
        const baseRecipeReserves =
          derived?.reserves ?? getAutoplayRecipeInputReserves(state, recipeCaps, derived);
        const recipeReserves = derived?.recipeReserves ?? baseRecipeReserves;
        const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
        recipeCheckDerived = {
          caps: recipeCaps,
          reserves: recipeReserves,
          baseReserves: baseRecipeReserves,
          unlockReserves: derived?.unlockReserves ?? getAutoplayUnlockReserves(state, recipeCaps),
          craftMultiplier,
          autoplay,
          recipeInputs: derived?.recipeInputs ?? null,
          recipeInputEntries: derived?.recipeInputEntries ?? null,
          recipeOutputs: derived?.recipeOutputs ?? null,
          recipeThresholds: derived?.recipeThresholds ?? null,
          recipeThresholdEntries: derived?.recipeThresholdEntries ?? null,
          polityTradeYields: derived?.polityTradeYields ?? null,
          tradeThresholds: derived?.tradeThresholds ?? null,
          prefilteredRecipes: derived?.enabledAutoRecipes != null,
        };
      }
      for (let i = 0; i < recipeList.length; i += 1) {
        const recipeId = recipeList[i];
        if (
          autoplay.recipes[recipeId] === true &&
          canAutoplayCraftRecipe(state, recipeId, recipeCheckDerived)
        ) {
          return true;
        }
      }
    }
  }

  if (autoplay.expeditions && typeof autoplay.expeditions === 'object') {
    const expList = derived?.enabledAutoExpeditions ?? EXPEDITION_IDS;
    if (expList.length > 0) {
      const prefilteredExps = derived?.enabledAutoExpeditions != null;
      const expCaps = derived?.caps ?? getResourceCaps(state);
      let expDerived = derived?.expDerived ?? null;
      for (let i = 0; i < expList.length; i += 1) {
        const expeditionId = expList[i];
        if (
          (!prefilteredExps && autoplay.expeditions[expeditionId] !== true) ||
          ((!prefilteredExps || RESOURCE_GATED_EXPEDITION_SET.has(expeditionId)) &&
            !isExpeditionUnlocked(state, expeditionId))
        ) {
          continue;
        }
        const def = EXPEDITIONS[expeditionId];
        if (def?.reserveSafe === true) {
          if (!expDerived) {
            const baseReserves =
              derived?.reserves ?? getAutoplayRecipeInputReserves(state, expCaps, derived);
            const unlockReserves =
              derived?.unlockReserves ?? getAutoplayUnlockReserves(state, expCaps);
            const festivalThreshold = derived?.festivalThreshold ?? null;
            const recipeReserves =
              derived?.recipeReserves ??
              applyPendingFestivalReserve(state, autoplay, expCaps, baseReserves, festivalThreshold);
            expDerived = {
              caps: expCaps,
              reserves: recipeReserves,
              baseReserves,
              unlockReserves,
              festivalThreshold,
              expeditionThresholds: derived?.expeditionThresholds ?? null,
              autoplay,
            };
          }
          if (getAutoplayExpeditionLaunchCount(state, expeditionId, expDerived) > 0) {
            return true;
          }
        } else if (
          canAfford(state, def.cost) &&
          hasExpeditionOutputRoom(state, expeditionId, { caps: expCaps })
        ) {
          return true;
        }
      }
    }
  }

  if (
    autoplay.civic?.holdFestival === true &&
    derived?.hasAutoFestival !== false &&
    canAutoplayHoldFestival(state, derived)
  ) {
    return true;
  }

  if (
    autoplay.civic?.consecrateFaith === true &&
    derived?.hasAutoConsecrateFaith !== false &&
    canAutoplayConsecrateFaith(state, derived)
  ) {
    return true;
  }

  return false;
}

export { EXPEDITION_COST_ENTRIES };
