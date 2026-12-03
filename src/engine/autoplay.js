import {
  BUILDINGS,
  EXPEDITIONS,
  JOBS,
  RECIPES,
  TECHNOLOGIES,
  UPGRADES,
} from './definitions.js';
import {
  applyConverterRates,
  canAfford,
  canBuyUpgrade,
  canResearchTech,
  getBaseResourceRates,
  getBuildingCost,
  getBuildingProductionPerSecond,
  getCraftMultiplier,
  getJobMultipliers,
  getMaxSustainableActiveBuildings,
  getMorale,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  isBuildingUnlocked,
  isConverterStarving,
  isExpeditionUnlocked,
  isJobUnlocked,
  isRecipeUnlocked,
  isTechResearched,
  isTechUnlocked,
  isUpgradePurchased,
  isUpgradeUnlocked,
} from './derived.js';
import { EPSILON, clamp, roundResource } from './math.js';
import {
  AUTOPLAY_RECIPE_IDS,
  BUILDING_IDS,
  EXPEDITION_COST_ENTRIES,
  EXPEDITION_IDS,
  HIGHER_PRIORITY_SHARED_INPUT_RECIPES,
  JOB_IDS,
  LUXURY_RESOURCES,
  RECIPE_IDS,
  RESOURCE_ENTRIES,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_EXPEDITION_SET,
  TECH_COST_ENTRIES,
  TECH_ENTRIES,
  TECH_IDS,
  TOGGLEABLE_BUILDING_IDS,
  TOGGLEABLE_BUILDINGS,
  UPGRADE_COST_ENTRIES,
  UPGRADE_ENTRIES,
  UPGRADE_IDS,
} from './registries.js';

/**
 * Compute all autoplay input reserves in a single pass across unlocked buildings,
 * technologies, upgrades, and active luxuries so auto-crafting never starves consumers.
 */
export function getAutoplayRecipeInputReserves(state, caps = null, derived = null) {
  const resolvedCaps = caps ?? derived?.caps ?? getResourceCaps(state);
  const reserves = {};

  for (let i = 0; i < BUILDING_IDS.length; i += 1) {
    const buildingId = BUILDING_IDS[i];
    if (!isBuildingUnlocked(state, buildingId)) continue;
    const owned = state.buildings?.[buildingId] ?? 0;
    const cost =
      derived?.buildingCosts?.[buildingId] ?? getBuildingCost(buildingId, owned, state);
    for (const resourceId in cost) {
      const required = cost[resourceId];
      const cap = resolvedCaps[resourceId] ?? Infinity;
      if (
        required > (reserves[resourceId] ?? 0) &&
        (!Number.isFinite(cap) || required <= cap + EPSILON)
      ) {
        reserves[resourceId] = required;
      }
    }
  }

  for (let i = 0; i < TECH_ENTRIES.length; i += 1) {
    const [techId] = TECH_ENTRIES[i];
    if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
    const costEntries = TECH_COST_ENTRIES[techId];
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

  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    if ((reserves[id] ?? 0) < 1) {
      reserves[id] = 1;
    }
  }

  return reserves;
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
  const resolvedReserves = reserves ?? derived?.reserves ?? getAutoplayRecipeInputReserves(state, resolvedCaps);
  const inputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
  const thresholds = {};
  for (const resourceId in inputs) {
    const inputCost = inputs[resourceId];
    const cap = resolvedCaps[resourceId] ?? Infinity;
    const reserve = resolvedReserves[resourceId] ?? 0;
    const rawThreshold = roundResource(inputCost + reserve);
    thresholds[resourceId] = Number.isFinite(cap) ? Math.min(cap, rawThreshold) : rawThreshold;
  }
  return thresholds;
}

