import {
  BASE_MORALE,
  BUILDINGS,
  DAYS_PER_SEASON,
  DAYS_PER_YEAR,
  EXPEDITIONS,
  FOOD_UPKEEP_REDUCTION_SOFT_CAP,
  JOBS,
  RECIPES,
  RESOURCES,
  SEASONS,
  SECONDS_PER_GAME_DAY,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  TECHNOLOGIES,
  TICKS_PER_SECOND,
} from './definitions.js';

const RESOURCE_PRECISION = 1e6;
const LARGE_RESOURCE_PRECISION = 1e3;
const LARGE_RESOURCE_THRESHOLD = 1e9;
const EPSILON = 1e-9;
const MAX_FAST_FORWARD_ITERATIONS = 50_000;

const TOGGLEABLE_BUILDINGS = Object.fromEntries(
  Object.entries(BUILDINGS).filter(([, def]) => def.toggleable === true),
);
const TOGGLEABLE_BUILDING_IDS = Object.keys(TOGGLEABLE_BUILDINGS);

function roundResource(value) {
  if (!Number.isFinite(value)) return value;
  if (Math.abs(value) >= LARGE_RESOURCE_THRESHOLD) {
    return Math.round(value * LARGE_RESOURCE_PRECISION) / LARGE_RESOURCE_PRECISION;
  }
  return Math.round(value * RESOURCE_PRECISION) / RESOURCE_PRECISION;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Create a fresh, JSON-serializable initial GameState.
 */
export function createInitialState() {
  const resources = {};
  for (const [id, def] of Object.entries(RESOURCES)) {
    resources[id] = def.initialAmount ?? 0;
  }

  const buildings = {};
  const activeBuildings = {};
  for (const [id, def] of Object.entries(BUILDINGS)) {
    buildings[id] = 0;
    if (def.toggleable === true) {
      activeBuildings[id] = 0;
    }
  }

  const jobs = {};
  for (const id of Object.keys(JOBS)) {
    jobs[id] = 0;
  }

  const technologies = {};
  for (const id of Object.keys(TECHNOLOGIES)) {
    technologies[id] = false;
  }

  return {
    version: 1,
    tick: 0,
    resources,
    buildings,
    activeBuildings,
    jobs,
    technologies,
  };
}

/**
 * Derive deterministic elapsed simulation time and in-game calendar date from `state.tick`.
 */
export function getGameClock(state) {
  const rawTick = state?.tick;
  const tick =
    typeof rawTick === 'number' && Number.isFinite(rawTick) && rawTick >= 0
      ? Math.floor(rawTick)
      : 0;
  const elapsedSeconds = tick / TICKS_PER_SECOND;
  const totalDays = Math.floor(elapsedSeconds / SECONDS_PER_GAME_DAY);
  const year = Math.floor(totalDays / DAYS_PER_YEAR) + 1;
  const dayOfYear = totalDays % DAYS_PER_YEAR;
  const seasonIndex = Math.floor(dayOfYear / DAYS_PER_SEASON);
  const season = SEASONS[seasonIndex];
  const dayOfSeason = (dayOfYear % DAYS_PER_SEASON) + 1;

  return {
    tick,
    elapsedSeconds,
    totalDays,
    year,
    seasonId: season.id,
    seasonName: season.name,
    seasonShortName: season.shortName,
    dayOfSeason,
    dayOfYear: dayOfYear + 1,
  };
}

/**
 * Check whether all building, technology, resource, and alternative requirements in `requires` are met.
 */
export function isRequirementMet(state, requires) {
  if (!requires) {
    return true;
  }

  if (requires.buildings) {
    for (const buildingId in requires.buildings) {
      if ((state.buildings?.[buildingId] ?? 0) < requires.buildings[buildingId]) {
        return false;
      }
    }
  }

  if (requires.technologies) {
    for (let i = 0; i < requires.technologies.length; i += 1) {
      if (state.technologies?.[requires.technologies[i]] !== true) {
        return false;
      }
    }
  }

  if (requires.resources) {
    for (const resourceId in requires.resources) {
      if ((state.resources?.[resourceId] ?? 0) + EPSILON < requires.resources[resourceId]) {
        return false;
      }
    }
  }

  if (Array.isArray(requires.any) && requires.any.length > 0) {
    let matched = false;
    for (let i = 0; i < requires.any.length; i += 1) {
      if (isRequirementMet(state, requires.any[i])) {
        matched = true;
        break;
      }
    }
    if (!matched) {
      return false;
    }
  }

  return true;
}

/**
 * Check whether `buildingId` is unlocked in the given state.
 */
export function isBuildingUnlocked(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) return false;
  return isRequirementMet(state, building.requires);
}

/**
 * Check whether `jobId` is unlocked in the given state.
 */
export function isJobUnlocked(state, jobId) {
  const job = JOBS[jobId];
  if (!job) return false;
  return isRequirementMet(state, job.requires);
}

/**
 * Check whether `techId` has already been researched.
 */
export function isTechResearched(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return false;
  return state.technologies?.[techId] === true;
}

/**
 * Check whether `techId` has met its unlock prerequisites.
 */
export function isTechUnlocked(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return false;
  return isRequirementMet(state, tech.requires);
}

/**
 * Check whether `techId` is unlocked, not yet researched, and affordable.
 */
export function canResearchTech(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return false;
  return !isTechResearched(state, techId) && isTechUnlocked(state, techId) && canAfford(state, tech.cost);
}

/**
 * Compute total settlement population granted by housing buildings.
 */
export function getPopulation(state) {
  let total = 0;
  for (const [buildingId, def] of Object.entries(BUILDINGS)) {
    const housing = def.housing ?? 0;
    if (housing > 0) {
      total += (state.buildings?.[buildingId] ?? 0) * housing;
    }
  }
  return total;
}

/**
 * Compute total number of settlers currently assigned to jobs.
 */
export function getAssignedWorkers(state) {
  let assigned = 0;
  for (const jobId of Object.keys(JOBS)) {
    assigned += state.jobs?.[jobId] ?? 0;
  }
  return assigned;
}

/**
 * Compute number of unassigned settlers available for job assignment.
 */
export function getIdleSettlers(state) {
  return Math.max(0, getPopulation(state) - getAssignedWorkers(state));
}

/**
 * Compute the scaled resource cost for the next unit of a building.
 */
