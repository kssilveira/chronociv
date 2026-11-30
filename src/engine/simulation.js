import {
  BASE_MORALE,
  BUILDINGS,
  EXPEDITIONS,
  JOBS,
  RECIPES,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  TECHNOLOGIES,
  TICKS_PER_SECOND,
} from './definitions.js';

const RESOURCE_PRECISION = 1e6;
const EPSILON = 1e-9;

function roundResource(value) {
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
  for (const id of Object.keys(BUILDINGS)) {
    buildings[id] = 0;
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
    jobs,
    technologies,
  };
}

/**
 * Check whether all building and technology requirements in `requires` are met.
 */
export function isRequirementMet(state, requires) {
  if (!requires) {
    return true;
  }

  for (const [buildingId, minCount] of Object.entries(requires.buildings ?? {})) {
    if ((state.buildings?.[buildingId] ?? 0) < minCount) {
      return false;
    }
  }

  for (const techId of requires.technologies ?? []) {
    if (state.technologies?.[techId] !== true) {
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
 * Compute net per-second production rates for all defined resources.
 */
export function getResourceRates(state) {
  const buildingProd = {};
  const jobProd = {};
  for (const id of Object.keys(RESOURCES)) {
    buildingProd[id] = 0;
    jobProd[id] = 0;
  }

  for (const [buildingId, def] of Object.entries(BUILDINGS)) {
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

  const morale = getMorale(state);
  const multipliers = getResourceMultipliers(state);
  const rates = {};
  for (const id of Object.keys(RESOURCES)) {
    const combined = (buildingProd[id] ?? 0) + (jobProd[id] ?? 0) * morale;
    rates[id] = roundResource(combined * (multipliers[id] ?? 1));
  }

  const population = getPopulation(state);
  if (population > 0) {
    rates.food = roundResource((rates.food ?? 0) - population * SETTLER_FOOD_UPKEEP_PER_SECOND);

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
 * Compute seconds remaining until a resource reaches its storage cap,
 * returning 0 if full or null if the resource has no finite positive cap or positive rate.
 */
export function getTimeToCapSeconds(state, resourceId) {
  const amount = state.resources?.[resourceId] ?? 0;
  const cap = getResourceCaps(state)[resourceId];
  const rate = getResourceRates(state)[resourceId] ?? 0;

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
export function getTimeToEmptySeconds(state, resourceId) {
  const amount = state.resources?.[resourceId] ?? 0;
  const rate = getResourceRates(state)[resourceId] ?? 0;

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
export function getTimeToAfford(state, cost) {
  const caps = getResourceCaps(state);
  const rates = getResourceRates(state);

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
export function getBuildingMaxCount(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const currentCaps = getResourceCaps(state);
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
export function getTimeToMaxBuilding(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount = getBuildingMaxCount(state, buildingId);
  if (maxCount === null) {
    return { status: 'unbounded', seconds: null, maxCount: null };
  }

  const simState = {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
  };
  let totalSeconds = 0;

  while ((simState.buildings[buildingId] ?? 0) < maxCount) {
    const owned = simState.buildings[buildingId] ?? 0;
    const cost = getBuildingCost(buildingId, owned);
    const afford = getTimeToAfford(simState, cost);

    if (afford.status === 'capped') {
      break;
    }
    if (afford.status === 'stalled') {
      return { status: 'stalled', seconds: null, maxCount };
    }
    if (afford.status === 'waiting' && afford.seconds > 0) {
      const caps = getResourceCaps(simState);
      const rates = getResourceRates(simState);
      for (const [resourceId, rate] of Object.entries(rates)) {
        const before = simState.resources[resourceId] ?? 0;
        const cap = caps[resourceId] ?? Infinity;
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
export function getBuildingMaxProgress(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount = getBuildingMaxCount(state, buildingId);
  if (maxCount === null) {
    return null;
  }

  const owned = state.buildings?.[buildingId] ?? 0;
  if (maxCount <= 0 || owned >= maxCount) {
    return 1;
  }

  const nextProgress = getCostProgress(state, getBuildingCost(buildingId, owned));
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
export function hasRecipeOutputRoom(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;

  const caps = getResourceCaps(state);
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
 * Check whether `recipeId` can be crafted with current resources and storage room.
 */
export function canCraftRecipe(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;
  return canAfford(state, recipe.inputs) && hasRecipeOutputRoom(state, recipeId);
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
export function hasExpeditionOutputRoom(state, expeditionId) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;

  const caps = getResourceCaps(state);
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
export function createDefaultAutoplay() {
  const buildings = {};
  for (const id of Object.keys(BUILDINGS)) {
    buildings[id] = false;
  }
  const recipes = {};
  for (const id of Object.keys(RECIPES)) {
    recipes[id] = false;
  }
  const jobs = {};
  for (const id of Object.keys(JOBS)) {
    jobs[id] = false;
  }
  const technologies = {};
  for (const id of Object.keys(TECHNOLOGIES)) {
    technologies[id] = false;
  }
  const expeditions = {};
  for (const id of Object.keys(EXPEDITIONS)) {
    expeditions[id] = false;
  }
  return { buildings, recipes, jobs, technologies, expeditions };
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
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
  };

  if (autoplay?.jobs?.farmer === true && isJobUnlocked(afterState, 'farmer')) {
    while ((getResourceRates(afterState).food ?? 0) < -EPSILON && getIdleSettlers(afterState) > 0) {
      afterState.jobs.farmer = (afterState.jobs.farmer ?? 0) + 1;
    }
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

function runAutoplayJobs(next, autoplay, events) {
  const enabledJobs = Object.keys(JOBS).filter(
    (jobId) => autoplay.jobs[jobId] === true && isJobUnlocked(next, jobId),
  );
  if (enabledJobs.length === 0 || getIdleSettlers(next) <= 0) {
    return;
  }

  const deltas = {};
  const farmerEnabled = enabledJobs.includes('farmer');

  while (getIdleSettlers(next) > 0) {
    let chosenJobId = null;

    if (farmerEnabled && (getResourceRates(next).food ?? 0) < -EPSILON) {
      chosenJobId = 'farmer';
    } else {
      let minAssigned = Infinity;
      for (const jobId of enabledJobs) {
        const assigned = next.jobs[jobId] ?? 0;
        if (assigned < minAssigned) {
          minAssigned = assigned;
          chosenJobId = jobId;
        }
      }
    }

    if (!chosenJobId) break;
    next.jobs[chosenJobId] = (next.jobs[chosenJobId] ?? 0) + 1;
    deltas[chosenJobId] = (deltas[chosenJobId] ?? 0) + 1;
  }

  for (const jobId of enabledJobs) {
    const delta = deltas[jobId] ?? 0;
    if (delta > 0) {
      events.push({
        type: 'JOB_ASSIGNED',
        jobId,
        delta,
        assigned: next.jobs[jobId],
        source: 'autoplay',
      });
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
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
  };
  const events = [];

  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;

    if (action.type === 'BUY_BUILDING') {
      tryBuyBuilding(next, action.buildingId, 'player', events);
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
      if (
        autoplay.buildings[buildingId] === true &&
        !wouldBuildingMakeRateNegative(next, buildingId, autoplay)
      ) {
        tryBuyBuilding(next, buildingId, 'autoplay', events);
      }
    }
  }

  if (autoplay?.jobs && typeof autoplay.jobs === 'object') {
    runAutoplayJobs(next, autoplay, events);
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

  const caps = getResourceCaps(next);
  const rates = getResourceRates(next);
  for (const [resourceId, perSecond] of Object.entries(rates)) {
    const before = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    const perTick = perSecond / TICKS_PER_SECOND;
    next.resources[resourceId] = roundResource(clamp(before + perTick, 0, cap));
  }

  next.tick += 1;
  return { state: next, events };
}