export function buildRecipeThresholds(caps, reserves, recipeInputs) {
  const thresholds = {};
  for (let i = 0; i < RECIPE_IDS.length; i += 1) {
    const recipeId = RECIPE_IDS[i];
    const inputs = recipeInputs[recipeId];
    const map = {};
    for (const resourceId in inputs) {
      const inputCost = inputs[resourceId];
      const cap = caps[resourceId] ?? Infinity;
      const reserve = reserves?.[resourceId] ?? 0;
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
  const higherIds = HIGHER_PRIORITY_SHARED_INPUT_RECIPES[recipeId];
  if (!higherIds || higherIds.length === 0) {
    return false;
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
      return true;
    }
  }

  return false;
}

/**
 * Check whether `recipeId` is eligible to craft under autoplay's consumer-aware reserve policy.
 */
export function canAutoplayCraftRecipe(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe || !isRecipeUnlocked(state, recipeId)) return false;
  const caps = derived?.caps ?? getResourceCaps(state);
  if (!hasRecipeOutputRoom(state, recipeId, derived ?? { caps })) return false;
  const rawInputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
  if (!canAfford(state, rawInputs)) return false;
  const threshold =
    derived?.recipeThresholds?.[recipeId] ??
    getAutoplayRecipeThresholdCost(state, recipeId, caps, derived?.reserves, derived);
  if (!canAfford(state, threshold)) {
    return false;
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
  return { buildings, activeBuildings, recipes, jobs, technologies, upgrades, expeditions };
}

/**
 * Summarize enabled autoplay flags across all buildings, active buildings,
 * recipes, jobs, technologies, upgrades, and expeditions.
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

  return {
    total,
    enabled,
    anyEnabled: enabled > 0,
    allEnabled: total > 0 && enabled === total,
    partial: enabled > 0 && enabled < total,
  };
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

  const targetJobs = computeAutoplayJobTargets(afterState, autoplay);
  if (targetJobs) {
    afterState.jobs = targetJobs;
  }
  const targetActive = computeAutoplayActiveBuildingTargets(afterState, autoplay, {
    caps: derived?.caps,
    multipliers: derived?.multipliers,
    buildingProd: derived?.buildingProd,
  });
  if (targetActive) {
    afterState.activeBuildings = targetActive;
  }

  const afterRates = getResourceRates(afterState, {
    caps: derived?.caps,
    multipliers: derived?.multipliers,
    buildingProd: derived?.buildingProd,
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
export function computeAutoplayJobTargets(state, autoplay) {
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

  let totalPool = 0;
  let totalPop = 0;
  for (let i = 0; i < BUILDING_IDS.length; i += 1) {
    const bId = BUILDING_IDS[i];
    const housing = BUILDINGS[bId].housing;
    if (housing > 0) {
      totalPop += (state.buildings?.[bId] ?? 0) * housing;
    }
  }
  let assigned = 0;
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    assigned += targetJobs[JOB_IDS[i]];
  }
  totalPool = Math.max(0, totalPop - assigned);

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
    const baseFoodRate = getResourceRates(draft).food ?? 0;
    if (baseFoodRate < -EPSILON) {
      const farmerMult = getJobMultipliers(draft).farmer ?? 1;
      const farmerOutput =
        (JOBS.farmer.productionPerSecond.food ?? 0) *
        farmerMult *
        getMorale(draft) *
        (getResourceMultipliers(draft).food ?? 1);
      if (farmerOutput > EPSILON) {
        minFarmers = Math.min(totalPool, Math.max(0, Math.ceil((-baseFoodRate - EPSILON) / farmerOutput)));
        targetJobs.farmer = minFarmers;
        while (minFarmers < totalPool && (getResourceRates(draft).food ?? 0) < -EPSILON) {
          minFarmers += 1;
          targetJobs.farmer = minFarmers;
        }
        while (minFarmers > 0) {
          targetJobs.farmer = minFarmers - 1;
          if ((getResourceRates(draft).food ?? 0) >= -EPSILON) {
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

export function needsAutoplayJobRebalance(state, autoplay) {
  const targetJobs = computeAutoplayJobTargets(state, autoplay);
  if (!targetJobs) return false;

  for (let i = 0; i < JOB_IDS.length; i += 1) {
    const jobId = JOB_IDS[i];
    if ((state.jobs?.[jobId] ?? 0) !== (targetJobs[jobId] ?? 0)) {
      return true;
    }
  }
  return false;
}

export function runAutoplayJobs(next, autoplay, events) {
  const targetJobs = computeAutoplayJobTargets(next, autoplay);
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
  const runningRates = { ...baseRatesSource };
  const targets = {};

  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const current = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    let nextActive = current;

    if (autoplay.activeBuildings[id] === true && isBuildingUnlocked(state, id)) {
      if (
        hasBuildingOutputRoom(state, id, {
          caps,
          baseRates: runningRates,
          buildingProd: buildingProdCache,
        })
      ) {
        nextActive = getMaxSustainableActiveBuildings(state, id, runningRates);
      }
    }

    targets[id] = nextActive;
    if (
      nextActive > 0 &&
      hasBuildingOutputRoom(state, id, {
        caps,
        baseRates: runningRates,
        buildingProd: buildingProdCache,
      })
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
        );
      }
    }
  }

  return targets;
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
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const baseRatesSource = derived?.baseRates ?? getBaseResourceRates(state, { multipliers });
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
  const multipliers = derived?.multipliers ?? getResourceMultipliers(next);
  const buildingProdCache = derived?.buildingProd ?? null;
  const runningRates = derived?.baseRates
    ? { ...derived.baseRates }
    : getBaseResourceRates(next, { multipliers });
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

  if (autoplay.upgrades && typeof autoplay.upgrades === 'object') {
    const upgradeList = derived?.pendingAutoUpgrades ?? UPGRADE_IDS;
    for (let i = 0; i < upgradeList.length; i += 1) {
      const upgradeId = upgradeList[i];
      if (autoplay.upgrades[upgradeId] === true && canBuyUpgrade(state, upgradeId)) {
        return true;
      }
    }
  }

  if (autoplay.buildings && typeof autoplay.buildings === 'object') {
    const buildingList = derived?.enabledAutoBuildings ?? BUILDING_IDS;
    const prefilteredBuildings = derived?.enabledAutoBuildings != null;
    for (let i = 0; i < buildingList.length; i += 1) {
      const buildingId = buildingList[i];
      if (autoplay.buildings[buildingId] !== true) continue;
      if (
        (!prefilteredBuildings || RESOURCE_GATED_BUILDING_SET.has(buildingId)) &&
        !isBuildingUnlocked(state, buildingId)
      ) {
        continue;
      }
      const owned = state.buildings?.[buildingId] ?? 0;
      const cost =
        derived?.buildingCosts?.[buildingId] ?? getBuildingCost(buildingId, owned, state);
      if (
        canAfford(state, cost) &&
        !wouldBuildingMakeRateNegative(state, buildingId, autoplay, derived)
      ) {
        return true;
      }
    }
  }

  if (
    derived?.hasAutoJobs !== false &&
    derived?.jobsBalanced !== true &&
    needsAutoplayJobRebalance(state, autoplay)
  ) {
    return true;
  }

  if (
    derived?.hasAutoActiveBuildings !== false &&
    needsAutoplayActiveBuildingRebalance(state, autoplay, derived)
  ) {
    return true;
  }

  if (autoplay.recipes && typeof autoplay.recipes === 'object') {
    const recipeList = derived?.enabledAutoRecipes ?? AUTOPLAY_RECIPE_IDS;
    const recipeCaps = derived?.caps ?? getResourceCaps(state);
    const recipeReserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, recipeCaps, derived);
    const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
    const recipeInputs = derived?.recipeInputs ?? null;
    const recipeOutputs = derived?.recipeOutputs ?? null;
    const recipeThresholds = derived?.recipeThresholds ?? null;
    for (let i = 0; i < recipeList.length; i += 1) {
      const recipeId = recipeList[i];
      if (
        autoplay.recipes[recipeId] === true &&
        canAutoplayCraftRecipe(state, recipeId, {
          caps: recipeCaps,
          reserves: recipeReserves,
          craftMultiplier,
          autoplay,
          recipeInputs,
          recipeOutputs,
          recipeThresholds,
        })
      ) {
        return true;
      }
    }
  }

  if (autoplay.expeditions && typeof autoplay.expeditions === 'object') {
    const expList = derived?.enabledAutoExpeditions ?? EXPEDITION_IDS;
    const prefilteredExps = derived?.enabledAutoExpeditions != null;
    const expCaps = derived?.caps ?? getResourceCaps(state);
    for (let i = 0; i < expList.length; i += 1) {
      const expeditionId = expList[i];
      if (
        autoplay.expeditions[expeditionId] === true &&
        (!prefilteredExps || RESOURCE_GATED_EXPEDITION_SET.has(expeditionId)
          ? isExpeditionUnlocked(state, expeditionId)
          : true) &&
        canAfford(state, EXPEDITIONS[expeditionId].cost) &&
        hasExpeditionOutputRoom(state, expeditionId, { caps: expCaps })
      ) {
        return true;
      }
    }
  }

  return false;
}

export { EXPEDITION_COST_ENTRIES };