export function getBuildingCost(buildingId, count) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Invalid building count for ${buildingId}: ${count}`);
  }

  const cost = {};
  const multiplier = Math.pow(building.costRatio, count);
  for (const [resourceId, baseAmount] of Object.entries(building.baseCost)) {
    cost[resourceId] = Math.ceil(baseAmount * multiplier);
  }
  return cost;
}

/**
 * Compute storage caps for all defined resources.
 */
export function getResourceCaps(state) {
  const caps = {};
  for (const [id, def] of Object.entries(RESOURCES)) {
    caps[id] = def.baseCap === null || def.baseCap === undefined ? Infinity : def.baseCap;
  }

  for (const [buildingId, def] of Object.entries(BUILDINGS)) {
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;

    for (const [resourceId, bonus] of Object.entries(def.storageBonus ?? {})) {
      if (Number.isFinite(caps[resourceId])) {
        caps[resourceId] = roundResource(caps[resourceId] + count * bonus);
      }
    }
  }

  return caps;
}

/**
 * Return active luxury resource definitions currently stocked in `state`.
 */
export function getActiveLuxuries(state) {
  const active = [];
  for (const [id, def] of Object.entries(RESOURCES)) {
    if (def.luxury === true && (state.resources?.[id] ?? 0) > EPSILON) {
      active.push(def);
    }
  }
  return active;
}

/**
 * Compute current settlement morale multiplier from base morale and stocked luxuries.
 */
export function getMorale(state) {
  let morale = BASE_MORALE;
  for (const def of getActiveLuxuries(state)) {
    morale += def.moraleBonus ?? 0;
  }
  return roundResource(morale);
}

/**
 * Compute additive production multipliers for all defined resources.
 */
export function getResourceMultipliers(state) {
  const multipliers = {};
  for (const id of Object.keys(RESOURCES)) {
    multipliers[id] = 1;
  }

  for (const [buildingId, def] of Object.entries(BUILDINGS)) {
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;

    for (const [resourceId, bonus] of Object.entries(def.productionMultiplier ?? {})) {
      multipliers[resourceId] = roundResource((multipliers[resourceId] ?? 1) + count * bonus);
    }
  }

  return multipliers;
}

/**
 * Compute fractional reduction in settler food upkeep from grazing buildings,
 * scaling linearly up to FOOD_UPKEEP_REDUCTION_SOFT_CAP and asymptotically toward 1 beyond it.
 */
export function getFoodUpkeepReduction(state) {
  let raw = 0;
  for (const [buildingId, def] of Object.entries(BUILDINGS)) {
    const perUnit = def.foodUpkeepReduction ?? 0;
    if (perUnit <= 0) continue;
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      raw += count * perUnit;
    }
  }

  if (raw <= 0) return 0;
  if (raw <= FOOD_UPKEEP_REDUCTION_SOFT_CAP) {
    return roundResource(raw);
  }

  const remaining = 1 - FOOD_UPKEEP_REDUCTION_SOFT_CAP;
  const excess = raw - FOOD_UPKEEP_REDUCTION_SOFT_CAP;
  return roundResource(
    FOOD_UPKEEP_REDUCTION_SOFT_CAP + (remaining * excess) / (remaining + excess),
  );
}

/**
 * Compute effective per-settler food upkeep per second after applying building reductions.
 */
export function getSettlerFoodUpkeepPerSecond(state, derived = null) {
  const reduction = derived?.foodUpkeepReduction ?? getFoodUpkeepReduction(state);
  return roundResource(SETTLER_FOOD_UPKEEP_PER_SECOND * (1 - reduction));
}

/**
 * Return true if `buildingId` supports toggling active units on/off.
 */
export function isToggleableBuilding(buildingId) {
  return BUILDINGS[buildingId]?.toggleable === true;
}

/**
 * Check whether `buildingId` has room under resource caps (or negative base rate)
 * for at least one of its positive outputs.
 */
export function hasBuildingOutputRoom(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building?.productionPerSecond) return false;

  const caps = derived?.caps ?? getResourceCaps(state);
  const baseRates = derived?.baseRates ?? null;
  for (const [resourceId, gain] of Object.entries(building.productionPerSecond)) {
    if (gain <= 0) continue;
    const cap = caps[resourceId] ?? Infinity;
    if (!Number.isFinite(cap)) {
      return true;
    }
    const current = state.resources?.[resourceId] ?? 0;
    if (current < cap - EPSILON) {
      return true;
    }
    if (baseRates && (baseRates[resourceId] ?? 0) < -EPSILON) {
      return true;
    }
  }
  return false;
}

function getBaseResourceRates(state, derived = null) {
  const buildingProd = {};
  const jobProd = {};
  for (const id of Object.keys(RESOURCES)) {
    buildingProd[id] = 0;
    jobProd[id] = 0;
  }

  for (const [buildingId, def] of Object.entries(BUILDINGS)) {
    if (def.toggleable === true) continue;
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;

    for (const [resourceId, perSecond] of Object.entries(def.productionPerSecond ?? {})) {
      buildingProd[resourceId] = roundResource((buildingProd[resourceId] ?? 0) + count * perSecond);
    }
  }

  for (const [jobId, def] of Object.entries(JOBS)) {
    const count = state.jobs?.[jobId] ?? 0;
    if (count <= 0) continue;

    for (const [resourceId, perSecond] of Object.entries(def.productionPerSecond ?? {})) {
      jobProd[resourceId] = roundResource((jobProd[resourceId] ?? 0) + count * perSecond);
    }
  }

  const morale = derived?.morale ?? getMorale(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const rates = {};
  for (const id of Object.keys(RESOURCES)) {
    const combined = (buildingProd[id] ?? 0) + (jobProd[id] ?? 0) * morale;
    rates[id] = roundResource(combined * (multipliers[id] ?? 1));
  }

  const population = derived?.population ?? getPopulation(state);
  if (population > 0) {
    const foodUpkeepPerSettler = getSettlerFoodUpkeepPerSecond(state, derived);
    rates.food = roundResource((rates.food ?? 0) - population * foodUpkeepPerSettler);

    for (const [id, def] of Object.entries(RESOURCES)) {
      if (
        def.luxury === true &&
        (def.upkeepPerSettlerPerSecond ?? 0) > 0 &&
        (state.resources?.[id] ?? 0) > EPSILON
      ) {
        rates[id] = roundResource((rates[id] ?? 0) - population * def.upkeepPerSettlerPerSecond);
      }
    }
  }

  return rates;
}

/**
 * Compute the maximum number of active units of `buildingId` sustainable
 * solely from pre-converter net input production rates.
 */
export function getMaxSustainableActiveBuildings(state, buildingId, baseRates = null) {
  const building = BUILDINGS[buildingId];
  if (!building || building.toggleable !== true) return 0;

  const owned = Math.max(0, state.buildings?.[buildingId] ?? 0);
  if (owned <= 0) return 0;

  const rates = baseRates ?? getBaseResourceRates(state);
  let maxUnits = owned;
  for (const [resourceId, perUnit] of Object.entries(building.consumptionPerSecond ?? {})) {
    if (perUnit <= 0) continue;
    const availRate = rates[resourceId] ?? 0;
    if (availRate < -EPSILON) {
      return 0;
    }
    maxUnits = Math.min(maxUnits, Math.floor((availRate + EPSILON) / perUnit));
  }
  return Math.max(0, maxUnits);
}

function isConverterStarving(state, def, active, rates) {
  for (const [resourceId, perUnit] of Object.entries(def.consumptionPerSecond ?? {})) {
    if (perUnit <= 0) continue;
    const netPerTick = ((rates[resourceId] ?? 0) - active * perUnit) / TICKS_PER_SECOND;
    if ((state.resources?.[resourceId] ?? 0) + netPerTick < -EPSILON) {
      return true;
    }
  }
  return false;
}

function applyConverterRates(rates, def, units, multipliers) {
  for (const [resourceId, perUnit] of Object.entries(def.consumptionPerSecond ?? {})) {
    if (perUnit <= 0) continue;
    rates[resourceId] = roundResource((rates[resourceId] ?? 0) - units * perUnit);
  }
  for (const [resourceId, perSecond] of Object.entries(def.productionPerSecond ?? {})) {
    if (perSecond <= 0) continue;
    rates[resourceId] = roundResource(
      (rates[resourceId] ?? 0) + units * perSecond * (multipliers[resourceId] ?? 1),
    );
  }
}

/**
 * Compute net per-second production rates for all defined resources.
 */
export function getResourceRates(state, derived = null) {
  const rates = getBaseResourceRates(state, derived);
  if (TOGGLEABLE_BUILDING_IDS.length === 0) {
    return rates;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);

  for (const buildingId of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[buildingId];
    const owned = Math.max(0, state.buildings?.[buildingId] ?? 0);
    const active = clamp(state.activeBuildings?.[buildingId] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, buildingId, { caps, baseRates: rates })) continue;

    const effectiveActive = isConverterStarving(state, def, active, rates)
      ? Math.min(active, getMaxSustainableActiveBuildings(state, buildingId, rates))
      : active;
    if (effectiveActive <= 0) continue;

    applyConverterRates(rates, def, effectiveActive, multipliers);
  }

  return rates;
}

/**
 * Compute seconds remaining until a resource reaches its storage cap,
 * returning 0 if full or null if the resource has no finite positive cap or positive rate.
 */
export function getTimeToCapSeconds(state, resourceId, derived = null) {
  const amount = state.resources?.[resourceId] ?? 0;
  const cap = (derived?.caps ?? getResourceCaps(state))[resourceId];
  const rate = (derived?.rates ?? getResourceRates(state))[resourceId] ?? 0;

  if (!Number.isFinite(cap) || cap <= 0) {
    return null;
  }

  const remaining = cap - amount;
  if (remaining <= 1e-6) {
    return 0;
  }
  if (rate <= 0) {
    return null;
  }

  return remaining / rate;
}

/**
 * Compute seconds remaining until a resource is depleted under a negative rate,
 * returning 0 if already empty or null if the rate is non-negative.
 */
export function getTimeToEmptySeconds(state, resourceId, derived = null) {
  const amount = state.resources?.[resourceId] ?? 0;
  const rate = (derived?.rates ?? getResourceRates(state))[resourceId] ?? 0;

  if (rate >= 0) {
    return null;
  }
  if (amount <= 1e-6) {
    return 0;
  }

  return amount / -rate;
}

/**
 * Compute time remaining until `cost` is affordable given current caps and rates.
 * Returns { status: 'ready' | 'waiting' | 'stalled' | 'capped', seconds: number | null }.
 */
export function getTimeToAfford(state, cost, derived = null) {
  const caps = derived?.caps ?? getResourceCaps(state);
  const rates = derived?.rates ?? getResourceRates(state);

  let maxSeconds = 0;
  let capped = false;
  let stalled = false;

  for (const [resourceId, required] of Object.entries(cost)) {
    const available = state.resources?.[resourceId] ?? 0;
    const deficit = required - available;
    if (deficit <= EPSILON) continue;

    const cap = caps[resourceId];
    if (Number.isFinite(cap) && required > cap + EPSILON) {
      capped = true;
      continue;
    }

    const rate = rates[resourceId] ?? 0;
    if (rate <= 0) {
      stalled = true;
      continue;
    }

    maxSeconds = Math.max(maxSeconds, deficit / rate);
  }

  if (capped) {
    return { status: 'capped', seconds: null };
  }
  if (stalled) {
    return { status: 'stalled', seconds: null };
  }
  if (maxSeconds === 0) {
    return { status: 'ready', seconds: 0 };
  }
  return { status: 'waiting', seconds: maxSeconds };
}

/**
 * Compute the maximum number of units of `buildingId` purchasable under current resource caps,
 * or null if the building cost is not bounded by any finite resource cap.
 */
export function getBuildingMaxCount(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const currentCaps = derived?.caps ?? getResourceCaps(state);
  const hasBoundedCost = Object.entries(building.baseCost).some(
    ([resourceId, baseAmount]) => baseAmount > 0 && Number.isFinite(currentCaps[resourceId]),
  );
  if (!hasBoundedCost) {
    return null;
  }

  const owned = state.buildings?.[buildingId] ?? 0;
  const baseCapsWithoutSelf = {};
  for (const resourceId of Object.keys(building.baseCost)) {
    const currentCap = currentCaps[resourceId];
    if (!Number.isFinite(currentCap)) {
      baseCapsWithoutSelf[resourceId] = Infinity;
    } else {
      const selfBonus = building.storageBonus?.[resourceId] ?? 0;
      baseCapsWithoutSelf[resourceId] = Math.max(0, roundResource(currentCap - owned * selfBonus));
    }
  }

  for (let count = 0; ; count += 1) {
    const cost = getBuildingCost(buildingId, count);
    for (const [resourceId, required] of Object.entries(cost)) {
      const baseCap = baseCapsWithoutSelf[resourceId];
      if (Number.isFinite(baseCap)) {
        const selfBonus = building.storageBonus?.[resourceId] ?? 0;
        const capAtCount = Math.max(0, roundResource(baseCap + count * selfBonus));
        if (required > capAtCount + EPSILON) {
          return count;
        }
      }
    }
    if (building.costRatio <= 1) {
      return null;
    }
  }
}

/**
 * Compute total time remaining to reach the cap-limited maximum count of `buildingId`.
 * Returns { status: 'waiting' | 'maxed' | 'stalled' | 'unbounded', seconds: number | null, maxCount: number | null }.
 */
export function getTimeToMaxBuilding(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount =
    derived?.maxCount !== undefined
      ? derived.maxCount
      : getBuildingMaxCount(state, buildingId, derived);
  if (maxCount === null) {
    return { status: 'unbounded', seconds: null, maxCount: null };
  }

  const initialOwned = state.buildings?.[buildingId] ?? 0;
  const simState = {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
  };
  let totalSeconds = 0;

  while ((simState.buildings[buildingId] ?? 0) < maxCount) {
    const owned = simState.buildings[buildingId] ?? 0;
    const cost = getBuildingCost(buildingId, owned);
    const isInitial = totalSeconds === 0 && owned === initialOwned;
    const simCaps = isInitial && derived?.caps ? derived.caps : getResourceCaps(simState);
    const simRates = isInitial && derived?.rates ? derived.rates : getResourceRates(simState);
    const afford = getTimeToAfford(simState, cost, { caps: simCaps, rates: simRates });

    if (afford.status === 'capped') {
      break;
    }
    if (afford.status === 'stalled') {
      return { status: 'stalled', seconds: null, maxCount };
    }
    if (afford.status === 'waiting' && afford.seconds > 0) {
      for (const [resourceId, rate] of Object.entries(simRates)) {
        const before = simState.resources[resourceId] ?? 0;
        const cap = simCaps[resourceId] ?? Infinity;
        simState.resources[resourceId] = clamp(before + rate * afford.seconds, 0, cap);
      }
      totalSeconds += afford.seconds;
    }

    for (const [resourceId, amount] of Object.entries(cost)) {
      const before = simState.resources[resourceId] ?? 0;
      simState.resources[resourceId] = Math.max(0, before - amount);
    }
    simState.buildings[buildingId] = owned + 1;
  }

  if (totalSeconds <= EPSILON) {
    return { status: 'maxed', seconds: 0, maxCount };
  }
  return { status: 'waiting', seconds: totalSeconds, maxCount };
}

/**
 * Compute normalized bottleneck affordability progress in [0, 1] for `cost`.
 */
export function getCostProgress(state, cost) {
  let minRatio = 1;
  for (const [resourceId, required] of Object.entries(cost)) {
    if (required <= 0) continue;
    const available = state.resources?.[resourceId] ?? 0;
    minRatio = Math.min(minRatio, clamp(available / required, 0, 1));
  }
  return minRatio;
}

/**
 * Compute count-based progress in [0, 1] toward the cap-limited maximum of `buildingId`,
 * incorporating fractional affordability progress toward the next unit, or null if unbounded.
 */
export function getBuildingMaxProgress(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount =
    derived?.maxCount !== undefined
      ? derived.maxCount
      : getBuildingMaxCount(state, buildingId, derived);
  if (maxCount === null) {
    return null;
  }

  const owned = state.buildings?.[buildingId] ?? 0;
  if (maxCount <= 0 || owned >= maxCount) {
    return 1;
  }

  const nextProgress =
    derived?.nextProgress !== undefined
      ? derived.nextProgress
      : getCostProgress(state, getBuildingCost(buildingId, owned));
  return clamp((owned + nextProgress) / maxCount, 0, 1);
}

/**
 * Check whether the current state has enough resources to pay `cost`.
 */
export function canAfford(state, cost) {
  for (const [resourceId, amount] of Object.entries(cost)) {
    const available = state.resources?.[resourceId] ?? 0;
    if (available + EPSILON < amount) {
      return false;
    }
  }
  return true;
}

/**
 * Check whether `recipeId` has room under resource caps for at least one output.
 */
export function hasRecipeOutputRoom(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;

  const caps = derived?.caps ?? getResourceCaps(state);
  for (const [resourceId, gain] of Object.entries(recipe.outputs)) {
    if (gain <= 0) continue;
    const current = state.resources?.[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    if (current < cap - EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether `recipeId` is unlocked in the given state.
 */
export function isRecipeUnlocked(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;
  return isRequirementMet(state, recipe.requires);
}

/**
 * Check whether `recipeId` can be crafted with current unlock status, resources, and storage room.
 */
export function canCraftRecipe(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;
  return (
    isRecipeUnlocked(state, recipeId) &&
    canAfford(state, recipe.inputs) &&
    hasRecipeOutputRoom(state, recipeId)
  );
}

/**
 * Check whether `expeditionId` is unlocked in the given state.
 */
export function isExpeditionUnlocked(state, expeditionId) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;
  return isRequirementMet(state, expedition.requires);
}

/**
 * Check whether `expeditionId` has room under resource caps for at least one yield.
 */
export function hasExpeditionOutputRoom(state, expeditionId, derived = null) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;

  const caps = derived?.caps ?? getResourceCaps(state);
  for (const [resourceId, gain] of Object.entries(expedition.yields)) {
    if (gain <= 0) continue;
    const cap = caps[resourceId] ?? Infinity;
    if (!Number.isFinite(cap)) {
      return true;
    }
    const current = state.resources?.[resourceId] ?? 0;
    if (current < cap - EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether `expeditionId` is unlocked, affordable, and has storage room for yields.
 */
export function canLaunchExpedition(state, expeditionId) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;
  return (
    isExpeditionUnlocked(state, expeditionId) &&
    canAfford(state, expedition.cost) &&
    hasExpeditionOutputRoom(state, expeditionId)
  );
}

/**
 * Create a default, JSON-serializable AutoplayConfig.
 */
export function createDefaultAutoplay(defaultEnabled = false) {
  const value = Boolean(defaultEnabled);
  const buildings = {};
  const activeBuildings = {};
  for (const [id, def] of Object.entries(BUILDINGS)) {
    buildings[id] = value;
    if (def.toggleable === true) {
      activeBuildings[id] = value;
    }
  }
  const recipes = {};
  for (const id of Object.keys(RECIPES)) {
    recipes[id] = value;
  }
  const jobs = {};
  for (const id of Object.keys(JOBS)) {
    jobs[id] = value;
  }
  const technologies = {};
  for (const id of Object.keys(TECHNOLOGIES)) {
    technologies[id] = value;
  }
  const expeditions = {};
  for (const id of Object.keys(EXPEDITIONS)) {
    expeditions[id] = value;
  }
  return { buildings, activeBuildings, recipes, jobs, technologies, expeditions };
}

/**
 * Summarize enabled autoplay flags across all buildings, active buildings,
 * recipes, jobs, technologies, and expeditions.
 */
export function getAutoplaySummary(autoplay) {
  const sections = [
    [BUILDINGS, autoplay?.buildings],
    [TOGGLEABLE_BUILDINGS, autoplay?.activeBuildings],
    [RECIPES, autoplay?.recipes],
    [JOBS, autoplay?.jobs],
    [TECHNOLOGIES, autoplay?.technologies],
    [EXPEDITIONS, autoplay?.expeditions],
  ];

  let total = 0;
  let enabled = 0;
  for (const [defs, flags] of sections) {
    for (const id of Object.keys(defs)) {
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
export function wouldBuildingMakeRateNegative(state, buildingId, autoplay = null) {
  const building = BUILDINGS[buildingId];
  if (!building) return false;

  const beforeRates = getResourceRates(state);
  const afterState = {
    ...state,
    buildings: {
      ...state.buildings,
      [building.id]: (state.buildings?.[building.id] ?? 0) + 1,
    },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
  };

  const targetJobs = computeAutoplayJobTargets(afterState, autoplay);
  if (targetJobs) {
    afterState.jobs = targetJobs;
  }
  const targetActive = computeAutoplayActiveBuildingTargets(afterState, autoplay);
  if (targetActive) {
    afterState.activeBuildings = targetActive;
  }

  const afterRates = getResourceRates(afterState);

  for (const resourceId of Object.keys(RESOURCES)) {
    if (RESOURCES[resourceId]?.luxury === true) continue;
    const before = beforeRates[resourceId] ?? 0;
    const after = afterRates[resourceId] ?? 0;
    if (after < -EPSILON && after < before - EPSILON) {
      return true;
    }
  }
  return false;
}

function tryBuyBuilding(next, buildingId, source, events) {
  const building = BUILDINGS[buildingId];
  if (!building || !isBuildingUnlocked(next, building.id)) return false;

  const currentCount = next.buildings[building.id] ?? 0;
  const cost = getBuildingCost(building.id, currentCount);
  if (!canAfford(next, cost)) return false;

  for (const [resourceId, amount] of Object.entries(cost)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - amount));
  }

  const newCount = currentCount + 1;
  next.buildings[building.id] = newCount;
  events.push({
    type: 'BUILDING_PURCHASED',
    buildingId: building.id,
    count: newCount,
    cost,
    source,
  });
  return true;
}

function trySetBuildingActive(next, buildingId, delta, source, events) {
  const building = BUILDINGS[buildingId];
  if (!building || building.toggleable !== true || !Number.isInteger(delta) || delta === 0) {
    return false;
  }

  const owned = Math.max(0, next.buildings?.[building.id] ?? 0);
  const current = clamp(next.activeBuildings?.[building.id] ?? 0, 0, owned);
  const target = clamp(current + delta, 0, owned);
  const actualDelta = target - current;
  if (actualDelta === 0) {
    return false;
  }

  next.activeBuildings[building.id] = target;
  events.push({
    type: 'BUILDING_TOGGLED',
    buildingId: building.id,
    delta: actualDelta,
    active: target,
    owned,
    source,
  });
  return true;
}

function tryCraftRecipe(next, recipeId, source, events) {
  const recipe = RECIPES[recipeId];
  if (!recipe || !canCraftRecipe(next, recipe.id)) return false;

  const caps = getResourceCaps(next);
  for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - amount));
  }
  for (const [resourceId, gain] of Object.entries(recipe.outputs)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    next.resources[resourceId] = roundResource(clamp(currentAmount + gain, 0, cap));
  }

  events.push({
    type: 'RECIPE_CRAFTED',
    recipeId: recipe.id,
    inputs: recipe.inputs,
    outputs: recipe.outputs,
    source,
  });
  return true;
}

function tryAssignJob(next, jobId, delta, source, events) {
  const job = JOBS[jobId];
  if (!job || !Number.isInteger(delta) || delta === 0) return false;
  if (delta > 0 && !isJobUnlocked(next, job.id)) return false;

  const currentAssigned = next.jobs[job.id] ?? 0;
  const actual =
    delta > 0 ? Math.min(delta, getIdleSettlers(next)) : -Math.min(-delta, currentAssigned);
  if (actual === 0) return false;

  const updatedAssigned = currentAssigned + actual;
  next.jobs[job.id] = updatedAssigned;
  events.push({
    type: 'JOB_ASSIGNED',
    jobId: job.id,
    delta: actual,
    assigned: updatedAssigned,
    source,
  });
  return true;
}

function tryResearchTech(next, techId, source, events) {
  const tech = TECHNOLOGIES[techId];
  if (!tech || !canResearchTech(next, tech.id)) return false;

  for (const [resourceId, amount] of Object.entries(tech.cost)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - amount));
  }

  next.technologies[tech.id] = true;
  events.push({
    type: 'TECH_RESEARCHED',
    techId: tech.id,
    cost: tech.cost,
    source,
  });
  return true;
}

function tryLaunchExpedition(next, expeditionId, source, events) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition || !canLaunchExpedition(next, expedition.id)) return false;

  const caps = getResourceCaps(next);
  for (const [resourceId, amount] of Object.entries(expedition.cost)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - amount));
  }
  for (const [resourceId, gain] of Object.entries(expedition.yields)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    next.resources[resourceId] = roundResource(clamp(currentAmount + gain, 0, cap));
  }

  events.push({
    type: 'EXPEDITION_LAUNCHED',
    expeditionId: expedition.id,
    cost: expedition.cost,
    yields: expedition.yields,
    source,
  });
  return true;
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

  const enabledJobs = Object.keys(JOBS).filter(
    (jobId) => autoplay.jobs[jobId] === true && isJobUnlocked(state, jobId),
  );
  if (enabledJobs.length === 0) {
    return null;
  }

  const targetJobs = {};
  for (const jobId of Object.keys(JOBS)) {
    targetJobs[jobId] = state.jobs?.[jobId] ?? 0;
  }

  let totalPool = getIdleSettlers(state);
  for (const jobId of enabledJobs) {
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
      const farmerOutput =
        (JOBS.farmer.productionPerSecond.food ?? 0) *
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

function needsAutoplayJobRebalance(state, autoplay) {
  const targetJobs = computeAutoplayJobTargets(state, autoplay);
  if (!targetJobs) return false;

  for (const jobId of Object.keys(JOBS)) {
    if ((state.jobs?.[jobId] ?? 0) !== (targetJobs[jobId] ?? 0)) {
      return true;
    }
  }
  return false;
}

function runAutoplayJobs(next, autoplay, events) {
  const targetJobs = computeAutoplayJobTargets(next, autoplay);
  if (!targetJobs) {
    return;
  }

  for (const jobId of Object.keys(JOBS)) {
    const before = next.jobs[jobId] ?? 0;
    const after = targetJobs[jobId] ?? 0;
    const delta = after - before;
    if (delta !== 0) {
      next.jobs[jobId] = after;
      events.push({
        type: 'JOB_ASSIGNED',
        jobId,
        delta,
        assigned: after,
        source: 'autoplay',
      });
    }
  }
}

/**
 * Compute target active counts for toggleable buildings enabled in `autoplay.activeBuildings`,
 * preserving current active counts while output storage is full.
 */
export function computeAutoplayActiveBuildingTargets(state, autoplay) {
  if (!autoplay?.activeBuildings || typeof autoplay.activeBuildings !== 'object') {
    return null;
  }

  const hasEnabled = TOGGLEABLE_BUILDING_IDS.some(
    (id) => autoplay.activeBuildings[id] === true && isBuildingUnlocked(state, id),
  );
  if (!hasEnabled) {
    return null;
  }

  const caps = getResourceCaps(state);
  const multipliers = getResourceMultipliers(state);
  const runningRates = getBaseResourceRates(state, { multipliers });
  const targets = {};

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const current = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    let nextActive = current;

    if (autoplay.activeBuildings[id] === true && isBuildingUnlocked(state, id)) {
      if (hasBuildingOutputRoom(state, id, { caps, baseRates: runningRates })) {
        nextActive = getMaxSustainableActiveBuildings(state, id, runningRates);
      }
    }

    targets[id] = nextActive;
    if (nextActive > 0 && hasBuildingOutputRoom(state, id, { caps, baseRates: runningRates })) {
      const effectiveActive = isConverterStarving(state, def, nextActive, runningRates)
        ? Math.min(nextActive, getMaxSustainableActiveBuildings(state, id, runningRates))
        : nextActive;
      if (effectiveActive > 0) {
        applyConverterRates(runningRates, def, effectiveActive, multipliers);
      }
    }
  }

  return targets;
}

function needsAutoplayActiveBuildingRebalance(state, autoplay) {
  const targets = computeAutoplayActiveBuildingTargets(state, autoplay);
  if (!targets) return false;

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const current = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (current !== (targets[id] ?? 0)) {
      return true;
    }
  }
  return false;
}

function runAutoplayActiveBuildings(next, autoplay, events) {
  const targets = computeAutoplayActiveBuildingTargets(next, autoplay);
  if (!targets) {
    return;
  }

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const owned = Math.max(0, next.buildings?.[id] ?? 0);
    const before = clamp(next.activeBuildings?.[id] ?? 0, 0, owned);
    const after = targets[id] ?? 0;
    const delta = after - before;
    if (delta !== 0) {
      next.activeBuildings[id] = after;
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
}

function hasStarvingActiveBuilding(state) {
  if (TOGGLEABLE_BUILDING_IDS.length === 0) return false;

  const caps = getResourceCaps(state);
  const multipliers = getResourceMultipliers(state);
  const runningRates = getBaseResourceRates(state, { multipliers });

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, baseRates: runningRates })) continue;

    if (isConverterStarving(state, def, active, runningRates)) {
      return true;
    }
    applyConverterRates(runningRates, def, active, multipliers);
  }

  return false;
}

function resolveStarvingBuildings(next, events) {
  if (TOGGLEABLE_BUILDING_IDS.length === 0) return;

  const caps = getResourceCaps(next);
  const multipliers = getResourceMultipliers(next);
  const runningRates = getBaseResourceRates(next, { multipliers });

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, next.buildings?.[id] ?? 0);
    const active = clamp(next.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(next, id, { caps, baseRates: runningRates })) continue;

    let nextActive = active;
    if (isConverterStarving(next, def, active, runningRates)) {
      nextActive = Math.min(active, getMaxSustainableActiveBuildings(next, id, runningRates));
      next.activeBuildings[id] = nextActive;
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
      applyConverterRates(runningRates, def, nextActive, multipliers);
    }
  }
}

/**
 * Advance the simulation by one fixed tick, applying queued player actions
 * followed by enabled autoplay rules.
 */
export function tick(state, actions = [], autoplay = null) {
  const next = {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
  };
  const events = [];

  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;

    if (action.type === 'BUY_BUILDING') {
      tryBuyBuilding(next, action.buildingId, 'player', events);
    } else if (action.type === 'SET_BUILDING_ACTIVE') {
      trySetBuildingActive(next, action.buildingId, action.delta, 'player', events);
    } else if (action.type === 'CRAFT_RECIPE') {
      tryCraftRecipe(next, action.recipeId, 'player', events);
    } else if (action.type === 'ASSIGN_JOB') {
      tryAssignJob(next, action.jobId, action.delta, 'player', events);
    } else if (action.type === 'RESEARCH_TECH') {
      tryResearchTech(next, action.techId, 'player', events);
    } else if (action.type === 'LAUNCH_EXPEDITION') {
      tryLaunchExpedition(next, action.expeditionId, 'player', events);
    }
  }

  if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
    for (const techId of Object.keys(TECHNOLOGIES)) {
      if (autoplay.technologies[techId] === true) {
        tryResearchTech(next, techId, 'autoplay', events);
      }
    }
  }

  if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
    for (const buildingId of Object.keys(BUILDINGS)) {
      if (autoplay.buildings[buildingId] !== true || !isBuildingUnlocked(next, buildingId)) {
        continue;
      }
      const owned = next.buildings[buildingId] ?? 0;
      if (
        canAfford(next, getBuildingCost(buildingId, owned)) &&
        !wouldBuildingMakeRateNegative(next, buildingId, autoplay)
      ) {
        tryBuyBuilding(next, buildingId, 'autoplay', events);
      }
    }
  }

  if (autoplay?.jobs && typeof autoplay.jobs === 'object') {
    runAutoplayJobs(next, autoplay, events);
  }

  if (autoplay?.activeBuildings && typeof autoplay.activeBuildings === 'object') {
    runAutoplayActiveBuildings(next, autoplay, events);
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    for (const recipeId of Object.keys(RECIPES)) {
      if (autoplay.recipes[recipeId] === true) {
        tryCraftRecipe(next, recipeId, 'autoplay', events);
      }
    }
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    for (const expeditionId of Object.keys(EXPEDITIONS)) {
      if (autoplay.expeditions[expeditionId] === true) {
        tryLaunchExpedition(next, expeditionId, 'autoplay', events);
      }
    }
  }

  resolveStarvingBuildings(next, events);

  const caps = getResourceCaps(next);
  const rates = getResourceRates(next, { caps });
  for (const [resourceId, perSecond] of Object.entries(rates)) {
    const before = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    const perTick = perSecond / TICKS_PER_SECOND;
    next.resources[resourceId] = roundResource(clamp(before + perTick, 0, cap));
  }

  next.tick += 1;
  return { state: next, events };
}

function cloneState(state) {
  return {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
  };
}

function createEmptyFastForwardSummary() {
  return {
    buildings: {},
    technologies: [],
    jobs: {},
    recipes: {},
    expeditions: {},
  };
}

function recordEventsInSummary(events, summary) {
  for (const event of events) {
    if (event.type === 'BUILDING_PURCHASED') {
      summary.buildings[event.buildingId] = (summary.buildings[event.buildingId] ?? 0) + 1;
    } else if (event.type === 'TECH_RESEARCHED') {
      summary.technologies.push(event.techId);
    } else if (event.type === 'JOB_ASSIGNED') {
      summary.jobs[event.jobId] = (summary.jobs[event.jobId] ?? 0) + event.delta;
    } else if (event.type === 'RECIPE_CRAFTED') {
      summary.recipes[event.recipeId] = (summary.recipes[event.recipeId] ?? 0) + 1;
    } else if (event.type === 'EXPEDITION_LAUNCHED') {
      summary.expeditions[event.expeditionId] = (summary.expeditions[event.expeditionId] ?? 0) + 1;
    }
  }
}

function getActiveLuxuryMask(state) {
  let mask = '';
  for (const [id, def] of Object.entries(RESOURCES)) {
    if (def.luxury === true && (state.resources?.[id] ?? 0) > EPSILON) {
      mask += `${id},`;
    }
  }
  return mask;
}

function getTicksUntilCostAffordable(state, cost, caps, rates) {
  let maxTicks = 0;
  for (const [resourceId, required] of Object.entries(cost)) {
    const available = state.resources?.[resourceId] ?? 0;
    const deficit = required - available;
    if (deficit <= EPSILON) continue;

    const cap = caps[resourceId] ?? Infinity;
    if (Number.isFinite(cap) && required > cap + EPSILON) {
      return Infinity;
    }

    const rate = rates[resourceId] ?? 0;
    if (rate <= EPSILON) {
      return Infinity;
    }

    const perTick = rate / TICKS_PER_SECOND;
    const ticks = Math.max(1, Math.ceil((deficit - EPSILON) / perTick));
    if (ticks > maxTicks) {
      maxTicks = ticks;
    }
  }
  return maxTicks;
}

function hasImmediateAutoplayAction(state, autoplay) {
  if (hasStarvingActiveBuilding(state)) {
    return true;
  }

  if (!autoplay || typeof autoplay !== 'object') {
    return false;
  }

  if (autoplay.technologies && typeof autoplay.technologies === 'object') {
    for (const techId of Object.keys(TECHNOLOGIES)) {
      if (autoplay.technologies[techId] === true && canResearchTech(state, techId)) {
        return true;
      }
    }
  }

  if (autoplay.buildings && typeof autoplay.buildings === 'object') {
    for (const buildingId of Object.keys(BUILDINGS)) {
      if (autoplay.buildings[buildingId] !== true || !isBuildingUnlocked(state, buildingId)) {
        continue;
      }
      const owned = state.buildings?.[buildingId] ?? 0;
      if (
        canAfford(state, getBuildingCost(buildingId, owned)) &&
        !wouldBuildingMakeRateNegative(state, buildingId, autoplay)
      ) {
        return true;
      }
    }
  }

  if (needsAutoplayJobRebalance(state, autoplay)) {
    return true;
  }

  if (needsAutoplayActiveBuildingRebalance(state, autoplay)) {
    return true;
  }

  if (autoplay.recipes && typeof autoplay.recipes === 'object') {
    for (const recipeId of Object.keys(RECIPES)) {
      if (autoplay.recipes[recipeId] === true && canCraftRecipe(state, recipeId)) {
        return true;
      }
    }
  }

  if (autoplay.expeditions && typeof autoplay.expeditions === 'object') {
    for (const expeditionId of Object.keys(EXPEDITIONS)) {
      if (autoplay.expeditions[expeditionId] === true && canLaunchExpedition(state, expeditionId)) {
        return true;
      }
    }
  }

  return false;
}

function getTicksUntilNextEvent(state, autoplay) {
  const caps = getResourceCaps(state);
  const multipliers = getResourceMultipliers(state);
  const baseRates = getBaseResourceRates(state, { multipliers });
  const rates = getResourceRates(state, { caps, multipliers });
  let minTicks = Infinity;

  for (const [id, def] of Object.entries(RESOURCES)) {
    if (def.luxury !== true) continue;
    const amount = state.resources?.[id] ?? 0;
    const rate = rates[id] ?? 0;
    if (amount > EPSILON && rate < -EPSILON) {
      const drainPerTick = -rate / TICKS_PER_SECOND;
      const ticks = Math.max(1, Math.ceil((amount - EPSILON) / drainPerTick));
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, baseRates })) continue;

    for (const [resId, perUnit] of Object.entries(def.consumptionPerSecond ?? {})) {
      if (perUnit <= 0) continue;
      const rate = rates[resId] ?? 0;
      if (rate < -EPSILON) {
        const drainPerTick = -rate / TICKS_PER_SECOND;
        const amount = state.resources?.[resId] ?? 0;
        const ticks = Math.max(1, Math.floor((amount + EPSILON) / drainPerTick));
        if (ticks < minTicks) {
          minTicks = ticks;
        }
      }
    }

    const outputEntries = Object.entries(def.productionPerSecond ?? {}).filter(([, gain]) => gain > 0);
    if (outputEntries.length > 0 && outputEntries.every(([resId]) => Number.isFinite(caps[resId]))) {
      let maxFillTicks = 0;
      let anyRoom = false;
      for (const [resId] of outputEntries) {
        const cap = caps[resId];
        const amount = state.resources?.[resId] ?? 0;
        if (amount >= cap - EPSILON) continue;
        anyRoom = true;
        const rate = rates[resId] ?? 0;
        if (rate <= EPSILON) {
          maxFillTicks = Infinity;
          break;
        }
        const perTick = rate / TICKS_PER_SECOND;
        const fillTicks = Math.max(1, Math.ceil((cap - amount - EPSILON) / perTick));
        if (fillTicks > maxFillTicks) {
          maxFillTicks = fillTicks;
        }
      }
      if (anyRoom && Number.isFinite(maxFillTicks) && maxFillTicks > 0 && maxFillTicks < minTicks) {
        minTicks = maxFillTicks;
      }
    }
  }

  if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
    for (const [techId, def] of Object.entries(TECHNOLOGIES)) {
      if (autoplay.technologies[techId] !== true) continue;
      if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
      const ticks = getTicksUntilCostAffordable(state, def.cost, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    for (const [recipeId, def] of Object.entries(RECIPES)) {
      if (autoplay.recipes[recipeId] !== true) continue;
      if (!isRecipeUnlocked(state, recipeId)) continue;
      if (!hasRecipeOutputRoom(state, recipeId)) {
        for (const [resId, gain] of Object.entries(def.outputs)) {
          if (gain > 0 && (rates[resId] ?? 0) < -EPSILON) {
            minTicks = Math.min(minTicks, 1);
          }
        }
        continue;
      }
      const ticks = getTicksUntilCostAffordable(state, def.inputs, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    for (const [expeditionId, def] of Object.entries(EXPEDITIONS)) {
      if (autoplay.expeditions[expeditionId] !== true) continue;
      if (!isExpeditionUnlocked(state, expeditionId)) continue;
      if (!hasExpeditionOutputRoom(state, expeditionId)) {
        for (const [resId, gain] of Object.entries(def.yields)) {
          if (gain > 0 && (rates[resId] ?? 0) < -EPSILON) {
            minTicks = Math.min(minTicks, 1);
          }
        }
        continue;
      }
      const ticks = getTicksUntilCostAffordable(state, def.cost, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
    for (const buildingId of Object.keys(BUILDINGS)) {
      if (autoplay.buildings[buildingId] !== true) continue;
      if (!isBuildingUnlocked(state, buildingId)) continue;
      const owned = state.buildings?.[buildingId] ?? 0;
      const cost = getBuildingCost(buildingId, owned);
      const ticks = getTicksUntilCostAffordable(state, cost, caps, rates);
      if (ticks < minTicks && !wouldBuildingMakeRateNegative(state, buildingId, autoplay)) {
        minTicks = ticks;
      }
    }
  }

  return Number.isFinite(minTicks) ? Math.max(1, minTicks) : Infinity;
}

function advanceResourcesLinear(state, ticks) {
  const caps = getResourceCaps(state);
  const rates = getResourceRates(state);
  for (const [resourceId, perSecond] of Object.entries(rates)) {
    const before = state.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    const totalDelta = (perSecond / TICKS_PER_SECOND) * ticks;
    state.resources[resourceId] = roundResource(clamp(before + totalDelta, 0, cap));
  }
  state.tick += ticks;
}

function getTicksUntilCostUnderRates(state, cost, caps, effPerTick) {
  let maxTicks = 0;
  for (const [resourceId, required] of Object.entries(cost)) {
    const available = state.resources?.[resourceId] ?? 0;
    const deficit = required - available;
    if (deficit <= EPSILON) continue;

    const cap = caps[resourceId] ?? Infinity;
    if (Number.isFinite(cap) && required > cap + EPSILON) {
      return Infinity;
    }

    const perTick = effPerTick[resourceId] ?? 0;
    if (perTick <= EPSILON) {
      return Infinity;
    }

    const ticks = deficit / perTick;
    if (ticks > maxTicks) {
      maxTicks = ticks;
    }
  }
  return maxTicks;
}

function getSafeTicksBeforeOtherAutoplay(state, autoplay, caps, effPerTick, excludedActionKey, safetyTicks) {
  let limit = Infinity;

  if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
    for (const [techId, def] of Object.entries(TECHNOLOGIES)) {
      if (autoplay.technologies[techId] !== true) continue;
      if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
      const t = getTicksUntilCostUnderRates(state, def.cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    for (const [recipeId, def] of Object.entries(RECIPES)) {
      if (autoplay.recipes[recipeId] !== true) continue;
      if (`R:${recipeId}` === excludedActionKey) continue;
      if (!isRecipeUnlocked(state, recipeId)) continue;
      if (!hasRecipeOutputRoom(state, recipeId)) {
        const roomOpening = Object.entries(def.outputs).some(
          ([resId, gain]) => gain > 0 && (effPerTick[resId] ?? 0) < -EPSILON,
        );
        if (!roomOpening) continue;
        return 0;
      }
      const t = getTicksUntilCostUnderRates(state, def.inputs, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    for (const [expeditionId, def] of Object.entries(EXPEDITIONS)) {
      if (autoplay.expeditions[expeditionId] !== true) continue;
      if (`E:${expeditionId}` === excludedActionKey) continue;
      if (!isExpeditionUnlocked(state, expeditionId)) continue;
      if (!hasExpeditionOutputRoom(state, expeditionId)) {
        const roomOpening = Object.entries(def.yields).some(
          ([resId, gain]) => gain > 0 && (effPerTick[resId] ?? 0) < -EPSILON,
        );
        if (!roomOpening) continue;
        return 0;
      }
      const t = getTicksUntilCostUnderRates(state, def.cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
    for (const buildingId of Object.keys(BUILDINGS)) {
      if (autoplay.buildings[buildingId] !== true) continue;
      if (!isBuildingUnlocked(state, buildingId)) continue;
      const owned = state.buildings?.[buildingId] ?? 0;
      const cost = getBuildingCost(buildingId, owned);
      const t = getTicksUntilCostUnderRates(state, cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        const candidate = Math.floor(t) - safetyTicks;
        if (candidate < limit && !wouldBuildingMakeRateNegative(state, buildingId, autoplay)) {
          limit = candidate;
        }
      }
    }
  }

  return limit;
}

function tryCaseOneJump(state, autoplay, cp, remainingTicks, summary) {
  if (cp.luxuryChanged || cp.actionsSeen.size !== 1) {
    return 0;
  }

  const [actionKey] = cp.actionsSeen;
  const isRecipe = actionKey.startsWith('R:');
  const actionId = actionKey.slice(2);
  const def = isRecipe ? RECIPES[actionId] : EXPEDITIONS[actionId];
  if (!def) return 0;

  const inputs = isRecipe ? def.inputs : def.cost;
  const outputs = isRecipe ? def.outputs : def.yields;
  const inputEntries = Object.entries(inputs);
  if (inputEntries.length !== 1) {
    return 0;
  }

  const [rIn, costAmount] = inputEntries[0];
  if (!(costAmount > 0)) return 0;

  const caps = getResourceCaps(state);
  const rates = getResourceRates(state);
  const rateIn = rates[rIn] ?? 0;
  if (rateIn <= EPSILON) return 0;

  const perTickIn = rateIn / TICKS_PER_SECOND;
  if (perTickIn >= costAmount) return 0;
  if ((state.resources[rIn] ?? 0) >= costAmount - EPSILON) return 0;
  if (Number.isFinite(caps[rIn]) && caps[rIn] < costAmount + perTickIn - EPSILON) return 0;

  const periodTicks = Math.ceil(costAmount / perTickIn) + 1;
  if (remainingTicks < periodTicks * 2) {
    return 0;
  }

  const avgLaunchesPerTick = perTickIn / costAmount;
  const effPerTick = {};
  for (const r of Object.keys(RESOURCES)) {
    const basePerTick = (rates[r] ?? 0) / TICKS_PER_SECOND;
    const netPerLaunch = (outputs[r] ?? 0) - (inputs[r] ?? 0);
    effPerTick[r] = basePerTick + avgLaunchesPerTick * netPerLaunch;
  }

  let maxSafeTicks = remainingTicks;
  maxSafeTicks = Math.min(
    maxSafeTicks,
    getSafeTicksBeforeOtherAutoplay(state, autoplay, caps, effPerTick, actionKey, periodTicks),
  );

  for (const [rOut, gain] of Object.entries(outputs)) {
    if (gain <= 0) continue;
    const cap = caps[rOut] ?? Infinity;
    if (!Number.isFinite(cap)) continue;
    const effRate = effPerTick[rOut] ?? 0;
    if (effRate > EPSILON) {
      const room = cap - (state.resources[rOut] ?? 0);
      if (room <= 0) return 0;
      maxSafeTicks = Math.min(maxSafeTicks, Math.floor(room / effRate) - periodTicks);
    }
  }

  for (const [id, resDef] of Object.entries(RESOURCES)) {
    if (resDef.luxury !== true) continue;
    const amount = state.resources[id] ?? 0;
    if (amount <= EPSILON) continue;
    const drainPerTick = -(rates[id] ?? 0) / TICKS_PER_SECOND;
    if (drainPerTick > EPSILON && amount <= periodTicks * drainPerTick + EPSILON) {
      return 0;
    }
    const effRate = effPerTick[id] ?? 0;
    if (effRate < -EPSILON) {
      const threshold = 2 * periodTicks * Math.max(0, drainPerTick);
      const avail = amount - threshold;
      if (avail <= 0) return 0;
      maxSafeTicks = Math.min(maxSafeTicks, Math.floor(avail / -effRate) - periodTicks);
    }
  }

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps })) continue;

    for (const [resId, perUnit] of Object.entries(def.consumptionPerSecond ?? {})) {
      if (perUnit <= 0) continue;
      const effRate = effPerTick[resId] ?? 0;
      if (effRate < -EPSILON) {
        const amount = state.resources?.[resId] ?? 0;
        const drainPerTick = -(rates[resId] ?? 0) / TICKS_PER_SECOND;
        const threshold = 2 * periodTicks * Math.max(0, drainPerTick);
        const avail = amount - threshold;
        if (avail <= 0) return 0;
        maxSafeTicks = Math.min(maxSafeTicks, Math.floor(avail / -effRate) - periodTicks);
      }
    }

    for (const [resId, gain] of Object.entries(def.productionPerSecond ?? {})) {
      if (gain <= 0) continue;
      const cap = caps[resId] ?? Infinity;
      if (!Number.isFinite(cap)) continue;
      const effRate = effPerTick[resId] ?? 0;
      if (effRate > EPSILON) {
        const room = cap - (state.resources[resId] ?? 0);
        if (room <= 0) return 0;
        maxSafeTicks = Math.min(maxSafeTicks, Math.floor(room / effRate) - periodTicks);
      }
    }
  }

  const T = Math.floor(maxSafeTicks);
  if (T < periodTicks * 2) {
    return 0;
  }

  const startAmount = state.resources[rIn] ?? 0;
  const K = Math.min(T, Math.floor((startAmount + perTickIn * (T - 1) + EPSILON) / costAmount));
  if (K < 2) {
    return 0;
  }

  for (const r of Object.keys(RESOURCES)) {
    const basePerTick = (rates[r] ?? 0) / TICKS_PER_SECOND;
    const netPerLaunch = (outputs[r] ?? 0) - (inputs[r] ?? 0);
    const netDelta = basePerTick * T + K * netPerLaunch;
    const cap = caps[r] ?? Infinity;
    state.resources[r] = roundResource(clamp((state.resources[r] ?? 0) + netDelta, 0, cap));
  }

  state.tick += T;
  if (isRecipe) {
    summary.recipes[actionId] = (summary.recipes[actionId] ?? 0) + K;
  } else {
    summary.expeditions[actionId] = (summary.expeditions[actionId] ?? 0) + K;
  }

  return T;
}

function tryCaseTwoJump(state, autoplay, cp, cycleTicks, remainingTicks, summary) {
  if (getActiveLuxuryMask(state) !== cp.luxuryMask) {
    return 0;
  }

  const caps = getResourceCaps(state);
  const rates = getResourceRates(state);
  const effDelta = {};

  for (const r of Object.keys(RESOURCES)) {
    const before = cp.resources[r] ?? 0;
    const after = state.resources[r] ?? 0;
    const delta = after - before;
    const perTick = Math.max(0, (rates[r] ?? 0) / TICKS_PER_SECOND);

    if (cp.inputIds.has(r)) {
      const isZero = Math.abs(delta) <= EPSILON;
      const isJitter =
        before <= perTick + EPSILON &&
        after <= perTick + EPSILON &&
        Math.abs(delta) <= Math.max(EPSILON, perTick + EPSILON);
      if (!isZero && !isJitter) {
        return 0;
      }
      effDelta[r] = 0;
    } else {
      effDelta[r] = delta;
    }
  }

  let maxCycles = Math.floor(remainingTicks / cycleTicks) - 1;
  if (maxCycles < 1) {
    return 0;
  }

  for (const r of Object.keys(RESOURCES)) {
    const d = effDelta[r] ?? 0;
    const current = state.resources[r] ?? 0;
    const cap = caps[r] ?? Infinity;
    if (d > EPSILON && Number.isFinite(cap)) {
      maxCycles = Math.min(maxCycles, Math.floor((cap - current) / d) - 1);
    } else if (d < -EPSILON) {
      maxCycles = Math.min(maxCycles, Math.floor(current / -d) - 1);
    }
  }

  const cycleEffPerTick = {};
  for (const r of Object.keys(RESOURCES)) {
    cycleEffPerTick[r] = (effDelta[r] ?? 0) / cycleTicks;
  }
  const safeCycles = getSafeTicksBeforeOtherAutoplay(
    state,
    autoplay,
    caps,
    cycleEffPerTick,
    null,
    cycleTicks,
  );
  if (Number.isFinite(safeCycles)) {
    maxCycles = Math.min(maxCycles, Math.floor(safeCycles / cycleTicks));
  }

  if (maxCycles < 1) {
    return 0;
  }

  const T = maxCycles * cycleTicks;
  for (const r of Object.keys(RESOURCES)) {
    const cap = caps[r] ?? Infinity;
    const nextAmount = (state.resources[r] ?? 0) + maxCycles * (effDelta[r] ?? 0);
    state.resources[r] = roundResource(clamp(nextAmount, 0, cap));
  }
  state.tick += T;

  for (const [recipeId, count] of Object.entries(cp.countsSinceCp.recipes)) {
    summary.recipes[recipeId] = (summary.recipes[recipeId] ?? 0) + maxCycles * count;
  }
  for (const [expeditionId, count] of Object.entries(cp.countsSinceCp.expeditions)) {
    summary.expeditions[expeditionId] = (summary.expeditions[expeditionId] ?? 0) + maxCycles * count;
  }

  return T;
}

/**
 * Fast-forward `state` by `totalTicks` using event-jumping and cycle acceleration
 * while preserving deterministic autoplay semantics and without mutating `state`.
 */
export function fastForward(state, totalTicks, autoplay = null) {
  let next = cloneState(state);
  const summary = createEmptyFastForwardSummary();

  if (typeof totalTicks !== 'number' || !Number.isFinite(totalTicks) || totalTicks <= 0) {
    return { state: next, ticksSimulated: 0, summary };
  }

  const targetTicks = Math.floor(totalTicks);
  if (targetTicks <= 0) {
    return { state: next, ticksSimulated: 0, summary };
  }

  let remainingTicks = targetTicks;
  let cp = null;
  let iterations = 0;

  while (remainingTicks > 0 && iterations < MAX_FAST_FORWARD_ITERATIONS) {
    iterations += 1;

    if (hasImmediateAutoplayAction(next, autoplay)) {
      const result = tick(next, [], autoplay);
      next = result.state;
      remainingTicks -= 1;
      recordEventsInSummary(result.events, summary);

      let hasStructural = false;
      const repeatableEvents = [];
      for (const event of result.events) {
        if (
          event.type === 'BUILDING_PURCHASED' ||
          event.type === 'BUILDING_TOGGLED' ||
          event.type === 'TECH_RESEARCHED' ||
          event.type === 'JOB_ASSIGNED'
        ) {
          hasStructural = true;
        } else if (event.type === 'RECIPE_CRAFTED' || event.type === 'EXPEDITION_LAUNCHED') {
          repeatableEvents.push(event);
        }
      }

      if (hasStructural) {
        cp = null;
        continue;
      }

      if (repeatableEvents.length > 0) {
        const primaryEvent = repeatableEvents[0];
        const primaryKey =
          primaryEvent.type === 'RECIPE_CRAFTED'
            ? `R:${primaryEvent.recipeId}`
            : `E:${primaryEvent.expeditionId}`;

        if (cp === null) {
          cp = {
            tick: next.tick,
            anchorKey: primaryKey,
            resources: { ...next.resources },
            luxuryMask: getActiveLuxuryMask(next),
            luxuryChanged: false,
            countsSinceCp: { recipes: {}, expeditions: {} },
            actionsSeen: new Set(),
            inputIds: new Set(),
          };
        } else {
          for (const ev of repeatableEvents) {
            if (ev.type === 'RECIPE_CRAFTED') {
              cp.countsSinceCp.recipes[ev.recipeId] =
                (cp.countsSinceCp.recipes[ev.recipeId] ?? 0) + 1;
              cp.actionsSeen.add(`R:${ev.recipeId}`);
              for (const rIn of Object.keys(RECIPES[ev.recipeId].inputs)) {
                cp.inputIds.add(rIn);
              }
            } else if (ev.type === 'EXPEDITION_LAUNCHED') {
              cp.countsSinceCp.expeditions[ev.expeditionId] =
                (cp.countsSinceCp.expeditions[ev.expeditionId] ?? 0) + 1;
              cp.actionsSeen.add(`E:${ev.expeditionId}`);
              for (const rIn of Object.keys(EXPEDITIONS[ev.expeditionId].cost)) {
                cp.inputIds.add(rIn);
              }
            }
          }

          if (getActiveLuxuryMask(next) !== cp.luxuryMask) {
            cp.luxuryChanged = true;
          }

          const closedCycle = repeatableEvents.some((ev) => {
            const key =
              ev.type === 'RECIPE_CRAFTED' ? `R:${ev.recipeId}` : `E:${ev.expeditionId}`;
            return key === cp.anchorKey;
          });

          if (closedCycle && next.tick > cp.tick) {
            const cycleTicks = next.tick - cp.tick;
            if (remainingTicks >= cycleTicks * 2) {
              let jumped = tryCaseOneJump(next, autoplay, cp, remainingTicks, summary);
              if (jumped <= 0) {
                jumped = tryCaseTwoJump(next, autoplay, cp, cycleTicks, remainingTicks, summary);
              }
              if (jumped > 0) {
                remainingTicks -= jumped;
                cp = null;
                continue;
              }
            }

            cp = {
              tick: next.tick,
              anchorKey: primaryKey,
              resources: { ...next.resources },
              luxuryMask: getActiveLuxuryMask(next),
              luxuryChanged: false,
              countsSinceCp: { recipes: {}, expeditions: {} },
              actionsSeen: new Set(),
              inputIds: new Set(),
            };
          }
        }
      }
      continue;
    }

    const nextEventTicks = getTicksUntilNextEvent(next, autoplay);
    const jumpTicks = Math.min(remainingTicks, nextEventTicks);
    advanceResourcesLinear(next, jumpTicks);
    remainingTicks -= jumpTicks;

    if (cp !== null && getActiveLuxuryMask(next) !== cp.luxuryMask) {
      cp.luxuryChanged = true;
    }
  }

  if (remainingTicks > 0) {
    advanceResourcesLinear(next, remainingTicks);
    remainingTicks = 0;
  }

  return {
    state: next,
    ticksSimulated: targetTicks - remainingTicks,
    summary,
  };
}
